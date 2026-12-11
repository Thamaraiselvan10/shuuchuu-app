/* Grove (friends) in the main process (SOC-2). Beside sync/: same signed-in supabase client, polling (no Realtime),
 * a local cache and queue, "You're offline" states. The renderer never calls the cloud or holds tokens; it only asks
 * (platform.social) and listens. Brief: docs/phase-one/briefs/friends.md Section 9.
 *
 * IPC (invoke). Results: { ok: true, ... } | { ok: false, error: { code, message } }; status and refresh answer the status itself.
 *   social:status -> status          social:refresh -> status (runs a cycle now)
 *   social:getMe -> { me }           social:saveMe({ displayName, avatar, about, approveFollowers, findable, leavesFrom }) -> { me }
 *   social:setEnabled(bool) -> status     "Use Grove" (SOC-3): off stops polling and every action; the cache stays; remembered on this PC (sync_state grove_enabled)
 *   social:startGrove({ displayName, avatar }) -> { me }       social:rotateCode -> { me }
 *   social:inbox -> { items, counts, cachedAt }                social:markSeen({ leafIds, eventIds }) -> { counts }
 *   social:sendLeaf({ to, kind, targetId, word }) -> { queued, sent }      social:publishSnapshot({ data }) -> { data }
 *   SOC-4 (online only; reads fall back to the cache with stale: true):
 *   social:grove({ cached }) -> { following, followers, requests, blocked, cachedAt, stale }   social:person({ userId }) -> { person, cachedAt, stale }
 *   social:findByCode({ code }) -> { person: { userId, name, avatar, relation } }  (not found = error code not_found)
 *   social:growWith({ userId }) -> { status: 'accepted'|'pending' }    social:stopGrowingWith / removeFollower / block / unblock({ userId })
 *   social:respond({ userId, accept }) -> { done, accepted }
 *   SOC-8 (habit buddies): social:shareHabit({ habitId }) -> { itemId }   social:invite({ itemId, userIds }) -> { results: [{ userId, status | error }] }
 *   social:respondInvite({ itemId, accept, habitId? }) -> { done, accepted }   social:leave({ itemId }) -> {}   social:removeMember({ itemId, userId })   social:endShare({ itemId })
 *   social:members({ itemId }) -> { item, members, room, cap, cachedAt, stale }   social:checkins({ itemId }) -> { days: { userId: { day: kind } }, together, cachedAt, stale }  (both from the cache)
 *   SOC-10 (shared goals; invite / respondInvite / leave / removeMember / endShare / members above serve goal items too, cap 8):
 *   social:shareGoal({ goalId }) -> { goalId: newId, oldId } (online + Grove ready; the goal gets new ids, the renderer navigates with replace)
 *   social:leave({ itemId, keepCopy }) -> { itemId, goalId? }   keepCopy true = a personal copy with new ids, else the goal leaves this PC
 *   social:endShare({ itemId, keepCopy }) -> { itemId, goalId? }  owner stops sharing (keepCopy defaults to true: the owner keeps a personal copy); members get an `ended` notice
 *   social:endedChoice({ itemId, keep }) -> { itemId, goalId? }   a member's answer to "<Name> stopped sharing this goal. Keep a copy?" (local only)
 *   social:sharedGoals -> { items: [{ id, title, ownerId, amOwner, ended: { at, by, byName } | null, members, room, cap }], pendingShared, cachedAt, stale }  (cache)
 *   social:members({ itemId }) -> { item: { id, kind, title, data, ownerId, amOwner, ended }, members: [{ userId, role, status, name, avatar, isMe }], room, cap, ... }
 *   SOC-11: social:pause -> { findable, snapshot } (best effort, online)   social:forgetMe -> {} (online; the cloud forgets me, then cache, queue, shared goals and habit links go from this PC)
 * Events: social:status (status), social:changed ({ parts: ['me'|'inbox'|'queue'|'grove'|'members'|'checkins'|'habits'|'goals'], notices?: [...] }),
 *         social:applied (names of the goal tables written from the cloud, e.g. ['goals','goal_steps']: reload goal data)
 *         notices (SOC-10, said once): { type: 'removed', itemId, title } (the owner removed me, the goal left this PC) | { type: 'ended', itemId, title, by }
 *         (the owner stopped sharing: ask keep or remove) | { type: 'owner', itemId, title, ownerId, ownerName, mine } (ownership moved)
 * Test only: test-fake-social (SHUUCHUU_TEST=1 and SHUUCHUU_FAKE_SOCIAL=1), see testFake.cjs.
 * status = { state: 'off'|'signedOut'|'needsProfile'|'ready'|'offline'|'error', me, counts: { requests, invites, leaves },
 *            pendingShared, queued, lastRefreshedAt, error: { code, message } | null } */
const { createEngine } = require('./engine.cjs');
const { createScheduler } = require('../sync/scheduler.cjs');
const R = require('./rules.cjs');


/** cloud: injected transport (tests); default is the real one, or the fake world when SHUUCHUU_FAKE_SOCIAL=1. */
const register = ({ db, auth, electron, cloud = null, engineOptions = {} }) => {
    const { ipcMain, BrowserWindow, net } = electron;

    let world = null;
    if (!cloud && process.env.SHUUCHUU_TEST === '1' && process.env.SHUUCHUU_FAKE_SOCIAL === '1') {
        world = require('./testFake.cjs').createFakeWorld({ getUserId: () => auth.getSocialSession()?.userId || null });
        cloud = world.cloud;
    }
    const injected = Boolean(cloud);
    if (!cloud) cloud = require('./cloud.cjs').createDefault();

    const getUser = () => auth.getSocialSession();
    /** "Use Grove" (SOC-3), per PC. Off: no polling, no actions, nothing leaves; the cache is kept (the cloud holds the truth). */
    let enabled = db.getSyncState('grove_enabled') !== '0';
    /** Grove can talk to a cloud: a real client, the fake world, or an injected transport. (Fake auth without the fake world: no.) */
    const usable = () => { const u = getUser(); return Boolean(enabled && u && (injected || u.client)); };
    const online = () => { try { return net.isOnline(); } catch { return true; } };
    const visible = () => BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w.isVisible() && !w.isMinimized());

    const engine = createEngine({ db, cloud, getUser: () => (usable() ? getUser() : null), isOnline: online, ...engineOptions });

    const send = (channel, payload) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload); };

    let status = { state: 'signedOut', me: null, counts: { requests: 0, invites: 0, leaves: 0 }, pendingShared: 0, queued: 0, lastRefreshedAt: null, error: null };
    let lastKey = '';
    const set = (patch) => {
        const signedIn = Boolean(getUser());
        status = {
            ...status, ...patch,
            me: signedIn ? engine.me() : null,
            counts: signedIn ? engine.counts() : { requests: 0, invites: 0, leaves: 0 },
            pendingShared: signedIn ? engine.pendingShared() : 0,
            queued: signedIn ? engine.queueCount() : 0,
            lastRefreshedAt: signedIn ? engine.lastRefreshedAt() : null,
        };
        const key = JSON.stringify(status);
        if (key !== lastKey) { lastKey = key; send('social:status', status); }
        return status;
    };

    /** SOC-10: tell the screens what the engine wrote from the cloud (goal tables) and the one-time notices; `parts` ride along on social:changed. */
    const tell = (parts = []) => {
        const ev = engine.takeEvents();
        const all = [...new Set([...parts, ...(ev.applied.length || ev.notices.length ? ['goals'] : [])])];
        if (ev.applied.length) send('social:applied', ev.applied);
        if (all.length || ev.notices.length) send('social:changed', ev.notices.length ? { parts: all, notices: ev.notices } : { parts: all });
    };

    const runCycle = async () => {
        const u = getUser();
        if (!u) { set({ state: 'signedOut', error: null }); return { ok: true }; } // no network at all
        if (!usable()) { set({ state: 'off', error: null }); return { ok: true }; }
        if (!online()) { set({ state: 'offline', error: null }); return { ok: false }; }
        try {
            const out = await engine.cycle();
            set({ state: out.state, error: null });
            tell(out.changed);
            return { ok: true };
        } catch (e) {
            const err = R.mapSocialError(e);
            if (err.code === 'not_signed_in') { set({}); return { ok: true }; } // signed out during the cycle
            if (err.code === 'unknown') console.warn('[social] cycle failed:', require('util').inspect(e, { depth: 3, breakLength: 120 }));
            tell();
            set(err.code === 'offline' ? { state: 'offline', error: null } : { state: 'error', error: { code: err.code, message: err.message } });
            return { ok: false };
        }
    };

    // One cycle at a time, whoever asks.
    let inflight = null;
    const run = () => (inflight = inflight || runCycle().finally(() => { inflight = null; }));
    const scheduler = createScheduler({ run, isOnline: online, isVisible: visible, intervals: { ...R.INTERVALS, nudge: 1500 } });

    // Until the first cycle has answered: what the cache says (a card we know of = ready), never "signed out".
    const guessState = () => (engine.me() ? 'ready' : 'needsProfile');
    let lastUserId = null;
    let hadSession = Boolean(getUser()); // a sign-in was seen on this run (a startup without a session yet must not look like a sign-out)
    /** Session changed (sign in/out/refresh). Signed out: everything Grove kept here is removed (cache and queue). */
    const onSession = () => {
        const u = getUser();
        if (u) hadSession = true;
        // SOC-11: a different account than the one Grove last served here (even while Grove is paused): its cache, queue and shared goals go first.
        if (u && engine.dropOther(u.userId)) { lastUserId = null; tell(['me', 'grove', 'inbox', 'members', 'checkins', 'habits', 'goals']); }
        if (u && usable()) {
            if (lastUserId === u.userId && scheduler.isActive()) return;
            lastUserId = u.userId;
            engine.adopt(u.userId);
            scheduler.start(); scheduler.now(); set({ state: guessState() });
            return;
        }
        lastUserId = null;
        scheduler.stop();
        if (u && !enabled) { set({ state: 'off', error: null }); return; } // paused by the person: keep what is cached
        // SOC-10: signing out takes the shared goals off this PC (they come back at the next sign-in); the unsent count was in the status before.
        if (!u && hadSession) { hadSession = false; if (engine.dropAllShared()) tell(['goals']); }
        engine.clearAll();
        // A cycle that was already running must not write after the clear (the engine checks the session); clear again once it ends.
        if (inflight) inflight.finally(() => { if (!getUser()) engine.clearAll(); });
        set({ state: u ? 'off' : 'signedOut', error: null });
    };

    const fail = (e) => ({ ok: false, error: R.toError(e) });
    const need = () => {
        if (!getUser()) throw new R.SocialError('not_signed_in');
        if (!usable()) throw new R.SocialError('unavailable', 'Grove is not available here.');
    };
    /** Wrap an action: needs a signed-in, usable session; never throws to the renderer. */
    const act = (channel, fn) => ipcMain.handle(channel, async (event, payload) => {
        try { need(); const out = await fn(payload || {}); tell(); set(engine.me() && status.state === 'needsProfile' ? { state: 'ready' } : {}); return { ok: true, ...out }; } catch (e) { return fail(e); }
    });
    const cycleSoon = () => { if (scheduler.isActive()) scheduler.now(); };

    ipcMain.handle('social:status', () => set({}));
    ipcMain.handle('social:setEnabled', (event, value) => {
        const next = value !== false && value !== 0 && value !== '0';
        if (next === enabled) return set({});
        enabled = next;
        db.setSyncState('grove_enabled', next ? '1' : '0');
        if (!next) { scheduler.stop(); lastUserId = null; return set({ state: getUser() ? 'off' : 'signedOut', error: null }); }
        onSession();
        return set({});
    });
    ipcMain.handle('social:refresh', () => { cycleSoon(); return set({}); });
    ipcMain.handle('social:getMe', () => (getUser() ? { ok: true, me: engine.me() } : fail(new R.SocialError('not_signed_in'))));
    act('social:startGrove', async (p) => { const me = await engine.startGrove(p); send('social:changed', { parts: ['me'] }); cycleSoon(); return { me }; });
    act('social:saveMe', async (p) => { const me = await engine.saveMe(p); send('social:changed', { parts: ['me'] }); return { me }; });
    act('social:rotateCode', async () => { const me = await engine.rotateCode(); send('social:changed', { parts: ['me'] }); return { me }; });
    ipcMain.handle('social:inbox', () => (getUser() ? { ok: true, items: engine.inboxItems(), counts: engine.counts(), cachedAt: engine.lastRefreshedAt() } : fail(new R.SocialError('not_signed_in'))));
    act('social:markSeen', async (p) => { const out = await engine.markSeen(p); send('social:changed', { parts: ['inbox'] }); return out; });
    act('social:sendLeaf', async (p) => { const out = await engine.sendLeaf(p); if (out.queued) cycleSoon(); return out; });
    act('social:publishSnapshot', async (p) => { const out = engine.publishSnapshot(p); cycleSoon(); return out; });
    act('social:findByCode', (p) => engine.findByCode(p));
    act('social:grove', (p) => engine.grove(p));
    act('social:person', (p) => engine.person(p));
    const mutate = (name, fn) => act(`social:${name}`, async (p) => { const out = await fn(p); send('social:changed', { parts: ['grove', 'inbox'] }); return out; });
    mutate('growWith', (p) => engine.growWith(p));
    mutate('stopGrowingWith', (p) => engine.stopGrowingWith(p));
    mutate('respond', (p) => engine.respond(p));
    mutate('removeFollower', (p) => engine.removeFollower(p));
    mutate('block', (p) => engine.block(p));
    mutate('unblock', (p) => engine.unblock(p));
    // SOC-8. Reads come from the cache; every change tells the screens what moved ('habits' = a habit's link changed, so Habits reloads).
    act('social:members', (p) => engine.members(p));
    act('social:checkins', (p) => engine.checkins(p));
    const buddy = (name, parts, fn) => act(`social:${name}`, async (p) => { const out = await fn(p); send('social:changed', { parts }); cycleSoon(); return out; });
    buddy('shareHabit', ['members', 'habits'], (p) => engine.shareHabit(p));
    buddy('invite', ['members'], (p) => engine.invite(p));
    buddy('respondInvite', ['inbox', 'members', 'checkins', 'habits'], (p) => engine.respondInvite(p));
    buddy('leave', ['members', 'checkins', 'habits', 'goals'], (p) => engine.leave(p));
    buddy('removeMember', ['members'], (p) => engine.removeMember(p));
    buddy('endShare', ['members', 'checkins', 'habits', 'goals'], (p) => engine.endShare(p));
    // SOC-10 shared goals
    buddy('shareGoal', ['members', 'goals'], (p) => engine.shareGoal(p));
    act('social:endedChoice', async (p) => { const out = engine.endedChoice(p); send('social:changed', { parts: ['members', 'goals'] }); return out; });
    act('social:sharedGoals', () => engine.sharedGoals());
    // SOC-11: pause (findable off, snapshot emptied; the renderer then turns Use Grove off) and delete my Grove data (the cloud forgets me, then this PC does).
    act('social:pause', async () => { const out = await engine.pause(); send('social:changed', { parts: ['me'] }); return out; });
    act('social:forgetMe', async () => { const out = await engine.forgetMe(); set({ state: 'needsProfile' }); tell(['me', 'grove', 'inbox', 'members', 'checkins', 'habits', 'goals']); return out; });

    if (world) ipcMain.handle('test-fake-social', (event, cmd) => { const out = world.control(cmd || {}); if (cmd && typeof cmd.offline === 'boolean' && !cmd.offline) cycleSoon(); return out; });

    // SOC-10: sign-out is about to drop the shared queue: try one quick push first (online only, 4 s at most; the "not sent yet" warning stays).
    if (auth.onBeforeSignOut) auth.onBeforeSignOut(async () => {
        if (!getUser() || !usable() || !online()) return;
        await Promise.race([inflight || Promise.resolve(), new Promise((r) => setTimeout(r, 4000))]);
        await Promise.race([engine.flushShared(), new Promise((r) => setTimeout(r, 4000))]);
    });
    auth.onSessionChange(onSession);
    if (getUser()) engine.dropOther(getUser().userId);
    if (usable()) { lastUserId = getUser().userId; engine.adopt(lastUserId); scheduler.start(); } else if (!(getUser() && !enabled)) {
        // SOC-10: a start with no session must not leave the last account's shared goals visible and editable.
        if (!getUser() && db.sharedItemIds().length) engine.dropAllShared();
        engine.clearAll();
    }
    set({ state: getUser() ? (usable() ? guessState() : 'off') : 'signedOut' });

    return {
        /** Cheap when signed out. SOC-10: main.js calls it after a renderer write to the goal tables, so shared edits reach partners within seconds. */
        nudge: () => { if (usable()) scheduler.nudge(); },
        status: () => status,
        scheduler,
    };
};

module.exports = { register };
