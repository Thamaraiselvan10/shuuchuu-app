// SYNC-1 Step 2 check: local change tracking in database.cjs (triggers, sync_outbox, sync_state).
// Plain Node, temp folders only (never the real %APPDATA%). Run: node scripts/check-sync-tracking.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const Module = require('module');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shuuchuu-sync-check-'));

let userData = tmpRoot;
const origLoad = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'electron') return { app: { getPath: () => userData } };
    if (request === 'sql.js') return origLoad.call(this, require.resolve('sql.js'), ...rest);
    return origLoad.call(this, request, ...rest);
};

let failed = 0;
const ok = (cond, msg) => { if (cond) console.log('  ok   ' + msg); else { failed++; console.log('  FAIL ' + msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}${JSON.stringify(a) === JSON.stringify(b) ? '' : `  (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);

async function open(file, dir) {
    userData = dir;
    fs.mkdirSync(dir, { recursive: true });
    delete require.cache[require.resolve(file)];
    const mgr = require(file);
    await mgr.init();
    return mgr;
}
const q = (m, sql, p = []) => {
    const stmt = m.db.prepare(sql); stmt.bind(p);
    const rows = []; while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free(); return rows;
};
const outbox = (m) => q(m, 'SELECT tbl, pk, op FROM sync_outbox ORDER BY id').map(r => ({ tbl: r.tbl, pk: JSON.parse(r.pk), op: r.op }));
const wipe = (m) => m.db.run('DELETE FROM sync_outbox');
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const dbFile = path.join(root, 'database.cjs');

// ---------- 1. fresh database ----------
console.log('Fresh database');
{
    const m = await open(dbFile, path.join(tmpRoot, 'fresh'));
    eq(q(m, 'PRAGMA recursive_triggers')[0].recursive_triggers, 0, 'recursive_triggers is off');
    eq(m.getSyncState('enabled'), '0', 'enabled defaults to 0');
    ok(!!m.getSyncState('device_id'), 'device_id generated');

    // enabled = 0: nothing queued, but updated_at is still maintained
    m.db.run("INSERT INTO tasks (id, title, created_at) VALUES ('t0', 'a', '2026-01-01T00:00:00.000Z')");
    m.db.run("UPDATE tasks SET title = 'b' WHERE id = 't0'");
    m.db.run("DELETE FROM tasks WHERE id = 't0'");
    eq(outbox(m), [], 'enabled=0 enqueues nothing');

    m.setSyncState('enabled', '1');
    // insert
    m.db.run("INSERT INTO tasks (id, title, created_at) VALUES ('t1', 'a', '2026-01-01T00:00:00.000Z')");
    eq(outbox(m), [{ tbl: 'tasks', pk: { id: 't1' }, op: 'upsert' }], 'insert -> one upsert');
    const ins = q(m, "SELECT updated_at FROM tasks WHERE id = 't1'")[0].updated_at;
    ok(iso.test(ins), 'updated_at set on insert (' + ins + ')');
    wipe(m);
    // update (statement does not touch updated_at)
    await new Promise(r => setTimeout(r, 5));
    m.db.run("UPDATE tasks SET title = 'b' WHERE id = 't1'");
    eq(outbox(m), [{ tbl: 'tasks', pk: { id: 't1' }, op: 'upsert' }], 'update -> one upsert');
    const upd = q(m, "SELECT updated_at FROM tasks WHERE id = 't1'")[0].updated_at;
    ok(upd > ins, 'updated_at bumped on update');
    wipe(m);
    // update that sets updated_at itself is respected
    m.db.run("UPDATE tasks SET title = 'c', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = 't1'");
    eq(q(m, "SELECT updated_at FROM tasks WHERE id = 't1'")[0].updated_at, '2030-01-01T00:00:00.000Z', 'explicit updated_at kept');
    wipe(m);
    // INSERT OR REPLACE (used by app_meta / reward_meta services)
    m.db.run("INSERT OR REPLACE INTO reward_meta (key, value) VALUES ('freezes', '1')");
    m.db.run("INSERT OR REPLACE INTO reward_meta (key, value) VALUES ('freezes', '2')");
    eq(outbox(m).map(o => o.op + ':' + o.pk.key), ['upsert:freezes', 'upsert:freezes'], 'INSERT OR REPLACE -> upserts on same key');
    wipe(m);
    // delete
    m.db.run("DELETE FROM tasks WHERE id = 't1'");
    eq(outbox(m), [{ tbl: 'tasks', pk: { id: 't1' }, op: 'delete' }], 'delete -> tombstone');
    wipe(m);

    // notes (table with many columns), habit_logs (no updated_at originally)
    m.db.run("INSERT INTO notes (id, title, content, created_at) VALUES ('n1', 'x', 'y', '2026-01-01T00:00:00.000Z')");
    m.db.run("INSERT INTO habits (id, title, created_at) VALUES ('h1', 'h', '2026-01-01T00:00:00.000Z')");
    m.db.run("INSERT INTO habit_logs (id, habit_id, completed_at, day) VALUES ('l1', 'h1', '2026-01-02T08:00:00.000Z', '2026-01-02')");
    ok(iso.test(q(m, "SELECT updated_at FROM habit_logs WHERE id = 'l1'")[0].updated_at), 'habit_logs has updated_at');
    eq(outbox(m).map(o => o.tbl + ':' + o.op), ['notes:upsert', 'habits:upsert', 'habit_logs:upsert'], 'notes, habits, habit_logs each one upsert');
    wipe(m);
    m.db.run("DELETE FROM habit_logs WHERE id = 'l1'");
    eq(outbox(m), [{ tbl: 'habit_logs', pk: { id: 'l1' }, op: 'delete' }], 'habit_logs delete tombstone');
    wipe(m);

    // note_labels (composite key)
    m.db.run("INSERT INTO note_labels (note_id, label_id) VALUES ('n1', 'lb1')");
    eq(outbox(m), [{ tbl: 'note_labels', pk: { note_id: 'n1', label_id: 'lb1' }, op: 'upsert' }], 'note_labels composite pk on insert');
    wipe(m);
    m.db.run("DELETE FROM note_labels WHERE note_id = 'n1' AND label_id = 'lb1'");
    eq(outbox(m), [{ tbl: 'note_labels', pk: { note_id: 'n1', label_id: 'lb1' }, op: 'delete' }], 'note_labels composite pk on delete');
    wipe(m);

    // integer key
    m.db.run("INSERT INTO article_state (article_id, bookmarked) VALUES (7, 1)");
    eq(outbox(m), [{ tbl: 'article_state', pk: { article_id: 7 }, op: 'upsert' }], 'article_state integer pk');
    wipe(m);

    // key change enqueues delete of the old key too
    m.db.run("UPDATE reward_meta SET key = 'freezes2' WHERE key = 'freezes'");
    eq(outbox(m).map(o => o.op + ':' + o.pk.key), ['upsert:freezes2', 'delete:freezes'], 'key change -> upsert new + delete old');
    wipe(m);

    // app_meta: device-only keys are skipped
    m.db.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('ext_interest', '{}')");
    m.db.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('onboarding', '{}')");
    m.db.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('local_thing', '1')");
    eq(outbox(m), [{ tbl: 'app_meta', pk: { key: 'ext_interest' }, op: 'upsert' }], 'app_meta: only synced keys queued');
    m.db.run("DELETE FROM app_meta WHERE key = 'onboarding'");
    eq(outbox(m).length, 1, 'app_meta: device-only delete not queued');
    ok(!m.allRows('app_meta').some(r => r.key === 'onboarding' || r.key === 'local_thing'), 'allRows(app_meta) leaves device-only keys out');
    wipe(m);

    // reward_ledger: device_id filled, one outbox row
    m.db.run("INSERT INTO reward_ledger (id, seq, day, source, source_id, coins, xp, created_at, prev_hash, hash) VALUES ('r1', 1, '2026-01-01', 'task', 'x', 5, 5, '2026-01-01T00:00:00.000Z', '', 'h')");
    const led = q(m, "SELECT device_id, updated_at FROM reward_ledger WHERE id = 'r1'")[0];
    eq(led.device_id, m.getSyncState('device_id'), 'ledger row gets device_id');
    eq(outbox(m).length, 1, 'ledger insert -> one outbox row');
    wipe(m);

    // applying = 1
    m.db.run("UPDATE sync_state SET value = '1' WHERE key = 'applying'");
    m.db.run("INSERT INTO tasks (id, title, created_at, updated_at) VALUES ('t2', 'r', '2026-01-01T00:00:00.000Z', '2025-05-05T05:05:05.000Z')");
    m.db.run("UPDATE tasks SET title = 'r2' WHERE id = 't2'");
    eq(q(m, "SELECT updated_at FROM tasks WHERE id = 't2'")[0].updated_at, '2025-05-05T05:05:05.000Z', 'applying=1 keeps updated_at');
    m.db.run("DELETE FROM tasks WHERE id = 't2'");
    eq(outbox(m), [], 'applying=1 enqueues nothing');
    m.db.run("UPDATE sync_state SET value = '0' WHERE key = 'applying'");

    // applyRemote
    const r = m.applyRemote('tasks', [
        { id: 'p1', title: 'from cloud', created_at: '2026-02-01T00:00:00.000Z', updated_at: '2026-02-02T00:00:00.000Z', user_id: 'u', synced_at: 'x', deleted_at: null },
        { id: 'p2', title: 'two', created_at: '2026-02-01T00:00:00.000Z', updated_at: '2026-02-03T00:00:00.000Z' },
    ], []);
    eq(r, { upserted: 2, deleted: 0 }, 'applyRemote upserts');
    eq(q(m, "SELECT updated_at FROM tasks WHERE id = 'p1'")[0].updated_at, '2026-02-02T00:00:00.000Z', 'pulled row keeps cloud updated_at');
    m.applyRemote('tasks', [{ id: 'p1', title: 'edited remotely', created_at: '2026-02-01T00:00:00.000Z', updated_at: '2026-02-09T00:00:00.000Z' }], [{ id: 'p2' }]);
    eq(q(m, "SELECT title, updated_at FROM tasks WHERE id = 'p1'")[0], { title: 'edited remotely', updated_at: '2026-02-09T00:00:00.000Z' }, 'applyRemote updates existing row');
    eq(q(m, "SELECT id FROM tasks WHERE id = 'p2'"), [], 'applyRemote deletes');
    m.applyRemote('note_labels', [{ note_id: 'a', label_id: 'b' }, { note_id: 'a', label_id: 'b' }]);
    eq(outbox(m), [], 'applyRemote enqueues nothing');
    eq(m.getSyncState('applying'), '0', 'applying reset after apply');
    try { m.applyRemote('tasks', [{ id: 'p3', title: null }]); } catch (e) { /* NOT NULL */ }
    eq(m.getSyncState('applying'), '0', 'applying reset after a failed apply');
    eq(q(m, "SELECT id FROM tasks WHERE id = 'p3'"), [], 'failed apply rolled back');
    // normal edits still queue after apply
    m.db.run("UPDATE tasks SET title = 'local again' WHERE id = 'p1'");
    eq(outbox(m).length, 1, 'edits queue again after apply');

    // outbox helpers
    const box = m.getOutbox(10);
    ok(box.length === 1 && m.outboxCount() === 1, 'getOutbox / outboxCount');
    m.clearOutbox(box.map(b => b.id));
    eq(m.outboxCount(), 0, 'clearOutbox');
    eq(m.allRows('tasks').length, 1, 'allRows');
    try { m.allRows('subtasks'); ok(false, 'allRows rejects non-synced tables'); } catch { ok(true, 'allRows rejects non-synced tables'); }

    // backup round trip: import with sync enabled queues rows, outbox/sync_state are not in backups
    const dump = await m.exportAll();
    ok(!('sync_outbox' in dump) && !('sync_state' in dump), 'backups exclude sync tables');
    m.importAll(dump);
    ok(m.outboxCount() > 0, 'importing a backup queues rows like user edits (sync enabled)');
    eq(m.getSyncState('enabled'), '1', 'import leaves sync_state alone');

    // every synced table has updated_at and three triggers
    const names = new Set(q(m, "SELECT name FROM sqlite_master WHERE type = 'trigger'").map(r => r.name));
    for (const { table } of m.constructor.SYNC_TABLES) {
        const cols = q(m, `PRAGMA table_info(${table})`).map(c => c.name);
        ok(cols.includes('updated_at') && ['ai', 'au', 'ad'].every(s => names.has(`sync_${table}_${s}`)), `${table}: updated_at + 3 triggers`);
    }
    eq(m.constructor.SYNC_TABLES.map(t => t.table).sort(), [...m.constructor.BACKUP_TABLES].sort(), 'SYNC_TABLES matches BACKUP_TABLES');
    const before = q(m, 'SELECT COUNT(*) AS n FROM sqlite_master')[0].n;
    m.createTables();
    eq(q(m, 'SELECT COUNT(*) AS n FROM sqlite_master')[0].n, before, 'migrating twice is idempotent');
}

// ---------- 1b. shared goals (SOC-9) ----------
console.log('Shared goals (SOC-9)');
{
    const m = await open(dbFile, path.join(tmpRoot, 'shared'));
    const cols = (t) => q(m, `PRAGMA table_info(${t})`).map(c => c.name);
    ok(['goals', 'goal_phases', 'goal_steps', 'goal_activity'].every(t => cols(t).includes('shared_id')) && cols('goal_steps').includes('done_by'), 'shared_id on 4 goal tables, done_by on goal_steps');
    ok(q(m, "SELECT name FROM sqlite_master WHERE name = 'shared_outbox'").length === 1, 'shared_outbox exists');
    ok(m.isPrivateSql('SELECT * FROM shared_outbox') && m.isPrivateSql('delete from SHARED_OUTBOX'), 'shared_outbox is refused to the renderer');
    const names = new Set(q(m, "SELECT name FROM sqlite_master WHERE type = 'trigger'").map(r => r.name));
    ok(['goals', 'goal_phases', 'goal_steps', 'goal_activity'].every(t => ['ai', 'au', 'ad'].every(x => names.has(`social_${t}_${x}`))), 'social triggers on the 4 goal tables');
    const sOut = () => q(m, 'SELECT tbl, pk, op FROM shared_outbox ORDER BY id').map(r => ({ tbl: r.tbl, pk: JSON.parse(r.pk), op: r.op }));
    const wipeS = () => m.db.run('DELETE FROM shared_outbox');
    const T0 = '2026-01-01T00:00:00.000Z';

    m.setSyncState('enabled', '1');
    // personal goal: personal outbox only
    m.db.run(`INSERT INTO goals (id, title, created_at) VALUES ('g1', 'Mine', '${T0}')`);
    eq(outbox(m).map(o => o.tbl + ':' + o.op), ['goals:upsert'], 'personal goal -> personal outbox');
    eq(sOut(), [], 'personal goal -> nothing in shared_outbox');
    wipe(m);

    // shared row, Grove signed OUT (social_user_id unset)
    m.db.run(`INSERT INTO goals (id, title, shared_id, created_at) VALUES ('sg0', 'Shared', 'sg0', '${T0}')`);
    eq(outbox(m), [], 'shared row never reaches sync_outbox');
    eq(sOut(), [], 'shared row, Grove signed out -> not in shared_outbox');
    ok(iso.test(q(m, "SELECT updated_at FROM goals WHERE id = 'sg0'")[0].updated_at), 'updated_at still filled on a shared row');
    m.db.run("DELETE FROM goals WHERE id = 'sg0'");
    eq(outbox(m), [], 'shared delete never reaches sync_outbox (also with sync on)');
    wipe(m);

    // signed in to Grove
    m.setSyncState('social_user_id', 'u-me');
    m.db.run(`INSERT INTO goals (id, title, shared_id, created_at) VALUES ('sg1', 'Run', 'sg1', '${T0}')`);
    m.db.run(`INSERT INTO goal_phases (id, goal_id, title, shared_id, created_at) VALUES ('sp1', 'sg1', 'Base', 'sg1', '${T0}')`);
    m.db.run(`INSERT INTO goal_steps (id, goal_id, phase_id, title, shared_id, created_at) VALUES ('ss1', 'sg1', 'sp1', 'Walk', 'sg1', '${T0}')`);
    m.db.run(`INSERT INTO goal_activity (id, goal_id, actor_id, type, payload, created_at, shared_id) VALUES ('sa1', 'sg1', NULL, 'step_done', '{}', '${T0}', 'sg1')`);
    eq(outbox(m), [], 'signed in: shared inserts still never reach sync_outbox');
    eq(sOut().map(o => o.tbl + ':' + o.op + ':' + o.pk.id), ['goals:upsert:sg1', 'goal_phases:upsert:sp1', 'goal_steps:upsert:ss1', 'goal_activity:upsert:sa1'], 'signed in: shared inserts -> shared_outbox upserts');
    wipeS();
    await new Promise(r => setTimeout(r, 5));
    const u0 = q(m, "SELECT updated_at FROM goal_steps WHERE id = 'ss1'")[0].updated_at;
    m.db.run("UPDATE goal_steps SET done = 1 WHERE id = 'ss1'");
    ok(q(m, "SELECT updated_at FROM goal_steps WHERE id = 'ss1'")[0].updated_at > u0, 'shared update bumps updated_at (last write wins needs it)');
    eq(outbox(m), [], 'shared update never reaches sync_outbox');
    ok(sOut().length >= 1 && sOut().every(o => o.tbl === 'goal_steps' && o.op === 'upsert' && o.pk.id === 'ss1'), 'shared update -> shared_outbox upsert');
    wipeS();
    m.db.run("DELETE FROM goal_steps WHERE id = 'ss1'");
    eq(sOut(), [{ tbl: 'goal_steps', pk: { id: 'ss1' }, op: 'delete' }], 'shared delete -> shared_outbox delete');
    eq(outbox(m), [], 'shared delete never reaches sync_outbox');
    wipeS();
    m.db.run(`INSERT INTO goal_steps (id, goal_id, phase_id, title, shared_id, created_at) VALUES ('ss1', 'sg1', 'sp1', 'Walk', 'sg1', '${T0}')`);
    wipeS();

    // allRows, pending map, helpers
    ok(!m.allRows('goals').some(r => r.id === 'sg1') && m.allRows('goals').some(r => r.id === 'g1'), 'allRows(goals) leaves shared rows out');
    for (const t of ['goal_phases', 'goal_steps', 'goal_activity']) ok(m.allRows(t).every(r => !r.shared_id), `allRows(${t}) leaves shared rows out`);
    eq(m.requeueShared('sg1'), 4, 'requeueShared queues every row of the item');
    eq(m.sharedPending().size, 4, 'sharedPending collapses to one entry per key');
    const so = m.getSharedOutbox(10);
    eq(m.sharedOutboxCount(), 4, 'sharedOutboxCount');
    m.clearSharedOutbox(so.map(x => x.id));
    eq(m.sharedOutboxCount(), 0, 'clearSharedOutbox');

    // the coerce strip and pull guard (sync/)
    const { rowToCloud, rowFromCloud } = require(path.join(root, 'sync/coerce.cjs'));
    const stepRow = m.getSharedRow('goal_steps', 'ss1');
    const up = rowToCloud('goal_steps', { ...stepRow, done_by: 'u-ben' });
    ok(!('shared_id' in up) && !('done_by' in up), 'rowToCloud strips shared_id and done_by from goal_steps');
    ok(!('shared_id' in rowToCloud('goals', m.getSharedRow('goals', 'sg1'))), 'rowToCloud strips shared_id from goals');
    ok(!('shared_id' in rowFromCloud('goals', { id: 'x', shared_id: 'evil' })) && !('done_by' in rowFromCloud('goal_steps', { id: 'x', done_by: 'u' })), 'rowFromCloud ignores local-only columns');
    const { decide } = require(path.join(root, 'sync/pull.cjs'));
    eq(decide(m, 'goals', { id: 'sg1', title: 'x', updated_at: '2999-01-01T00:00:00.000Z' }, new Set()), null, 'pull guard: a newer personal-cloud row never overwrites a shared row');
    eq(decide(m, 'goals', { id: 'sg1', deleted_at: '2999-01-01T00:00:00.000Z', updated_at: '2999-01-01T00:00:00.000Z' }, new Set()), null, 'pull guard: a personal-cloud tombstone never deletes a shared row');
    eq(decide(m, 'goals', { id: 'g1', title: 'x', updated_at: '2999-01-01T00:00:00.000Z' }, new Set()), 'upsert', 'pull guard: personal rows still sync');
    // personal push refuses a shared row even if a stale outbox entry names it
    const { pushOutbox } = require(path.join(root, 'sync/push.cjs'));
    m.db.run("INSERT INTO sync_outbox (tbl, pk, op, at) VALUES ('goals', '{\"id\":\"sg1\"}', 'upsert', '2026-01-01T00:00:00.000Z')");
    const sent = []; await pushOutbox(m, { push: async (t, rows) => sent.push(...rows.map(r => t + ':' + r.id)), del: async () => {} }, {});
    eq(sent, [], 'pushOutbox never uploads a shared row, even from a stale outbox entry');
    eq(m.outboxCount(), 0, 'the stale entry is cleared');

    // applyShared: silent, keeps updated_at, last write wins, keeps task_id, never touches personal rows
    wipe(m); wipeS();
    const FUT = '2030-01-01T00:00:00.000Z';
    let r1 = m.applyShared('goal_steps', [{ id: 'ss1', goal_id: 'sg1', title: 'Walk far', done: 1, done_by: 'u-ben', updated_at: FUT, created_at: T0 }]);
    eq(r1, { upserted: 1, deleted: 0 }, 'applyShared upserts a newer row');
    eq(q(m, "SELECT title, done_by, updated_at, shared_id FROM goal_steps WHERE id = 'ss1'")[0], { title: 'Walk far', done_by: 'u-ben', updated_at: FUT, shared_id: 'sg1' }, 'applyShared keeps updated_at and forces shared_id');
    eq([outbox(m).length, sOut().length], [0, 0], 'applyShared echoes into neither outbox');
    eq(m.getSyncState('applying'), '0', 'applying reset after applyShared');
    m.db.run("UPDATE goal_steps SET task_id = 'task-local' WHERE id = 'ss1'"); wipeS();
    r1 = m.applyShared('goal_steps', [{ id: 'ss1', goal_id: 'sg1', title: 'Older', updated_at: '2020-01-01T00:00:00.000Z' }]);
    eq(r1.upserted, 0, 'applyShared: an older row loses (last write wins)');
    m.applyShared('goal_steps', [{ id: 'ss1', goal_id: 'sg1', title: 'Newest', updated_at: '2031-01-01T00:00:00.000Z' }]);
    eq(q(m, "SELECT title, task_id FROM goal_steps WHERE id = 'ss1'")[0], { title: 'Newest', task_id: 'task-local' }, 'applyShared keeps the local-only task_id');
    eq(m.applyShared('goals', [{ id: 'g1', title: 'hijack', updated_at: '2040-01-01T00:00:00.000Z' }]).upserted, 0, 'applyShared never overwrites a personal row');
    eq(q(m, "SELECT title FROM goals WHERE id = 'g1'")[0].title, 'Mine', 'personal goal untouched');
    eq(m.applyShared('goal_steps', [], [{ id: 'ss1', at: '2030-06-01T00:00:00.000Z' }]).deleted, 0, 'applyShared: a delete older than a local edit loses (edit wins)');
    eq(m.applyShared('goal_steps', [], [{ id: 'ss1', at: '2032-01-01T00:00:00.000Z' }]).deleted, 1, 'applyShared: a newer delete wins');
    eq(m.applyShared('goals', [], ['g1']).deleted, 0, 'applyShared never deletes a personal row');
    eq([outbox(m).length, sOut().length], [0, 0], 'applyShared deletes echo into neither outbox');
    try { m.applyShared('tasks', []); ok(false, 'applyShared rejects other tables'); } catch { ok(true, 'applyShared rejects other tables'); }

    // shareGoalLocal: personal goal -> fresh ids, old personal deleted the normal way, shared rows reach shared_outbox
    wipe(m); wipeS();
    m.db.run(`INSERT INTO goals (id, title, created_at) VALUES ('pg', 'Plan', '${T0}')`);
    m.db.run(`INSERT INTO goal_phases (id, goal_id, title, created_at) VALUES ('pp', 'pg', 'Phase', '${T0}')`);
    m.db.run(`INSERT INTO goal_steps (id, goal_id, phase_id, title, done, done_at, created_at) VALUES ('ps', 'pg', 'pp', 'Step', 1, '${T0}', '${T0}')`);
    m.db.run(`INSERT INTO goal_activity (id, goal_id, actor_id, type, payload, created_at) VALUES ('pa', 'pg', NULL, 'goal_created', '{}', '${T0}')`);
    m.db.run("INSERT INTO habits (id, title, goal_id, created_at) VALUES ('hg', 'Habit', 'pg', '" + T0 + "')");
    wipe(m); wipeS();
    const sh = m.shareGoalLocal('pg', { goalId: 'shared-pg-0001' });
    eq(sh.goalId, 'shared-pg-0001', 'shareGoalLocal uses the given goal id');
    ok(sh.phases.pp && sh.phases.pp !== 'pp' && sh.steps.ps !== 'ps' && sh.activity.pa !== 'pa', 'phases, steps and activity get fresh ids');
    eq(q(m, "SELECT id FROM goals WHERE id = 'pg'"), [], 'old personal goal removed');
    eq(q(m, "SELECT COUNT(*) AS n FROM goal_steps WHERE goal_id = 'pg'")[0].n, 0, 'old personal steps removed');
    const newStep = q(m, `SELECT * FROM goal_steps WHERE id = '${sh.steps.ps}'`)[0];
    eq([newStep.goal_id, newStep.phase_id, newStep.shared_id, newStep.done], ['shared-pg-0001', sh.phases.pp, 'shared-pg-0001', 1], 'new step links to the new goal and phase, keeps done');
    eq(newStep.assignee_id, null, 'SOC-10: a step assigned to me (NULL) stays NULL when the goal is shared');
    eq(q(m, "SELECT goal_id FROM habits WHERE id = 'hg'")[0].goal_id, 'shared-pg-0001', 'habits.goal_id follows the new id');
    const pOps = outbox(m).filter(o => o.tbl.startsWith('goal')).map(o => o.tbl + ':' + o.op + ':' + o.pk.id).sort();
    eq(pOps, ['goal_activity:delete:pa', 'goal_phases:delete:pp', 'goal_steps:delete:ps', 'goals:delete:pg'], 'personal outbox: only deletes of the old rows (no shared row)');
    eq(sOut().map(o => o.tbl + ':' + o.op).filter((v, i, a) => a.indexOf(v) === i).sort(), ['goal_activity:upsert', 'goal_phases:upsert', 'goal_steps:upsert', 'goals:upsert'], 'shared_outbox: upserts of the new rows');
    ok(!sOut().some(o => o.op === 'delete'), 'shared_outbox: no deletes for a share');
    eq(m.shareGoalLocal('shared-pg-0001', {}), null, 'a shared goal cannot be shared again');

    // keepSharedCopy: shared rows go silently, copies are personal with NEW ids and personal upserts
    wipe(m); wipeS();
    m.applyShared('goal_steps', [{ id: 'partner-step', goal_id: 'shared-pg-0001', phase_id: sh.phases.pp, title: 'Ben did', done: 1, done_by: 'u-ben', done_at: T0, assignee_id: 'u-ben', updated_at: FUT }]);
    wipe(m); wipeS();
    const kc = m.keepSharedCopy('shared-pg-0001');
    ok(kc && kc.goalId !== 'shared-pg-0001', 'keepSharedCopy gives the goal a new id');
    eq(q(m, "SELECT COUNT(*) AS n FROM goals WHERE shared_id = 'shared-pg-0001'")[0].n, 0, 'no shared rows left');
    ok(['goals', 'goal_phases', 'goal_steps', 'goal_activity'].every(t => q(m, `SELECT COUNT(*) AS n FROM ${t} WHERE shared_id IS NOT NULL AND shared_id = 'shared-pg-0001'`)[0].n === 0), 'no shared rows left in any table');
    eq(sOut(), [], 'keepSharedCopy deletes nothing in the shared cloud (no shared_outbox rows)');
    const cOps = outbox(m).map(o => o.tbl + ':' + o.op);
    ok(cOps.includes('goals:upsert') && cOps.includes('goal_steps:upsert') && cOps.includes('goal_phases:upsert') && cOps.includes('goal_activity:upsert') && !cOps.some(o => o.endsWith(':delete')), 'keepSharedCopy -> personal outbox upserts only');
    // SOC-11 (rule 5): done_by is local only, so a partner's step must not stay done on the copy (other PCs would count it as mine)
    eq(q(m, `SELECT shared_id, done, done_at, done_by, assignee_id FROM goal_steps WHERE id = '${kc.steps['partner-step']}'`)[0], { shared_id: null, done: 0, done_at: null, done_by: null, assignee_id: null }, 'copy: partner-done step comes back open, shared_id cleared, assignee cleared');
    eq(q(m, `SELECT done FROM goal_steps WHERE id = '${kc.steps[sh.steps.ps]}'`)[0].done, 1, 'copy: my own done step stays done');
    // SOC-10 goals badges: shared goals are not counted (the query the reward engine and the profile use)
    m.db.run(`INSERT INTO goals (id, title, status, shared_id, created_at) VALUES ('sgA', 'Sh', 'achieved', 'sgA', '${T0}')`);
    m.db.run(`INSERT INTO goals (id, title, status, created_at) VALUES ('pgA', 'Pe', 'achieved', '${T0}')`);
    eq(q(m, "SELECT COUNT(*) AS n FROM goals WHERE shared_id IS NULL AND status IN ('achieved','completed')")[0].n, 1, 'goal-level counts skip shared goals');
    m.db.run("DELETE FROM goals WHERE id IN ('sgA','pgA')"); wipe(m); wipeS();
    eq(q(m, "SELECT goal_id FROM habits WHERE id = 'hg'")[0].goal_id, kc.goalId, 'habits.goal_id follows the copy');
    ok(m.allRows('goals').some(r => r.id === kc.goalId), 'the copy is a personal row (in allRows)');

    // dropShared: silent removal
    m.db.run(`INSERT INTO goals (id, title, shared_id, created_at) VALUES ('sg9', 'Drop', 'sg9', '${T0}')`);
    m.db.run(`INSERT INTO goal_steps (id, goal_id, title, shared_id, created_at) VALUES ('ss9', 'sg9', 'x', 'sg9', '${T0}')`);
    wipe(m);
    const dropped = m.dropShared('sg9');
    eq(dropped, 2, 'dropShared removes the item rows');
    eq([outbox(m).length, sOut().length], [0, 0], 'dropShared deletes in neither the personal nor the shared cloud');

    // sign-out forgets unsent shared changes; partner done_by never counts
    m.db.run(`INSERT INTO goals (id, title, shared_id, created_at) VALUES ('sg8', 'Out', 'sg8', '${T0}')`);
    ok(m.sharedOutboxCount() > 0, 'a shared edit is queued while signed in');
    m.clearSocial();
    eq(m.sharedOutboxCount(), 0, 'clearSocial (sign-out) forgets unsent shared changes');
    m.db.run(`INSERT INTO goals (id, title, shared_id, created_at) VALUES ('sg7', 'Out', 'sg7', '${T0}')`);
    eq(m.sharedOutboxCount(), 0, 'after sign-out, shared edits are not queued');
    // wipeSynced keeps Grove's rows
    m.wipeSynced();
    ok(q(m, "SELECT id FROM goals WHERE shared_id IS NOT NULL").length === 3 && q(m, "SELECT id FROM goals WHERE shared_id IS NULL").length === 0, 'wipeSynced removes personal goals but keeps shared ones');
    // reward / profile filters (queries as written in the services)
    const SQL_R = "SELECT done_at FROM goal_steps WHERE done = 1 AND done_by IS NULL";
    const svc = fs.readFileSync(path.join(root, 'src/services/rewardService.js'), 'utf8') + fs.readFileSync(path.join(root, 'src/services/profileService.js'), 'utf8');
    ok(svc.includes("'" + SQL_R + "'") && svc.includes('done = 1 AND done_by IS NULL AND done_at IS NOT NULL'), 'rewardService and profileService filter done_by IS NULL');
    m.db.run(`INSERT INTO goal_steps (id, goal_id, title, done, done_at, done_by, shared_id, created_at) VALUES ('c1', 'sg7', 'mine', 1, '${T0}', NULL, 'sg7', '${T0}'), ('c2', 'sg7', 'partner', 1, '${T0}', 'u-ben', 'sg7', '${T0}')`);
    eq(q(m, SQL_R).length, 1, 'partner-done steps do not count in stats');
}

// ---------- 2. old-schema database ----------
console.log('Old-schema database');
{
    const oldDir = path.join(tmpRoot, 'old');
    const oldFile = path.join(tmpRoot, 'database.old.cjs');
    // 7a08d66 is the last commit before sync tracking.
    fs.writeFileSync(oldFile, execSync('git show 7a08d66:database.cjs', { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }));
    const old = await open(oldFile, oldDir);
    ok(q(old, "SELECT name FROM sqlite_master WHERE name = 'sync_outbox'").length === 0, 'old file has no sync tables');

    const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
    const rowText = (r, prev) => [prev || '', r.seq, r.day, r.source, r.source_id, r.coins, r.xp, r.created_at].join('|');
    let prev = '';
    const chain = [];
    for (let i = 1; i <= 4; i++) {
        const r = { id: 'L' + i, seq: i, day: '2026-03-0' + i, source: 'task', source_id: 's' + i, coins: 10, xp: 5, created_at: `2026-03-0${i}T09:00:00.000Z` };
        r.prev_hash = prev; r.hash = sha(rowText(r, prev)); prev = r.hash; chain.push(r);
        old.db.run('INSERT INTO reward_ledger (id, seq, day, source, source_id, coins, xp, created_at, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?)',
            [r.id, r.seq, r.day, r.source, r.source_id, r.coins, r.xp, r.created_at, r.prev_hash, r.hash]);
    }
    old.db.run("INSERT INTO tasks (id, title, created_at) VALUES ('ot1', 'old task', '2026-01-01T00:00:00.000Z')");
    old.db.run("INSERT INTO habits (id, title, created_at) VALUES ('oh1', 'old habit', '2026-01-01T00:00:00.000Z')");
    old.db.run("INSERT INTO habit_logs (id, habit_id, completed_at) VALUES ('ol1', 'oh1', '2026-01-05T07:00:00.000Z')");
    old.db.run("INSERT INTO app_meta (key, value) VALUES ('onboarding', '{}')");
    old.db.run("INSERT INTO goals (id, title, created_at) VALUES ('og1', 'old goal', '2026-01-01T00:00:00.000Z')");
    old.db.run("INSERT INTO goal_steps (id, goal_id, title, done, done_at, created_at) VALUES ('os1', 'og1', 'old step', 1, '2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z')");
    old.save();

    const m = await open(dbFile, oldDir);
    eq(q(m, "SELECT updated_at FROM tasks WHERE id = 'ot1'")[0].updated_at, '2026-01-01T00:00:00.000Z', 'task without updated_at backfilled from created_at');
    eq(q(m, "SELECT updated_at FROM habit_logs WHERE id = 'ol1'")[0].updated_at, '2026-01-05T07:00:00.000Z', 'habit_log backfilled from completed_at');
    ok(q(m, "SELECT COUNT(*) AS n FROM reward_ledger WHERE device_id IS NULL OR updated_at IS NULL")[0].n === 0, 'existing ledger rows got device_id and updated_at');
    eq(m.outboxCount(), 0, 'migration queues nothing');
    eq(m.getSyncState('enabled'), '0', 'sync disabled after migration');
    // ledger chain still verifies (same check as rewardService.verify: hash of rowText over seq order)
    const rows = q(m, 'SELECT * FROM reward_ledger ORDER BY seq');
    let p = '', good = true;
    for (const r of rows) { if (r.prev_hash !== p || sha(rowText(r, p)) !== r.hash) good = false; p = r.hash; }
    ok(good && rows.length === 4, 'reward ledger chain verifies after migration');
    // SOC-9: goal tables gain shared_id / done_by with NULL, nothing queued, personal rows stay in allRows
    eq(q(m, "SELECT shared_id FROM goals WHERE id = 'og1'")[0].shared_id, null, 'old goal migrates with shared_id NULL');
    eq(q(m, "SELECT shared_id, done_by FROM goal_steps WHERE id = 'os1'")[0], { shared_id: null, done_by: null }, 'old step migrates with shared_id/done_by NULL');
    eq(m.allRows('goals').length, 1, 'old goal is still a personal row');
    ok(q(m, "SELECT name FROM sqlite_master WHERE name = 'shared_outbox'").length === 1, 'old database gets shared_outbox');
    // old tables still readable the old way
    eq(q(m, 'SELECT id FROM tasks').length, 1, 'existing data intact');
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll sync tracking checks passed.');
process.exit(failed ? 1 : 0);
