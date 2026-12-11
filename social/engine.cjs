/* Grove engine (SOC-2). One cycle, plus the few actions that exist so far: my card (profile + grove code), the inbox,
 * the offline queue (leaves, "seen" marks) and the progress snapshot. Grove lists, follows, blocks and shared items
 * arrive with SOC-4 onward (brief Section 9.1). No Electron here: db and cloud are injected, so tests use a temp
 * database and social/testFake.cjs.
 *
 * SOC-4: the grove lists (grove, person, findByCode, growWith, stopGrowingWith, respond, removeFollower, block, unblock).
 * They need the network (online-only buttons in the UI); the lists and a person card are cached for offline reading.
 *
 * SOC-8 (habit buddies): shareHabit, invite, respondInvite, leave, removeMember, endShare, members, checkins; a cycle publishes my check-ins
 * (done / more / rest only, last 21 days, diffed against sync_state social_pushed_checkins; a cleared day is removed for partners) and pulls
 * partners' (shared_pull, cursors in social_cursors) into the cache. Partners' check-ins are NEVER written to habit_logs, so they can never pay coins (rule 5).
 *
 * SOC-10 (shared goals): shareGoal, endedChoice, sharedGoals; invite / respondInvite / leave / removeMember / endShare / members also serve goal items (kind 'goal', cap 8).
 * A cycle pushes shared_outbox (goals -> items, phases, steps, activity, deletes -> shared_delete; offline keeps the outbox) and pulls goal rows through
 * apply.cjs into db.applyShared (never task_id). An owner who stops sharing marks the item `ended` in the cache (UI: keep a copy or remove); a membership
 * that is gone drops the rows from this PC. What the screens should hear is queued in takeEvents(): { notices, applied }.
 *
 * Local state (database.cjs): social_cache keys  me, inbox, inbox_events, inbox_skip, grove, person:<id>, snapshot_pending, snapshot_published,
 *                                                shared_items { id: { id, kind, title, data, ownerId } } (habit items I am an active member of),
 *                                                members:<itemId> { userId: member }, checkins:<itemId> { userId: { day: kind } }, together:<itemId> (high-water mark);
 *                             social_queue rows  leaf { to, kind, targetId, word } | seen { ids };
 *                             sync_state keys    social_user_id, social_inbox_since, social_last_refreshed.
 * Rules: nothing here ever pays coins (D-30). Diary, notes, tasks and the like are never read. */
const crypto = require('crypto');
const R = require('./rules.cjs');
const A = require('./apply.cjs');
const { SocialError, mapSocialError } = R;

const CURSOR_BEHIND_MS = 2000;
const DAY = 86400000;

const createEngine = ({ db, cloud, getUser, isOnline = () => true, now = () => Date.now(), snapshotEveryMs = R.SNAPSHOT_EVERY_MS }) => {
    const iso = (ms = now()) => new Date(ms).toISOString();
    const cacheVal = (key, dflt = null) => { const r = db.socialCacheGet(key); return r ? r.value : dflt; };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    const user = () => { const u = getUser(); if (!u) throw new SocialError('not_signed_in'); return u; };
    /** After an await: the person may have signed out meanwhile; then nothing more is written. */
    const alive = (uid) => { if (getUser()?.userId !== uid) throw new SocialError('not_signed_in'); };

    /** Another account on this PC than the one Grove last served: forget the old one's cache and queue. */
    const adopt = (uid) => {
        const prev = db.getSyncState('social_user_id');
        if (prev === uid) return;
        if (prev) dropAllShared(); // SOC-11: another account than the one Grove last served: its shared goals do not stay on this PC either
        db.clearSocial();
        db.setSyncState('social_user_id', uid);
        db.requeueShared(); // SOC-10: edits made to shared goals while Grove was signed out were not tracked; the cloud keeps the newer row, so re-sending is safe
    };

    const me = () => cacheVal('me');
    const inboxItems = () => cacheVal('inbox', []);
    const countsOf = (items) => ({
        requests: items.filter((i) => i.kind === 'request').length,
        invites: items.filter((i) => i.kind === 'invite').length,
        leaves: items.filter((i) => i.kind === 'leaf').length,
    });
    const counts = () => countsOf(inboxItems());
    const lastRefreshedAt = () => db.getSyncState('social_last_refreshed') || null;

    /* ---------- inbox ---------- */

    const person = (c) => ({ userId: c?.userId || null, name: c?.name || 'Someone', avatar: c?.avatar || null });
    const buildInbox = (raw, uid, started) => {
        const items = [];
        for (const r of raw.requests || []) items.push({ id: `request:${r.userId}`, kind: 'request', ...person(r), at: r.at || null });
        for (const i of raw.invites || []) items.push({ id: `invite:${i.itemId}`, kind: 'invite', itemId: i.itemId, itemKind: i.kind, title: i.title, data: i.data && typeof i.data === 'object' ? i.data : {}, from: person(i.from), at: i.at || null });
        for (const l of raw.leaves || []) items.push({ id: `leaf:${l.id}`, kind: 'leaf', leafId: l.id, from: person(l.from), targetKind: l.kind, targetId: l.targetId, word: l.word, at: l.at || null });
        // Events (someone accepted, someone joined) are told once; kept 30 days so the bell can show them after a restart.
        const events = cacheVal('inbox_events', []);
        const have = new Set(events.map((e) => e.id));
        const fresh = [];
        // "You're growing with Aiko now" is for someone else's yes; an open card I followed myself is not news.
        const skip = cacheVal('inbox_skip', []).filter((k) => started - k.at < DAY);
        for (const a of raw.accepted || []) {
            const mine = skip.findIndex((k) => k.userId === a.userId);
            if (mine >= 0) { skip.splice(mine, 1); continue; }
            fresh.push({ id: `accepted:${a.userId}:${a.at}`, kind: 'accepted', ...person(a), at: a.at });
        }
        db.socialCacheSet('inbox_skip', skip, { save: false });
        for (const j of raw.joined || []) fresh.push({ id: `joined:${j.itemId}:${j.userId}:${j.at}`, kind: 'joined', itemId: j.itemId, ...person(j), at: j.at });
        for (const e of fresh) if (!have.has(e.id)) events.push(e);
        const cutoff = started - R.LIMITS.inboxEventDays * DAY;
        const kept = events.filter((e) => !e.at || Date.parse(e.at) >= cutoff).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, R.LIMITS.inboxEventsMax);
        db.socialCacheSet('inbox_events', kept, { save: false });
        const all = [...items, ...kept].sort((a, b) => String(b.at).localeCompare(String(a.at)));
        void uid;
        return all;
    };

    /* ---------- queue ---------- */

    const dispatch = async (item) => {
        const p = item.payload || {};
        if (item.action === 'leaf') return cloud.sendLeaf(p.to, p.kind, p.targetId, p.word);
        if (item.action === 'seen') return cloud.markSeen(p.ids || []);
        throw new SocialError('not_allowed', 'Unknown queued action.');
    };
    /** Oldest first. A network or sign-in problem stops the flush (everything stays); a refused item is dropped. */
    const flushQueue = async (uid) => {
        let sent = 0;
        for (const item of db.socialQueueList()) {
            if (!item.payload || !['leaf', 'seen'].includes(item.action)) { db.socialQueueDone(item.id, { save: false }); continue; }
            try {
                await dispatch(item);
                alive(uid);
                db.socialQueueDone(item.id, { save: false });
                sent++;
            } catch (e) {
                const err = mapSocialError(e);
                if (err.code === 'not_signed_in' && getUser()?.userId !== uid) throw err;
                if (!R.isTransient(err)) { db.socialQueueDone(item.id, { save: false }); continue; } // not_allowed, not_found, limit...: give up on this one
                db.socialQueueFail(item.id, err.code, { save: false });
                if (item.tries + 1 >= R.LIMITS.queueTries && err.code !== 'offline') { db.socialQueueDone(item.id, { save: false }); continue; }
                if (['offline', 'auth', 'unavailable'].includes(err.code)) throw err;
                break; // rate limited or unknown: try again next cycle
            }
        }
        return sent;
    };
    const enqueue = (action, payload) => {
        if (db.socialQueueCount() >= R.LIMITS.queueMax) throw new SocialError('limit', 'Too many things are waiting to send. Connect and try again.');
        db.socialQueuePush(action, payload);
    };

    /* ---------- snapshot ---------- */

    const publishDue = async (uid) => {
        const pending = db.socialCacheGet('snapshot_pending');
        if (!pending) return false;
        const published = db.socialCacheGet('snapshot_published');
        if (published && same(published.value.data, pending.value.data)) { db.socialCacheDelete('snapshot_pending', { save: false }); return false; }
        // At most every 10 minutes, except when the set of shared keys changed: taking something off must reach friends quickly (SOC-6).
        const keysChanged = published && !same(Object.keys(published.value.data).sort(), Object.keys(pending.value.data).sort());
        if (published && !keysChanged && now() - Date.parse(published.value.at) < snapshotEveryMs) return false;
        await cloud.publishSnapshot(pending.value.data);
        alive(uid);
        db.socialCacheSet('snapshot_published', { data: pending.value.data, at: iso() }, { save: false });
        db.socialCacheDelete('snapshot_pending', { save: false });
        return true;
    };

    /* ---------- one cycle ---------- */

    /** -> { state: 'needsProfile'|'ready', me, counts, changed: ['me'|'inbox'|'queue'...] }. Rejects with a SocialError (offline, auth, ...). */
    const cycle = async () => {
        const u = user();
        const uid = u.userId;
        adopt(uid);
        const started = now();
        const changed = [];
        const row = await cloud.getMe();
        alive(uid);
        if (!row) {
            if (me()) changed.push('me');
            db.socialCacheDelete('me', { save: false });
            if (inboxItems().length) { db.socialCacheDelete('inbox', { save: false }); changed.push('inbox'); }
            db.setSyncState('social_last_refreshed', iso());
            return { state: 'needsProfile', me: null, counts: counts(), changed };
        }
        const mine = R.toMe(uid, row.profile, row.code);
        if (!same(me(), mine)) { db.socialCacheSet('me', mine, { save: false }); changed.push('me'); }

        const before = db.socialQueueCount();
        await flushQueue(uid);
        if (db.socialQueueCount() !== before) changed.push('queue');
        await publishDue(uid);
        changed.push(...(await syncShared(uid)));

        const raw = await cloud.inbox(db.getSyncState('social_inbox_since') || null);
        alive(uid);
        const items = buildInbox(raw || {}, uid, started);
        if (!same(items, inboxItems())) changed.push('inbox');
        db.socialCacheSet('inbox', items, { save: false });
        const lists = shapeGrove(await cloud.grove());
        alive(uid);
        if (!same(lists, groveCache())) { db.socialCacheSet('grove', lists, { save: false }); changed.push('grove'); }
        db.setSyncState('social_inbox_since', iso(started - CURSOR_BEHIND_MS));
        db.setSyncState('social_last_refreshed', iso());
        db.save();
        return { state: 'ready', me: mine, counts: countsOf(items), changed };
    };

    /* ---------- actions ---------- */

    const reloadMe = async (uid) => {
        const row = await cloud.getMe();
        alive(uid);
        if (!row) { db.socialCacheDelete('me'); return null; }
        const mine = R.toMe(uid, row.profile, row.code);
        db.socialCacheSet('me', mine);
        return mine;
    };

    const startGrove = async ({ displayName, avatar } = {}) => {
        const uid = user().userId;
        adopt(uid);
        const name = R.cleanName(displayName);
        if (!name) throw new SocialError('not_allowed', 'Please choose a name friends will see.');
        if (!R.validAvatar(avatar)) throw new SocialError('not_allowed', 'That picture can not be used.');
        await cloud.ensureMe(name, avatar || null);
        return reloadMe(uid);
    };
    const saveMe = async (patch) => {
        const uid = user().userId;
        const cols = R.profilePatch(patch);
        if (!Object.keys(cols).length) return me();
        await cloud.saveMe(cols);
        return reloadMe(uid);
    };
    const rotateCode = async () => {
        const uid = user().userId;
        const { code } = await cloud.rotateCode();
        alive(uid);
        const cur = me();
        if (cur) { db.socialCacheSet('me', { ...cur, code, codeText: R.formatCode(code) }); return { ...cur, code, codeText: R.formatCode(code) }; }
        return reloadMe(uid);
    };

    /** Send now when online; otherwise (or when the network drops) it waits in the queue. Returns { queued, sent }. */
    const sendLeaf = async ({ to, kind, targetId, word } = {}) => {
        user();
        if (typeof to !== 'string' || !to) throw new SocialError('not_allowed', 'Choose who to send it to.');
        if (!R.LEAF_KINDS.includes(kind) || !R.LEAF_WORDS.includes(word) || typeof targetId !== 'string' || !targetId || targetId.length > R.LIMITS.targetId) throw new SocialError('not_allowed', 'That leaf can not be sent.');
        if (!me()) throw new SocialError('needs_profile');
        const payload = { to, kind, targetId, word };
        if (!isOnline()) { enqueue('leaf', payload); return { queued: true, sent: false }; }
        try {
            return { queued: false, sent: Boolean(await cloud.sendLeaf(to, kind, targetId, word)) };
        } catch (e) {
            const err = mapSocialError(e);
            if (['offline', 'unavailable'].includes(err.code)) { enqueue('leaf', payload); return { queued: true, sent: false }; }
            throw err;
        }
    };

    /** Dismiss bell rows. leafIds are marked seen in the cloud (queued when offline); eventIds only disappear here. */
    const markSeen = async ({ leafIds = [], eventIds = [] } = {}) => {
        user();
        const ids = leafIds.filter((x) => typeof x === 'string');
        const events = cacheVal('inbox_events', []).filter((e) => !eventIds.includes(e.id));
        db.socialCacheSet('inbox_events', events, { save: false });
        const items = inboxItems().filter((i) => !(i.kind === 'leaf' && ids.includes(i.leafId)) && !eventIds.includes(i.id));
        db.socialCacheSet('inbox', items, { save: false });
        if (ids.length) {
            if (!isOnline()) enqueue('seen', { ids });
            else {
                try { await cloud.markSeen(ids); } catch (e) { const err = mapSocialError(e); if (['offline', 'unavailable', 'auth'].includes(err.code)) enqueue('seen', { ids }); else throw err; }
            }
        }
        db.save();
        return { counts: countsOf(items) };
    };

    /** The renderer built it from opted-in fields; the whitelist is checked again here. Cached, uploaded in a cycle (at most every 10 min, only if changed). */
    const publishSnapshot = ({ data } = {}) => {
        user();
        const clean = R.sanitizeSnapshot(data);
        if (Buffer.byteLength(JSON.stringify(clean)) > R.LIMITS.snapshotBytes) throw new SocialError('limit', 'That snapshot is too large.');
        db.socialCacheSet('snapshot_pending', { data: clean });
        return { data: clean };
    };

    /* ---------- grove (SOC-4) ---------- */

    const EMPTY_GROVE = { following: [], followers: [], requests: [], blocked: [] };
    const shape = (c) => ({ ...c, userId: c?.userId || null, name: c?.name || 'Someone', avatar: c?.avatar || null, about: c?.about || null });
    const shapeGrove = (g) => ({
        following: (g?.following || []).map(shape), followers: (g?.followers || []).map(shape),
        requests: (g?.requests || []).map(shape), blocked: (g?.blocked || []).map(shape),
    });
    const groveCache = () => cacheVal('grove', null);
    const needOnline = () => { if (!isOnline()) throw new SocialError('offline'); };
    const needMe = () => { if (!me()) throw new SocialError('needs_profile'); };
    const needId = (id) => { if (typeof id !== 'string' || !id || id.length > 64) throw new SocialError('not_allowed', 'Choose a person first.'); return id; };
    const refreshGrove = async (uid) => {
        const lists = shapeGrove(await cloud.grove());
        alive(uid);
        db.socialCacheSet('grove', lists, { save: false });
        return lists;
    };
    const dropInbox = (userId) => {
        const items = inboxItems().filter((i) => i.userId !== userId && i.from?.userId !== userId);
        db.socialCacheSet('inbox', items, { save: false });
        const events = cacheVal('inbox_events', []).filter((e) => e.userId !== userId);
        db.socialCacheSet('inbox_events', events, { save: false });
    };
    const forgetPerson = (userId) => db.socialCacheDelete(`person:${userId}`, { save: false });

    /** The lists: from the cloud when online, else what was cached last (stale: true, cachedAt says when). */
    const grove = async ({ cached } = {}) => {
        const uid = user().userId;
        if (cached && groveCache()) return { ...groveCache(), cachedAt: lastRefreshedAt(), stale: !isOnline() }; // cheap read for the UI between cycles
        if (isOnline()) {
            try { const lists = await refreshGrove(uid); db.save(); return { ...lists, cachedAt: iso(), stale: false }; } catch (e) {
                const err = mapSocialError(e);
                if (!['offline', 'unavailable'].includes(err.code)) throw err;
            }
        }
        return { ...(groveCache() || EMPTY_GROVE), cachedAt: lastRefreshedAt(), stale: true };
    };

    /** One person's card. Online first (null = not available to you), else the cached card. */
    const personCard = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId);
        if (isOnline()) {
            try {
                const p = await cloud.person(userId);
                alive(uid);
                if (!p) { forgetPerson(userId); db.save(); throw new SocialError('not_found', 'That person is not available to you.'); }
                const out = { ...shape(p), iFollow: p.iFollow || null, followsMe: Boolean(p.followsMe), snapshot: p.snapshot || null, shared: Array.isArray(p.shared) ? p.shared : [] };
                db.socialCacheSet(`person:${userId}`, out);
                return { person: out, cachedAt: iso(), stale: false };
            } catch (e) {
                const err = mapSocialError(e);
                if (!['offline', 'unavailable'].includes(err.code)) throw err;
            }
        }
        const c = db.socialCacheGet(`person:${userId}`);
        if (!c) throw new SocialError('offline');
        return { person: c.value, cachedAt: c.updatedAt || null, stale: true };
    };

    /** A grove code -> a result card (name and face only). Not found is a plain answer, not an error. */
    const findByCode = async ({ code } = {}) => {
        user(); needMe();
        const c = R.normalizeCode(code);
        if (!c) throw new SocialError('not_found');
        needOnline();
        const p = await cloud.findByCode(c);
        if (!p) throw new SocialError('not_found');
        return { person: { userId: p.userId, name: p.name || 'Someone', avatar: p.avatar || null, relation: p.relation || 'none' } };
    };

    /** Follow ("grow with"). An open card says yes at once; otherwise it is "Requested". */
    const growWith = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId); needMe(); needOnline();
        const status = await cloud.requestFollow(userId);
        alive(uid);
        if (status === 'accepted') db.socialCacheSet('inbox_skip', [...cacheVal('inbox_skip', []), { userId, at: now() }], { save: false });
        forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return { status: status === 'accepted' ? 'accepted' : 'pending' };
    };
    const stopGrowingWith = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId); needOnline();
        await cloud.stopFollowing(userId);
        alive(uid);
        forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return {};
    };
    /** Answer a request: Let them (accept) or Not now. */
    const respond = async ({ userId, accept } = {}) => {
        const uid = user().userId;
        needId(userId); needMe(); needOnline();
        const done = await cloud.respondFollow(userId, accept === true);
        alive(uid);
        db.socialCacheSet('inbox', inboxItems().filter((i) => !(i.kind === 'request' && i.userId === userId)), { save: false });
        forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return { done: Boolean(done), accepted: accept === true && Boolean(done) };
    };
    const removeFollower = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId); needOnline();
        await cloud.removeFollower(userId);
        alive(uid);
        forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return {};
    };
    /** Block: the person disappears from every list and can no longer find you (the cloud ends the follows both ways). */
    const block = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId); needMe(); needOnline();
        await cloud.block(userId);
        alive(uid);
        dropInbox(userId); forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return {};
    };
    const unblock = async ({ userId } = {}) => {
        const uid = user().userId;
        needId(userId); needOnline();
        await cloud.unblock(userId);
        alive(uid);
        forgetPerson(userId);
        await refreshGrove(uid);
        db.save();
        return {};
    };

    /* ---------- habit buddies (SOC-8) ---------- */

    const sharedItems = () => cacheVal('shared_items', {});
    const membersOf = (id) => cacheVal(`members:${id}`, {});
    const checkinsOf = (id) => cacheVal(`checkins:${id}`, {});
    const readJson = (key) => { try { const v = JSON.parse(db.getSyncState(key) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
    const itemOf = (id) => sharedItems()[id] || null;

    /** The item is gone for me (I left, was removed, or it ended): forget it here. A habit stays mine, only the link goes; a goal's rows leave this PC
     * (SOC-10; unlink: false when the caller already turned them into a personal copy). Returns true when something changed locally. */
    const dropItem = (id, { unlink = true } = {}) => {
        const gone = sharedItems()[id];
        const items = { ...sharedItems() };
        delete items[id];
        db.socialCacheSet('shared_items', items, { save: false });
        for (const k of [`members:${id}`, `checkins:${id}`, `together:${id}`]) db.socialCacheDelete(k, { save: false });
        const pushed = readJson('social_pushed_checkins');
        if (id in pushed) { delete pushed[id]; db.setSyncState('social_pushed_checkins', JSON.stringify(pushed)); }
        if (gone && gone.kind === 'goal') { if (unlink) { db.dropShared(id); events.applied.add('goals'); } return true; }
        return unlink ? db.unlinkHabitsOfItem(id, { save: false }) > 0 : false;
    };

    /** Publish my check-ins for every linked habit: only what changed since the last time (done / more / rest; a cleared day is removed). */
    const publishCheckins = async (uid) => {
        const items = sharedItems();
        const linked = db.linkedHabits().filter((h) => items[h.shared_habit_id]);
        if (!linked.length) return false;
        const today = R.localDay(now());
        const from = R.dayMinus(today, R.CHECKIN_WINDOW_DAYS - 1);
        const pushed = readJson('social_pushed_checkins');
        const seen = new Set();
        let dirty = false;
        for (const h of linked) {
            const itemId = h.shared_habit_id;
            if (seen.has(itemId)) continue;
            seen.add(itemId);
            const { rows, next } = R.diffCheckins(db.habitLogsSince(h.id, from), pushed[itemId], today);
            if (rows.length) {
                const at = iso();
                const out = rows.map((r) => ({ item_id: itemId, day: r.day, kind: r.kind, updated_at: at, deleted_at: r.deleted ? at : null }));
                for (let i = 0; i < out.length; i += 200) { await cloud.sharedPush('habit_checkins', out.slice(i, i + 200)); alive(uid); }
            }
            if (!same(pushed[itemId], next)) { pushed[itemId] = next; dirty = true; }
        }
        if (dirty) db.setSyncState('social_pushed_checkins', JSON.stringify(pushed));
        return dirty;
    };

    const maxStamp = (rows) => rows.reduce((m, r) => (r && typeof r.synced_at === 'string' && r.synced_at > m ? r.synced_at : m), '');

    /** What the screens should hear after a cycle or an action (SOC-10): { notices: [{ type: 'removed'|'ended'|'owner', itemId, title, ... }], applied: [table names] }. */
    const events = { notices: [], applied: new Set() };
    const takeEvents = () => { const out = { notices: events.notices.splice(0), applied: [...events.applied] }; events.applied.clear(); return out; };

    /** Apply one shared_pull answer to the cache and, for goals, to the local rows (db.applyShared). -> { parts, needFull: [itemId], stamps }. */
    const applyPull = (res, uid) => {
        const parts = new Set();
        const items = { ...sharedItems() };
        const known = new Set(Object.keys(items));
        const memberRows = res.members || [], itemRows = res.items || [], checkinRows = res.habit_checkins || [];
        const phaseRows = res.goal_phases || [], stepRows = res.goal_steps || [], actRows = res.goal_activity || [];
        const mineNow = {};
        for (const m of memberRows) if (m.user_id === uid) mineNow[m.item_id] = m.status;
        const activeNow = (id) => (id in mineNow ? mineNow[id] === 'active' : Boolean(items[id]));
        const partOf = (kind) => (kind === 'goal' ? 'goals' : 'habits');
        for (const [id, st] of Object.entries(mineNow)) {
            if (st !== 'active' && items[id]) {
                const gone = items[id];
                delete items[id];
                if (dropItem(id)) parts.add(partOf(gone.kind));
                // SOC-10: the owner removed me: the goal leaves this PC and the screens say so once
                if (gone.kind === 'goal' && st === 'removed') events.notices.push({ type: 'removed', itemId: id, title: gone.title });
                parts.add('members');
            }
        }
        const goalRows = [], ownerMoves = [];
        for (const it of itemRows) {
            if (!['habit', 'goal'].includes(it.kind) || !activeNow(it.id)) continue;
            if (it.deleted_at) {
                if (it.kind === 'habit') { if (items[it.id]) { delete items[it.id]; if (dropItem(it.id)) parts.add('habits'); parts.add('members'); } continue; }
                // SOC-10: the owner stopped sharing. The rows stay here until the person chooses (endedChoice: keep a copy or remove).
                const cur = items[it.id];
                const mine = cur || (db.getSharedRow('goals', it.id)?.shared_id ? { id: it.id, kind: 'goal', title: it.title, data: it.data || {}, ownerId: it.owner_id } : null);
                if (mine && !mine.ended) {
                    items[it.id] = { ...mine, ended: { at: A.isoOf(it.deleted_at, iso()), by: it.owner_id } };
                    events.notices.push({ type: 'ended', itemId: it.id, title: mine.title, by: it.owner_id });
                    parts.add('goals'); parts.add('members');
                }
                continue;
            }
            const next = { id: it.id, kind: it.kind, title: it.title, data: it.data || {}, ownerId: it.owner_id };
            const prev = items[it.id];
            if (prev && prev.ended) next.ended = prev.ended;
            if (!same(prev, next)) {
                items[it.id] = next; parts.add('members');
                if (it.kind === 'goal') {
                    parts.add('goals');
                    if (!next.ended) goalRows.push(A.itemToGoal(it));
                    if (prev && prev.ownerId !== it.owner_id) ownerMoves.push({ itemId: it.id, ownerId: it.owner_id });
                }
            }
        }
        // A goal I have only just been seen in (joined on another device, or after a sign-in) needs its rows from the start, not from the cursor.
        const needFull = Object.keys(mineNow).filter((id) => mineNow[id] === 'active' && !items[id] && !itemRows.some((it) => it.id === id && it.deleted_at));
        for (const id of Object.keys(items)) if (items[id].kind === 'goal' && !known.has(id) && !items[id].ended && !needFull.includes(id)) needFull.push(id);
        const byItem = new Map();
        for (const m of memberRows) { if (!items[m.item_id]) continue; (byItem.get(m.item_id) || byItem.set(m.item_id, []).get(m.item_id)).push(m); }
        for (const [id, rows] of byItem) {
            const cur = { ...membersOf(id) };
            for (const m of rows) {
                const card = m.card || {};
                cur[m.user_id] = { userId: m.user_id, role: m.role || 'member', status: m.status, joinedAt: m.joined_at || null, name: card.name || cur[m.user_id]?.name || 'Someone', avatar: card.avatar ?? cur[m.user_id]?.avatar ?? null };
            }
            if (!same(cur, membersOf(id))) { db.socialCacheSet(`members:${id}`, cur, { save: false }); parts.add('members'); }
        }
        for (const mv of ownerMoves) {
            const who = membersOf(mv.itemId)[mv.ownerId];
            events.notices.push({ type: 'owner', itemId: mv.itemId, title: items[mv.itemId].title, ownerId: mv.ownerId, ownerName: who?.name || 'Someone', mine: mv.ownerId === uid });
        }
        const byItemC = new Map();
        for (const c of checkinRows) { if (!items[c.item_id]) continue; (byItemC.get(c.item_id) || byItemC.set(c.item_id, []).get(c.item_id)).push(c); }
        for (const [id, rows] of byItemC) {
            const cur = JSON.parse(JSON.stringify(checkinsOf(id)));
            for (const c of rows) {
                const day = String(c.day || '').slice(0, 10);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !R.isCheckinKind(c.kind)) continue;
                const mine = (cur[c.user_id] ||= {});
                if (c.deleted_at) delete mine[day]; else mine[day] = c.kind;
                if (!Object.keys(mine).length) delete cur[c.user_id];
            }
            if (!same(cur, checkinsOf(id))) { db.socialCacheSet(`checkins:${id}`, cur, { save: false }); parts.add('checkins'); }
        }
        if (!same(items, sharedItems())) db.socialCacheSet('shared_items', items, { save: false });
        // SOC-10: goal rows into the local tables (goal first). Only items I am active in and that have not ended; task_id is never in a cloud row.
        const live = (id) => items[id] && items[id].kind === 'goal' && !items[id].ended;
        const apply = (tbl, rows, dels = []) => {
            if (!rows.length && !dels.length) return;
            const out = db.applyShared(tbl, rows, dels);
            if (out.upserted || out.deleted) { events.applied.add(tbl); parts.add('goals'); }
        };
        apply('goals', goalRows);
        const upsertsOf = (all, tbl) => all.filter((r) => live(r.item_id) && !r.deleted_at).map((r) => A.fromCloud(tbl, r, uid));
        const tombsOf = (all) => all.filter((r) => live(r.item_id) && r.deleted_at).map(A.tombstone);
        apply('goal_phases', upsertsOf(phaseRows, 'goal_phases'), tombsOf(phaseRows));
        apply('goal_steps', upsertsOf(stepRows, 'goal_steps'), tombsOf(stepRows));
        apply('goal_activity', upsertsOf(actRows, 'goal_activity'));
        return { parts: [...parts], needFull, stamps: { items: maxStamp(itemRows), members: maxStamp(memberRows), habit_checkins: maxStamp(checkinRows), goal_phases: maxStamp(phaseRows), goal_steps: maxStamp(stepRows), goal_activity: maxStamp(actRows) } };
    };

    /** shared_pull (incremental by cursor, or the whole of one item). Cursors stay 2 s behind so a row stamped a moment later is not missed. */
    const pullShared = async (uid, { item = null } = {}) => {
        const parts = new Set();
        const cursors = item ? {} : readJson('social_cursors');
        for (let round = 0; round < 5; round++) {
            const res = (await cloud.sharedPull(round === 0 ? cursors : readJson('social_cursors'), 500, item)) || {};
            alive(uid);
            const out = applyPull(res, uid);
            out.parts.forEach((p) => parts.add(p));
            if (!item) {
                const cur = readJson('social_cursors');
                for (const [k, v] of Object.entries(out.stamps)) {
                    if (!v) continue;
                    const behind = new Date(Date.parse(v) - CURSOR_BEHIND_MS).toISOString();
                    if (!cur[k] || behind > cur[k]) cur[k] = behind;
                }
                db.setSyncState('social_cursors', JSON.stringify(cur));
            }
            for (const id of out.needFull) {
                const full = (await cloud.sharedPull({}, 1000, id)) || {};
                alive(uid);
                applyPull(full, uid).parts.forEach((p) => parts.add(p));
            }
            const big = ['items', 'members', 'habit_checkins', 'goal_phases', 'goal_steps', 'goal_activity'].some((k) => (res[k] || []).length >= 500);
            if (item || !big) break;
        }
        return [...parts];
    };

    /** SOC-10: send what changed in my shared goals (shared_outbox). Rows of an item the cache does not know or that has ended are held (reconcile or the
     * person's choice settles them). Offline or a sign-in problem keeps everything queued; a row the cloud refuses for good is forgotten. -> true when something was sent. */
    const pushGoals = async (uid) => {
        const pend = db.sharedPending();
        if (!pend.size) return false;
        const items = sharedItems();
        const up = { goals: [], goal_phases: [], goal_steps: [], goal_activity: [] };
        const del = { goal_phases: new Map(), goal_steps: new Map() };
        const forget = [];
        for (const e of pend.values()) {
            const row = db.getSharedRow(e.tbl, e.pk.id);
            if (row && row.shared_id) {
                const it = items[row.shared_id];
                if (!it || it.kind !== 'goal' || it.ended) continue; // held
                up[e.tbl].push({ row: A.toCloud(e.tbl, row, uid), ids: e.ids });
            } else if (row || !del[e.tbl]) forget.push(...e.ids); // a personal row of that id, or activity/goal deletes (never sent)
            else {
                const at = A.isoOf(e.at, iso());
                const g = del[e.tbl].get(at) || { ids: [], rows: [] };
                g.ids.push(e.pk.id); g.rows.push(...e.ids); del[e.tbl].set(at, g);
            }
        }
        let sent = false;
        const settle = (e, ids) => { // transient trouble stops the push (everything stays queued); anything else is a refusal: forget those rows
            const err = mapSocialError(e);
            if (R.isTransient(err) || err.code === 'not_signed_in') throw err;
            db.clearSharedOutbox(ids);
        };
        for (const tbl of ['goals', 'goal_phases', 'goal_steps', 'goal_activity']) {
            const list = up[tbl];
            for (let i = 0; i < list.length; i += 200) {
                const chunk = list.slice(i, i + 200);
                const ids = chunk.flatMap((c) => c.ids);
                try { await cloud.sharedPush(A.CLOUD_TABLE[tbl], chunk.map((c) => c.row)); } catch (e) { settle(e, ids); continue; }
                alive(uid);
                db.clearSharedOutbox(ids); sent = true;
            }
        }
        for (const tbl of ['goal_phases', 'goal_steps']) {
            for (const [at, g] of del[tbl]) {
                for (let i = 0; i < g.ids.length; i += 200) {
                    try { await cloud.sharedDelete(tbl, g.ids.slice(i, i + 200), at); } catch (e) { settle(e, g.rows); continue; }
                    alive(uid);
                }
                db.clearSharedOutbox(g.rows); sent = true;
            }
        }
        if (forget.length) db.clearSharedOutbox(forget);
        return sent;
    };

    /** Local shared goals the cache does not know (a restored backup, a lost cache): still a member -> adopt it again, else it leaves this PC quietly. */
    const reconcileGoals = async (uid) => {
        const parts = new Set();
        for (const id of db.sharedItemIds()) {
            if (sharedItems()[id]) continue;
            const full = (await cloud.sharedPull({}, 1000, id)) || {};
            alive(uid);
            const active = (full.members || []).some((m) => m.user_id === uid && m.status === 'active') && (full.items || []).some((it) => it.id === id);
            if (active) applyPull(full, uid).parts.forEach((p) => parts.add(p));
            else { db.dropShared(id); events.applied.add('goals'); parts.add('goals'); }
        }
        return parts;
    };

    /** One cycle's share of shared items: my check-ins and goal changes go up, then everything new comes down. */
    const syncShared = async (uid) => {
        const parts = new Set();
        if (await publishCheckins(uid)) parts.add('queue');
        if (await pushGoals(uid)) parts.add('queue');
        (await pullShared(uid)).forEach((p) => parts.add(p));
        (await reconcileGoals(uid)).forEach((p) => parts.add(p));
        parts.delete('queue');
        return [...parts];
    };

    const needItem = (id) => { const it = itemOf(needId(id)); if (!it) throw new SocialError('not_found', 'That shared item is not available to you.'); return it; };

    /** Share my habit with friends: makes the item in the cloud (the habit id is not reused: sharing again later is a fresh start). -> { itemId } */
    const shareHabit = async ({ habitId } = {}) => {
        const uid = user().userId;
        needId(habitId); needMe(); needOnline();
        const habit = db.getHabitRow(habitId);
        if (!habit) throw new SocialError('not_found', 'That habit is not here any more.');
        if (habit.shared_habit_id && itemOf(habit.shared_habit_id)) return { itemId: habit.shared_habit_id, existing: true };
        const itemId = crypto.randomUUID();
        await cloud.sharedCreate(itemId, 'habit', String(habit.title || 'Habit').slice(0, 200), R.habitShareData(habit));
        alive(uid);
        db.setHabitLink(habitId, itemId);
        const mine = me();
        db.socialCacheSet('shared_items', { ...sharedItems(), [itemId]: { id: itemId, kind: 'habit', title: habit.title, data: R.habitShareData(habit), ownerId: uid } }, { save: false });
        db.socialCacheSet(`members:${itemId}`, { [uid]: { userId: uid, role: 'owner', status: 'active', joinedAt: iso(), name: mine?.displayName || 'You', avatar: mine?.avatar || null } }, { save: false });
        db.save();
        return { itemId };
    };

    const countRoom = (id) => R.capOf(itemOf(id)?.kind) - Object.values(membersOf(id)).filter((m) => m.status === 'active' || m.status === 'invited').length;

    /** Invite friends (mutual only: the cloud checks, and says not_allowed otherwise). Cap 4 people in a buddy habit, 8 in a shared goal (you included). -> { results: [{ userId, status } | { userId, error }] } */
    const invite = async ({ itemId, userIds } = {}) => {
        const uid = user().userId;
        needItem(itemId); needOnline();
        const ids = [...new Set(Array.isArray(userIds) ? userIds.filter((x) => typeof x === 'string' && x) : [])].slice(0, R.capOf(itemOf(itemId)?.kind));
        if (!ids.length) throw new SocialError('not_allowed', 'Choose who to invite.');
        const results = [];
        for (const userId of ids) {
            if (countRoom(itemId) <= 0) { results.push({ userId, error: 'limit' }); continue; }
            try {
                const status = await cloud.sharedInvite(itemId, userId);
                alive(uid);
                results.push({ userId, status: status || 'invited' });
                const cur = { ...membersOf(itemId) };
                const card = (db.socialCacheGet('grove')?.value?.following || []).find((p) => p.userId === userId) || {};
                cur[userId] = { userId, role: 'member', status: 'invited', joinedAt: null, name: card.name || 'Someone', avatar: card.avatar || null };
                db.socialCacheSet(`members:${itemId}`, cur, { save: false });
            } catch (e) {
                const err = mapSocialError(e);
                if (['offline', 'auth', 'unavailable'].includes(err.code) || err.code === 'not_signed_in') throw err;
                results.push({ userId, error: err.code });
            }
        }
        try { await pullShared(uid, { item: itemId }); } catch { /* the next cycle refreshes the list */ }
        db.save();
        return { results };
    };

    /** Say yes (habitId = my habit to link; the person made it from the prefilled builder, or picked one of theirs) or no. */
    const respondInvite = async ({ itemId, accept, habitId } = {}) => {
        const uid = user().userId;
        needId(itemId); needMe(); needOnline();
        const yes = accept === true;
        if (yes && habitId !== undefined && habitId !== null) { needId(habitId); if (!db.getHabitRow(habitId)) throw new SocialError('not_found', 'That habit is not here any more.'); }
        const done = await cloud.sharedRespond(itemId, yes);
        alive(uid);
        if (!done) throw new SocialError('not_found', 'That invite is no longer there.');
        db.socialCacheSet('inbox', inboxItems().filter((i) => !(i.kind === 'invite' && i.itemId === itemId)), { save: false });
        if (yes) {
            if (habitId) db.setHabitLink(habitId, itemId);
            try { await pullShared(uid, { item: itemId }); } catch { /* the next cycle brings it */ }
        }
        db.save();
        return { done: true, accepted: yes, itemId };
    };

    /** Try to send what is queued; a failure is not fatal here (the person is leaving or stopping anyway, and the cloud keeps what already arrived). */
    const pushQuietly = async (uid) => { try { await pushGoals(uid); } catch (e) { const err = mapSocialError(e); if (err.code === 'not_signed_in') throw err; } };

    /** Leave a shared item. A habit stays mine, with all its history, it just stops being shared. A goal (SOC-10): my queued changes go up first, then
     * keepCopy (default false) makes it a personal goal with new ids -> { itemId, goalId }, otherwise it leaves this PC. Needs the network. */
    const leave = async ({ itemId, keepCopy } = {}) => {
        const uid = user().userId;
        needId(itemId); needOnline();
        const known = itemOf(itemId);
        if (known && known.kind === 'goal') await pushQuietly(uid);
        const done = await cloud.sharedLeave(itemId);
        alive(uid);
        if (!known && !done) throw new SocialError('not_found', 'That shared item is not available to you.');
        const out = { itemId };
        // SOC-10: a goal whose cache entry is gone but whose rows are still here (cache cleared, never reconciled) must still honour keepCopy.
        if (!known && db.sharedItemIds().includes(itemId)) {
            if (keepCopy === true) { const copy = db.keepSharedCopy(itemId); if (copy) out.goalId = copy.goalId; } else db.dropShared(itemId);
            events.applied.add('goals'); db.save();
            return out;
        }
        if (known && known.kind === 'goal' && keepCopy === true) { const copy = db.keepSharedCopy(itemId); if (copy) out.goalId = copy.goalId; dropItem(itemId, { unlink: false }); events.applied.add('goals'); } else dropItem(itemId);
        db.save();
        return out;
    };
    /** The owner removes a partner. */
    const removeMember = async ({ itemId, userId } = {}) => {
        const uid = user().userId;
        needItem(itemId); needId(userId); needOnline();
        await cloud.sharedRemoveMember(itemId, userId);
        alive(uid);
        try { await pullShared(uid, { item: itemId }); } catch { /* next cycle */ }
        db.save();
        return {};
    };
    /** The owner stops sharing: everyone keeps their own habit; goal members are asked (keep a copy or remove). The owner keeps the goal as a personal one
     * with new ids unless keepCopy is false. -> { itemId, goalId? } */
    const endShare = async ({ itemId, keepCopy } = {}) => {
        const uid = user().userId;
        const it = needItem(itemId); needOnline();
        if (it.kind === 'goal') await pushQuietly(uid);
        await cloud.sharedEnd(itemId);
        alive(uid);
        const out = { itemId };
        if (it.kind === 'goal' && keepCopy !== false) { const copy = db.keepSharedCopy(itemId); if (copy) out.goalId = copy.goalId; dropItem(itemId, { unlink: false }); events.applied.add('goals'); } else dropItem(itemId);
        db.save();
        return out;
    };

    /** SOC-10: Share a personal goal. Online and Grove ready. The cloud item is made first (a failure leaves this PC untouched), then one local transaction
     * gives the goal, milestones, steps and logbook new ids, deletes the personal rows, retargets habits.goal_id and note_links. -> { goalId: newId, oldId } */
    const shareGoal = async ({ goalId } = {}) => {
        const uid = user().userId;
        needId(goalId); needMe(); needOnline();
        const goal = db.getSharedRow('goals', goalId);
        if (!goal) throw new SocialError('not_found', 'That goal is not here any more.');
        if (goal.shared_id) return { goalId, oldId: goalId, existing: true };
        const itemId = crypto.randomUUID();
        const data = A.goalData(goal);
        await cloud.sharedCreate(itemId, 'goal', String(goal.title || 'Goal').slice(0, 200) || 'Goal', data);
        alive(uid);
        const mine = me();
        const before = sharedItems();
        db.socialCacheSet('shared_items', { ...before, [itemId]: { id: itemId, kind: 'goal', title: goal.title, data, ownerId: uid } }, { save: false });
        db.socialCacheSet(`members:${itemId}`, { [uid]: { userId: uid, role: 'owner', status: 'active', joinedAt: iso(), name: mine?.displayName || 'You', avatar: mine?.avatar || null } }, { save: false });
        try { db.shareGoalLocal(goalId, { goalId: itemId }); } catch (e) {
            db.socialCacheSet('shared_items', before, { save: false }); db.socialCacheDelete(`members:${itemId}`, { save: false });
            try { await cloud.sharedEnd(itemId); } catch { /* the empty item is harmless */ }
            throw e;
        }
        events.applied.add('goals');
        db.save();
        return { goalId: itemId, oldId: goalId };
    };

    /** SOC-10: the owner stopped sharing (item.ended): keep = a personal copy with new ids -> { goalId }; otherwise the goal leaves this PC. Local only. */
    const endedChoice = ({ itemId, keep } = {}) => {
        user();
        const it = needItem(itemId);
        if (it.kind !== 'goal' || !it.ended) throw new SocialError('not_allowed', 'That goal is still being shared.');
        const out = { itemId };
        if (keep === true) { const copy = db.keepSharedCopy(itemId); if (copy) out.goalId = copy.goalId; dropItem(itemId, { unlink: false }); } else dropItem(itemId);
        events.applied.add('goals');
        db.save();
        return out;
    };

    /** SOC-10: the shared goals on this PC, from the cache (works offline): [{ id, title, ownerId, amOwner, ended: { at, by, byName } | null, members: n, room, cap }] */
    const sharedGoals = () => {
        const uid = user().userId;
        const items = Object.values(sharedItems()).filter((i) => i.kind === 'goal').map((i) => {
            const ms = Object.values(membersOf(i.id));
            const active = ms.filter((m) => m.status === 'active').length;
            return { id: i.id, title: i.title, ownerId: i.ownerId, amOwner: i.ownerId === uid, ended: i.ended ? { ...i.ended, byName: membersOf(i.id)[i.ended.by]?.name || 'Someone' } : null, members: active, room: Math.max(0, countRoom(i.id)), cap: R.GOAL_CAP };
        });
        return { items, pendingShared: pendingShared(), cachedAt: lastRefreshedAt(), stale: !isOnline() };
    };
    /** Unsent changes to shared goals (distinct rows), for "N shared changes are not sent yet". */
    const pendingShared = () => db.sharedPending().size;
    /** SOC-10: best effort before a sign-out drops the queue: send what is waiting. Never throws; only when online and signed in. */
    const flushShared = async () => {
        try { const u = getUser(); if (!u || !isOnline() || !db.sharedPending().size) return false; return await pushGoals(u.userId); } catch { return false; }
    };
    /** Sign-out: shared goals do not stay on this PC (they come back at the next sign-in); the cloud is untouched. -> number of goals removed */
    const dropAllShared = () => { const ids = db.sharedItemIds(); for (const id of ids) db.dropShared(id); if (ids.length) events.applied.add('goals'); return ids.length; };

    /** The people in one buddy habit, from the cache (works offline). */
    const members = ({ itemId } = {}) => {
        const uid = user().userId;
        const it = needItem(itemId);
        const list = Object.values(membersOf(itemId)).map((m) => ({ ...m, isMe: m.userId === uid }))
            .sort((a, b) => (a.isMe ? -1 : b.isMe ? 1 : String(a.joinedAt || 'z').localeCompare(String(b.joinedAt || 'z'))));
        return { item: { id: it.id, kind: it.kind, title: it.title, data: it.data, ownerId: it.ownerId, amOwner: it.ownerId === uid, ended: it.ended || null }, members: list, room: Math.max(0, countRoom(itemId)), cap: R.capOf(it.kind), cachedAt: lastRefreshedAt(), stale: !isOnline() };
    };

    /** Partners' check-ins (never mine: the screen has my own log) and "together days" (never goes down). From the cache. */
    const checkins = ({ itemId } = {}) => {
        const uid = user().userId;
        needItem(itemId);
        const all = checkinsOf(itemId);
        const others = Object.entries(all).filter(([u]) => u !== uid).map(([u, days]) => ({ u, days }));
        const habit = db.linkedHabits().find((h) => h.shared_habit_id === itemId);
        const mine = habit ? R.diffCheckins(db.habitLogsSince(habit.id, '0000-00-00'), {}, R.localDay(now()), 36500).next : {};
        const prev = Number(cacheVal(`together:${itemId}`, 0)) || 0;
        const together = R.togetherDays(mine, others.map((o) => o.days), prev);
        if (together !== prev) db.socialCacheSet(`together:${itemId}`, together);
        return { days: Object.fromEntries(others.map((o) => [o.u, o.days])), together, cachedAt: lastRefreshedAt(), stale: !isOnline() };
    };

    const clearAll = () => db.clearSocial();

    /** SOC-11: is this the account Grove last served on this PC? (null = none yet). A different one must lose the old one's cache, queue and shared goals first. */
    const otherAccount = (uid) => { const prev = db.getSyncState('social_user_id'); return Boolean(prev) && prev !== uid; };
    const dropOther = (uid) => { if (!otherAccount(uid)) return false; dropAllShared(); db.clearSocial(); return true; };

    /** SOC-11 "Pause Grove instead": findable off and the published snapshot emptied, best effort (the person may be offline; polling is stopped by the caller). */
    const pause = async () => {
        const uid = user().userId;
        const out = { findable: false, snapshot: false };
        if (!isOnline()) return out;
        if (me()) { try { await saveMe({ findable: false }); out.findable = true; } catch (e) { if (mapSocialError(e).code === 'not_signed_in') throw e; } }
        try { await cloud.publishSnapshot({}); alive(uid); db.socialCacheSet('snapshot_published', { data: {}, at: iso() }, { save: false }); db.socialCacheDelete('snapshot_pending', { save: false }); db.save(); out.snapshot = true; } catch (e) { if (mapSocialError(e).code === 'not_signed_in') throw e; }
        return out;
    };

    /** SOC-11 "Delete my Grove data": the cloud forgets me (card, code, follows, leaves, blocks, snapshot; items I own are handed over or ended, my shared
     * goals are left), then everything Grove kept on this PC goes too: cache, queue, shared goals (no copy is kept), habit links. Habits and personal goals stay.
     * Needs the network. After it: no card, empty lists, the start state. */
    const forgetMe = async () => {
        const uid = user().userId;
        needOnline();
        await pushQuietly(uid);
        await cloud.forgetMe();
        alive(uid);
        for (const h of db.linkedHabits()) db.unlinkHabitsOfItem(h.shared_habit_id, { save: false });
        dropAllShared();
        db.clearSocial();
        db.setSyncState('social_user_id', uid);
        events.applied.add('goals');
        db.save();
        return {};
    };

    return { grove, person: personCard, findByCode, growWith, stopGrowingWith, respond, removeFollower, block, unblock, cycle, adopt, me, counts, inboxItems, lastRefreshedAt, queueCount: () => db.socialQueueCount(), startGrove, saveMe, rotateCode, sendLeaf, markSeen, publishSnapshot, clearAll, otherAccount, dropOther, pause, forgetMe,
        shareHabit, invite, respondInvite, leave, removeMember, endShare, members, checkins, shareGoal, endedChoice, sharedGoals, pendingShared, flushShared, dropAllShared, takeEvents, publishDue: () => publishDue(user().userId) };
};

module.exports = { createEngine };
