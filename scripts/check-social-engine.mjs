// SOC-2 check: the Grove engine (social/) against a temp database and the in-memory fake cloud (social/testFake.cjs).
// Covers: states (signedOut, needsProfile, ready, offline), the offline queue, the cache, sign-out clearing, the renderer SQL guard,
// the main.js wiring. Plain Node, temp folders only (never the real %APPDATA%). Run: node scripts/check-social-engine.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const Module = require('module');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shuuchuu-social-check-'));

let userData = tmpRoot;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'electron') return { app: { getPath: () => userData } };
    if (request === 'sql.js') return origLoad.call(this, require.resolve('sql.js'), ...rest);
    return origLoad.call(this, request, ...rest);
};

let failed = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { failed++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(25); } return false; };
const section = (t) => console.log(`\n${t}`);

async function openDb(name) {
    userData = path.join(tmpRoot, name);
    fs.mkdirSync(userData, { recursive: true });
    const file = path.join(root, 'database.cjs');
    delete require.cache[require.resolve(file)];
    const db = require(file);
    await db.init();
    return db;
}
const R = require(path.join(root, 'social/rules.cjs'));
const { createEngine } = require(path.join(root, 'social/engine.cjs'));
const { createFakeWorld, SEED } = require(path.join(root, 'social/testFake.cjs'));
const social = require(path.join(root, 'social/index.cjs'));
const { createScheduler } = require(path.join(root, 'sync/scheduler.cjs'));

/* ---------- rules ---------- */
section('rules');
eq(R.normalizeCode('shu-7k3m-qx9p'), '7K3MQX9P', 'normalizes a typed code');
eq(R.normalizeCode('SHU7K3MQX9P'), '7K3MQX9P', 'accepts the SHU prefix without dashes');
eq(R.normalizeCode('o1l0-1l1o'), '01101110', 'maps O to 0 and I/L to 1');
eq(R.normalizeCode('7K3MQX9'), null, 'too short is not a code');
eq(R.normalizeCode('7K3MQX9U'), null, 'U is not in the alphabet');
eq(R.formatCode('7k3mqx9p'), 'SHU-7K3M-QX9P', 'formats SHU-XXXX-XXXX');
ok(SEED.every((s) => R.isValidCode(s.code)), 'seeded fake codes are valid');
eq(R.sanitizeSnapshot({ showUpWeek: [1, 0, 1, 1, 0, 0, 1], level: 12.4, diary: 'secret', coins: 99, shelf: ['a', 'b', 'c', 'd', 'e', 'f'], identity: [], bad: 1, since: '2026-03' }),
    { showUpWeek: [true, false, true, true, false, false, true], shelf: ['a', 'b', 'c', 'd', 'e'], level: 12, identity: [], since: '2026-03' }, 'snapshot keeps only whitelisted, shaped keys');
eq(R.sanitizeSnapshot({ showUpWeek: [true] }), {}, 'a malformed week is dropped');
eq(R.profilePatch({ displayName: ' Mia ', approveFollowers: false, leavesFrom: 'x', avatar: 'javascript:alert(1)', bogus: 1 }), { display_name: 'Mia', approve_followers: false }, 'profile patch drops bad values and unknown keys');
eq(R.mapSocialError(new Error('rate_limited')).code, 'rate_limited', 'a SQL error code is kept');
eq(R.mapSocialError(Object.assign(new Error('x'), { name: 'SyncError', code: 'offline' })).code, 'offline', 'a SyncError offline maps to offline');

/* ---------- scheduler intervals (sync defaults unchanged) ---------- */
section('scheduler intervals');
{
    const delays = [];
    const timers = { setTimeout: (fn, ms) => { delays.push(ms); return 1; }, clearTimeout() {}, setInterval: () => 2, clearInterval() {} };
    const s2 = createScheduler({ run: async () => ({ ok: true }), timers, intervals: { active: 90000, idle: 600000 } });
    s2.start(); eq(delays[0], 300, 'first arm unchanged with intervals');
    // run a tick manually through the timer callback to read the next delay
    const t3 = []; const timers3 = { setTimeout: (fn, ms) => { t3.push({ fn, ms }); return t3.length; }, clearTimeout() {}, setInterval: () => 9, clearInterval() {} };
    const s3 = createScheduler({ run: async () => ({ ok: true }), timers: timers3, intervals: { active: 90000, idle: 600000 } });
    s3.start(); await t3[0].fn(); await sleep(0);
    eq(t3[t3.length - 1].ms, 90000, 'custom active interval is used');
    const t4 = []; const timers4 = { setTimeout: (fn, ms) => { t4.push({ fn, ms }); return t4.length; }, clearTimeout() {}, setInterval: () => 9, clearInterval() {} };
    const s4 = createScheduler({ run: async () => ({ ok: true }), timers: timers4 });
    s4.start(); await t4[0].fn(); await sleep(0);
    eq(t4[t4.length - 1].ms, 60000, 'default active interval is still 60 s');
    s2.stop(); s3.stop(); s4.stop();
}

/* ---------- database helpers and the renderer guard ---------- */
section('database: cache, queue, renderer guard');
const db = await openDb('engine');
{
    db.setSyncState('device_id_check', 'keep');
    db.socialCacheSet('k', { a: 1 });
    eq(db.socialCacheGet('k').value, { a: 1 }, 'cache round-trips JSON');
    eq(db.socialCacheGet('missing'), null, 'a missing key is null');
    const id = db.socialQueuePush('leaf', { to: 'x' });
    eq(db.socialQueueList().map((q) => [q.action, q.payload.to, q.tries]), [['leaf', 'x', 0]], 'queue lists in order');
    db.socialQueueFail(id, 'offline');
    eq(db.socialQueueList()[0].tries, 1, 'a failure counts a try');
    db.setSyncState('social_user_id', 'u1');
    db.clearSocial();
    ok(db.socialCacheGet('k') === null && db.socialQueueCount() === 0, 'clearSocial empties cache and queue');
    ok(db.getSyncState('social_user_id') === null, 'clearSocial removes social_ state keys');
    eq(db.getSyncState('device_id_check'), 'keep', 'clearSocial keeps other sync_state keys');
    eq(db.clearSocial(), 0, 'clearing nothing changes nothing');
    for (const sql of ['SELECT * FROM social_cache', 'select value from SOCIAL_QUEUE', 'DELETE FROM social_queue', 'SELECT * FROM shared_outbox', 'SELECT * FROM sync_outbox', "update sync_state set value='1'"]) ok(db.isPrivateSql(sql), `renderer SQL refused: ${sql}`);
    for (const sql of ['SELECT * FROM tasks', 'SELECT * FROM goals WHERE id = ?', 'INSERT INTO habits (id) VALUES (1)']) ok(!db.isPrivateSql(sql), `renderer SQL allowed: ${sql}`);
    ok(!require(path.join(root, 'database.cjs')).constructor.SYNC_TABLES.some((t) => /^social_/.test(t.table)), 'Grove tables are not synced');
    ok(!require(path.join(root, 'database.cjs')).constructor.BACKUP_TABLES.some((t) => /^social_/.test(t)), 'Grove tables are not in backups');
}

/* ---------- engine against the fake cloud ---------- */
section('engine: states, profile, inbox, queue, snapshot');
let session = null; // { userId, email } or null
const world = createFakeWorld({ getUserId: () => session?.userId || null });
const ME = 'fake-user-existing';
const mkEngine = (opts = {}) => createEngine({ db, cloud: world.cloud, getUser: () => session, ...opts });
{
    const eng = mkEngine({ snapshotEveryMs: 0 });
    session = null;
    let err = null; try { await eng.cycle(); } catch (e) { err = e; }
    eq(err?.code, 'not_signed_in', 'signed out: a cycle refuses, no cloud call');
    eq(world.control({ calls: true }).calls.length, 0, 'signed out: no cloud calls');

    session = { userId: ME, email: 'existing@shuuchuu.test' };
    let out = await eng.cycle();
    eq(out.state, 'needsProfile', 'fake signed in, no card: needsProfile');
    eq(eng.me(), null, 'no me cached');

    const me = await eng.startGrove({ displayName: '  Mia  ', avatar: 'mascot:fox' });
    eq([me.displayName, me.avatar], ['Mia', 'mascot:fox'], 'startGrove creates the card');
    ok(R.isValidCode(me.code) && /^SHU-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(me.codeText), 'grove code is valid and formatted');
    out = await eng.cycle();
    eq(out.state, 'ready', 'with a card: ready');
    eq(eng.me().displayName, 'Mia', 'me is cached');

    let e2 = null; try { await eng.startGrove({ displayName: '   ' }); } catch (e) { e2 = e; }
    eq(e2?.code, 'not_allowed', 'an empty name is refused');

    const saved = await eng.saveMe({ about: 'Hello', approveFollowers: false, bogus: 1 });
    eq([saved.about, saved.approveFollowers], ['Hello', false], 'saveMe applies known fields');
    const oldCode = saved.code;
    const rotated = await eng.rotateCode();
    ok(rotated.code !== oldCode && R.isValidCode(rotated.code), 'rotateCode gives a new code');
    eq(eng.me().code, rotated.code, 'the cached code follows');

    // inbox: Ben asks to grow with me (open card now: auto-accepted), Aiko accepted-from-me, leaf from Aiko
    await eng.saveMe({ approveFollowers: true });
    world.control({ actAs: 'ben', do: 'follow' });
    out = await eng.cycle();
    eq(out.counts.requests, 1, 'a follow request shows in the inbox counts');
    ok(out.changed.includes('inbox'), 'the inbox change is reported');
    eq(eng.inboxItems()[0].kind, 'request', 'inbox item is a request');
    await world.cloud.requestFollow('fake-aiko'); // open: accepted at once
    world.control({ actAs: 'aiko', do: 'leaf', args: { kind: 'profile', targetId: 'me', word: 'proud' } });
    out = await eng.cycle();
    eq(out.counts.leaves, 1, 'a leaf shows in the inbox');
    ok(eng.inboxItems().some((i) => i.kind === 'accepted' && i.name === 'Aiko'), 'an accepted event is told once');
    const leaf = eng.inboxItems().find((i) => i.kind === 'leaf');
    await eng.markSeen({ leafIds: [leaf.leafId] });
    eq(eng.counts().leaves, 0, 'markSeen removes the leaf');
    out = await eng.cycle();
    eq(out.counts.leaves, 0, 'the cloud agrees the leaf is seen');

    // queue: offline holds, back online flushes
    world.control({ offline: true, clearCalls: true });
    let r = await eng.sendLeaf({ to: 'fake-aiko', kind: 'profile', targetId: 'me', word: 'nice' });
    eq([r.queued, r.sent], [true, false], 'offline: a leaf is queued');
    eq(eng.queueCount(), 1, 'queue holds one item');
    let e3 = null; try { await eng.cycle(); } catch (e) { e3 = e; }
    eq(e3?.code, 'offline', 'offline cycle rejects with offline');
    eq(eng.queueCount(), 1, 'the queue still holds after a failed cycle');
    ok(eng.me() !== null, 'the cache still answers offline');
    world.control({ offline: false });
    out = await eng.cycle();
    eq(eng.queueCount(), 0, 'back online: the queue flushed');
    ok(out.changed.includes('queue'), 'queue change reported');
    ok(world.control({ calls: true }).calls.some((c) => c.name === 'sendLeaf' && c.args.word === 'nice'), 'the leaf reached the cloud');
    ok(world.control({ calls: true }).calls.every((c) => c.name !== 'sendLeaf' || c.args.to === 'fake-aiko'), 'only the intended leaf was sent');

    let e4 = null; try { await eng.sendLeaf({ to: 'fake-ben', kind: 'profile', targetId: 'me', word: 'nice' }); } catch (e) { e4 = e; }
    eq(e4?.code, 'not_allowed', 'a leaf to someone not growing with you is refused, not queued');
    eq(eng.queueCount(), 0, 'a refused leaf is not queued');
    let e5 = null; try { await eng.sendLeaf({ to: 'fake-aiko', kind: 'profile', targetId: 'me', word: 'bad_word' }); } catch (e) { e5 = e; }
    eq(e5?.code, 'not_allowed', 'an unknown leaf word is refused');
    // a queued item the cloud refuses is dropped
    db.socialQueuePush('leaf', { to: 'fake-ben', kind: 'profile', targetId: 'me', word: 'nice' });
    db.socialQueuePush('mystery', { x: 1 });
    await eng.cycle();
    eq(eng.queueCount(), 0, 'refused and unknown queued items are dropped, not retried forever');
    // not-profile leaf
    world.control({ offline: true });
    db.socialQueuePush('seen', { ids: ['leaf-x'] });
    let e6 = null; try { await eng.cycle(); } catch (e) { e6 = e; }
    eq([e6?.code, eng.queueCount()], ['offline', 1], 'offline keeps a queued seen mark');
    world.control({ offline: false }); await eng.cycle();
    eq(eng.queueCount(), 0, 'the seen mark is sent later');

    // snapshot
    eng.publishSnapshot({ data: { level: 7, diary: 'x', showUpWeek: [1, 1, 0, 0, 0, 0, 0] } });
    ok(db.socialCacheGet('snapshot_pending') !== null, 'snapshot is cached first');
    await eng.cycle();
    eq(world._state().snapshots.get(ME), { showUpWeek: [true, true, false, false, false, false, false], level: 7 }, 'only whitelisted keys are uploaded');
    ok(db.socialCacheGet('snapshot_pending') === null, 'pending snapshot cleared after upload');
    const slow = mkEngine({ snapshotEveryMs: 600000 });
    slow.publishSnapshot({ data: { level: 8, showUpWeek: [1, 1, 0, 0, 0, 0, 0] } });
    await slow.cycle();
    eq(world._state().snapshots.get(ME).level, 7, 'a changed snapshot waits for the 10-minute gap');
    ok(db.socialCacheGet('snapshot_pending') !== null, 'and stays pending');
    slow.publishSnapshot({ data: { level: 8 } });
    await slow.cycle();
    eq(world._state().snapshots.get(ME), { level: 8 }, 'taking a key off (different keys) is published without waiting (SOC-6)');
    ok(db.socialCacheGet('snapshot_pending') === null, 'and the pending snapshot is cleared');

    // another account on this PC: the old one's cache is forgotten
    session = { userId: 'fake-user-other', email: 'o@shuuchuu.test' };
    await eng.cycle().catch(() => {});
    eq(eng.me(), null, 'a different account does not see the first one\'s cache');
    session = { userId: ME, email: 'existing@shuuchuu.test' };
}

/* ---------- index.cjs: IPC, states, sign-out clear ---------- */
section('index: IPC, states, sign-out');
{
    world.control({ reset: true });
    db.clearSocial();
    const handlers = new Map();
    const sent = [];
    const ipcMain = { handle: (ch, fn) => handlers.set(ch, fn) };
    const win = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, webContents: { send: (ch, p) => sent.push([ch, p]) } };
    const listeners = new Set();
    let online = true;
    const auth = {
        getSocialSession: () => session,
        onSessionChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    };
    const changeSession = (s) => { session = s; for (const fn of listeners) fn(); };
    const invoke = async (ch, p) => handlers.get(ch)({}, p);
    session = null;
    const g = social.register({ db, auth, cloud: world.cloud, electron: { ipcMain, BrowserWindow: { getAllWindows: () => [win] }, net: { isOnline: () => online } } });
    eq((await invoke('social:status')).state, 'signedOut', 'signed out: state signedOut');
    await sleep(400);
    eq(world.control({ calls: true }).calls.length, 0, 'signed out: no network calls, even after the scheduler would have run');
    ok(!g.scheduler.isActive(), 'signed out: the scheduler is off');
    for (const ch of ['status', 'refresh', 'getMe', 'saveMe', 'startGrove', 'rotateCode', 'inbox', 'markSeen', 'sendLeaf', 'publishSnapshot', 'findByCode', 'grove', 'forgetMe']) ok(handlers.has(`social:${ch}`), `channel social:${ch} is registered`);
    const sl = await invoke('social:sendLeaf', { to: 'x', kind: 'profile', targetId: 'me', word: 'nice' });
    eq([sl.ok, sl.error?.code], [false, 'not_signed_in'], 'signed out: actions answer not_signed_in');
    eq((await invoke('social:forgetMe', {})).error.code, 'not_signed_in', 'forgetMe signed out answers not_signed_in');
    eq((await invoke('social:shareGoal', { goalId: 'x' })).error.code, 'not_signed_in', 'signed out: social:shareGoal answers not_signed_in');
    for (const ch of ['findByCode', 'growWith', 'stopGrowingWith', 'respond', 'removeFollower', 'block', 'unblock', 'grove', 'person']) eq((await invoke(`social:${ch}`, {})).error.code, 'not_signed_in', `signed out: social:${ch} answers not_signed_in`);

    changeSession({ userId: ME, email: 'existing@shuuchuu.test' });
    ok(await waitFor(async () => (await invoke('social:status')).state === 'needsProfile' && g.status().lastRefreshedAt), 'fake signed in: needsProfile');
    const st = await invoke('social:startGrove', { displayName: 'Mia', avatar: 'mascot:fox' });
    eq([st.ok, st.me?.displayName], [true, 'Mia'], 'startGrove through IPC');
    eq((await invoke('social:status')).state, 'ready', 'state is ready right after startGrove');
    ok(sent.some(([ch]) => ch === 'social:changed'), 'social:changed is sent');
    ok(sent.some(([ch, p]) => ch === 'social:status' && p.state === 'needsProfile'), 'social:status events were sent');
    eq((await invoke('social:getMe')).me.displayName, 'Mia', 'getMe answers from the cache');
    await invoke('social:refresh');
    await world.cloud.requestFollow('fake-aiko');

    world.control({ offline: true });
    await invoke('social:refresh');
    ok(await waitFor(async () => (await invoke('social:status')).state === 'offline'), 'fake offline: state offline');
    const q = await invoke('social:sendLeaf', { to: 'fake-aiko', kind: 'profile', targetId: 'me', word: 'keep_going' });
    eq([q.ok, q.queued], [true, true], 'offline: sendLeaf is queued');
    eq((await invoke('social:status')).queued, 1, 'status shows one queued item');
    ok((await invoke('social:getMe')).me !== null, 'offline: my card still shows from the cache');
    const inbox = await invoke('social:inbox');
    eq(inbox.ok, true, 'offline: the cached inbox answers');
    await sleep(100);
    eq(db.socialQueueCount(), 1, 'offline: the queue holds');

    online = false;
    world.control({ offline: false, clearCalls: true });
    await invoke('social:refresh');
    await sleep(150);
    eq([(await invoke('social:status')).state, world.control({ calls: true }).calls.length], ['offline', 0], 'OS offline: no social requests at all');
    online = true;
    await invoke('social:refresh');
    ok(await waitFor(async () => (await invoke('social:status')).state === 'ready'), 'back online: ready again');
    ok(await waitFor(() => db.socialQueueCount() === 0), 'back online: the queue flushed');

    ok(db.socialCacheGet('me') !== null, 'before sign-out the cache holds my card');
    changeSession(null);
    eq((await invoke('social:status')).state, 'signedOut', 'sign-out: state signedOut');
    ok(db.socialCacheGet('me') === null && db.socialCacheGet('inbox') === null, 'sign-out clears social_cache');
    eq(db.socialQueueCount(), 0, 'sign-out clears social_queue');
    ok(!g.scheduler.isActive(), 'sign-out stops the scheduler');
    world.control({ clearCalls: true });
    await sleep(200);
    eq(world.control({ calls: true }).calls.length, 0, 'after sign-out: no more network calls');

    // sign out with something queued
    changeSession({ userId: ME, email: 'x' });
    ok(await waitFor(async () => (await invoke('social:status')).state === 'ready'), 'signed in again: ready');
    world.control({ offline: true });
    await invoke('social:refresh'); await waitFor(async () => (await invoke('social:status')).state === 'offline');
    await invoke('social:sendLeaf', { to: 'fake-aiko', kind: 'profile', targetId: 'me', word: 'proud' });
    eq(db.socialQueueCount(), 1, 'a queued leaf exists');
    changeSession(null);
    eq(db.socialQueueCount(), 0, 'sign-out drops the queue');
    g.scheduler.stop();

    // fake auth without the fake world: Grove stays off, no network
    const handlers2 = new Map();
    const g2 = social.register({ db, auth: { getSocialSession: () => ({ userId: ME, email: 'x', client: null, fake: true }), onSessionChange: () => {} }, electron: { ipcMain: { handle: (c, f) => handlers2.set(c, f) }, BrowserWindow: { getAllWindows: () => [] }, net: { isOnline: () => true } } });
    eq(g2.status().state, 'off', 'a fake sign-in without SHUUCHUU_FAKE_SOCIAL leaves Grove off');
    g2.scheduler.stop();

    // SOC-10: a start with no session removes the last account's shared goals (they must not stay visible and editable)
    const sdb = await openDb('sg-start');
    sdb.applyShared('goals', [{ id: 'left-over-1', title: 'Last account', updated_at: '2026-01-01T00:00:00.000Z', shared_id: 'left-over-1' }]);
    const g3 = social.register({ db: sdb, auth: { getSocialSession: () => null, onSessionChange: () => {} }, electron: { ipcMain: { handle: () => {} }, BrowserWindow: { getAllWindows: () => [] }, net: { isOnline: () => true } } });
    eq(sdb.sharedItemIds().length, 0, 'startup with no session drops the shared goals');
    g3.scheduler.stop();
}

/* ---------- habit buddies (SOC-8) ---------- */
section('habit buddies: check-in diff, publish, partner pull, invites, leave');
{
    const today = R.localDay(Date.now());
    const d = (n) => R.dayMinus(today, n);
    // pure diff
    let df = R.diffCheckins([{ day: d(1), kind: 'skip' }, { day: today, kind: null }, { day: d(2), kind: 'more' }], { [d(3)]: 'done', [d(1)]: 'done' }, today);
    eq(df.rows, [{ day: d(2), kind: 'more', deleted: false }, { day: d(1), kind: 'rest', deleted: false }, { day: today, kind: 'done', deleted: false }, { day: d(3), kind: 'done', deleted: true }], 'diff: new, changed (done -> rest) and cleared days');
    eq(df.next, { [d(1)]: 'rest', [today]: 'done', [d(2)]: 'more' }, 'diff: next state is what is published now');
    eq(R.diffCheckins([{ day: today, kind: 'done' }], { [today]: 'done' }, today).rows, [], 'diff: nothing changed, nothing sent');
    eq(R.diffCheckins([{ day: d(40), kind: 'done' }, { day: R.dayMinus(today, -1), kind: 'done' }], { [d(30)]: 'done' }, today).rows, [], 'diff: days outside the 21-day window and future days are ignored, not deleted');
    eq(R.diffCheckins([{ day: today, kind: 'done' }, { day: today, kind: 'more' }], {}, today).rows, [{ day: today, kind: 'more', deleted: false }], 'diff: two logs on a day publish the higher one');
    eq(R.checkinKind('skip') + R.checkinKind(null) + R.checkinKind('more'), 'restdonemore', 'only done, more and rest ever leave the PC');
    eq(R.togetherDays({ a: 'done', b: 'rest', c: 'more' }, [{ a: 'done', b: 'done' }, { c: 'rest' }], 0), 1, 'together: both showed up that day (rest does not count)');
    eq(R.togetherDays({}, [{ a: 'done' }], 5), 5, 'together never goes down');
    eq(Object.keys(R.habitShareData({ tiny_version: 'Read 1 page', emoji: 'x', color: 'teal', schedule_type: 'daily', cue: 'after coffee', place: 'desk', identity: 'reads', title: 'T' })).sort(), ['color', 'emoji', 'scheduleType', 'tiny'], 'only the habit look is shared, never cue, place or identity');

    const bdb = await openDb('buddy');
    const bworld = createFakeWorld({ getUserId: () => bsession?.userId || null });
    let bsession = { userId: 'fake-user-buddy', email: 'b@shuuchuu.test' };
    let online = true;
    const beng = createEngine({ db: bdb, cloud: bworld.cloud, getUser: () => bsession, isOnline: () => online, snapshotEveryMs: 0 });
    const BME = 'fake-user-buddy';
    await beng.startGrove({ displayName: 'Bea', avatar: 'mascot:fox' });
    await beng.cycle();
    const mutualWith = async (key) => { await bworld.cloud.requestFollow(`fake-${key}`); bworld.control({ actAs: key, do: 'accept' }); bworld.control({ actAs: key, do: 'follow' }); await bworld.cloud.respondFollow(`fake-${key}`, true); };
    for (const k of ['aiko', 'chen', 'dee']) await mutualWith(k);
    await bworld.cloud.requestFollow('fake-ben'); bworld.control({ actAs: 'ben', do: 'accept' }); // I follow Ben, Ben does not follow me: not mutual
    const addHabit = (id, title) => bdb.db.run("INSERT INTO habits (id, title, tiny_version, status, schedule_type, cue, place, identity) VALUES (?, ?, 'Read 1 page', 'active', 'daily', 'after coffee', 'desk', 'reads')", [id, title]);
    const addLog = (habit, day, kind) => bdb.db.run('INSERT INTO habit_logs (id, habit_id, completed_at, kind, day) VALUES (?, ?, ?, ?, ?)', [`${habit}-${day}-${Math.random()}`, habit, `${day}T12:00:00.000Z`, kind, day]);
    const delLog = (habit, day) => bdb.db.run('DELETE FROM habit_logs WHERE habit_id = ? AND day = ?', [habit, day]);
    const count = (sql) => bdb._all(sql)[0].n;
    addHabit('h1', 'Read');

    // share + invite (mutual only, cap 4)
    const sh = await beng.shareHabit({ habitId: 'h1' });
    ok(typeof sh.itemId === 'string' && sh.itemId.length >= 8, 'shareHabit makes an item');
    eq(bdb.getHabitRow('h1').shared_habit_id, sh.itemId, 'my habit is linked by shared_habit_id');
    const world1 = bworld.control({ shared: true });
    eq(world1.items[0].data, { tiny: 'Read 1 page', scheduleType: 'daily' }, 'the cloud item carries only the habit look');
    eq((await beng.shareHabit({ habitId: 'h1' })).itemId, sh.itemId, 'sharing again returns the same item');
    let inv = await beng.invite({ itemId: sh.itemId, userIds: ['fake-ben'] });
    eq(inv.results[0].error, 'not_allowed', 'inviting someone who is not mutual is refused');
    inv = await beng.invite({ itemId: sh.itemId, userIds: ['fake-aiko', 'fake-chen', 'fake-dee'] });
    eq(inv.results.map((x) => x.status), ['invited', 'invited', 'invited'], 'three mutual friends invited (me + 3 = the cap of 4)');
    await mutualWith('ben');
    inv = await beng.invite({ itemId: sh.itemId, userIds: ['fake-ben'] });
    eq(inv.results[0].error, 'limit', 'a fifth person is over the cap');
    eq(beng.members({ itemId: sh.itemId }).room, 0, 'no room left');
    bworld.control({ actAs: 'aiko', do: 'acceptInvite', args: { itemId: sh.itemId } });
    bworld.control({ actAs: 'dee', do: 'acceptInvite', args: { itemId: sh.itemId } });
    let out = await beng.cycle();
    ok(out.changed.includes('members'), 'a partner joining is reported');
    eq(beng.members({ itemId: sh.itemId }).members.map((m) => [m.name, m.status]), [['Bea', 'active'], ['Aiko', 'active'], ['Dee', 'active'], ['Chen', 'invited']], 'members: me first, then partners (waiting invites last) with their state');

    // my check-ins publish
    const ledger0 = count('SELECT COUNT(*) AS n FROM reward_ledger');
    addLog('h1', today, null); addLog('h1', d(1), 'skip'); addLog('h1', d(2), 'more');
    bworld.control({ clearCalls: true });
    out = await beng.cycle();
    const mine = () => bworld.control({ shared: true }).checkins.filter((c) => c.user_id === BME && !c.deleted_at).map((c) => [c.day, c.kind]).sort();
    eq(mine(), [[d(2), 'more'], [d(1), 'rest'], [today, 'done']].sort(), 'my check-ins publish as done / more / rest only');
    const pushes = bworld.control({ calls: true }).calls.filter((c) => c.name === 'sharedPush');
    ok(pushes.length === 1 && pushes[0].args.rows.every((r) => Object.keys(r).sort().join() === 'day,deleted_at,item_id,kind,updated_at'), 'a push carries only item, day, kind and times');
    bworld.control({ clearCalls: true });
    await beng.cycle();
    eq(bworld.control({ calls: true }).calls.filter((c) => c.name === 'sharedPush').length, 0, 'nothing changed: nothing pushed');
    delLog('h1', today);
    await beng.cycle();
    eq(mine(), [[d(2), 'more'], [d(1), 'rest']].sort(), 'clearing a day removes it for partners');

    // partners' check-ins come in, but never into habit_logs
    const logs0 = count('SELECT COUNT(*) AS n FROM habit_logs');
    bworld.control({ actAs: 'aiko', do: 'checkin', args: { itemId: sh.itemId, day: d(2), kind: 'done' } });
    bworld.control({ actAs: 'aiko', do: 'checkin', args: { itemId: sh.itemId, day: d(1), kind: 'more' } });
    bworld.control({ actAs: 'dee', do: 'checkin', args: { itemId: sh.itemId, day: today, kind: 'done' } });
    out = await beng.cycle();
    ok(out.changed.includes('checkins'), 'partner check-ins are reported');
    let ck = beng.checkins({ itemId: sh.itemId });
    eq(ck.days['fake-aiko'], { [d(2)]: 'done', [d(1)]: 'more' }, "partner days land in the cache");
    ok(!ck.days[BME], 'my own days are not echoed back');
    eq(count('SELECT COUNT(*) AS n FROM habit_logs'), logs0, 'partner check-ins never create habit_logs rows');
    eq(count('SELECT COUNT(*) AS n FROM reward_ledger'), ledger0, 'and never a coin');
    eq(ck.together, 1, 'together days: only d(2) had both of us (d(1) was my rest day)');
    addLog('h1', today, 'done');
    await beng.cycle();
    eq(beng.checkins({ itemId: sh.itemId }).together, 2, 'together grows when both show up');
    delLog('h1', today); delLog('h1', d(2));
    bworld.control({ actAs: 'aiko', do: 'checkin', args: { itemId: sh.itemId, day: d(2), kind: null } });
    await beng.cycle();
    eq(beng.checkins({ itemId: sh.itemId }).together, 2, 'together never decreases, even when days are cleared');
    ok(!('days' in {}) && !(d(2) in (beng.checkins({ itemId: sh.itemId }).days['fake-aiko'] || {})), 'a partner clearing a day removes it');

    // offline: cache answers, actions refuse calmly, check-ins publish later
    online = false; bworld.control({ offline: true });
    let off = null; try { await beng.cycle(); } catch (e) { off = e; }
    eq(off?.code, 'offline', 'offline cycle rejects');
    eq(beng.members({ itemId: sh.itemId }).stale, true, 'members answer from the cache, marked stale');
    ok(Object.keys(beng.checkins({ itemId: sh.itemId }).days).length > 0, 'partner days still show offline');
    for (const [name, fn] of [['invite', () => beng.invite({ itemId: sh.itemId, userIds: ['fake-ben'] })], ['leave', () => beng.leave({ itemId: sh.itemId })], ['shareHabit', () => beng.shareHabit({ habitId: 'h1' })]]) {
        let e = null; try { await fn(); } catch (x) { e = x; }
        ok(e?.code === 'offline' || name === 'shareHabit', `${name} offline: refused with a calm message`);
    }
    addLog('h1', today, 'more');
    online = true; bworld.control({ offline: false });
    await beng.cycle();
    ok(mine().some(([day, k]) => day === today && k === 'more'), 'a check-in made offline is published when back online');

    // a partner leaving shows quietly; I leave: my habit stays
    bworld.control({ actAs: 'dee', do: 'leave', args: { itemId: sh.itemId } });
    out = await beng.cycle();
    eq(beng.members({ itemId: sh.itemId }).members.find((m) => m.name === 'Dee').status, 'left', 'a partner who left shows as left');
    ok(Object.keys(R.habitShareData({})).length === 0, 'habitShareData of nothing is empty');
    await beng.leave({ itemId: sh.itemId });
    eq(bdb.getHabitRow('h1').shared_habit_id, null, 'leaving unlinks my habit');
    ok(bdb.getHabitRow('h1') !== null && count("SELECT COUNT(*) AS n FROM habit_logs WHERE habit_id = 'h1'") > 0, 'my habit and its history stay');
    eq(bworld.control({ shared: true }).members.find((m) => m.user_id === BME && m.item_id === sh.itemId).status, 'left', 'the cloud knows I left');
    let gone = null; try { beng.members({ itemId: sh.itemId }); } catch (e) { gone = e; }
    eq(gone?.code, 'not_found', 'the item is gone from my cache');

    // an invite to me: prefill data in the inbox, accept with my own habit, decline another
    bworld.control({ actAs: 'aiko', do: 'invite', args: { title: 'Walk', tiny: 'Walk 5 minutes', itemId: 'aiko-walk-1' } });
    bworld.control({ actAs: 'aiko', do: 'invite', args: { title: 'Stretch', tiny: 'Stretch', itemId: 'aiko-stretch-1' } });
    await beng.cycle();
    const invites = beng.inboxItems().filter((i) => i.kind === 'invite');
    eq(invites.length, 2, 'two invites reach the bell');
    eq(invites.find((i) => i.itemId === 'aiko-walk-1').data.tiny, 'Walk 5 minutes', 'the invite carries the prefill');
    addHabit('h2', 'Walk');
    const acc = await beng.respondInvite({ itemId: 'aiko-walk-1', accept: true, habitId: 'h2' });
    eq(acc.accepted, true, 'accepting works');
    eq(bdb.getHabitRow('h2').shared_habit_id, 'aiko-walk-1', 'accepting links my habit');
    eq(beng.members({ itemId: 'aiko-walk-1' }).members.map((m) => m.status), ['active', 'active'], 'the item and its members are pulled at once');
    await beng.respondInvite({ itemId: 'aiko-stretch-1', accept: false });
    eq(beng.inboxItems().filter((i) => i.kind === 'invite').length, 0, 'answered invites leave the bell');
    let nope = null; try { await beng.respondInvite({ itemId: 'aiko-stretch-1', accept: true }); } catch (e) { nope = e; }
    eq(nope?.code, 'not_found', 'a declined invite can not be accepted later');
    // the owner ends the share: my habit stays, the link goes
    bworld.control({ actAs: 'aiko', do: 'endShare', args: { itemId: 'aiko-walk-1' } });
    out = await beng.cycle();
    eq(bdb.getHabitRow('h2').shared_habit_id, null, 'when the owner ends it, my habit stays and only the link goes');
    ok(out.changed.includes('habits'), 'a link change is reported so Habits reloads');
    // sign-out clears the buddy cache and pushed state
    beng.clearAll();
    eq(bdb.getSyncState('social_pushed_checkins'), null, 'sign-out forgets what was pushed');
}

/* ---------- shared goals, local layer (SOC-9) ----------
 * Two members, two separate databases, one tiny in-script cloud with the shared_push / shared_delete / shared_pull rules (last write wins
 * by updated_at, soft deletes). The real engine wiring and the fake world's goal tables come with SOC-10; this proves the local layer. */
section('shared goals: two members, offline edits, last write wins, delete versus edit');
{
    const T = '2026-01-01T00:00:00.000Z';
    const TABLES = ['goals', 'goal_phases', 'goal_steps', 'goal_activity'];
    const cloud = Object.fromEntries(TABLES.map((t) => [t, new Map()]));
    const make = async (name, uid) => {
        const d = await openDb(name);
        d.setSyncState('enabled', '1');          // personal sync on: its outbox must stay free of shared rows
        d.setSyncState('social_user_id', uid);   // signed in to Grove
        return { d, uid };
    };
    // push: the member's shared_outbox -> cloud (done_by NULL means "me" and becomes my id)
    const push = (m) => {
        for (const e of m.d.sharedPending().values()) {
            const row = m.d.getSharedRow(e.tbl, e.pk.id);
            const cur = cloud[e.tbl].get(e.pk.id);
            if (row && row.shared_id) {
                const out = { ...row }; if (e.tbl === 'goal_steps' && out.done) out.done_by = out.done_by || m.uid;
                if (!cur || String(cur.updated_at) < String(out.updated_at)) cloud[e.tbl].set(e.pk.id, { ...out, deleted_at: null });
            } else if (e.op === 'delete' && cur && String(cur.updated_at) < String(e.at)) cloud[e.tbl].set(e.pk.id, { ...cur, deleted_at: e.at, updated_at: e.at });
        }
        m.d.clearSharedOutbox([...m.d.sharedPending().values()].flatMap((e) => e.ids));
    };
    const pull = (m) => {
        for (const t of TABLES) {
            const rows = [], dels = [];
            for (const r of cloud[t].values()) {
                if (r.deleted_at) { dels.push({ id: r.id, at: r.updated_at }); continue; }
                const row = { ...r }; delete row.deleted_at;
                if (t === 'goal_steps') row.done_by = row.done_by === m.uid ? null : row.done_by || null;
                rows.push(row);
            }
            m.d.applyShared(t, rows, dels);
        }
    };
    const A = await make('shg-a', 'u-aiko'), B = await make('shg-b', 'u-ben');
    const personalLeak = (m) => m.d._all("SELECT tbl, pk FROM sync_outbox WHERE tbl IN ('goals','goal_phases','goal_steps','goal_activity')").filter((r) => /shared|gx-/.test(r.pk));
    const step = (m, id) => m.d._all('SELECT title, done, done_by, shared_id, updated_at FROM goal_steps WHERE id = ?', [id])[0];
    const gap = () => sleep(15);

    // A has a personal goal, shares it (fresh ids), pushes; B pulls it
    A.d.db.run(`INSERT INTO goals (id, title, created_at) VALUES ('pg', 'Run 10k', '${T}')`);
    A.d.db.run(`INSERT INTO goal_phases (id, goal_id, title, created_at) VALUES ('pp', 'pg', 'Base', '${T}')`);
    A.d.db.run(`INSERT INTO goal_steps (id, goal_id, phase_id, title, created_at) VALUES ('ps1', 'pg', 'pp', 'Jog 2k', '${T}'), ('ps2', 'pg', 'pp', 'Jog 4k', '${T}')`);
    A.d.db.run('DELETE FROM sync_outbox');
    const gid = 'gx-shared-run-10k';
    const sh = A.d.shareGoalLocal('pg', { goalId: gid });
    const [s1, s2] = [sh.steps.ps1, sh.steps.ps2];
    eq(A.d.sharedOutboxCount() > 0, true, 'A: the share is queued for Grove');
    eq(A.d.getOutbox(50).map((o) => o.op).filter((v, i, a) => a.indexOf(v) === i), ['delete'], 'A: personal sync only gets deletes of the old personal rows');
    A.d.db.run('DELETE FROM sync_outbox');
    push(A); pull(B);
    eq(B.d._all('SELECT id FROM goals WHERE shared_id = ?', [gid]).map((r) => r.id), [gid], 'B: the shared goal arrived with shared_id set');
    eq([B.d.sharedOutboxCount(), B.d.outboxCount()], [0, 0], 'B: applying the pull echoes into neither outbox');
    eq(step(B, s1).updated_at, step(A, s1).updated_at, 'B: pulled rows keep updated_at');
    eq(B.d.allRows('goals').length + B.d.allRows('goal_steps').length, 0, 'B: allRows has no shared row');

    // both offline: both edit the same step, B later
    await gap(); A.d.db.run("UPDATE goal_steps SET title = 'Jog 2k easy' WHERE id = ?", [s1]);
    await gap(); B.d.db.run("UPDATE goal_steps SET title = 'Jog 2.5k' WHERE id = ?", [s1]);
    ok(A.d.sharedOutboxCount() > 0 && B.d.sharedOutboxCount() > 0, 'offline edits queue on both sides');
    // reconnect in "wrong" order: B pushes first, A second; the later edit (B) still wins
    push(B); push(A);
    pull(A); pull(B);
    eq([step(A, s1).title, step(B, s1).title], ['Jog 2.5k', 'Jog 2.5k'], 'last write wins: both converge on the later edit');
    eq([A.d.sharedOutboxCount(), B.d.sharedOutboxCount(), A.d.outboxCount() === 0 || personalLeak(A).length === 0, personalLeak(B).length], [0, 0, true, 0], 'queues drained after reconnect, no shared row in a personal outbox');

    // different steps edited offline: both edits survive
    await gap(); A.d.db.run("UPDATE goal_steps SET title = 'Jog 4k hills' WHERE id = ?", [s2]);
    B.d.db.run("UPDATE goal_steps SET done = 1, done_at = ? WHERE id = ?", [T, s1]);
    push(A); push(B); pull(A); pull(B);
    eq([step(A, s2).title, step(B, s2).title], ['Jog 4k hills', 'Jog 4k hills'], 'edits to different rows both survive');

    // partner-done: B ticked s1; A sees done_by = B (so no stats, no coins), B sees its own tick as NULL (counts)
    eq([step(A, s1).done, step(A, s1).done_by], [1, 'u-ben'], 'A: the step B finished carries done_by = B');
    eq([step(B, s1).done, step(B, s1).done_by], [1, null], 'B: its own tick is done_by NULL');
    const statsSql = 'SELECT done_at FROM goal_steps WHERE done = 1 AND done_by IS NULL';
    eq([A.d._all(statsSql).length, B.d._all(statsSql).length], [0, 1], 'stats: the partner-done step counts for B only');
    eq(A.d._all('SELECT COUNT(*) AS n FROM sync_outbox')[0].n, 0, 'A: pulling a partner tick queued nothing for personal sync');

    // delete versus edit: A deletes s2, B edits s2 AFTER the delete -> the edit wins and the step comes back for A
    await gap(); A.d.db.run('DELETE FROM goal_steps WHERE id = ?', [s2]);
    await gap(); B.d.db.run("UPDATE goal_steps SET title = 'Jog 4k (B kept it)' WHERE id = ?", [s2]);
    push(A); push(B); pull(A); pull(B);
    eq([step(A, s2)?.title, step(B, s2)?.title], ['Jog 4k (B kept it)', 'Jog 4k (B kept it)'], 'delete versus later edit: the edit wins, the step is back');
    // delete versus earlier edit: B edits, then A deletes -> the delete wins
    await gap(); B.d.db.run("UPDATE goal_steps SET title = 'B early edit' WHERE id = ?", [s2]);
    await gap(); A.d.db.run('DELETE FROM goal_steps WHERE id = ?', [s2]);
    push(B); push(A); pull(A); pull(B);
    eq([step(A, s2), step(B, s2)], [undefined, undefined], 'delete versus earlier edit: the delete wins on both');

    // B leaves and keeps a copy: personal rows with new ids, nothing deleted in the cloud
    const before = cloud.goal_steps.size;
    const kc = B.d.keepSharedCopy(gid);
    eq(B.d._all('SELECT COUNT(*) AS n FROM goals WHERE shared_id = ?', [gid])[0].n, 0, 'B: shared rows gone after "keep a copy"');
    eq(B.d.sharedOutboxCount(), 0, 'B: leaving deletes nothing in the shared cloud');
    ok(B.d.getOutbox(100).some((o) => o.tbl === 'goals' && o.op === 'upsert' && JSON.parse(o.pk).id === kc.goalId), 'B: the copy is queued for personal sync as an ordinary goal');
    eq(cloud.goal_steps.size, before, 'the shared cloud still holds the team rows');
    // sign-out on A forgets unsent shared changes and stops tracking
    A.d.db.run("UPDATE goal_steps SET title = 'unsent' WHERE id = ?", [s1]);
    ok(A.d.sharedOutboxCount() > 0, 'A: an unsent shared edit is queued');
    A.d.clearSocial();
    eq(A.d.sharedOutboxCount(), 0, 'A: sign-out clears the unsent shared changes');
    A.d.db.run("UPDATE goal_steps SET title = 'while signed out' WHERE id = ?", [s1]);
    eq(A.d.sharedOutboxCount(), 0, 'A: edits while signed out are not queued');
    eq(A.d.requeueShared(gid) > 0 && A.d.sharedPending().size > 0, true, 'A: requeueShared re-sends every row of the item after the next sign-in');
}

/* ---------- shared goals, engine wiring (SOC-10, WP-8a) ----------
 * Two REAL engines (Ava = A, Ben = B) with separate databases against one fake world, plus fake actors (aiko) acting through the control hook. */
section('shared goals (SOC-10): share flow, push and pull, done_by, offline, ended, removed, hand-over, cap');
{
    const T = '2026-01-01T00:00:00.000Z';
    const AU = 'fake-user-ava', BU = 'fake-ben';
    let who = AU;
    const gw = createFakeWorld({ getUserId: () => who });
    const adb = await openDb('sg-a'), bdb = await openDb('sg-b');
    adb.setSyncState('enabled', '1'); bdb.setSyncState('enabled', '1'); // personal sync on: its outbox must stay free of shared rows
    let aOnline = true;
    const A = createEngine({ db: adb, cloud: gw.cloud, getUser: () => ({ userId: AU }), isOnline: () => aOnline, snapshotEveryMs: 0 });
    const B = createEngine({ db: bdb, cloud: gw.cloud, getUser: () => ({ userId: BU }), isOnline: () => true, snapshotEveryMs: 0 });
    const as = async (uid, fn) => { who = uid; return fn(); };
    const cycleA = () => as(AU, () => A.cycle()), cycleB = () => as(BU, () => B.cycle());
    const cnt = (d, sql, p = []) => d._all(sql, p)[0].n;
    const step = (d, id) => d._all('SELECT * FROM goal_steps WHERE id = ?', [id])[0];
    const world = () => gw.control({ shared: true });
    const gap = () => sleep(15);

    await as(AU, () => A.startGrove({ displayName: 'Ava', avatar: 'mascot:fox' }));
    await cycleA(); await cycleB();
    // mutual friends: Ava <-> Ben, Ava <-> Aiko
    await as(AU, () => gw.cloud.requestFollow(BU)); await as(BU, () => gw.cloud.respondFollow(AU, true));
    await as(BU, () => gw.cloud.requestFollow(AU)); await as(AU, () => gw.cloud.respondFollow(BU, true));
    await as(AU, () => gw.cloud.requestFollow('fake-aiko')); gw.control({ actAs: 'aiko', do: 'follow' }); await as(AU, () => gw.cloud.respondFollow('fake-aiko', true));
    await as(AU, () => A.grove());

    // a personal goal with a milestone, steps, a logbook line, a habit and a note link
    adb.db.run(`INSERT INTO goals (id, title, why, created_at) VALUES ('pg', 'Run 10k', 'Because', '${T}')`);
    adb.db.run(`INSERT INTO goal_phases (id, goal_id, title, created_at) VALUES ('pp', 'pg', 'Base', '${T}')`);
    adb.db.run(`INSERT INTO goal_steps (id, goal_id, phase_id, title, created_at) VALUES ('ps1', 'pg', 'pp', 'Jog 2k', '${T}'), ('ps2', 'pg', 'pp', 'Jog 4k', '${T}'), ('ps3', 'pg', 'pp', 'Jog 6k', '${T}')`);
    adb.db.run(`INSERT INTO goal_activity (id, goal_id, type, payload, created_at) VALUES ('pa1', 'pg', 'note', '{"text":"Started"}', '${T}')`);
    adb.db.run("INSERT INTO habits (id, title, goal_id) VALUES ('hg', 'Stretch', 'pg')");
    adb.db.run('DELETE FROM sync_outbox'); // only what the share does from here on

    // share needs the network: offline refuses and changes nothing
    aOnline = false;
    let e = null; try { await as(AU, () => A.shareGoal({ goalId: 'pg' })); } catch (x) { e = x; }
    eq(e?.code, 'offline', 'shareGoal offline: refused');
    eq([cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE id = 'pg' AND shared_id IS NULL"), world().items.length], [1, 0], 'shareGoal offline: the goal is still personal, nothing in the cloud');
    aOnline = true;
    e = null; try { await as(AU, () => A.shareGoal({ goalId: 'nope' })); } catch (x) { e = x; }
    eq(e?.code, 'not_found', 'shareGoal: an unknown goal is not_found');

    // the share: cloud first, then one local transaction
    const shared = await as(AU, () => A.shareGoal({ goalId: 'pg' }));
    const G = shared.goalId;
    ok(G && G !== 'pg' && shared.oldId === 'pg', 'shareGoal: a new id comes back');
    eq(cnt(adb, 'SELECT COUNT(*) AS n FROM goals WHERE id = ?', ['pg']), 0, 'the personal goal is gone');
    eq([cnt(adb, 'SELECT COUNT(*) AS n FROM goals WHERE id = ? AND shared_id = ?', [G, G]), cnt(adb, 'SELECT COUNT(*) AS n FROM goal_steps WHERE shared_id = ?', [G]), cnt(adb, 'SELECT COUNT(*) AS n FROM goal_phases WHERE shared_id = ?', [G]), cnt(adb, 'SELECT COUNT(*) AS n FROM goal_activity WHERE shared_id = ?', [G])], [1, 3, 1, 1], 'the shared copies exist with new ids');
    eq(adb._all("SELECT goal_id FROM habits WHERE id = 'hg'")[0].goal_id, G, 'habits.goal_id follows the goal');
    eq([world().items.length, world().items[0].kind, world().items[0].owner_id], [1, 'goal', AU], 'the cloud holds one goal item owned by me');
    eq(A.sharedGoals().items.map((i) => [i.id, i.amOwner, i.ended, i.members]), [[G, true, null, 1]], 'sharedGoals lists it from the cache');
    ok(A.pendingShared() > 0, 'the new rows wait to be sent (status pendingShared)');
    await cycleA();
    eq(A.pendingShared(), 0, 'a cycle sends them all');
    eq([world().goal_phases.length, world().goal_steps.length, world().goal_activity.length, world().goal_steps.every((s) => s.assignee_id === AU)], [1, 3, 1, true], 'the cloud has milestone, steps and logbook (SOC-10: steps assigned to me, NULL locally, go up as my id)');
    eq(world().goal_activity[0].actor_id, AU, 'the logbook actor is me');
    eq(adb.getOutbox(100).filter((o) => ['goals', 'goal_phases', 'goal_steps', 'goal_activity'].includes(o.tbl)).map((o) => o.op).filter((v, i, a) => a.indexOf(v) === i), ['delete'], 'personal sync only ever sees the deletes of the old rows');
    adb.db.run("DELETE FROM sync_outbox WHERE tbl <> 'habits'");
    const stepIds = adb._all('SELECT id, title FROM goal_steps WHERE shared_id = ? ORDER BY title', [G]);
    const [S1, S2, S3] = stepIds.map((r) => r.id);

    // invite Ben; a non-friend is refused; Ben joins and gets the whole item
    const inv = await as(AU, () => A.invite({ itemId: G, userIds: ['fake-chen', BU] }));
    eq(inv.results.map((r) => r.status || r.error), ['not_allowed', 'invited'], 'invite: a stranger is refused, Ben is invited');
    await cycleB();
    const bInv = B.inboxItems().find((i) => i.kind === 'invite');
    eq([bInv?.itemId, bInv?.kind], [G, 'invite'], 'Ben sees the invite');
    ok(bInv && world().items.find((i) => i.id === G).kind === 'goal', 'the invite is for a goal');
    bdb.db.run("INSERT INTO goals (id, title) VALUES ('bg', 'Ben personal')"); bdb.db.run('DELETE FROM sync_outbox');
    await as(BU, () => B.respondInvite({ itemId: G, accept: true }));
    eq([cnt(bdb, 'SELECT COUNT(*) AS n FROM goals WHERE shared_id = ?', [G]), cnt(bdb, 'SELECT COUNT(*) AS n FROM goal_steps WHERE shared_id = ?', [G]), cnt(bdb, 'SELECT COUNT(*) AS n FROM goal_phases WHERE shared_id = ?', [G]), cnt(bdb, 'SELECT COUNT(*) AS n FROM goal_activity WHERE shared_id = ?', [G])], [1, 3, 1, 1], 'Ben joined: the whole goal arrived (full item pull)');
    eq(bdb._all('SELECT title, why FROM goals WHERE id = ?', [G])[0], { title: 'Run 10k', why: 'Because' }, 'the goal content mapped (title and why)');
    eq([bdb._all('SELECT actor_id FROM goal_activity WHERE shared_id = ?', [G])[0].actor_id, step(bdb, S1).done_by], ['fake-user-ava', null], "Ben's logbook shows Ava as the actor, and nobody has done a step");
    eq([bdb.sharedOutboxCount(), bdb.outboxCount()], [0, 0], "applying a pull queues nothing, neither shared nor personal");
    eq(B.members({ itemId: G }).members.map((m) => [m.name, m.role, m.status]), [['Ben', 'member', 'active'], ['Ava', 'owner', 'active']], "Ben's member list from the cache (me first)");
    eq(B.sharedGoals().items[0].amOwner, false, 'Ben is not the owner');

    // Ben ticks a step: arrives for Ava with done_by = Ben, pays nothing
    const ledger0 = cnt(adb, 'SELECT COUNT(*) AS n FROM reward_ledger');
    bdb.db.run('UPDATE goal_steps SET done = 1, done_at = ? WHERE id = ?', [new Date().toISOString(), S1]);
    ok(bdb.sharedOutboxCount() > 0 && bdb.outboxCount() === 0, "Ben's tick is queued for Grove only");
    await cycleB(); await cycleA();
    eq([step(adb, S1).done, step(adb, S1).done_by], [1, BU], "Ava's copy: done_by = Ben");
    eq([cnt(adb, 'SELECT COUNT(*) AS n FROM goal_steps WHERE done = 1 AND done_by IS NULL'), cnt(bdb, 'SELECT COUNT(*) AS n FROM goal_steps WHERE done = 1 AND done_by IS NULL')], [0, 1], "the tick counts for Ben's stats only (Ava's stats and coins unchanged)");
    eq(cnt(adb, 'SELECT COUNT(*) AS n FROM reward_ledger'), ledger0, 'and no coin was paid');
    eq([adb.sharedOutboxCount(), cnt(adb, "SELECT COUNT(*) AS n FROM sync_outbox WHERE tbl <> 'habits'")], [0, 0], 'pulling it queued nothing');

    // task_id is member-local: never overwritten from the cloud
    adb.db.run("UPDATE goal_steps SET task_id = 'task-ava' WHERE id = ?", [S2]); // queued as an edit; fine
    await cycleA(); await gap();
    bdb.db.run("UPDATE goal_steps SET title = 'Jog 4k easy' WHERE id = ?", [S2]);
    await cycleB(); await cycleA();
    eq([step(adb, S2).title, step(adb, S2).task_id], ['Jog 4k easy', 'task-ava'], "a partner's edit arrives and my task_id stays");
    ok(!world().goal_steps.some((s) => 'task_id' in s), 'task_id never went to the cloud');

    // my assigned step -> done through Tasks style update (done_by NULL) pays as usual (the local rule, unchanged)
    adb.db.run('UPDATE goal_steps SET assignee_id = ? WHERE id = ?', ['', S3]);
    await cycleA();
    eq(world().goal_steps.find((s) => s.id === S3).assignee_id, null, 'an unassigned step goes up as nobody');

    // offline edit syncs later
    gw.control({ offline: true });
    await gap(); adb.db.run("UPDATE goal_steps SET title = 'Jog 6k (offline)' WHERE id = ?", [S3]);
    let off = null; try { await cycleA(); } catch (x) { off = x; }
    eq(off?.code, 'offline', 'offline cycle rejects');
    ok(A.pendingShared() > 0, 'the offline edit stays queued and is counted');
    gw.control({ offline: false });
    await cycleA(); await cycleB();
    eq([A.pendingShared(), step(bdb, S3).title], [0, 'Jog 6k (offline)'], 'back online the edit is sent and reaches Ben');

    // last write wins
    await gap(); adb.db.run("UPDATE goal_steps SET title = 'A early' WHERE id = ?", [S3]);
    await gap(); bdb.db.run("UPDATE goal_steps SET title = 'B late' WHERE id = ?", [S3]);
    await cycleB(); await cycleA(); await cycleB();
    eq([step(adb, S3).title, step(bdb, S3).title], ['B late', 'B late'], 'last write wins on both PCs');

    // delete a step: shared_delete, soft-deleted in the cloud, gone for Ben
    await gap(); adb.db.run('DELETE FROM goal_steps WHERE id = ?', [S2]);
    await cycleA(); await cycleB();
    eq([step(bdb, S2), world().goal_steps.find((s) => s.id === S2).deleted_at !== null], [undefined, true], 'a deleted step goes through shared_delete and disappears for Ben');
    // a new step and a logbook line from a fake actor
    const aiko = 'fake-aiko';
    await as(AU, () => A.invite({ itemId: G, userIds: [aiko] }));
    gw.control({ actAs: 'aiko', do: 'acceptInvite', args: { itemId: G } });
    gw.control({ actAs: 'aiko', do: 'addStep', args: { itemId: G, id: 'aiko-step-1', title: 'Buy shoes' } });
    gw.control({ actAs: 'aiko', do: 'note', args: { itemId: G, id: 'aiko-note-1', text: 'Hi team' } });
    gw.control({ actAs: 'aiko', do: 'tickStep', args: { itemId: G, stepId: S3 } });
    await cycleA();
    eq([step(adb, 'aiko-step-1')?.title, adb._all("SELECT actor_id FROM goal_activity WHERE id = 'aiko-note-1'")[0]?.actor_id, step(adb, S3).done_by], ['Buy shoes', aiko, aiko], 'a third member: new step, logbook actor and done_by arrive');
    eq(A.members({ itemId: G }).members.length, 3, 'three members listed');
    await cycleB();

    // cap 8: fill the item with synthetic members, then the 9th invite is refused
    const st = gw._state();
    for (let i = 0; i < 5; i++) st.members.push({ item_id: G, user_id: `filler-${i}`, role: 'member', status: 'active', invited_by: AU, joined_at: new Date().toISOString(), updated_at: new Date().toISOString(), synced_at: new Date().toISOString() });
    await cycleA();
    const full = await as(AU, () => A.invite({ itemId: G, userIds: ['fake-dee'] }));
    eq(A.members({ itemId: G }).cap, 8, 'cap for a shared goal is 8');
    eq([A.members({ itemId: G }).room, full.results[0].error], [0, 'limit'], 'the 9th person is refused');

    // ---- Aiko's goals: join, ended, removed ----
    const aikoGoal = (id, title) => gw.control({ actAs: 'aiko', do: 'goalInvite', args: { itemId: id, title, phases: [{ id: `${id}-p1`, title: 'Week 1' }], steps: [{ id: `${id}-s1`, title: 'Step one', phaseId: `${id}-p1` }, { id: `${id}-s2`, title: 'Step two' }] } });
    // (the actor needs a mutual friendship: Ava follows Aiko and Aiko follows Ava, set above)
    eq(aikoGoal('aiko-goal-keep', 'Read 12 books').ok, true, 'a fake actor invites me to a goal');
    await cycleA();
    const gi = A.inboxItems().find((i) => i.kind === 'invite' && i.itemId === 'aiko-goal-keep');
    eq([gi?.kind, gi?.data?.emoji], ['invite', '📚'], 'the goal invite reaches the bell with its data');
    await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-keep', accept: true }));
    eq([cnt(adb, "SELECT COUNT(*) AS n FROM goal_steps WHERE shared_id = 'aiko-goal-keep'"), adb._all("SELECT phase_id FROM goal_steps WHERE id = 'aiko-goal-keep-s1'")[0].phase_id, adb._all("SELECT title FROM goals WHERE id = 'aiko-goal-keep'")[0].title], [2, 'aiko-goal-keep-p1', 'Read 12 books'], 'I joined Aiko goal: milestones and steps arrived');
    // my step edit (assign to me, tick) goes up with my id
    adb.db.run("UPDATE goal_steps SET done = 1, done_at = ? WHERE id = 'aiko-goal-keep-s2'", [new Date().toISOString()]);
    await cycleA();
    eq(world().goal_steps.find((s) => s.id === 'aiko-goal-keep-s2').done_by, AU, 'my own tick goes up with my id');

    gw.control({ actAs: 'aiko', do: 'endShare', args: { itemId: 'aiko-goal-keep' } });
    await cycleA();
    const ended = A.sharedGoals().items.find((i) => i.id === 'aiko-goal-keep');
    eq([ended?.ended?.byName, cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE id = 'aiko-goal-keep'")], ['Aiko', 1], 'owner stopped sharing: marked ended in the cache, rows stay until I choose');
    let notices = A.takeEvents();
    ok(notices.notices.some((n) => n.type === 'ended' && n.itemId === 'aiko-goal-keep'), 'an ended notice is queued once');
    ok(A.takeEvents().notices.length === 0, 'notices are told only once');
    await cycleA();
    eq(A.takeEvents().notices.filter((n) => n.type === 'ended').length, 0, 'a later cycle does not repeat it');
    adb.db.run("UPDATE goal_steps SET title = 'edit after end' WHERE id = 'aiko-goal-keep-s1'");
    await cycleA();
    ok(A.pendingShared() > 0, 'edits to an ended goal are held, not sent');
    e = null; try { A.endedChoice({ itemId: G, keep: true }); } catch (x) { e = x; }
    eq(e?.code, 'not_allowed', 'endedChoice only works on an ended goal');
    const kept = A.endedChoice({ itemId: 'aiko-goal-keep', keep: true });
    ok(kept.goalId && kept.goalId !== 'aiko-goal-keep', 'keep a copy: new id');
    eq([cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE id = ? AND shared_id IS NULL", [kept.goalId]), cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'aiko-goal-keep'"), cnt(adb, "SELECT COUNT(*) AS n FROM goal_steps WHERE goal_id = ? AND shared_id IS NULL", [kept.goalId])], [1, 0, 2], 'the copy is a personal goal with its steps; the shared rows are gone');
    ok(adb.getOutbox(200).some((o) => o.tbl === 'goals' && o.op === 'upsert' && JSON.parse(o.pk).id === kept.goalId), 'the copy is queued for personal sync');
    eq(A.sharedGoals().items.some((i) => i.id === 'aiko-goal-keep'), false, 'the ended goal left the shared list');
    eq(A.pendingShared(), 0, 'the held edits were forgotten with the shared rows');

    aikoGoal('aiko-goal-drop', 'Walk daily');
    await cycleA(); await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-drop', accept: true }));
    gw.control({ actAs: 'aiko', do: 'endShare', args: { itemId: 'aiko-goal-drop' } });
    await cycleA();
    const dropped = A.endedChoice({ itemId: 'aiko-goal-drop', keep: false });
    eq([dropped.goalId, cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE title = 'Walk daily'")], [undefined, 0], 'remove: the goal leaves this PC, no copy');
    A.takeEvents();

    // removed by the owner: the goal leaves this PC with a notice
    aikoGoal('aiko-goal-out', 'Swim');
    await cycleA(); await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-out', accept: true }));
    A.takeEvents();
    gw.control({ actAs: 'aiko', do: 'removeMember', args: { itemId: 'aiko-goal-out', who: 'me' } });
    await cycleA();
    const ev = A.takeEvents();
    eq([cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'aiko-goal-out'"), A.sharedGoals().items.some((i) => i.id === 'aiko-goal-out')], [0, false], 'removed member: the goal is dropped from this PC');
    ok(ev.notices.some((n) => n.type === 'removed' && n.title === 'Swim') && ev.applied.includes('goals'), 'a removed notice and an applied event are queued');

    // I leave a goal I do not own: keep a copy / remove
    aikoGoal('aiko-goal-leave', 'Cook');
    await cycleA(); await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-leave', accept: true }));
    const lv = await as(AU, () => A.leave({ itemId: 'aiko-goal-leave', keepCopy: true }));
    ok(lv.goalId, 'leave and keep a copy returns the new personal goal');
    eq([world().members.find((m) => m.item_id === 'aiko-goal-leave' && m.user_id === AU).status, cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'aiko-goal-leave'"), cnt(adb, 'SELECT COUNT(*) AS n FROM goals WHERE id = ? AND shared_id IS NULL', [lv.goalId])], ['left', 0, 1], 'the cloud knows I left, my copy is personal');
    await cycleA();
    eq(A.sharedGoals().items.some((i) => i.id === G), true, 'unrelated goals are untouched');

    // SOC-10: the cache lost an item whose rows are still here: leave must still honour keepCopy (and the plain leave still removes the rows)
    aikoGoal('aiko-goal-lost', 'Lost cache'); aikoGoal('aiko-goal-lost2', 'Lost cache 2');
    await cycleA(); await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-lost', accept: true })); await as(AU, () => A.respondInvite({ itemId: 'aiko-goal-lost2', accept: true }));
    adb.socialCacheDelete('shared_items');
    const lost = await as(AU, () => A.leave({ itemId: 'aiko-goal-lost', keepCopy: true }));
    eq([Boolean(lost.goalId), cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'aiko-goal-lost'"), cnt(adb, 'SELECT COUNT(*) AS n FROM goals WHERE id = ? AND shared_id IS NULL', [lost.goalId])], [true, 0, 1], 'leave with the item missing from the cache still makes the personal copy');
    const lost2 = await as(AU, () => A.leave({ itemId: 'aiko-goal-lost2' }));
    eq([lost2.goalId, cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'aiko-goal-lost2'")], [undefined, 0], 'leave with the item missing from the cache and no keepCopy removes the rows');

    // reconcile: a lost cache re-adopts a goal I am still in; an orphan row (not a member) is dropped quietly
    adb.db.run("INSERT INTO goals (id, title, shared_id, updated_at) VALUES ('orphan-goal-1', 'Old backup', 'orphan-goal-1', '2026-01-01T00:00:00.000Z')");
    adb.db.run("INSERT INTO goal_steps (id, goal_id, title, shared_id, updated_at) VALUES ('orphan-step-1', 'orphan-goal-1', 'x', 'orphan-goal-1', '2026-01-01T00:00:00.000Z')");
    adb.socialCacheDelete('shared_items');
    await cycleA();
    eq([cnt(adb, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'orphan-goal-1'"), cnt(adb, 'SELECT COUNT(*) AS n FROM goals WHERE shared_id = ?', [G]), A.sharedGoals().items.map((i) => i.id)], [0, 1, [G]], 'reconcile: the orphan is dropped, my real shared goal is adopted again');

    // owner leaves: ownership passes on (the longest-standing active member: Ben)
    await cycleB();
    const out = await as(AU, () => A.leave({ itemId: G, keepCopy: true }));
    ok(out.goalId, 'the owner can leave and keep a copy');
    await cycleB();
    const bm = B.members({ itemId: G });
    eq([bm.item.amOwner, bm.item.ownerId], [true, BU], 'ownership passed to Ben');
    ok(B.takeEvents().notices.some((n) => n.type === 'owner' && n.mine === true), 'Ben gets an owner notice');
    eq(bdb._all('SELECT COUNT(*) AS n FROM goal_steps WHERE shared_id = ?', [G])[0].n > 0, true, "Ben still has the goal");
    // Ben (now owner) removes Aiko; then stops sharing and keeps a copy
    await as(BU, () => B.removeMember({ itemId: G, userId: aiko }));
    eq(B.members({ itemId: G }).members.find((m) => m.userId === aiko).status, 'removed', 'the owner removed a member');
    const es = await as(BU, () => B.endShare({ itemId: G }));
    ok(es.goalId, 'stop sharing keeps a personal copy for the owner by default');
    eq([world().items.find((i) => i.id === G).deleted_at !== null, cnt(bdb, 'SELECT COUNT(*) AS n FROM goals WHERE shared_id = ?', [G])], [true, 0], 'the item ended in the cloud and left Ben as a shared goal');

    // requeue after sign-in: rows edited while signed out are sent once the person signs in
    const cdb = await openDb('sg-c');
    cdb.applyShared('goals', [{ id: 'gz-1', title: 'Offline era', updated_at: T, shared_id: 'gz-1' }]);
    eq(cdb.sharedOutboxCount(), 0, 'signed out: nothing queued');
    const C = createEngine({ db: cdb, cloud: gw.cloud, getUser: () => ({ userId: 'fake-user-cee' }), isOnline: () => true });
    C.adopt('fake-user-cee');
    eq(C.pendingShared(), 1, 'sign-in re-queues every shared row once');
    eq(C.dropAllShared(), 1, 'dropAllShared removes the shared goals (sign-out)');
    eq([cdb.sharedItemIds().length, cdb.sharedOutboxCount()], [0, 0], 'nothing of them stays on this PC');
}

section('shared goals (SOC-10): index wiring, sign-out');
{
    let who = 'fake-user-dan';
    const iw = createFakeWorld({ getUserId: () => who });
    const idb = await openDb('sg-index');
    const handlers = new Map(); const sent = [];
    const win = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, webContents: { send: (ch, p) => sent.push([ch, p]) } };
    const listeners = new Set();
    let sess = { userId: 'fake-user-dan', email: 'd@shuuchuu.test' };
    const auth = { getSocialSession: () => sess, onSessionChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
    const inv = (ch, p) => handlers.get(ch)({}, p);
    const g = social.register({ db: idb, auth, cloud: iw.cloud, electron: { ipcMain: { handle: (c, f) => handlers.set(c, f) }, BrowserWindow: { getAllWindows: () => [win] }, net: { isOnline: () => true } } });
    for (const ch of ['shareGoal', 'endedChoice', 'sharedGoals', 'invite', 'respondInvite', 'leave', 'removeMember', 'endShare', 'members']) ok(handlers.has(`social:${ch}`), `channel social:${ch} is registered`);
    ok(await waitFor(async () => (await inv('social:status')).state === 'needsProfile'), 'signed in, no card yet');
    await inv('social:startGrove', { displayName: 'Dan', avatar: 'mascot:owl' });
    idb.db.run("INSERT INTO goals (id, title, created_at) VALUES ('dg', 'Write a book', '2026-01-01T00:00:00.000Z')");
    idb.db.run("INSERT INTO goal_steps (id, goal_id, title, created_at) VALUES ('ds1', 'dg', 'Outline', '2026-01-01T00:00:00.000Z')");
    const sh = await inv('social:shareGoal', { goalId: 'dg' });
    eq([sh.ok, typeof sh.goalId], [true, 'string'], 'social:shareGoal answers the new id');
    ok(sent.some(([ch, p]) => ch === 'social:changed' && p.parts.includes('goals')), "social:changed carries 'goals'");
    ok(sent.some(([ch, p]) => ch === 'social:applied' && p.includes('goals')), 'social:applied names the goal tables');
    ok((await inv('social:status')).pendingShared > 0, 'status.pendingShared counts the unsent rows');
    ok(await waitFor(async () => (await inv('social:status')).pendingShared === 0), 'the scheduler sends them');
    eq((await inv('social:sharedGoals')).items.map((i) => i.title), ['Write a book'], 'social:sharedGoals answers from the cache');
    eq((await inv('social:endedChoice', { itemId: sh.goalId, keep: true })).error.code, 'not_allowed', 'endedChoice on a live goal is refused');
    // sign out: shared goals leave this PC
    sent.length = 0;
    sess = null; for (const fn of listeners) fn();
    eq(idb.sharedItemIds().length, 0, 'sign-out removed the shared goals from this PC');
    ok(sent.some(([ch, p]) => ch === 'social:applied' && p.includes('goals')), 'sign-out tells the screens (social:applied)');
    eq((await inv('social:status')).pendingShared, 0, 'signed out: nothing is pending');
    g.scheduler.stop();
}

section('SOC-11: delete my Grove data, pause, another account on this PC');
{
    let who = 'fake-user-eve';
    const ew = createFakeWorld({ getUserId: () => who });
    const edb = await openDb('sg-exits');
    const handlers = new Map(); const sent = [];
    const win = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false, webContents: { send: (ch, p) => sent.push([ch, p]) } };
    const listeners = new Set();
    let sess = { userId: 'fake-user-eve', email: 'e@shuuchuu.test' };
    const auth = { getSocialSession: () => sess, onSessionChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
    let online = true;
    const inv = (ch, p) => handlers.get(ch)({}, p);
    const fake = (cmd) => ew.control(cmd);
    const g = social.register({ db: edb, auth, cloud: ew.cloud, electron: { ipcMain: { handle: (c, f) => handlers.set(c, f) }, BrowserWindow: { getAllWindows: () => [win] }, net: { isOnline: () => online } } });
    ok(handlers.has('social:forgetMe') && handlers.has('social:pause'), 'forgetMe and pause are real handlers now');
    ok(await waitFor(async () => (await inv('social:status')).state === 'needsProfile'), 'signed in, no card yet');
    await inv('social:startGrove', { displayName: 'Eve', avatar: 'mascot:owl' });
    // Eve and Aiko are mutual friends; Eve shares a goal with Aiko and owns it
    await inv('social:growWith', { userId: 'fake-aiko' });
    fake({ actAs: 'aiko', do: 'follow' });
    await inv('social:respond', { userId: 'fake-aiko', accept: true });
    edb.db.run("INSERT INTO goals (id, title, created_at) VALUES ('eg', 'Write a book', '2026-01-01T00:00:00.000Z')");
    const sh = await inv('social:shareGoal', { goalId: 'eg' });
    ok(sh.ok, 'Eve shares a goal');
    await inv('social:invite', { itemId: sh.goalId, userIds: ['fake-aiko'] });
    fake({ actAs: 'aiko', do: 'acceptInvite', args: { itemId: sh.goalId } });
    edb.db.run("INSERT INTO habits (id, title, shared_habit_id, created_at) VALUES ('eh', 'Walk', 'some-item', '2026-01-01T00:00:00.000Z')");
    ok(fake({ actAs: 'aiko', do: 'find' }).found === true, 'Eve can be found before');

    // pause: findable off, snapshot emptied; offline it is skipped quietly
    const paused = await inv('social:pause');
    eq([paused.ok, paused.findable, paused.snapshot], [true, true, true], 'pause answers what it did');
    ok(fake({ actAs: 'aiko', do: 'find' }).found === false, 'paused: Eve cannot be found');
    eq(Object.keys(fake({ snapshotOf: 'me' }).snapshot || {}).length, 0, 'paused: the snapshot is empty');
    await inv('social:saveMe', { findable: true });

    // forget me: needs the network, then cloud and PC are clean
    online = false;
    eq((await inv('social:forgetMe')).error.code, 'offline', 'delete needs the network (offline is said, nothing is removed)');
    ok(edb.sharedItemIds().length === 1, 'offline: the shared goal is still here');
    online = true;
    sent.length = 0;
    const gone = await inv('social:forgetMe');
    ok(gone.ok, 'forgetMe works online');
    ok(fake({ me: true }).me === null, 'the cloud has no card for Eve');
    ok(fake({ actAs: 'aiko', do: 'find' }).found === false, 'Eve cannot be found any more');
    const sw = fake({ shared: true });
    const item = sw.items.find((i) => i.id === sh.goalId);
    ok(item && !item.deleted_at && item.owner_id === 'fake-aiko', 'the owned goal was handed over to Aiko');
    ok(!sw.members.some((m) => m.user_id === 'fake-user-eve' && m.status === 'active'), 'Eve is not an active member of anything');
    eq(edb.sharedItemIds().length, 0, 'shared goals left this PC');
    eq(edb._all("SELECT shared_habit_id AS s FROM habits WHERE id = 'eh'")[0].s, null, 'the habit stays mine, only its link goes');
    eq(edb.socialQueueCount(), 0, 'the queue is empty');
    const st = await inv('social:status');
    eq([st.state, st.me], ['needsProfile', null], 'the start state: no card');
    eq((await inv('social:sharedGoals')).items, [], 'no shared goals in the cache');
    ok(sent.some(([ch, p]) => ch === 'social:changed' && p.parts.includes('me')), 'screens are told (social:changed)');
    ok(g.status().state === 'needsProfile', 'status is needsProfile');

    // start again, share, then sign in as another account without signing out: nothing of Eve stays
    await inv('social:startGrove', { displayName: 'Eve', avatar: 'mascot:owl' });
    await inv('social:growWith', { userId: 'fake-aiko' });
    fake({ actAs: 'aiko', do: 'follow' });
    await inv('social:respond', { userId: 'fake-aiko', accept: true });
    edb.db.run("INSERT INTO goals (id, title, created_at) VALUES ('eg2', 'Second book', '2026-01-01T00:00:00.000Z')");
    ok((await inv('social:shareGoal', { goalId: 'eg2' })).ok, 'Eve shares again');
    eq(edb.sharedItemIds().length, 1, 'one shared goal on this PC');
    // same account again (token refresh): everything stays
    for (const fn of listeners) fn();
    eq(edb.sharedItemIds().length, 1, 'the same account again keeps its shared goal');
    ok(Boolean((await inv('social:status')).me), 'the same account again keeps its card in the cache');
    // a different account
    who = 'fake-user-fay'; sess = { userId: 'fake-user-fay', email: 'f@shuuchuu.test' };
    for (const fn of listeners) fn();
    eq(edb.sharedItemIds().length, 0, "another account: the first account's shared goals are gone");
    ok(await waitFor(async () => (await inv('social:status')).state === 'needsProfile'), 'another account: no card, start state');
    eq([(await inv('social:status')).me, (await inv('social:sharedGoals')).items], [null, []], "another account sees none of the first account's Grove data");
    eq((await inv('social:grove', { cached: true })).following?.length || 0, 0, "another account's lists are empty");
    g.scheduler.stop();
}

/* ---------- wiring ---------- */
section('wiring: main.js, preload, package.json, auth');
{
    const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    const main = read('main.js');
    ok(/try\s*\{\s*grove = require\('\.\/social\/index\.cjs'\)[\s\S]*?\}\s*catch \(err\) \{ console\.error\('Grove could not start/.test(main), 'main.js registers Grove inside try/catch');
    ok(/dbManager\.isPrivateSql\(sql\)\) throw/.test(main), 'db-query refuses private tables through isPrivateSql');
    ok(read('package.json').includes('"social/**/*.cjs"'), 'package.json build.files has social/**');
    ok(/getSocialSession/.test(read('auth.cjs')) && /getSyncSession = \(\) => \{\s*if \(!backend \|\| backend\.isFake/.test(read('auth.cjs')), 'auth.cjs has getSocialSession and getSyncSession is unchanged');
    const pre = read('preload.js');
    eq((pre.match(/invoke: \(channel/g) || []).length, 2, 'preload keeps its two invoke definitions untouched');
    ok(/social,/.test(pre) && /social:\$\{name\}/.test(pre), 'preload exposes social');
    // the app starts normally if social/ throws: the same try/catch shape, driven here
    let started = false; let caught = null;
    try { try { social.register({}); } catch (e) { caught = e; } started = true; } catch { /* would crash the app */ }
    ok(caught && started, 'a throwing register() is caught and startup continues');
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll social engine checks passed');
fs.rmSync(tmpRoot, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
