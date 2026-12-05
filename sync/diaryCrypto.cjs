/* Diary cloud encryption primitives (SYNC-1 Step 4a-2). Node crypto only, no Electron.
 * Format of every sealed value: 'enc:v1:<base64 iv>:<base64 ciphertext+tag>' (AES-256-GCM, random 12-byte IV).
 * The key comes from the diary sync passphrase: PBKDF2-SHA256, per-user random salt, many iterations. */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
const ITERATIONS = 600000; // above the 310,000 floor; stored in the params, so it can be raised later
const CHECK_TEXT = 'shuuchuu-diary-check-v1';

const deriveKey = (passphrase, salt, iterations = ITERATIONS) => new Promise((resolve, reject) => {
    crypto.pbkdf2(String(passphrase), salt, iterations, 32, 'sha256', (err, key) => (err ? reject(err) : resolve(key)));
});

const seal = (key, text) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final(), c.getAuthTag()]);
    return `${PREFIX}${iv.toString('base64')}:${ct.toString('base64')}`;
};

/** Throws when the key is wrong or the value was changed. */
const open = (key, sealed) => {
    const s = String(sealed || '');
    if (!s.startsWith(PREFIX)) throw new Error('not sealed');
    const [ivB64, ctB64] = s.slice(PREFIX.length).split(':');
    const iv = Buffer.from(ivB64, 'base64');
    const all = Buffer.from(ctB64, 'base64');
    if (iv.length !== 12 || all.length < 16) throw new Error('bad envelope');
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
    d.setAuthTag(all.subarray(all.length - 16));
    return Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]).toString('utf8');
};

const isSealed = (v) => typeof v === 'string' && v.startsWith(PREFIX);

/** New per-user params (stored in the cloud as an app_meta row): public salt plus an encrypted check value. */
const makeParams = async (passphrase) => {
    const salt = crypto.randomBytes(16);
    const key = await deriveKey(passphrase, salt, ITERATIONS);
    return { params: { v: 1, salt: salt.toString('base64'), iter: ITERATIONS, check: seal(key, CHECK_TEXT) }, key };
};

/** Key for this passphrase under these params, or null when the passphrase is wrong. */
const keyFromParams = async (passphrase, params) => {
    if (!params || !params.salt || !params.check) return null;
    const iter = Math.max(Number(params.iter) || 0, 310000);
    const key = await deriveKey(passphrase, Buffer.from(params.salt, 'base64'), iter);
    try { return open(key, params.check) === CHECK_TEXT ? key : null; } catch { return null; }
};

module.exports = { PREFIX, ITERATIONS, deriveKey, seal, open, isSealed, makeParams, keyFromParams };
