/* Which tables the engine moves (SYNC-1 Step 4a-1). */

/** Never uploaded or downloaded, whatever else happens.
 * diary_vault: holds the PIN-wrapped diary key. It must never reach the cloud, not even inside another envelope.
 * (Rewards are synced since 4a-2: see rewardService, per-device hash chain and cross-device cap.) */
const SKIP = new Set(['diary_vault']);
/** Moves only once a diary passphrase is set on this device (ctx.diaryReady), and only as ciphertext (ctx.codec). */
const DIARY = 'diary_entries';

const isSkipped = (tbl, ctx) => SKIP.has(tbl) || (tbl === DIARY && !(ctx && ctx.diaryReady));
const syncedTables = (db, ctx) => db.constructor.SYNC_TABLES.filter(t => !isSkipped(t.table, ctx));
const keyCols = (db, tbl) => db.constructor.SYNC_TABLES.find(t => t.table === tbl).key;
const keyOf = (db, tbl, row) => Object.fromEntries(keyCols(db, tbl).map(k => [k, row[k]]));
/** Stable text id of a natural key, same shape as the outbox pk. */
const keyText = (db, tbl, obj) => JSON.stringify(Object.fromEntries(keyCols(db, tbl).map(k => [k, obj[k]])));

module.exports = { SKIP, DIARY, isSkipped, syncedTables, keyCols, keyOf, keyText };
