// SYNC-1 Step 4a-2: real-cloud check. Two temp device databases + the real transport (sync/cloud.cjs) against the
// Supabase project in config/cloud.json, signed in as THROWAWAY users only. Never touches %APPDATA%.
//
// You must create two confirmed test users first (see docs/phase-one/briefs/cloud-sync.md, Section 11) and pass them:
//   SYNC_TEST_EMAIL1 / SYNC_TEST_PASSWORD1 / SYNC_TEST_EMAIL2 / SYNC_TEST_PASSWORD2   (emails must end in @shuuchuu.test)
//   node scripts/check-sync-cloud.mjs
// Afterwards delete both users (their rows go with them: user_id references auth.users on delete cascade).
// Never calls signUp (no real emails are sent).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const E = process.env;
const users = [[E.SYNC_TEST_EMAIL1, E.SYNC_TEST_PASSWORD1], [E.SYNC_TEST_EMAIL2, E.SYNC_TEST_PASSWORD2]];
if (users.some(([e, p]) => !e || !p || !/^sync-test-[a-z0-9]+@shuuchuu\.test$/.test(e))) {
    console.error('Set SYNC_TEST_EMAIL1/2 (sync-test-<id>@shuuchuu.test) and SYNC_TEST_PASSWORD1/2 for two throwaway users.');
    process.exit(2);
}
const Module = require('module');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shuuchuu-cloud-check-'));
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

const { createClient } = require('@supabase/supabase-js');
const cfg = require(path.join(root, 'config/cloud.json'));
if (!cfg.SUPABASE_URL.includes('jmplqgwojpnszvpslshd')) { console.error('Refusing to run against any other project.'); process.exit(2); }
const { createEngine } = require(path.join(root, 'sync/engine.cjs'));
const cloudApi = require(path.join(root, 'sync/cloud.cjs'));
const { createDiary } = require(path.join(root, 'sync/diary.cjs'));
const { createMemoryStorage } = require(path.join(root, 'sync/keystore.cjs'));
const settingsSync = require(path.join(root, 'sync/settings.cjs'));

const signIn = async (email, password) => {
    const client = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        realtime: { transport: class NoRealtime { constructor() { throw new Error('no realtime'); } } },
    });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
    return { client, user: { userId: data.user.id, email } };
};

async function openDevice(name) {
    userData = path.join(tmpRoot, name);
    fs.mkdirSync(userData, { recursive: true });
    const file = path.join(root, 'database.cjs');
    delete require.cache[require.resolve(file)];
    const db = require(file);
    await db.init();
    return db;
}
const q = (m, sql, p = []) => { const s = m.db.prepare(sql); s.bind(p); const r = []; while (s.step()) r.push(s.getAsObject()); s.free(); return r; };
const makeDevice = async (name, session) => {
    const db = await openDevice(name);
    const cloud = cloudApi.create(() => session.client);
    const diary = createDiary({ db, cloud, storage: createMemoryStorage() });
    const ctx = { user: session.user };
    const engine = createEngine({ db, cloud, getUser: () => ctx.user, diary });
    return { db, cloud, diary, engine, ctx, name, sync: () => engine.cycle() };
};
const T = (id, t, at) => `INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('${id}', '${t}', '2026-01-01T00:00:00.000Z', '${at}')`;
const title = (d, id) => q(d.db, 'SELECT title FROM tasks WHERE id = ?', [id])[0]?.title;

const { createServer } = await import('vite');
const vite = await createServer({ root, configFile: false, cacheDir: path.join(tmpRoot, '.vite'), logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const s1 = await signIn(...users[0]);
const s2 = await signIn(...users[1]);
console.log(`Signed in as two throwaway users: ${s1.user.userId} and ${s2.user.userId}`);
const A = await makeDevice('A', s1), B = await makeDevice('B', s1);
const MARK = `PLAINTEXT-MARKER-${crypto.randomBytes(5).toString('hex')}`;
console.log(`Diary marker (check the cloud for it with SQL): ${MARK}`);

// ---- 1. create / edit / delete on A shows up on B ----
console.log('Create, edit, delete');
A.db.db.run(T('k1', 'first', '2026-02-01T00:00:00.000Z')); A.db.db.run(T('k2', 'second', '2026-02-01T00:00:00.000Z'));
A.db.db.run("INSERT INTO goals (id, title, priority, created_at, updated_at) VALUES ('g1', 'A goal', 2.0, '2026-02-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z')");
await A.sync(); await B.sync();
eq([title(B, 'k1'), title(B, 'k2')], ['first', 'second'], 'rows created on A appear on B');
eq(q(B.db, "SELECT title FROM goals WHERE id = 'g1'")[0]?.title, 'A goal', 'another table too (bigint column round-trip)');
A.db.db.run("UPDATE tasks SET title = 'first (edited)' WHERE id = 'k1'");
await A.sync(); await B.sync();
eq(title(B, 'k1'), 'first (edited)', 'an edit on A reaches B');
A.db.db.run("DELETE FROM tasks WHERE id = 'k2'");
await A.sync(); await B.sync();
eq(title(B, 'k2'), undefined, 'a delete on A reaches B (soft delete in the cloud)');

// ---- 2. B offline, both edit, then sync: converge, last write wins ----
console.log('Offline edits converge');
B.db.db.run("UPDATE tasks SET title = 'B offline edit', updated_at = '2031-01-01T00:00:00.000Z' WHERE id = 'k1'");
A.db.db.run("UPDATE tasks SET title = 'A edit (older)', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = 'k1'");
A.db.db.run(T('k3', 'only on A', '2030-02-01T00:00:00.000Z'));
B.db.db.run(T('k4', 'only on B', '2030-02-01T00:00:00.000Z'));
await A.sync(); await B.sync(); await A.sync(); await B.sync();
for (const d of [A, B]) eq([title(d, 'k1'), title(d, 'k3'), title(d, 'k4')], ['B offline edit', 'only on A', 'only on B'], `device ${d.name} converged`);

// ---- 3. rewards through the real cloud tables ----
console.log('Rewards');
let cur = A;
globalThis.window = { electronAPI: { testFlags: {}, dbQuery: async (sql, p) => cur.db.query(sql, p), sync: { deviceId: async () => cur.db.getSyncState('device_id') } } };
const { rewardService: rs } = await vite.ssrLoadModule('/src/services/rewardService.js');
const round = async (d) => { cur = d; await rs.sync(); await d.sync(); };
for (const d of [A, B, A, B]) await round(d);
A.db.db.run("INSERT INTO task_completions (id, task_id, title, completed_at) VALUES ('rc1', 'rt1', 'Finish the report', ?)", [new Date(Date.now() + 1000).toISOString()]);
for (const d of [A, B, A, B]) await round(d);
const paidOn = (d) => q(d.db, "SELECT COUNT(*) AS n FROM reward_ledger WHERE source = 'task' AND source_id = 'rt1'")[0].n;
eq([paidOn(A), paidOn(B)], [1, 1], 'a task completed on A is paid once, not again on B');
const bal = (d) => q(d.db, 'SELECT COALESCE(SUM(coins),0) AS c FROM reward_ledger')[0].c;
eq(bal(A), bal(B), 'both devices show the same coin balance');
ok(bal(A) > 0, 'and it is more than zero');
cur = B; ok((await rs.verify()).ok, 'per-device hash chains verify on B');
cur = A; ok((await rs.verify()).ok, 'and on A');

// ---- 4. diary: ciphertext only ----
console.log('Diary');
const PASS = `pass-${crypto.randomBytes(6).toString('hex')}`;
A.db.db.run("INSERT INTO diary_entries (id, title, content, mood_score, entry_date, created_at) VALUES ('dz1', ?, ?, 5, '2026-03-04', '2026-03-04T08:00:00.000Z')", [`Title ${MARK}`, `Body ${MARK}`]);
await A.sync();
eq((await s1.client.from('diary_entries').select('id')).data.length, 0, 'no diary rows in the cloud before a passphrase');
ok((await A.diary.setPassphrase(s1.user.userId, PASS)).ok, 'passphrase set on A');
await A.sync();
const rows = (await s1.client.from('diary_entries').select('*')).data;
eq(rows.length, 1, 'the entry is in the cloud');
ok(!JSON.stringify(rows).includes(MARK) && !JSON.stringify(rows).includes('2026-03-04'), 'no plaintext (text or date) in the cloud row');
ok(rows[0].cipher.startsWith('enc:v1:'), 'only the envelope');
const wrong = await B.diary.setPassphrase(s1.user.userId, 'not the passphrase');
eq(wrong.error?.code, 'wrong_passphrase', 'wrong passphrase on B is rejected');
await B.sync();
eq(q(B.db, 'SELECT COUNT(*) AS n FROM diary_entries')[0].n, 0, 'B has no diary until the right passphrase');
ok((await B.diary.setPassphrase(s1.user.userId, PASS)).ok, 'right passphrase on B');
await B.sync();
eq(q(B.db, "SELECT title, content, mood_score FROM diary_entries WHERE id = 'dz1'")[0], { title: `Title ${MARK}`, content: `Body ${MARK}`, mood_score: 5 }, 'B reads the decrypted entry');
// Option A: the vault may sync, but only sealed inside the passphrase envelope.
const vault = (await s1.client.from('diary_vault').select('*')).data || [];
eq(vault.every(v => String(v.wrapped_pin || '').startsWith('enc:v1:')), true, 'any cloud diary_vault row is sealed (enc:v1)');

// ---- 5. settings ----
console.log('Settings');
settingsSync.queue(A.db, { theme: 'dark', sidebar: { mode: 'expanded' } }, new Date().toISOString());
await A.sync(); const sr = await B.sync();
ok(sr.settings === true, 'B is told settings arrived');
eq(settingsSync.remote(B.db).data, { theme: 'dark', sidebar: { mode: 'expanded' } }, 'B gets the settings payload');

// ---- 6. delete made while signed out reaches the cloud at the next sign-in ----
console.log('Signed-out delete');
A.db.db.run(T('so1', 'delete me later', new Date().toISOString())); await A.sync(); await B.sync();
eq(title(B, 'so1'), 'delete me later', 'row synced');
A.engine.stop({ wipe: false });
A.db.db.run("DELETE FROM tasks WHERE id = 'so1'");
await A.sync(); await B.sync();
eq(title(B, 'so1'), undefined, 'a delete made while signed out is applied after signing in again');

// ---- 7. another user cannot see any of it ----
console.log('Isolation');
const tables = ['tasks', 'goals', 'diary_entries', 'reward_ledger', 'app_meta', 'reward_meta', 'user_settings', 'task_completions'];
for (const t of tables) {
    const r = await s2.client.from(t).select('*');
    eq([r.error ? 'error' : 'ok', (r.data || []).length], ['ok', 0], `user 2 reads no ${t} rows`);
}
const pulled = (await s2.client.rpc('sync_pull', { since: Object.fromEntries(tables.filter(t => t !== 'user_settings').map(t => [t, null])), lim: 500 })).data || {};
eq(Object.values(pulled).flat().length, 0, 'sync_pull as user 2 returns nothing of user 1');
const hijack = await s2.client.rpc('sync_push', { tbl: 'tasks', rows: [{ id: 'k1', title: 'hijacked', created_at: 'x', updated_at: '2099-01-01T00:00:00.000Z' }] });
const still = (await s1.client.from('tasks').select('title').eq('id', 'k1')).data;
eq(still[0].title, 'B offline edit', 'user 2 pushing the same id cannot change user 1\'s row');
const del2 = await s2.client.from('tasks').delete().eq('id', 'k1');
eq((await s1.client.from('tasks').select('id').eq('id', 'k1')).data.length, 1, 'user 2 cannot delete user 1\'s row');

// ---- 8. forgotten passphrase: reset removes the cloud diary ----
console.log('Diary reset');
if (E.SYNC_TEST_SKIP_RESET) { console.log('  (reset skipped: SYNC_TEST_SKIP_RESET, so the cloud diary can be inspected with SQL)'); await vite.close(); fs.rmSync(tmpRoot, { recursive: true, force: true }); process.exit(failed ? 1 : 0); }
await A.diary.resetCloud();
eq((await s1.client.from('diary_entries').select('id')).data.length, 0, 'cloud diary rows removed');
eq((await s1.client.from('app_meta').select('key').eq('key', 'diary_sync_params')).data.length, 0, 'and the params');
eq(q(A.db, 'SELECT COUNT(*) AS n FROM diary_entries')[0].n, 1, 'local diary untouched');


await vite.close();
console.log(failed ? `\n${failed} cloud check(s) FAILED` : '\nAll real-cloud checks passed');
fs.rmSync(tmpRoot, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
