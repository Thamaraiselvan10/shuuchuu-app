/*
 * Accounts (AUTH-1, cloud-sync brief Step 3). Main process only: tokens never reach the renderer.
 *
 * - Real backend: @supabase/supabase-js with the PUBLISHABLE key (config/cloud.json, the one source of truth).
 * - Session: persisted to userData/auth-session.bin, encrypted with Electron safeStorage (DPAPI on Windows).
 *   If safeStorage is not available the session lives in memory only (you sign in again after a restart); logged.
 * - Test backend (SHUUCHUU_TEST=1 and SHUUCHUU_FAKE_AUTH=1): an in-memory fake, so smoke tests never send
 *   email or create real accounts. Code "123456" is always valid; existing@shuuchuu.test / password123 exists.
 *
 * Every flow returns { ok: true, ... } or { ok: false, error: { code, message } }. It never throws to the renderer.
 * The renderer only ever gets { signedIn, email, userId } (plus resendSeconds).
 */
const fs = require('fs');
const path = require('path');
const { app, safeStorage, BrowserWindow, ipcMain } = require('electron');
const cloud = require('./config/cloud.json');

const IS_FAKE = process.env.SHUUCHUU_TEST === '1' && process.env.SHUUCHUU_FAKE_AUTH === '1';
const RESEND_SECONDS = 60;
const FAKE_RESEND_SECONDS = 4;
const MIN_PASSWORD = 8;
const CODE_LENGTH = 6;

/* ---------- Friendly errors ---------- */

const MESSAGES = {
    invalid_credentials: 'That email and password do not match. Check them and try again.',
    email_not_confirmed: 'This email has not been confirmed yet. We can send you a new code.',
    user_exists: 'There is already an account with this email. Sign in instead?',
    invalid_code: 'That code is not right, or it has expired. Check it or ask for a new one.',
    weak_password: `Use at least ${MIN_PASSWORD} characters for your password.`,
    same_password: 'Choose a password you have not used on this account before.',
    rate_limited: 'Too many tries for now. Please wait a minute and try again.',
    offline: 'You\'re offline. Your data is safe on this PC; sign in when you\'re connected.',
    invalid_email: 'That does not look like an email address.',
    not_signed_in: 'You are not signed in.',
    unavailable: 'Accounts are not available right now. Your data is safe on this PC.',
    unknown: 'Something went wrong. Please try again in a moment.',
};

const fail = (code) => ({ ok: false, error: { code, message: MESSAGES[code] || MESSAGES.unknown } });

/** Map a Supabase (or fake) error to one of our codes. */
const mapError = (err) => {
    if (!err) return 'unknown';
    const code = String(err.code || '');
    const msg = String(err.message || '').toLowerCase();
    const status = Number(err.status);
    if (err.name === 'AuthRetryableFetchError' || status === 0 || /failed to fetch|fetch failed|network|enotfound|econnrefused|etimedout|econnreset|getaddrinfo/.test(msg)) return 'offline';
    if (code === 'invalid_credentials' || /invalid login credentials/.test(msg)) return 'invalid_credentials';
    if (code === 'email_not_confirmed' || /email not confirmed/.test(msg)) return 'email_not_confirmed';
    if (code === 'user_already_exists' || code === 'email_exists' || /already registered|already been registered/.test(msg)) return 'user_exists';
    if (code === 'otp_expired' || code === 'otp_disabled' || /token has expired|invalid token|otp/.test(msg)) return 'invalid_code';
    if (code === 'weak_password' || /password should be|at least \d+ characters/.test(msg)) return 'weak_password';
    if (code === 'same_password' || /different from the old password/.test(msg)) return 'same_password';
    if (/rate_limit/.test(code) || status === 429 || /rate limit|too many|only request this after/.test(msg)) return 'rate_limited';
    if (code === 'validation_failed' && /email/.test(msg)) return 'invalid_email';
    if (/invalid.*email|unable to validate email/.test(msg)) return 'invalid_email';
    return 'unknown';
};

/* ---------- Session storage (encrypted file) ---------- */

const makeStorage = () => {
    const file = () => path.join(app.getPath('userData'), 'auth-session.bin');
    let cache = null;
    let encrypted = null; // decided on first use (safeStorage needs app ready)

    const canEncrypt = () => {
        if (encrypted === null) {
            try { encrypted = Boolean(safeStorage && safeStorage.isEncryptionAvailable()); } catch { encrypted = false; }
            if (!encrypted) console.warn('[auth] safeStorage is not available: the session is kept in memory only and is lost when the app closes.');
        }
        return encrypted;
    };
    const load = () => {
        if (cache) return cache;
        cache = {};
        if (!canEncrypt()) return cache;
        try {
            const buf = fs.readFileSync(file());
            cache = JSON.parse(safeStorage.decryptString(buf)) || {};
        } catch { cache = {}; } // no file yet, or unreadable: start signed out
        return cache;
    };
    const save = () => {
        if (!canEncrypt()) return;
        try {
            if (!Object.keys(cache).length) { fs.rmSync(file(), { force: true }); return; }
            const tmp = `${file()}.tmp`;
            fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(cache)));
            fs.renameSync(tmp, file());
        } catch (e) { console.warn('[auth] could not save the session:', e.message); }
    };
    return {
        getItem: (k) => (load()[k] ?? null),
        setItem: (k, v) => { load()[k] = v; save(); },
        removeItem: (k) => { delete load()[k]; save(); },
        clear: () => { cache = {}; save(); },
        peek: () => ({ ...load() }),
    };
};

/* ---------- Fake backend (tests only) ---------- */

const makeFake = (storage) => {
    const users = new Map([['existing@shuuchuu.test', { id: 'fake-user-existing', password: 'password123', confirmed: true }]]);
    const KEY = 'fake-session';
    let offline = false;
    let listener = null;
    const netErr = () => ({ name: 'AuthRetryableFetchError', message: 'fetch failed', status: 0 });
    const apiErr = (code, message, status = 400) => ({ name: 'AuthApiError', code, message, status });
    const sessionFor = (email) => ({ user: { id: users.get(email).id, email }, access_token: 'fake', refresh_token: 'fake' });
    const setSession = (email) => {
        storage.setItem(KEY, JSON.stringify({ email }));
        const s = sessionFor(email);
        listener?.('SIGNED_IN', s);
        return s;
    };
    const norm = (e) => String(e || '').trim().toLowerCase();

    return {
        isFake: true,
        resendSeconds: FAKE_RESEND_SECONDS,
        control(cmd) {
            if (cmd && typeof cmd.offline === 'boolean') offline = cmd.offline;
            if (cmd && cmd.reset) { users.clear(); users.set('existing@shuuchuu.test', { id: 'fake-user-existing', password: 'password123', confirmed: true }); }
            return { offline };
        },
        onAuthStateChange(cb) { listener = cb; },
        initialSession() {
            try { const { email } = JSON.parse(storage.getItem(KEY) || 'null') || {}; return email && users.has(email) ? sessionFor(email) : null; } catch { return null; }
        },
        async signUp({ email, password }) {
            if (offline) return { error: netErr() };
            const e = norm(email);
            if (users.get(e)?.confirmed) return { data: { user: { identities: [] }, session: null }, error: null };
            if (String(password).length < MIN_PASSWORD) return { error: apiErr('weak_password', 'Password should be at least 8 characters.', 422) };
            users.set(e, { id: `fake-user-${users.size + 1}`, password, confirmed: false });
            return { data: { user: { identities: [{}] }, session: null }, error: null };
        },
        async verifyOtp({ email, token, type }) {
            if (offline) return { error: netErr() };
            const e = norm(email);
            const u = users.get(e);
            if (!u || token !== '123456' || !['signup', 'recovery'].includes(type)) return { error: apiErr('otp_expired', 'Token has expired or is invalid', 403) };
            u.confirmed = true;
            return { data: { session: setSession(e) }, error: null };
        },
        async resend() { return offline ? { error: netErr() } : { data: {}, error: null }; },
        async signInWithPassword({ email, password }) {
            if (offline) return { error: netErr() };
            const e = norm(email);
            const u = users.get(e);
            if (!u || u.password !== password) return { error: apiErr('invalid_credentials', 'Invalid login credentials') };
            if (!u.confirmed) return { error: apiErr('email_not_confirmed', 'Email not confirmed') };
            return { data: { session: setSession(e) }, error: null };
        },
        async resetPasswordForEmail() { return offline ? { error: netErr() } : { data: {}, error: null }; },
        async updateUser({ password }) {
            if (offline) return { error: netErr() };
            const { email } = JSON.parse(storage.getItem(KEY) || 'null') || {};
            const u = users.get(email);
            if (!u) return { error: apiErr('session_not_found', 'Auth session missing!', 401) };
            if (password === u.password) return { error: apiErr('same_password', 'New password should be different from the old password.', 422) };
            u.password = password;
            return { data: { user: { id: u.id, email } }, error: null };
        },
        async signOut() { storage.removeItem(KEY); listener?.('SIGNED_OUT', null); return { error: null }; },
    };
};

/* ---------- Real backend (supabase-js) ---------- */

const makeReal = (storage) => {
    const { createClient } = require('@supabase/supabase-js');
    const client = createClient(cloud.SUPABASE_URL, cloud.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage },
        // Electron 29 runs Node 20, which has no native WebSocket, and supabase-js refuses to start without one.
        // We never use Realtime (sync is plain requests), so give it a stand-in that is never constructed.
        realtime: { transport: class NoRealtime { constructor() { throw new Error('Realtime is not used in Shuuchuu'); } } },
    });
    const a = client.auth;
    return {
        isFake: false,
        client, // main-process only: sync.cjs uses it; never sent to the renderer
        resendSeconds: RESEND_SECONDS,
        onAuthStateChange(cb) { a.onAuthStateChange((event, session) => cb(event, session)); },
        // Read the stored session without the network, so a signed-in person still looks signed in offline.
        initialSession() {
            for (const [k, v] of Object.entries(storage.peek())) {
                if (!/^sb-.*-auth-token$/.test(k)) continue;
                try { const s = JSON.parse(v); if (s?.user) return s; } catch { /* ignore */ }
            }
            return null;
        },
        signUp: (p) => a.signUp(p),
        verifyOtp: (p) => a.verifyOtp(p),
        resend: (p) => a.resend(p),
        signInWithPassword: (p) => a.signInWithPassword(p),
        resetPasswordForEmail: (email) => a.resetPasswordForEmail(email),
        updateUser: (p) => a.updateUser(p),
        signOut: () => a.signOut({ scope: 'local' }),
    };
};

/* ---------- The module ---------- */

let storage = null;
let backend = null;
let snapshot = { signedIn: false, email: null, userId: null };
let recoveryPending = false; // verified a reset code but not set the new password yet: not "signed in" to the app

const publicStatus = () => ({
    signedIn: snapshot.signedIn && !recoveryPending,
    email: snapshot.signedIn && !recoveryPending ? snapshot.email : null,
    userId: snapshot.signedIn && !recoveryPending ? snapshot.userId : null,
    resendSeconds: backend?.resendSeconds ?? RESEND_SECONDS,
});

let lastEmitted = '';
const emit = () => {
    const st = publicStatus();
    const key = JSON.stringify(st);
    if (key === lastEmitted) return;
    lastEmitted = key;
    for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send('auth:changed', st);
    }
};

const listeners = new Set();
const setSnapshot = (session) => {
    snapshot = session?.user
        ? { signedIn: true, email: session.user.email || null, userId: session.user.id || null }
        : { signedIn: false, email: null, userId: null };
    emit();
    notify();
};
const notify = () => { for (const fn of listeners) { try { fn(); } catch (e) { console.warn('[auth] listener:', e.message); } } };

/* A reset code was accepted but the new password was not saved yet. Persisted, so closing the app in that
 * state does not leave the person signed in. Stored next to the session (same encrypted file). */
const RECOVERY_FLAG = 'shuuchuu-recovery-pending';
const setRecoveryPending = (on) => {
    recoveryPending = on;
    if (!storage) return;
    if (on) storage.setItem(RECOVERY_FLAG, '1'); else if (storage.getItem(RECOVERY_FLAG) != null) storage.removeItem(RECOVERY_FLAG);
};

const init = () => {
    if (backend) return;
    storage = makeStorage();
    try {
        backend = IS_FAKE ? makeFake(storage) : makeReal(storage);
    } catch (e) {
        console.warn('[auth] could not start the account service:', e.message);
        backend = null;
        return;
    }
    backend.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') setSnapshot(null);
        else if (session) setSnapshot(session);
    });
    const first = backend.initialSession();
    if (storage.getItem(RECOVERY_FLAG) === '1') {
        // Closed after a reset code was accepted and before a new password was saved: do not stay signed in.
        recoveryPending = false;
        Promise.resolve(backend.signOut()).catch(() => {}).finally(() => { storage.clear(); setSnapshot(null); });
        return;
    }
    if (first) setSnapshot(first);
};

const isEmail = (e) => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) && e.length <= 254;
const cleanEmail = (e) => String(e || '').trim().toLowerCase();
const isCode = (t) => typeof t === 'string' && new RegExp(`^\\d{${CODE_LENGTH}}$`).test(t.trim());

/** Run one backend call, never throw. */
const guard = async (fn) => {
    if (!backend) return fail('unavailable');
    try { return await fn(); } catch (e) { return fail(mapError(e)); }
};
const failFrom = (error) => fail(mapError(error));

const api = {
    status: async () => publicStatus(),

    async signUp({ email, password } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        if (typeof password !== 'string' || password.length < MIN_PASSWORD) return fail('weak_password');
        return guard(async () => {
            const { data, error } = await backend.signUp({ email: cleanEmail(email), password });
            if (error) return failFrom(error);
            // With "Confirm email" on, an address that already has an account comes back with no identities and no error.
            if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return fail('user_exists');
            return { ok: true, email: cleanEmail(email), resendSeconds: publicStatus().resendSeconds };
        });
    },

    async verifySignup({ email, token } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        if (!isCode(token)) return fail('invalid_code');
        return guard(async () => {
            const { error } = await backend.verifyOtp({ email: cleanEmail(email), token: token.trim(), type: 'signup' });
            if (error) return failFrom(error);
            return { ok: true, status: publicStatus() };
        });
    },

    async resendSignup({ email } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        return guard(async () => {
            const { error } = await backend.resend({ type: 'signup', email: cleanEmail(email) });
            if (error) return failFrom(error);
            return { ok: true, resendSeconds: publicStatus().resendSeconds };
        });
    },

    async signIn({ email, password } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        if (typeof password !== 'string' || !password) return fail('invalid_credentials');
        return guard(async () => {
            const { error } = await backend.signInWithPassword({ email: cleanEmail(email), password });
            if (error) return failFrom(error);
            setRecoveryPending(false);
            emit();
            notify();
            return { ok: true, status: publicStatus() };
        });
    },

    async forgot({ email } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        return guard(async () => {
            const { error } = await backend.resetPasswordForEmail(cleanEmail(email));
            if (error) return failFrom(error);
            return { ok: true, email: cleanEmail(email), resendSeconds: publicStatus().resendSeconds };
        });
    },

    async verifyRecovery({ email, token } = {}) {
        if (!isEmail(email)) return fail('invalid_email');
        if (!isCode(token)) return fail('invalid_code');
        return guard(async () => {
            setRecoveryPending(true); // set first so the brief SIGNED_IN event does not look like a sign-in
            const { error } = await backend.verifyOtp({ email: cleanEmail(email), token: token.trim(), type: 'recovery' });
            if (error) { setRecoveryPending(false); return failFrom(error); }
            return { ok: true };
        });
    },

    async setNewPassword({ password } = {}) {
        if (typeof password !== 'string' || password.length < MIN_PASSWORD) return fail('weak_password');
        return guard(async () => {
            const { error } = await backend.updateUser({ password });
            if (error) return failFrom(error);
            setRecoveryPending(false);
            emit();
            notify();
            return { ok: true, status: publicStatus() };
        });
    },

    /** Local data always stays on this PC for now (removing it is Step 4's job). */
    async signOut() {
        if (!backend) return fail('unavailable');
        for (const fn of beforeSignOut) { try { await fn(); } catch (e) { /* best effort */ } }
        try { await backend.signOut(); } catch (e) { console.warn('[auth] sign out:', e.message); }
        // Offline the server call can fail; the person still asked to leave, so always clear what is stored here.
        recoveryPending = false;
        if (!backend.isFake) storage.clear(); else storage.removeItem(RECOVERY_FLAG);
        setSnapshot(null);
        return { ok: true, status: publicStatus() };
    },
};

const CHANNELS = {
    'auth:signUp': api.signUp, 'auth:verifySignup': api.verifySignup, 'auth:resendSignup': api.resendSignup,
    'auth:signIn': api.signIn, 'auth:forgot': api.forgot, 'auth:verifyRecovery': api.verifyRecovery,
    'auth:setNewPassword': api.setNewPassword, 'auth:signOut': api.signOut, 'auth:status': api.status,
};

/** Call once, after app ready. */
const register = () => {
    init();
    for (const [channel, fn] of Object.entries(CHANNELS)) ipcMain.handle(channel, (event, payload) => fn(payload || {}));
    // TEST-ONLY: flip the fake backend offline / reset it.
    if (IS_FAKE) ipcMain.handle('test-fake-auth', (event, cmd) => backend?.control?.(cmd || {}));
};

/** Main-process only. { client, userId, email } for the real backend, or null (signed out, fake backend, or mid-recovery). */
const getSyncSession = () => {
    if (!backend || backend.isFake || !backend.client) return null;
    if (!snapshot.signedIn || recoveryPending || !snapshot.userId) return null;
    return { client: backend.client, userId: snapshot.userId, email: snapshot.email };
};
/** Main process only (SOC-2). Like getSyncSession but also answers for the fake backend: { userId, email, client | null, fake }.
 *  client is null for the fake backend (Grove then uses its own fake cloud, SHUUCHUU_FAKE_SOCIAL=1). getSyncSession is unchanged. */
const getSocialSession = () => {
    if (!backend || !snapshot.signedIn || recoveryPending || !snapshot.userId) return null;
    const fake = Boolean(backend.isFake);
    if (!fake && !backend.client) return null;
    return { userId: snapshot.userId, email: snapshot.email, client: fake ? null : backend.client, fake };
};
const beforeSignOut = new Set();
/** SOC-10: hooks run (awaited, errors ignored) just before a sign-out clears the session, e.g. Grove's last push. */
const onBeforeSignOut = (fn) => { beforeSignOut.add(fn); return () => beforeSignOut.delete(fn); };
const onSessionChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

module.exports = { register, api, mapError, getSyncSession, getSocialSession, onSessionChange, onBeforeSignOut };
