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
    // old tables still readable the old way
    eq(q(m, 'SELECT id FROM tasks').length, 1, 'existing data intact');
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll sync tracking checks passed.');
process.exit(failed ? 1 : 0);
