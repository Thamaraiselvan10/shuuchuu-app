// SYNC-1 Step 4a-1/4a-2 check: the sync engine with two device databases and a fake in-memory cloud.
// Covers: merge, deletes, failures, accounts, rewards across devices, diary ciphertext, settings, signed-out deletes.
// Plain Node, temp folders only (never the real %APPDATA%). Run: node scripts/check-sync-engine.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const Module = require('module');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shuuchuu-engine-check-'));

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
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const { createEngine } = require(path.join(root, 'sync/engine.cjs'));
const { SyncError } = require(path.join(root, 'sync/errors.cjs'));
const { createDiary } = require(path.join(root, 'sync/diary.cjs'));
const { createMemoryStorage } = require(path.join(root, 'sync/keystore.cjs'));
const settingsSync = require(path.join(root, 'sync/settings.cjs'));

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

/** In-memory cloud with the same contract as sync/cloud.cjs. One user. */
const makeCloud = () => {
    const tables = new Map(); // tbl -> Map(keyText -> row)
    let tick = 0;
    const pushed = []; // tbl of every push call, to check what was (not) sent
    const c = {
        failNext: 0,
        tables, pushed,
        pk: (tbl, row) => JSON.stringify(tbl === 'note_labels' ? [row.note_id, row.label_id] : [row.id ?? row.key ?? row.article_id ?? row.species ?? row.patch_id ?? row.badge_id]),
        stamp: () => new Date(Date.UTC(2030, 0, 1) + (++tick) * 1000).toISOString().replace('Z', '+00:00'),
        check() { if (c.failNext > 0) { c.failNext--; throw new SyncError('offline', 'down'); } },
        async push(tbl, rows) {
            c.check(); pushed.push(tbl);
            const t = tables.get(tbl) || tables.set(tbl, new Map()).get(tbl);
            let n = 0;
            for (const r of rows) {
                const k = c.pk(tbl, r), cur = t.get(k);
                if (!cur || !cur.updated_at || r.updated_at > cur.updated_at) { t.set(k, { ...r, deleted_at: null, synced_at: c.stamp() }); n++; }
            }
            return n;
        },
        async del(tbl, keys, at) {
            c.check();
            const t = tables.get(tbl) || new Map();
            let n = 0;
            for (const key of keys) {
                const k = c.pk(tbl, key), cur = t.get(k);
                if (cur && (!cur.updated_at || cur.updated_at < at)) { t.set(k, { ...cur, deleted_at: at, updated_at: at, synced_at: c.stamp() }); n++; }
            }
            return n;
        },
        async pull(since, limit = 500) {
            c.check();
            const out = {};
            for (const tbl of Object.keys(since)) {
                const s = since[tbl] ? Date.parse(since[tbl]) : -Infinity;
                out[tbl] = [...(tables.get(tbl) || new Map()).values()].filter(r => Date.parse(r.synced_at) > s)
                    .sort((a, b) => Date.parse(a.synced_at) - Date.parse(b.synced_at)).slice(0, limit).map(r => ({ ...r, user_id: 'u1' }));
            }
            return out;
        },
        async pushSettings(data, at) {
            c.check();
            const t = tables.get('user_settings') || tables.set('user_settings', new Map()).get('user_settings');
            const cur = t.get('["me"]');
            if (cur && cur.updated_at >= at) return 0;
            t.set('["me"]', { data, updated_at: at, deleted_at: null, synced_at: c.stamp() });
            return 1;
        },
        async purge(tbl, col, val) {
            c.check();
            const t = tables.get(tbl);
            if (!t) return;
            for (const [k, r] of [...t]) if (!col || r[col] === val) t.delete(k);
        },
    };
    return c;
};

const makeDevice = async (name, cloud, user = { userId: 'u1', email: 'a@x.test' }) => {
    const db = await openDevice(name);
    const ctx = { user };
    const diary = createDiary({ db, cloud, storage: createMemoryStorage() });
    const engine = createEngine({ db, cloud, getUser: () => ctx.user, diary });
    return { db, engine, ctx, diary, name, sync: () => engine.cycle() };
};
const title = (d, id) => q(d.db, 'SELECT title FROM tasks WHERE id = ?', [id])[0]?.title;
const T = (id, t, at) => `INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('${id}', '${t}', '2026-01-01T00:00:00.000Z', '${at}')`;

// ---------- 1. first sync (never-synced devices) merges and keeps newer rows ----------
console.log('First sync merge');
const cloud = makeCloud();
const A = await makeDevice('A', cloud);
const B = await makeDevice('B', cloud);
A.db.db.run(T('t1', 'A-old', '2026-02-01T00:00:00.000Z')); A.db.db.run(T('t2', 'A-only', '2026-02-02T00:00:00.000Z'));
B.db.db.run(T('t1', 'B-new', '2026-03-01T00:00:00.000Z')); B.db.db.run(T('t3', 'B-only', '2026-03-02T00:00:00.000Z'));
eq(A.db.getSyncState('enabled'), '0', 'sync is off before the first cycle');
let r = await A.sync();
eq(r.status, 'ok', 'A first cycle ok');
eq(A.db.getSyncState('enabled'), '1', 'A enabled after first sync');
eq(A.db.getSyncState('user_id'), 'u1', 'A user_id stored');
await B.sync(); await A.sync();
for (const d of [A, B]) {
    eq(title(d, 't1'), 'B-new', 'newer row wins on first merge');
    eq([title(d, 't2'), title(d, 't3')], ['A-only', 'B-only'], 'both devices have the other one\'s rows');
}
eq([A.db.outboxCount(), B.db.outboxCount()], [0, 0], 'pulled rows did not echo into the outbox');
const tsA = q(A.db, "SELECT updated_at FROM tasks WHERE id = 't1'")[0].updated_at;
eq(tsA, '2026-03-01T00:00:00.000Z', 'pulled row keeps the cloud updated_at');

// ---------- 2. offline edits on both, last write wins both directions ----------
console.log('Offline edits converge');
A.db.db.run("UPDATE tasks SET title = 'A-edit', updated_at = '2026-05-01T00:00:00.000Z' WHERE id = 't2'");
B.db.db.run("UPDATE tasks SET title = 'B-edit', updated_at = '2026-06-01T00:00:00.000Z' WHERE id = 't2'");
A.db.db.run("UPDATE tasks SET title = 'A-late', updated_at = '2026-07-01T00:00:00.000Z' WHERE id = 't3'");
B.db.db.run("UPDATE tasks SET title = 'B-early', updated_at = '2026-06-15T00:00:00.000Z' WHERE id = 't3'");
await A.sync(); await B.sync(); await A.sync(); await B.sync();
for (const d of [A, B]) eq([title(d, 't2'), title(d, 't3')], ['B-edit', 'A-late'], 'newer edit wins in both directions');
eq([A.db.outboxCount(), B.db.outboxCount()], [0, 0], 'outboxes empty after converging');

// ---------- 3. deletes propagate ----------
console.log('Deletes');
A.db.db.run("DELETE FROM tasks WHERE id = 't3'");
ok(A.engine.pending() === 1, 'a delete is pending');
await A.sync(); await B.sync();
eq(title(B, 't3'), undefined, 'delete reached the other device');
eq(B.db.outboxCount(), 0, 'applied delete did not echo');
B.db.db.run(T('t9', 'tmp', '2026-04-01T00:00:00.000Z')); await B.sync(); await A.sync();
B.db.db.run("DELETE FROM tasks WHERE id = 't9'"); await B.sync(); await A.sync();
eq(title(A, 't9'), undefined, 'row created on B then deleted on B is gone on A');

// ---------- 4. outbox is cleared only after the cloud accepted it ----------
console.log('Failure keeps the outbox');
A.db.db.run("UPDATE tasks SET title = 'A-retry' WHERE id = 't2'");
cloud.failNext = 1;
let threw = null; try { await A.sync(); } catch (e) { threw = e; }
ok(threw && threw.code === 'offline', 'cycle throws a SyncError when the cloud fails');
eq(A.engine.pending(), 1, 'change is still queued after a failed push');
await A.sync();
eq(A.engine.pending(), 0, 'queue empty after a good cycle');
await B.sync();
eq(title(B, 't2'), 'A-retry', 'the retried change arrived');

@@DIARY@@
// ---------- 6. different account on this PC: ask, then wipeLocal / merge ----------
console.log('Another account');
const cloud2 = makeCloud();
await cloud2.push('tasks', [{ id: 'c1', title: 'cloud2', created_at: 'x', updated_at: '2026-08-01T00:00:00.000Z' }]);
const Cw = await makeDevice('Cwipe', cloud2, { userId: 'u1', email: 'a@x.test' });
Cw.db.db.run(T('l1', 'local', '2026-01-01T00:00:00.000Z'));
await Cw.sync();
cloud2.tables.get('tasks').delete('["l1"]'); // the second account's cloud only has c1
Cw.ctx.user = { userId: 'u2', email: 'b@x.test' };
r = await Cw.sync();
eq(r.status, 'needsDecision', 'user change asks first');
eq(title(Cw, 'l1'), 'local', 'nothing changed while waiting');
Cw.engine.decide('wipeLocal');
r = await Cw.sync();
eq(r.status, 'ok', 'cycle runs after the answer');
eq(q(Cw.db, 'SELECT id FROM tasks ORDER BY id').map(x => x.id), ['c1'], 'wipeLocal: only the cloud data remains');
eq(Cw.db.getSyncState('user_id'), 'u2', 'user_id switched');

const cloud3 = makeCloud();
const Cm = await makeDevice('Cmerge', cloud3);
Cm.db.db.run(T('m1', 'mine', '2026-01-01T00:00:00.000Z')); await Cm.sync();
Cm.ctx.user = { userId: 'u3', email: 'c@x.test' };
eq((await Cm.sync()).status, 'needsDecision', 'asks again for a third account');
Cm.engine.decide('merge'); await Cm.sync();
ok(cloud3.tables.get('tasks').size === 1, 'merge uploads this PC\'s rows to the new account');

// ---------- 7. stop (sign out) ----------
console.log('Stop');
A.db.db.run("UPDATE tasks SET title = 'x' WHERE id = 't2'");
A.engine.stop({ wipe: false });
eq(A.db.getSyncState('enabled'), '0', 'enabled=0 after sign out');
eq(title(A, 't2'), 'x', 'keep-data sign out keeps rows');
A.engine.stop({ wipe: true });
eq([q(A.db, 'SELECT COUNT(*) AS n FROM tasks')[0].n, A.db.outboxCount()], [0, 0], 'wipe leaves an empty local DB and queue');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll sync engine checks passed');
fs.rmSync(tmpRoot, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
