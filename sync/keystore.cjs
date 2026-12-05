/* Where the derived diary key is kept between runs (SYNC-1 Step 4a-2): one small JSON file in userData, encrypted
 * with Electron safeStorage (same idea as auth-session.bin). Without safeStorage the key lives in memory only,
 * so the passphrase is asked again after a restart. The passphrase itself is never stored. */
const fs = require('fs');
const path = require('path');

const createKeyStorage = ({ dir, safeStorage }) => {
    const file = path.join(dir, 'diary-sync-key.bin');
    const can = () => { try { return Boolean(safeStorage && safeStorage.isEncryptionAvailable()); } catch { return false; } };
    return {
        load() {
            if (!can()) return null;
            try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(file))) || null; } catch { return null; }
        },
        save(obj) {
            if (!can()) return;
            try {
                const tmp = `${file}.tmp`;
                fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(obj)));
                fs.renameSync(tmp, file);
            } catch (e) { console.warn('[sync] could not save the diary key:', e.message); }
        },
        clear() { try { fs.rmSync(file, { force: true }); } catch { /* already gone */ } },
    };
};

const createMemoryStorage = (initial = null) => {
    let v = initial;
    return { load: () => v, save: (o) => { v = o; }, clear: () => { v = null; } };
};

module.exports = { createKeyStorage, createMemoryStorage };
