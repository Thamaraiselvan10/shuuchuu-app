/* Diary in the cloud, ciphertext only (SYNC-1 Step 4a-2). Main process; no Electron in here (storage is injected).
 *
 * Until a passphrase is set on this device the diary_entries table is skipped (status 'needsPassphrase').
 * The passphrase derives an AES-256 key (PBKDF2, per-user random salt). The salt and an encrypted check value live
 * in the cloud as one app_meta row (key 'diary_sync_params'): neither is secret, and they let a new device verify
 * the passphrase before anything is uploaded or overwritten. The derived key (never the passphrase) is kept with
 * Electron safeStorage and removed on sign-out.
 *
 * What goes up for an entry: id, updated_at and ONE envelope holding every other column (dates, mood, text, and the
 * local PIN-vault `cipher` if the entry has one). diary_vault itself is never uploaded. */
const { SyncError } = require('./errors.cjs');
const { rowToCloud } = require('./coerce.cjs');
const C = require('./diaryCrypto.cjs');

const PARAM_KEY = 'diary_sync_params';
const MIN_LENGTH = 8;
const KEEP = ['id', 'updated_at'];

/** storage: { load() -> { userId, key, salt } | null, save(obj), clear() } */
const createDiary = ({ db, cloud, storage }) => {
    let held = null; // { userId, key: Buffer, salt }
    const stored = storage.load();
    if (stored && stored.key) held = { userId: stored.userId, key: Buffer.from(stored.key, 'base64'), salt: stored.salt };

    const ready = (userId) => Boolean(held && userId && held.userId === userId);
    const hold = (userId, key, salt) => {
        held = { userId, key, salt };
        storage.save({ userId, key: key.toString('base64'), salt });
    };
    const clear = () => { held = null; storage.clear(); };

    const parse = (text) => { try { const p = JSON.parse(text); return p && p.salt ? p : null; } catch { return null; } };
    const localParams = () => { const r = db.getRow('app_meta', { key: PARAM_KEY }); return r ? parse(r.value) : null; };
    const cloudParams = async () => {
        const res = await cloud.pull({ app_meta: null }, 1000);
        const row = (res.app_meta || []).find(r => r.key === PARAM_KEY && !r.deleted_at);
        return row ? parse(row.value) : null;
    };

    const codec = {
        seal(tbl, row) {
            if (tbl !== 'diary_entries') return row;
            if (!held) throw new SyncError('other', 'Diary passphrase is not set on this device.');
            const bundle = {};
            const out = {};
            for (const [k, v] of Object.entries(row)) {
                if (KEEP.includes(k)) out[k] = v; else { bundle[k] = v; out[k] = null; }
            }
            out.cipher = C.seal(held.key, JSON.stringify(bundle));
            out.encrypted = 1;
            return out;
        },
        /** The local row for a cloud row, or null when it cannot be opened (never applied). */
        open(tbl, row) {
            if (tbl !== 'diary_entries') return row;
            if (!held || !C.isSealed(row.cipher)) return null;
            try {
                const bundle = JSON.parse(C.open(held.key, row.cipher));
                const out = { ...row };
                for (const k of Object.keys(out)) if (!KEEP.includes(k) && !['user_id', 'synced_at', 'deleted_at'].includes(k)) out[k] = null;
                return { ...out, ...bundle, id: row.id, updated_at: row.updated_at };
            } catch { return null; }
        },
    };

    /** Set or enter the passphrase on this device. Wrong passphrase: { ok: false } and nothing is changed or uploaded. */
    const setPassphrase = async (userId, passphrase) => {
        if (!userId) return { ok: false, error: { code: 'auth', message: 'Sign in first.' } };
        if (typeof passphrase !== 'string' || passphrase.length < MIN_LENGTH) {
            return { ok: false, error: { code: 'weak_passphrase', message: `Use at least ${MIN_LENGTH} characters.` } };
        }
        const wrong = { ok: false, error: { code: 'wrong_passphrase', message: 'That is not the passphrase this diary was saved with.' } };
        let params = await cloudParams(); // throws a SyncError when offline: the passphrase cannot be checked
        if (params) {
            const key = await C.keyFromParams(passphrase, params);
            if (!key) return wrong;
            hold(userId, key, params.salt);
            return { ok: true, created: false };
        }
        const made = await C.makeParams(passphrase);
        db.db.run('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)', [PARAM_KEY, JSON.stringify(made.params)]);
        db.save();
        const row = db.getRow('app_meta', { key: PARAM_KEY });
        await cloud.push('app_meta', [rowToCloud('app_meta', row)]);
        params = await cloudParams(); // two devices may race: the cloud keeps one row, everyone uses that one
        if (params && params.salt !== made.params.salt) {
            const key = await C.keyFromParams(passphrase, params);
            if (!key) return wrong;
            hold(userId, key, params.salt);
            return { ok: true, created: false };
        }
        hold(userId, made.key, made.params.salt);
        return { ok: true, created: true };
    };

    /** After a pull: if another device replaced the params (reset, new passphrase), this key no longer fits. */
    const checkParams = () => {
        if (!held) return false;
        const p = localParams();
        if (p && p.salt !== held.salt) { clear(); return true; }
        return false;
    };

    /** Forgot the passphrase: remove the cloud diary copy and its params. The local diary is not touched. */
    const resetCloud = async () => {
        await cloud.purge('diary_entries');
        await cloud.purge('app_meta', 'key', PARAM_KEY);
        db.applyRemote('app_meta', [], [{ key: PARAM_KEY }]);
        const forget = (key) => {
            try {
                const o = JSON.parse(db.getSyncState(key) || (key === 'bulk_pushed' ? '[]' : '{}'));
                if (Array.isArray(o)) db.setSyncState(key, JSON.stringify(o.filter(t => t !== 'diary_entries')));
                else { delete o.diary_entries; db.setSyncState(key, JSON.stringify(o)); }
            } catch { /* nothing stored */ }
        };
        forget('bulk_pushed'); forget('last_pull'); // the next passphrase uploads the whole local diary again
        clear();
    };

    return {
        codec, ready, clear, setPassphrase, checkParams, resetCloud,
        /** 'off' signed out | 'needsPassphrase' | 'on' */
        status: (userId) => (!userId ? 'off' : ready(userId) ? 'on' : 'needsPassphrase'),
        heldFor: () => (held ? held.userId : null),
    };
};

module.exports = { createDiary, PARAM_KEY, MIN_LENGTH };
