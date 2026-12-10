/* Cloud sync in the main process (SYNC-1 Step 4a-1). Renderer code never syncs; it only asks and listens.
 *
 * IPC (invoke): sync:status -> status, sync:now -> status, sync:decide('merge'|'wipeLocal') -> status,
 *               sync:signOut({ wipe }) -> { ok, status } | { ok:false, error }
 *               sync:setDiaryPassphrase(passphrase) -> { ok, created?, status } | { ok:false, error:{code,message} }
 *               sync:clearDiaryPassphrase -> status;  sync:resetDiaryCloud -> { ok, status } | { ok:false, error }
 *               sync:getVaultConflict -> { salt_pin, wrapped_pin, salt_rec, wrapped_rec, auto_lock_min, source: 'cloud'|'offer' } | null
 *                                        ('cloud': the synced diary PIN this PC did not take; 'offer': another PC's PIN, published sealed, DIARY-9)
 *               sync:resolveVaultConflict({ adopted?: 'cloud'|'offer' }) -> status (+ refused: true when a conflict appeared meanwhile)
 *               sync:pushSettings({ data, at }) -> boolean;  sync:getSettings -> { data, updatedAt } | null
 *               sync:deviceId -> string | null
 * Events:       sync:status (status), sync:applied (string[] table names), sync:needsDecision ({ email }),
 *               sync:settings ({ data, updatedAt })
 * status = { state: 'off'|'synced'|'syncing'|'offline'|'error', pending, lastSyncedAt, error: {code,message}|null,
 *            diary: 'off'|'needsPassphrase'|'on', vaultConflict: boolean, vaultOffer: boolean, email, needsDecision } */
const { createEngine } = require('./engine.cjs');
const { createScheduler } = require('./scheduler.cjs');
const { createDefault } = require('./cloud.cjs');
const { mapCloudError } = require('./errors.cjs');
const { createDiary } = require('./diary.cjs');
const { createKeyStorage } = require('./keystore.cjs');
const settings = require('./settings.cjs');

const register = ({ db, auth, electron, cloud = createDefault(), diaryStorage = null }) => {
    const { ipcMain, BrowserWindow, net } = electron;
    const getUser = () => auth.getSyncSession();
    const diary = createDiary({ db, cloud, storage: diaryStorage || createKeyStorage({ dir: electron.app.getPath('userData'), safeStorage: electron.safeStorage }) });
    const engine = createEngine({ db, cloud, getUser, diary });

    // Test only (SHUUCHUU_TEST=1): the smoke suite drives the sync UI with a scripted status. See fakeSync below.
    let fake = null;
    const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => (fake ? fake.handle(channel, args[0]) : fn(event, ...args)));

    let status = { state: 'off', pending: 0, lastSyncedAt: null, error: null, diary: 'off', vaultConflict: false, vaultOffer: false, email: null, needsDecision: false };
    let enabledCache = engine.isEnabled();
    let lastKey = '';

    const send = (channel, payload) => {
        for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
    };
    const set = (patch) => {
        if (fake) return fake.status; // test source in charge (SHUUCHUU_TEST=1 only)
        const u = getUser();
        status = { ...status, ...patch, pending: engine.pending(), lastSyncedAt: engine.lastSyncedAt(), email: u?.email || null, diary: diary.status(u?.userId), vaultConflict: Boolean(diary.vaultConflict()), vaultOffer: Boolean(diary.vaultOffer()) };
        const key = JSON.stringify(status);
        if (key !== lastKey) { lastKey = key; send('sync:status', status); }
        return status;
    };

    const online = () => { try { return net.isOnline(); } catch { return true; } };
    const visible = () => BrowserWindow.getAllWindows().some(w => !w.isDestroyed() && w.isVisible() && !w.isMinimized());

    const runCycle = async () => {
        if (!getUser()) { set({ state: 'off', error: null, needsDecision: false }); return { ok: true }; }
        if (!online()) { set({ state: 'offline', error: null }); return { ok: false }; }
        set({ state: 'syncing', error: null });
        try {
            const out = await engine.cycle();
            if (out.status === 'needsDecision') {
                const first = !status.needsDecision;
                set({ state: 'off', needsDecision: true });
                if (first) send('sync:needsDecision', { email: out.email });
                return { ok: true };
            }
            enabledCache = true;
            set({ state: 'synced', error: null, needsDecision: false });
            if (out.applied.length) send('sync:applied', out.applied);
            if (out.settings) send('sync:settings', settings.remote(db));
            return { ok: true };
        } catch (e) {
            const err = mapCloudError(e);
            // Log the real thing: some failures are thrown as plain objects or strings (no .message).
            if (err.code === 'other') console.warn('[sync] cycle failed:', require('util').inspect(e, { depth: 4, breakLength: 120 }), e?.stack ? `\n${e.stack}` : '');
            set(err.code === 'offline' ? { state: 'offline', error: null } : { state: 'error', error: { code: err.code, message: err.message } });
            return { ok: false };
        }
    };

    // One cycle at a time, whoever asks (scheduler or sign-out flush).
    let inflight = null;
    const run = () => (inflight = inflight || runCycle().finally(() => { inflight = null; }));

    const scheduler = createScheduler({ run, isOnline: online, isVisible: visible });

    /** Session changed (sign in/out/refresh). */
    const onSession = () => {
        const u = getUser();
        if (u) {
            if (diary.heldFor() && diary.heldFor() !== u.userId) diary.clear(); // another account: its key is not ours
            scheduler.start(); scheduler.now(); set({}); return;
        }
        scheduler.stop();
        diary.clear(); // signed out: the diary key is removed from this PC
        if (engine.isEnabled()) engine.stop({ wipe: false }); // signed out: keep the data, stop queuing
        enabledCache = false;
        set({ state: 'off', error: null, needsDecision: false });
    };

    handle('sync:status', () => set({}));
    handle('sync:now', () => { scheduler.now(); return set({}); });
    handle('sync:decide', (event, choice) => {
        if (!status.needsDecision) return set({});
        engine.decide(choice);
        scheduler.now();
        return set({});
    });
    handle('sync:signOut', async (event, payload) => {
        const wipe = Boolean(payload && payload.wipe);
        if (wipe && getUser() && !(payload && payload.force) && diary.status(getUser().userId) !== 'on' && db.allRows('diary_entries').length > 0) {
            // The diary only travels with a passphrase; removing this PC's data now would lose it for good.
            return { ok: false, error: { code: 'diaryNotSynced', message: 'Your diary is not saved to the cloud yet (no diary passphrase on this PC). Set one first, or remove anyway.' }, status: set({}) };
        }
        if (wipe && getUser() && engine.pending() > 0 && !(payload && payload.force)) {
            // Last try to save waiting changes to the cloud before they are removed from this PC.
            const r = await run();
            if (!r.ok || engine.pending() > 0) {
                return { ok: false, error: { code: 'unsynced', message: 'Some changes have not reached the cloud yet. Connect and try again, or remove them anyway.' }, status: set({}) };
            }
        }
        scheduler.stop();
        for (let i = 0; i < 100 && scheduler.isRunning(); i++) await new Promise(r => setTimeout(r, 100)); // let a running cycle finish
        engine.stop({ wipe });
        enabledCache = false;
        const res = await auth.api.signOut(); // listener above then sees no session
        set({ state: 'off', error: null, needsDecision: false });
        if (wipe) send('sync:applied', ['*']);
        diary.clear();
        return { ok: true, status, auth: res && res.status };
    });

    handle('sync:setDiaryPassphrase', async (event, passphrase) => {
        const u = getUser();
        if (!u) return { ok: false, error: { code: 'auth', message: 'Sign in first.' }, status: set({}) };
        try {
            const res = await diary.setPassphrase(u.userId, passphrase);
            if (res.ok) { set({}); scheduler.now(); }
            return { ...res, status: set({}) };
        } catch (e) {
            const err = mapCloudError(e);
            return { ok: false, error: { code: err.code, message: err.message }, status: set({}) };
        }
    });
    handle('sync:clearDiaryPassphrase', () => { diary.clear(); return set({}); });
    handle('sync:resetDiaryCloud', async () => {
        if (!getUser()) return { ok: false, error: { code: 'auth', message: 'Sign in first.' }, status: set({}) };
        try { await diary.resetCloud(); return { ok: true, status: set({}) }; } catch (e) {
            const err = mapCloudError(e);
            return { ok: false, error: { code: err.code, message: err.message }, status: set({}) };
        }
    });
    handle('sync:getVaultConflict', () => {
        const pick = (v, source) => ({ salt_pin: v.salt_pin, wrapped_pin: v.wrapped_pin, salt_rec: v.salt_rec, wrapped_rec: v.wrapped_rec, auto_lock_min: v.auto_lock_min, source });
        const c = diary.vaultConflict();
        if (c) return pick(c, 'cloud');
        const o = diary.vaultOffer();
        return o ? pick(o, 'offer') : null;
    });
    handle('sync:resolveVaultConflict', (event, opts) => {
        const adopted = opts && opts.adopted === 'offer' ? 'offer' : 'cloud';
        const done = diary.resolveVaultConflict({ adopted });
        if (done) scheduler.now();
        return done ? set({}) : { ...set({}), refused: true };
    });
    ipcMain.handle('sync:pushSettings', (event, payload) => {
        const queued = settings.queue(db, payload && payload.data, payload && payload.at);
        if (queued && getUser()) scheduler.nudge();
        return queued;
    });
    ipcMain.handle('sync:getSettings', () => settings.remote(db));
    ipcMain.handle('sync:deviceId', () => db.getSyncState('device_id'));

    if (process.env.SHUUCHUU_TEST === '1') {
        const { createFakeSync } = require('./testFake.cjs');
        ipcMain.handle('test-fake-sync', (event, cmd) => {
            if (cmd && cmd.off) { fake = null; set({}); return { ok: true }; }
            if (!fake) fake = createFakeSync({ send, auth, getStatus: () => status });
            return fake.control(cmd || {});
        });
    }

    auth.onSessionChange(onSession);
    if (getUser()) { scheduler.start(); } else if (engine.isEnabled()) { engine.stop({ wipe: false }); enabledCache = false; }
    set({});

    return {
        /** A local write went through db-query: sync soon. Cheap when sync is off. */
        nudge: () => { if (enabledCache || getUser()) scheduler.nudge(); },
        status: () => status,
        scheduler,
    };
};

module.exports = { register };
