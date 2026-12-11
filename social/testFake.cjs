/* TEST ONLY (SHUUCHUU_TEST=1 + SHUUCHUU_FAKE_SOCIAL=1; also used by scripts/check-social-engine.mjs).
 * An in-memory multi-user world that implements the social/cloud.cjs contract with the same rules as the SQL
 * (visibility, blocks, approval, rate limits). The REAL engine runs against it (unlike sync's scripted status).
 *
 * People: aiko (open: follows are accepted at once), ben (approves followers), chen (to be blocked), dee (not findable).
 * Me = whoever the fake auth user is (getUserId()); my profile only exists after ensureMe, so a fresh user is "needsProfile".
 *
 * Control (electronAPI.invoke('test-fake-social', cmd)):
 *   { reset: true }                        forget everything, back to the seeded people
 *   { offline: bool }                      every cloud call rejects with 'offline' while true
 *   { actAs: 'ben', do: 'follow'|'accept'|'leaf'|'unfollow'|'find', args }   another person acts on me (follow me, accept my request, send me a leaf, look me up by my code -> { found })
 *   { leaves: true }                       -> { leaves: [...] }  every leaf in the world; { snapshotOf: 'me'|'aiko' } -> { snapshot }; { setSnapshot: { who, data } } seeds a friend's snapshot
 *   { calls: true }                        -> { calls: [{ name, args }] }   (clearCalls: true empties it)
 *   { codeOf: 'aiko' }                     -> { code }
 *   { me: true }                           -> my fake profile row
 *   SOC-8 (habit buddies): { actAs: 'ben', do: 'invite', args: { title, tiny, itemId? } }  the actor makes a habit buddy item and invites me -> { itemId } (needs a mutual friendship)
 *                          { actAs, do: 'acceptInvite', args: { itemId } }  the actor says yes to MY invite
 *                          { actAs, do: 'checkin', args: { itemId, day, kind: 'done'|'more'|'rest'|null } }  null clears the day
 *                          { actAs, do: 'leave'|'endShare', args: { itemId } }
 *                          { shared: true } -> { items, members, checkins } (what the world holds; to check what I published)
 *   SOC-10 (shared goals; the cloud holds goal_phases, goal_steps, goal_activity, cap 8, last write wins, soft deletes, owner hand-off on leave):
 *                          { actAs: 'ben', do: 'goalInvite', args: { itemId?, title, steps?: [{ id, title, phaseId? }], phases?: [{ id, title }] } }  the actor makes a shared goal and invites me -> { itemId }
 *                          { actAs, do: 'tickStep', args: { itemId, stepId, done? } }  done_by = the actor      { actAs, do: 'editStep', args: { itemId, stepId, title?, assignee? } }  (assignee: 'me' | a person key | '' )
 *                          { actAs, do: 'addStep', args: { itemId, id, title, phaseId? } }   { actAs, do: 'deleteStep', args: { itemId, stepId } }   { actAs, do: 'note', args: { itemId, text } }  (a logbook line)
 *                          { actAs, do: 'editGoal', args: { itemId, title?, data? } }   { actAs, do: 'removeMember', args: { itemId, who: 'me' | key } }  the actor (owner) removes me or someone
 *                          { actAs, do: 'inviteMe' ... } is `goalInvite`; { shared: true } also lists goal_phases, goal_steps, goal_activity
 * It answers { ok: true, ... }. */
const { SocialError, normalizeCode, isValidCode, LEAF_WORDS, LEAF_KINDS } = require('./rules.cjs');

const SEED = [
    { key: 'aiko', name: 'Aiko', avatar: 'mascot:fox', about: 'Slow and steady.', approve: false, findable: true, code: 'AKAK2345' },
    { key: 'ben', name: 'Ben', avatar: 'mascot:owl', about: null, approve: true, findable: true, code: 'BEN3XP4R' },
    { key: 'chen', name: 'Chen', avatar: 'initials:CH', about: null, approve: true, findable: true, code: 'CHEN6V7W' },
    { key: 'dee', name: 'Dee', avatar: null, about: null, approve: true, findable: false, code: 'DEE8Y9ZA' },
];
const idOf = (key) => `fake-${key}`;

const createFakeWorld = ({ getUserId = () => 'fake-user-existing' } = {}) => {
    let people, follows, blocks, leaves, snapshots, rate, calls, offline, leafSeq, items, members, checkins, lastStamp, gPhases, gSteps, gActs;
    const reset = () => {
        people = new Map(SEED.map((s) => [idOf(s.key), { id: idOf(s.key), display_name: s.name, avatar: s.avatar, about: s.about, approve_followers: s.approve, findable: s.findable, leaves_from: 'grove', created_at: new Date().toISOString(), code: s.code }]));
        follows = []; blocks = []; leaves = []; snapshots = new Map(); rate = []; calls = []; leafSeq = 0;
        items = new Map(); members = []; checkins = []; lastStamp = 0; gPhases = []; gSteps = []; gActs = [];
    };
    reset(); offline = false;

    const iso = () => new Date().toISOString();
    const card = (id) => { const p = people.get(id); return p ? { userId: id, name: p.display_name, avatar: p.avatar, about: p.about } : null; };
    const blocked = (a, b) => blocks.some((x) => (x.blocker === a && x.blocked === b) || (x.blocker === b && x.blocked === a));
    const follow = (a, b) => follows.find((f) => f.follower === a && f.followee === b);
    const accepted = (a, b) => follow(a, b)?.status === 'accepted';
    const rateOk = (me, action, max, windowMs) => {
        const t = Date.now();
        rate = rate.filter((r) => t - r.at < 2 * 86400000);
        if (rate.filter((r) => r.me === me && r.action === action && t - r.at < windowMs).length >= max) return false;
        rate.push({ me, action, at: t });
        return true;
    };
    const enter = (name, args) => {
        calls.push({ name, args });
        if (offline) throw new SocialError('offline');
        const me = getUserId();
        if (!me) throw new SocialError('not_signed_in');
        return me;
    };
    const stamp = () => { lastStamp = Math.max(Date.now(), lastStamp + 1); return new Date(lastStamp).toISOString(); }; // strictly increasing: cursors and last-write-wins stay honest
    const member = (item, user) => members.find((m) => m.item_id === item && m.user_id === user);
    const isMember = (item, user) => member(item, user)?.status === 'active';
    const mutual = (a, b) => accepted(a, b) && accepted(b, a);
    /** An owner who leaves hands the item to the longest-standing active member; the last one out ends it (shared_leave). */
    const leaveItem = (item, user, role) => {
        if (role !== 'owner') return;
        const nxt = members.filter((m) => m.item_id === item && m.status === 'active').sort((a, b) => String(a.joined_at).localeCompare(String(b.joined_at)))[0];
        const it = items.get(item);
        if (!nxt) { Object.assign(it, { deleted_at: iso(), updated_at: iso(), synced_at: stamp() }); return; }
        nxt.role = 'owner'; nxt.synced_at = stamp(); member(item, user).role = 'member';
        Object.assign(it, { owner_id: nxt.user_id, updated_at: iso(), synced_at: stamp() });
    };
    const needProfile = (me) => { if (!people.has(me)) throw new SocialError('needs_profile'); };
    const newCode = () => { for (;;) { const c = Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Math.floor(Math.random() * 32)]).join(''); if (![...people.values()].some((p) => p.code === c)) return c; } };
    const canSeeCard = (me, id) => id === me || (!blocked(me, id) && (Boolean(follow(me, id)) || Boolean(follow(id, me))));

    const cloud = {
        async getMe() { const me = enter('getMe', {}); const p = people.get(me); return p ? { profile: { ...p, code: undefined }, code: p.code } : null; },
        async ensureMe(name, avatar) {
            const me = enter('ensureMe', { name, avatar });
            if (!people.has(me)) {
                people.set(me, { id: me, display_name: String(name || '').trim().slice(0, 40) || 'Friend', avatar: avatar || null, about: null, approve_followers: true, findable: true, leaves_from: 'grove', created_at: iso(), code: newCode() });
            }
            return { code: people.get(me).code };
        },
        async saveMe(patch) { const me = enter('saveMe', patch); needProfile(me); Object.assign(people.get(me), patch); return { ...people.get(me), code: undefined }; },
        async rotateCode() {
            const me = enter('rotateCode', {}); needProfile(me);
            if (!rateOk(me, 'rotate', 5, 86400000)) throw new SocialError('rate_limited');
            people.get(me).code = newCode();
            return { code: people.get(me).code };
        },
        async findByCode(code) {
            const me = enter('findByCode', { code });
            const c = normalizeCode(code);
            if (!c) return null;
            if (!rateOk(me, 'find', 20, 3600000)) throw new SocialError('rate_limited');
            const t = [...people.values()].find((p) => p.code === c && p.findable);
            if (!t || t.id === me || blocked(me, t.id)) return null;
            const { about, ...c2 } = card(t.id);
            return { ...c2, relation: follow(me, t.id)?.status || 'none' };
        },
        async requestFollow(userId) {
            const me = enter('requestFollow', { userId }); needProfile(me);
            if (!userId || userId === me) throw new SocialError('not_allowed');
            const t = people.get(userId);
            if (!t) throw new SocialError('not_found');
            if (blocked(me, userId)) return 'pending'; // never reveal a block
            if (!rateOk(me, 'follow', 50, 86400000)) throw new SocialError('rate_limited');
            if (!follow(me, userId)) follows.push({ follower: me, followee: userId, status: t.approve_followers ? 'pending' : 'accepted', created_at: iso(), accepted_at: t.approve_followers ? null : iso() });
            return follow(me, userId).status;
        },
        async respondFollow(userId, accept) {
            const me = enter('respondFollow', { userId, accept });
            const f = follows.find((x) => x.follower === userId && x.followee === me && x.status === 'pending');
            if (!f) return false;
            if (accept) { f.status = 'accepted'; f.accepted_at = iso(); } else follows = follows.filter((x) => x !== f);
            return true;
        },
        async stopFollowing(userId) { const me = enter('stopFollowing', { userId }); follows = follows.filter((f) => !(f.follower === me && f.followee === userId)); },
        async removeFollower(userId) { const me = enter('removeFollower', { userId }); follows = follows.filter((f) => !(f.followee === me && f.follower === userId)); },
        async block(userId) {
            const me = enter('block', { userId });
            if (!userId || userId === me) return false;
            if (!blocks.some((b) => b.blocker === me && b.blocked === userId)) blocks.push({ blocker: me, blocked: userId });
            follows = follows.filter((f) => !((f.follower === me && f.followee === userId) || (f.follower === userId && f.followee === me)));
            leaves = leaves.filter((l) => !((l.from === me && l.to === userId) || (l.from === userId && l.to === me)));
            return true;
        },
        async unblock(userId) { const me = enter('unblock', { userId }); blocks = blocks.filter((b) => !(b.blocker === me && b.blocked === userId)); },
        async sendLeaf(to, kind, targetId, word) {
            const me = enter('sendLeaf', { to, kind, targetId, word });
            if (!to || to === me || blocked(me, to)) return false;
            if (!LEAF_KINDS.includes(kind) || !LEAF_WORDS.includes(word) || String(targetId || '').length > 80) throw new SocialError('not_allowed');
            if (!(accepted(me, to) || accepted(to, me))) throw new SocialError('not_allowed');
            if (people.get(to)?.leaves_from !== 'grove') return false;
            if (!rateOk(me, 'leaf', 40, 86400000)) throw new SocialError('rate_limited');
            if (leaves.some((l) => l.from === me && l.to === to && l.kind === kind && l.target_id === targetId)) return false;
            leaves.push({ id: `leaf-${++leafSeq}`, from: me, to, kind, target_id: targetId, word, created_at: iso(), seen_at: null });
            return true;
        },
        async grove() {
            const me = enter('grove', {});
            const ok = (id) => !blocked(me, id);
            return {
                following: follows.filter((f) => f.follower === me && ok(f.followee)).map((f) => ({ ...card(f.followee), status: f.status, snapshot: f.status === 'accepted' ? snapshots.get(f.followee) || null : null })),
                followers: follows.filter((f) => f.followee === me && f.status === 'accepted' && ok(f.follower)).map((f) => ({ ...card(f.follower), since: f.accepted_at })),
                requests: follows.filter((f) => f.followee === me && f.status === 'pending' && ok(f.follower)).map((f) => ({ ...card(f.follower), at: f.created_at })),
                blocked: blocks.filter((b) => b.blocker === me).map((b) => card(b.blocked)),
            };
        },
        async person(userId) {
            const me = enter('person', { userId });
            if (!canSeeCard(me, userId) || !card(userId)) return null;
            return { ...card(userId), iFollow: follow(me, userId)?.status || null, followsMe: accepted(userId, me), snapshot: accepted(me, userId) || userId === me ? snapshots.get(userId) || null : null, shared: [...items.values()].filter((i) => !i.deleted_at && isMember(i.id, me) && isMember(i.id, userId)).map((i) => ({ id: i.id, kind: i.kind, title: i.title })) };
        },
        async inbox(since) {
            const me = enter('inbox', { since });
            const t0 = since ? Date.parse(since) : Date.now() - 30 * 86400000;
            return {
                requests: follows.filter((f) => f.followee === me && f.status === 'pending' && !blocked(me, f.follower)).map((f) => ({ ...card(f.follower), at: f.created_at })),
                accepted: follows.filter((f) => f.follower === me && f.status === 'accepted' && Date.parse(f.accepted_at) > t0).map((f) => ({ ...card(f.followee), at: f.accepted_at })),
                invites: members.filter((m) => m.user_id === me && m.status === 'invited' && !items.get(m.item_id)?.deleted_at).map((m) => { const it = items.get(m.item_id); return { itemId: it.id, kind: it.kind, title: it.title, data: it.data, from: card(m.invited_by), at: m.updated_at }; }),
                joined: members.filter((m) => m.user_id !== me && m.status === 'active' && Date.parse(m.joined_at) > t0 && member(m.item_id, me)?.role === 'owner' && member(m.item_id, me)?.status === 'active').map((m) => ({ ...card(m.user_id), itemId: m.item_id, at: m.joined_at })),
                leaves: leaves.filter((l) => l.to === me && !l.seen_at && !blocked(me, l.from)).map((l) => ({ id: l.id, from: card(l.from), kind: l.kind, targetId: l.target_id, word: l.word, at: l.created_at })),
            };
        },
        async markSeen(ids) { const me = enter('markSeen', { ids }); for (const l of leaves) if (l.to === me && ids.includes(l.id)) l.seen_at = iso(); },
        async publishSnapshot(data) { const me = enter('publishSnapshot', { data }); needProfile(me); snapshots.set(me, data); },
        /* ---- SOC-8: habit buddies (same rules as the shared_* SQL functions) ---- */
        async sharedCreate(id, kind, title, data) {
            const me = enter('sharedCreate', { id, kind, title, data }); needProfile(me);
            if (!id || String(id).length < 8 || String(id).length > 64 || !['goal', 'habit'].includes(kind) || !String(title || '').length) throw new SocialError('not_allowed');
            if ([...items.values()].filter((i) => i.owner_id === me && !i.deleted_at && i.id !== id).length >= 30) throw new SocialError('limit');
            if (!items.has(id)) items.set(id, { id, kind, owner_id: me, title, data: data || {}, created_at: iso(), updated_at: iso(), deleted_at: null, synced_at: stamp() });
            if (items.get(id).owner_id !== me) throw new SocialError('not_allowed');
            if (!member(id, me)) members.push({ item_id: id, user_id: me, role: 'owner', status: 'active', invited_by: null, joined_at: iso(), updated_at: iso(), synced_at: stamp() });
            return true;
        },
        async sharedInvite(item, userId) {
            const me = enter('sharedInvite', { item, userId });
            const mine = member(item, me);
            if (!mine || mine.role !== 'owner' || mine.status !== 'active') throw new SocialError('not_allowed');
            if (userId === me || blocked(me, userId) || !mutual(me, userId)) throw new SocialError('not_allowed');
            const it = items.get(item);
            const cap = it && !it.deleted_at ? (it.kind === 'goal' ? 8 : 4) : 0;
            if (members.filter((m) => m.item_id === item && ['active', 'invited'].includes(m.status)).length >= cap) throw new SocialError('limit');
            const ex = member(item, userId);
            if (!ex) members.push({ item_id: item, user_id: userId, role: 'member', status: 'invited', invited_by: me, joined_at: null, updated_at: iso(), synced_at: stamp() });
            else if (['declined', 'left', 'removed'].includes(ex.status)) Object.assign(ex, { status: 'invited', invited_by: me, updated_at: iso(), synced_at: stamp() });
            return member(item, userId).status;
        },
        async sharedRespond(item, accept) {
            const me = enter('sharedRespond', { item, accept });
            const m = member(item, me);
            if (!m || m.status !== 'invited') return false;
            Object.assign(m, { status: accept ? 'active' : 'declined', joined_at: accept ? iso() : m.joined_at, updated_at: iso(), synced_at: stamp() });
            return true;
        },
        async sharedLeave(item) {
            const me = enter('sharedLeave', { item });
            const m = member(item, me);
            if (!m || m.status !== 'active') return false;
            Object.assign(m, { status: 'left', updated_at: iso(), synced_at: stamp() });
            leaveItem(item, me, m.role);
            return true;
        },
        async sharedRemoveMember(item, userId) {
            const me = enter('sharedRemoveMember', { item, userId });
            const mine = member(item, me);
            if (userId === me || !mine || mine.role !== 'owner' || mine.status !== 'active') throw new SocialError('not_allowed');
            const m = member(item, userId);
            if (!m || !['active', 'invited'].includes(m.status)) return false;
            Object.assign(m, { status: 'removed', updated_at: iso(), synced_at: stamp() });
            return true;
        },
        async sharedEnd(item) {
            const me = enter('sharedEnd', { item });
            const it = items.get(item);
            if (!it || it.owner_id !== me || it.deleted_at) return false;
            Object.assign(it, { deleted_at: iso(), updated_at: iso(), synced_at: stamp() });
            return true;
        },
        async sharedPull(since, lim, item) {
            const me = enter('sharedPull', { since, lim, item });
            const full = item != null;
            if (full && !isMember(item, me)) return {};
            const cur = (k) => (full && k !== 'members' ? '' : (since && since[k]) || '');
            const after = (row, k) => String(row.synced_at) > cur(k);
            const limit = Math.min(Math.max(lim || 500, 1), 1000);
            const pick = (arr) => arr.sort((a, b) => String(a.synced_at).localeCompare(String(b.synced_at))).slice(0, limit).map((r) => ({ ...r }));
            return {
                items: pick([...items.values()].filter((i) => (!full || i.id === item) && after(i, 'items') && ['active', 'invited'].includes(member(i.id, me)?.status))),
                members: pick(members.filter((m) => (!full || m.item_id === item) && (full || after(m, 'members')) && (m.user_id === me || isMember(m.item_id, me))).map((m) => ({ ...m, card: card(m.user_id) }))),
                habit_checkins: pick(checkins.filter((c) => (!full || c.item_id === item) && after(c, 'habit_checkins') && isMember(c.item_id, me))),
                goal_phases: pick(gPhases.filter((r) => (!full || r.item_id === item) && after(r, 'goal_phases') && isMember(r.item_id, me))),
                goal_steps: pick(gSteps.filter((r) => (!full || r.item_id === item) && after(r, 'goal_steps') && isMember(r.item_id, me))),
                goal_activity: pick(gActs.filter((r) => (!full || r.item_id === item) && after(r, 'goal_activity') && isMember(r.item_id, me))),
            };
        },
        async sharedPush(tbl, rows) {
            const me = enter('sharedPush', { tbl, rows });
            if (!['habit_checkins', 'items', 'goal_phases', 'goal_steps', 'goal_activity'].includes(tbl)) throw new SocialError('not_allowed');
            if (!Array.isArray(rows) || rows.length > 200) throw new SocialError('not_allowed');
            let n = 0;
            const newer = (ex, r) => Date.parse(ex.updated_at) < Date.parse(r.updated_at);
            const status = (item, user) => member(item, user)?.status;
            for (const r of rows) {
                if (!isMember(r.item_id, me)) continue;
                if (tbl === 'habit_checkins') {
                    if (!['done', 'more', 'rest'].includes(r.kind)) continue;
                    const ex = checkins.find((c) => c.item_id === r.item_id && c.user_id === me && c.day === r.day);
                    if (ex) {
                        if (!newer(ex, r)) continue;
                        Object.assign(ex, { kind: r.kind, updated_at: r.updated_at, deleted_at: r.deleted_at || null, synced_at: stamp() });
                    } else checkins.push({ item_id: r.item_id, user_id: me, day: r.day, kind: r.kind, updated_at: r.updated_at, deleted_at: r.deleted_at || null, synced_at: stamp() });
                    n++;
                } else if (tbl === 'items') {
                    const it = items.get(r.item_id);
                    if (!it || it.deleted_at || !newer(it, r)) continue;
                    Object.assign(it, { title: r.title, data: r.data || it.data, updated_at: r.updated_at, synced_at: stamp() });
                    n++;
                } else if (tbl === 'goal_activity') {
                    if (gActs.some((a) => a.id === r.id)) continue; // append-only; the actor is always the caller
                    gActs.push({ id: r.id, item_id: r.item_id, actor_id: me, type: String(r.type || '').slice(0, 40), payload: r.payload || {}, created_at: r.created_at, synced_at: stamp() });
                    n++;
                } else {
                    const list = tbl === 'goal_phases' ? gPhases : gSteps;
                    const ex = list.find((x) => x.id === r.id);
                    if (ex && (ex.item_id !== r.item_id || !newer(ex, r))) continue;
                    const row = { ...r, updated_by: me, deleted_at: null, synced_at: stamp() };
                    if (tbl === 'goal_steps') {
                        let who = r.done_by || null; if (who && status(r.item_id, who) !== 'active') who = null;
                        let asg = r.assignee_id || null; if (asg && status(r.item_id, asg) !== 'active') asg = null;
                        row.done_by = Number(r.done) === 1 ? (who || me) : null; row.assignee_id = asg;
                    }
                    if (ex) Object.assign(ex, row); else list.push(row);
                    n++;
                }
            }
            return n;
        },
        async sharedDelete(tbl, ids, at) {
            const me = enter('sharedDelete', { tbl, ids, at });
            if (!['goal_phases', 'goal_steps'].includes(tbl)) throw new SocialError('not_allowed');
            let n = 0;
            for (const r of (tbl === 'goal_phases' ? gPhases : gSteps)) {
                if (!ids.includes(r.id) || !isMember(r.item_id, me) || !(Date.parse(r.updated_at) < Date.parse(at))) continue;
                Object.assign(r, { deleted_at: at, updated_at: at, updated_by: me, synced_at: stamp() });
                n++;
            }
            return n;
        },
        async forgetMe() {
            const me = enter('forgetMe', {});
            // Like social_forget_me: active items are left (the owner role is handed over, the last one out ends the item), then my rows go.
            for (const m of members.filter((x) => x.user_id === me && x.status === 'active')) { Object.assign(m, { status: 'left', updated_at: iso(), synced_at: stamp() }); leaveItem(m.item_id, me, m.role); }
            members = members.filter((m) => m.user_id !== me || m.status === 'left');
            checkins = checkins.filter((c) => c.user_id !== me);
            follows = follows.filter((f) => f.follower !== me && f.followee !== me);
            blocks = blocks.filter((b) => b.blocker !== me);
            leaves = leaves.filter((l) => l.from !== me && l.to !== me);
            snapshots.delete(me); people.delete(me);
            return true;
        },
    };

    const control = (cmd = {}) => {
        if (cmd.reset) { reset(); offline = false; }
        if (typeof cmd.offline === 'boolean') offline = cmd.offline;
        if (cmd.clearCalls) calls = [];
        if (cmd.codeOf) return { ok: true, code: SEED.find((s) => s.key === cmd.codeOf)?.code || people.get(cmd.codeOf)?.code || null };
        if (cmd.me) return { ok: true, me: people.get(getUserId()) || null };
        if (cmd.calls) return { ok: true, calls: calls.slice() };
        if (cmd.leaves) return { ok: true, leaves: leaves.map((l) => ({ id: l.id, from: l.from, to: l.to, kind: l.kind, targetId: l.target_id, word: l.word, seen: Boolean(l.seen_at) })) };
        if (cmd.snapshotOf) return { ok: true, snapshot: snapshots.get(cmd.snapshotOf === 'me' ? getUserId() : idOf(cmd.snapshotOf)) || null };
        if (cmd.shared) return { ok: true, items: [...items.values()].map((i) => ({ ...i })), members: members.map((m) => ({ ...m })), checkins: checkins.map((c) => ({ ...c })), goal_phases: gPhases.map((r) => ({ ...r })), goal_steps: gSteps.map((r) => ({ ...r })), goal_activity: gActs.map((r) => ({ ...r })) };
        if (cmd.setSnapshot) { snapshots.set(idOf(cmd.setSnapshot.who), cmd.setSnapshot.data); return { ok: true }; } // seed a friend's snapshot
        if (cmd.actAs) {
            const actor = idOf(cmd.actAs), me = getUserId(), a = cmd.args || {};
            if (!people.has(actor) || !me) return { ok: false, error: 'unknown actor or no user' };
            switch (cmd.do) {
                case 'follow': { // the actor asks to grow with me (needs my card)
                    if (!people.has(me)) return { ok: false, error: 'needs_profile' };
                    if (!follow(actor, me)) follows.push({ follower: actor, followee: me, status: people.get(me).approve_followers ? 'pending' : 'accepted', created_at: iso(), accepted_at: people.get(me).approve_followers ? null : iso() });
                    break;
                }
                case 'accept': { const f = follow(me, actor); if (f && f.status === 'pending') { f.status = 'accepted'; f.accepted_at = iso(); } break; } // the actor accepts my request
                case 'find': { // the actor looks me up by my code (same rules as findByCode: findable, not blocked); answers { found }
                    const mine = people.get(me);
                    return { ok: true, found: Boolean(mine && mine.findable && !blocked(actor, me)) };
                }
                case 'unfollow': follows = follows.filter((f) => !(f.follower === actor && f.followee === me)); break;
                case 'leaf': {
                    if (!(accepted(me, actor) || accepted(actor, me))) return { ok: false, error: 'not_allowed' };
                    if (people.get(me)?.leaves_from !== 'grove') return { ok: true, delivered: false }; // "Leaves from my grove: off" drops it quietly
                    leaves.push({ id: `leaf-${++leafSeq}`, from: actor, to: me, kind: a.kind || 'profile', target_id: a.targetId || 'me', word: a.word || 'nice', created_at: iso(), seen_at: null });
                    break;
                }
                case 'invite': { // the actor makes a habit buddy item and invites me (they must be mutual friends with me)
                    if (!people.has(me)) return { ok: false, error: 'needs_profile' };
                    if (!mutual(me, actor)) return { ok: false, error: 'not_allowed' };
                    const itemId = a.itemId || `fake-habit-${actor}-${items.size + 1}`.padEnd(12, 'x');
                    items.set(itemId, { id: itemId, kind: 'habit', owner_id: actor, title: a.title || 'Read', data: { tiny: a.tiny || 'Read 1 page', emoji: '📚', color: 'teal', scheduleType: 'daily' }, created_at: iso(), updated_at: iso(), deleted_at: null, synced_at: stamp() });
                    members.push({ item_id: itemId, user_id: actor, role: 'owner', status: 'active', invited_by: null, joined_at: iso(), updated_at: iso(), synced_at: stamp() });
                    members.push({ item_id: itemId, user_id: me, role: 'member', status: 'invited', invited_by: actor, joined_at: null, updated_at: iso(), synced_at: stamp() });
                    return { ok: true, itemId };
                }
                case 'goalInvite': { // the actor makes a shared goal (with milestones and steps) and invites me
                    if (!people.has(me)) return { ok: false, error: 'needs_profile' };
                    if (!mutual(me, actor)) return { ok: false, error: 'not_allowed' };
                    const itemId = a.itemId || `fake-goal-${actor}-${items.size + 1}`.padEnd(12, 'x');
                    const at = iso();
                    items.set(itemId, { id: itemId, kind: 'goal', owner_id: actor, title: a.title || 'Read 12 books', data: { description: 'A year of reading', why: 'Slow evenings', emoji: '📚', color: 'teal', status: 'active', ...(a.data || {}) }, created_at: at, updated_at: at, deleted_at: null, synced_at: stamp() });
                    members.push({ item_id: itemId, user_id: actor, role: 'owner', status: 'active', invited_by: null, joined_at: at, updated_at: at, synced_at: stamp() });
                    members.push({ item_id: itemId, user_id: me, role: 'member', status: 'invited', invited_by: actor, joined_at: null, updated_at: at, synced_at: stamp() });
                    (a.phases || []).forEach((p, i) => gPhases.push({ id: p.id, item_id: itemId, title: p.title, description: '', start_date: null, deadline: null, status: 'pending', order_index: i, is_completed: 0, completion_comment: null, created_at: at, updated_at: stamp(), updated_by: actor, deleted_at: null, synced_at: stamp() }));
                    (a.steps || []).forEach((st, i) => gSteps.push({ id: st.id, item_id: itemId, phase_id: st.phaseId || null, title: st.title, done: 0, done_at: null, done_by: null, estimate_minutes: 15, due_at: null, assignee_id: null, order_index: i, created_at: at, updated_at: stamp(), updated_by: actor, deleted_at: null, synced_at: stamp() }));
                    return { ok: true, itemId };
                }
                case 'tickStep': case 'editStep': case 'addStep': case 'deleteStep': case 'note': case 'editGoal': case 'removeMember': {
                    const it = items.get(a.itemId);
                    if (!it || !isMember(a.itemId, actor)) return { ok: false, error: 'not_a_member' };
                    const at = stamp();
                    const who = (k) => (k === 'me' ? me : k ? idOf(k) : null);
                    const st = a.stepId ? gSteps.find((x) => x.id === a.stepId && x.item_id === a.itemId) : null;
                    if (cmd.do === 'tickStep') {
                        if (!st) return { ok: false, error: 'no such step' };
                        const done = a.done === false ? 0 : 1;
                        Object.assign(st, { done, done_at: done ? at : null, done_by: done ? actor : null, updated_at: at, updated_by: actor, synced_at: stamp() });
                    } else if (cmd.do === 'editStep') {
                        if (!st) return { ok: false, error: 'no such step' };
                        Object.assign(st, { ...(a.title !== undefined ? { title: a.title } : {}), ...(a.assignee !== undefined ? { assignee_id: who(a.assignee) } : {}), updated_at: at, updated_by: actor, synced_at: stamp() });
                    } else if (cmd.do === 'addStep') {
                        gSteps.push({ id: a.id, item_id: a.itemId, phase_id: a.phaseId || null, title: a.title, done: 0, done_at: null, done_by: null, estimate_minutes: 15, due_at: null, assignee_id: null, order_index: gSteps.length, created_at: at, updated_at: at, updated_by: actor, deleted_at: null, synced_at: stamp() });
                    } else if (cmd.do === 'deleteStep') {
                        if (!st) return { ok: false, error: 'no such step' };
                        Object.assign(st, { deleted_at: at, updated_at: at, updated_by: actor, synced_at: stamp() });
                    } else if (cmd.do === 'note') {
                        gActs.push({ id: a.id || `act-${actor}-${gActs.length + 1}`, item_id: a.itemId, actor_id: actor, type: 'note', payload: { text: a.text || '' }, created_at: at, synced_at: stamp() });
                    } else if (cmd.do === 'editGoal') {
                        Object.assign(it, { ...(a.title ? { title: a.title } : {}), data: { ...it.data, ...(a.data || {}) }, updated_at: at, synced_at: stamp() });
                    } else if (cmd.do === 'removeMember') {
                        if (member(a.itemId, actor)?.role !== 'owner') return { ok: false, error: 'not_allowed' };
                        const m = member(a.itemId, who(a.who || 'me'));
                        if (m) Object.assign(m, { status: 'removed', updated_at: iso(), synced_at: stamp() });
                    }
                    break;
                }
                case 'acceptInvite': { const m = member(a.itemId, actor); if (m && m.status === 'invited') Object.assign(m, { status: 'active', joined_at: iso(), updated_at: iso(), synced_at: stamp() }); break; }
                case 'checkin': {
                    if (!isMember(a.itemId, actor)) return { ok: false, error: 'not_a_member' };
                    const ex = checkins.find((c) => c.item_id === a.itemId && c.user_id === actor && c.day === a.day);
                    const row = { kind: a.kind || (ex && ex.kind) || 'done', updated_at: stamp(), deleted_at: a.kind ? null : iso(), synced_at: stamp() };
                    if (ex) Object.assign(ex, row); else checkins.push({ item_id: a.itemId, user_id: actor, day: a.day, ...row });
                    break;
                }
                case 'leave': { const m = member(a.itemId, actor); if (m && m.status === 'active') { Object.assign(m, { status: 'left', updated_at: iso(), synced_at: stamp() }); leaveItem(a.itemId, actor, m.role); } break; }
                case 'endShare': { const it = items.get(a.itemId); if (it && it.owner_id === actor) Object.assign(it, { deleted_at: iso(), updated_at: iso(), synced_at: stamp() }); break; }
                default: return { ok: false, error: `unsupported: ${cmd.do}` };
            }
        }
        return { ok: true, offline };
    };

    return { cloud, control, _state: () => ({ people, follows, blocks, leaves, snapshots, items, members, checkins }), isValidSeedCodes: () => SEED.every((s) => isValidCode(s.code)) };
};

module.exports = { createFakeWorld, SEED };
