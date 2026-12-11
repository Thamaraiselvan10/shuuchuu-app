/**
 * Platform layer (F-1).
 *
 * The ONLY file in src/ allowed to touch window.electronAPI.
 * Pages, contexts and services import from here instead.
 *
 * Android (Capacitor, later phase) will provide a second implementation
 * of these same functions, so the rest of the app does not change.
 *
 * When the Electron bridge is missing (plain browser / web build), reads
 * return empty results and writes are no-ops, so the app still renders.
 */

import { savedQuietNow } from '../utils/quietHours';

const bridge = () => (typeof window !== 'undefined' ? window.electronAPI : undefined);

/** True when running inside the Electron desktop shell. */
export const isDesktop = () => Boolean(bridge());

/**
 * True when onboarding and Arrival should behave like a development build (nothing starts by itself).
 * Smoke tests set SHUUCHUU_PROD_ONBOARDING=1 to exercise the real first-run path against the dev server.
 */
export const isDevBuild = () => Boolean(import.meta.env.DEV) && !bridge()?.testFlags?.prodOnboarding;

/** Run a SQL statement against the local SQLite database. */
export const dbQuery = async (sql, params = []) => {
    const api = bridge();
    if (!api || typeof api.dbQuery !== 'function') return [];
    return await api.dbQuery(sql, params);
};

/**
 * Show a native OS notification. No-op outside the desktop shell, and silent during the
 * user's quiet hours (Settings > Notifications) unless `payload.force` is set (test button).
 */
export const sendNativeNotification = (payload) => {
    const api = bridge();
    if (!api || typeof api.sendNotification !== 'function') return;
    if (!payload?.force && savedQuietNow()) return;
    api.sendNotification(payload);
};

/* ---------- Settings: data, backup, startup (Settings > Privacy & data, General) ---------- */

/** Everything stored in the renderer (profile, settings, theme, ...) that a backup should carry. */
export const BACKUP_LOCAL_KEYS = [
    'user-profile', 'app-settings', 'theme', 'accent', 'accent_custom', 'task_categories_v2',
    'focus_daily_goal', 'focus_history', 'focus_parking_lot', 'habits_intro_seen', 'shuuchuu_user',
];

const readLocal = () => Object.fromEntries(BACKUP_LOCAL_KEYS.map(k => [k, localStorage.getItem(k)]).filter(([, v]) => v !== null));

/** Save a backup file the user chooses. Resolves { saved, filePath?, counts? }. */
export const backupData = async () => {
    const api = bridge();
    if (!api?.backupData) return { saved: false, unsupported: true };
    return api.backupData({ local: readLocal() });
};

/** Restore from a backup file the user chooses. A safety copy is made first. Resolves { restored, ... }. */
export const restoreData = async () => {
    const api = bridge();
    if (!api?.restoreData) return { restored: false, unsupported: true };
    const res = await api.restoreData();
    if (res?.restored && res.local) {
        const restored = [];
        Object.entries(res.local).forEach(([k, v]) => { if (BACKUP_LOCAL_KEYS.includes(k) && typeof v === 'string') { localStorage.setItem(k, v); restored.push(k); } });
        // SYNC-2: a restored value counts as a change made now, so the cloud copy (syncedStore) does not undo it.
        try {
            const at = JSON.parse(localStorage.getItem('syncedStore:at')) || {};
            const t = new Date().toISOString();
            restored.forEach(k => { at[k] = t; });
            localStorage.setItem('syncedStore:at', JSON.stringify(at));
        } catch { /* storage unavailable */ }
    }
    return res;
};

export const openDataFolder = () => bridge()?.openDataFolder?.();
export const getStorageInfo = async () => (await bridge()?.getStorageInfo?.()) || null;
export const getAppVersion = async () => (await bridge()?.getAppVersion?.()) || null;
export const getLaunchAtLogin = async () => (await bridge()?.getLaunchAtLogin?.()) || { supported: false, enabled: false };
export const setLaunchAtLogin = async (enabled) => (await bridge()?.setLaunchAtLogin?.(Boolean(enabled))) || { supported: false, enabled: false };

/* ---------- Floating mini timer ---------- */

const noop = () => {};

/** True when this renderer is the floating mini timer window (not the main app). */
export const isMiniTimerWindow = () =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'mini';

/** Pin (true) minimizes the app and floats the mini timer; false brings the full app back. */
export const setMiniTimer = async (open) => {
    const api = bridge();
    if (!api || typeof api.toggleMiniMode !== 'function') return false;
    return await api.toggleMiniMode(Boolean(open));
};

export const getMiniTimerOpen = async () => {
    const api = bridge();
    if (!api || typeof api.getMiniMode !== 'function') return false;
    return await api.getMiniMode();
};

/** Subscribe to mini timer open/close. Returns an unsubscribe function. */
export const onMiniTimerChange = (callback) => {
    const api = bridge();
    if (!api || typeof api.onMiniModeChanged !== 'function') return noop;
    return api.onMiniModeChanged(callback);
};

/** Main window: send the current timer snapshot to the mini timer window. */
export const publishTimerState = (state) => {
    const api = bridge();
    if (api && typeof api.publishTimerState === 'function') api.publishTimerState(state);
};

/** Mini window: latest snapshot (or null), then live updates. */
export const getTimerState = async () => {
    const api = bridge();
    if (!api || typeof api.getTimerState !== 'function') return null;
    return await api.getTimerState();
};
export const onTimerState = (callback) => {
    const api = bridge();
    if (!api || typeof api.onTimerState !== 'function') return noop;
    return api.onTimerState(callback);
};

/** Mini window -> main window: 'start' | 'pause' | 'resume' | 'break' | 'focus'. */
export const sendMiniCommand = (command) => {
    const api = bridge();
    if (api && typeof api.sendMiniCommand === 'function') api.sendMiniCommand(command);
};
export const onMiniCommand = (callback) => {
    const api = bridge();
    if (!api || typeof api.onMiniCommand !== 'function') return noop;
    return api.onMiniCommand(callback);
};

/**
 * Save text to a file the user chooses. Desktop: native Save dialog.
 * Browser: a download. Resolves { saved, filePath? }.
 */
/**
 * Render a complete HTML document to an A4 PDF and let the person save it (NOTE-12, DIARY-7).
 * Desktop: hidden offline window + save dialog. Browser: opens the print dialog (print CSS does the rest).
 * Resolves { ok, path } or { ok:false, cancelled | error }.
 */
export const exportPdf = async ({ html, suggestedName }) => {
    const api = bridge();
    if (api && typeof api.exportPdf === 'function') return api.exportPdf({ html, suggestedName });
    try {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
        document.body.appendChild(frame);
        frame.srcdoc = html;
        await new Promise((r) => { frame.onload = r; });
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(() => frame.remove(), 60000);
        return { ok: true, path: '' };
    } catch (e) {
        return { ok: false, error: e?.message || 'Could not print.' };
    }
};

export const saveTextFile = async ({ defaultName, content, filters, mime = 'text/plain' }) => {
    const api = bridge();
    if (api && typeof api.saveTextFile === 'function') return api.saveTextFile({ defaultName, content, filters });
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { saved: true };
};

/** A notification was clicked and wants a page opened. Returns an unsubscribe. */
export const onNavigate = (callback) => {
    const api = bridge();
    if (!api || typeof api.onNavigate !== 'function') return noop;
    return api.onNavigate(callback);
};

/** Main window minimized or hidden (Diary auto-lock). Returns an unsubscribe. */
export const onAppHidden = (callback) => {
    const api = bridge();
    if (!api || typeof api.onAppHidden !== 'function') return noop;
    return api.onAppHidden(callback);
};

/* ---------- Quick capture (NOTE-4, NOTE-5) ---------- */

/** True when this renderer is the global-hotkey capture box. */
export const isCaptureWindow = () =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('view') === 'capture';

/** Register the global capture hotkey (Electron accelerator). Resolves false if it's taken. */
export const setCaptureHotkey = async (accelerator) => {
    const api = bridge();
    if (!api || typeof api.setCaptureHotkey !== 'function') return false;
    return await api.setCaptureHotkey(accelerator);
};

export const closeCaptureWindow = () => {
    const api = bridge();
    if (api && typeof api.closeCapture === 'function') api.closeCapture();
};

/** Tell the main window that notes changed (it reloads the list). */
export const notifyNotesChanged = () => {
    const api = bridge();
    if (api && typeof api.notifyNotesChanged === 'function') api.notifyNotesChanged();
};

export const onNotesChanged = (callback) => {
    const api = bridge();
    if (!api || typeof api.onNotesChanged !== 'function') return noop;
    return api.onNotesChanged(callback);
};

export const onCaptureOpen = (callback) => {
    const api = bridge();
    if (!api || typeof api.onCaptureOpen !== 'function') return noop;
    return api.onCaptureOpen(callback);
};

/** Generic IPC call to the Electron main process. Returns undefined outside desktop. */
export const invokeNative = async (channel, ...args) => {
    const api = bridge();
    if (!api || typeof api.invoke !== 'function') return undefined;
    return await api.invoke(channel, ...args);
};

/* ---------- Accounts (AUTH-1) ---------- */

const AUTH_UNAVAILABLE = {
    ok: false,
    error: { code: 'unavailable', message: 'Accounts work in the desktop app. Your data stays on this device.' },
};
const authCall = async (name, payload) => {
    const fn = bridge()?.auth?.[name];
    if (typeof fn !== 'function') return AUTH_UNAVAILABLE;
    try { return await fn(payload); } catch { return AUTH_UNAVAILABLE; }
};

/** True when accounts can work here (desktop shell). */
export const authAvailable = () => typeof bridge()?.auth?.signIn === 'function';

/**
 * Account calls. Each resolves { ok: true, ... } or { ok: false, error: { code, message } } and never throws.
 * Tokens stay in the main process; the app only learns { signedIn, email, userId }.
 */
export const auth = {
    signUp: (email, password) => authCall('signUp', { email, password }),
    verifySignup: (email, token) => authCall('verifySignup', { email, token }),
    resendSignup: (email) => authCall('resendSignup', { email }),
    signIn: (email, password) => authCall('signIn', { email, password }),
    forgot: (email) => authCall('forgot', { email }),
    verifyRecovery: (email, token) => authCall('verifyRecovery', { email, token }),
    setNewPassword: (password) => authCall('setNewPassword', { password }),
    signOut: (keepLocalData = true) => authCall('signOut', { keepLocalData }),
    status: async () => {
        const fn = bridge()?.auth?.status;
        if (typeof fn !== 'function') return { signedIn: false, email: null, userId: null, resendSeconds: 60 };
        try { return await fn(); } catch { return { signedIn: false, email: null, userId: null, resendSeconds: 60 }; }
    },
};

/** Account signed in, signed out or changed. Returns an unsubscribe. */
export const onAuthChanged = (callback) => {
    const api = bridge();
    if (!api?.auth?.onChanged) return noop;
    return api.auth.onChanged(callback);
};

/* ---------- Cloud sync (SYNC-1) ----------
 * The engine runs in the Electron main process. Here the renderer can only read the status, ask for a sync,
 * answer the first-sync question and sign out. On the web (no desktop shell) sync is always off. */

const SYNC_OFF = { state: 'off', pending: 0, lastSyncedAt: null, error: null, diary: 'off', vaultConflict: false, vaultOffer: false, email: null, needsDecision: false };

export const sync = {
    /** { state: 'off'|'synced'|'syncing'|'offline'|'error', pending, lastSyncedAt, error: {code,message}|null, diary, email, needsDecision } */
    status: async () => {
        const fn = bridge()?.sync?.status;
        if (typeof fn !== 'function') return SYNC_OFF;
        try { return await fn(); } catch { return SYNC_OFF; }
    },
    now: async () => {
        const fn = bridge()?.sync?.now;
        if (typeof fn !== 'function') return SYNC_OFF;
        try { return await fn(); } catch { return SYNC_OFF; }
    },
    /** Answer to "needsDecision": 'merge' (keep both) or 'wipeLocal' (remove this PC's data first). */
    decide: async (choice) => {
        const fn = bridge()?.sync?.decide;
        if (typeof fn !== 'function') return SYNC_OFF;
        try { return await fn(choice); } catch { return SYNC_OFF; }
    },
    /** Sign out of the account and stop syncing. wipe: also remove the synced data from this PC. force: go on even if changes or the diary are not in the cloud. Resolves { ok, ... }. */
    signOut: async ({ wipe = false, force = false } = {}) => {
        const fn = bridge()?.sync?.signOut;
        if (typeof fn !== 'function') return { ok: false, error: { code: 'unavailable', message: 'Sync works in the desktop app.' } };
        try { return await fn(force ? { wipe, force: true } : { wipe }); } catch { return { ok: false, error: { code: 'unknown', message: 'Something went wrong.' } }; }
    },
    /** Diary sync passphrase (4a-2). Resolves { ok, created?, status } or { ok:false, error:{ code: wrong_passphrase|weak_passphrase|offline|auth|..., message } }. */
    setDiaryPassphrase: async (passphrase) => {
        const fn = bridge()?.sync?.setDiaryPassphrase;
        if (typeof fn !== 'function') return { ok: false, error: { code: 'unavailable', message: 'Sync works in the desktop app.' } };
        try { return await fn(passphrase); } catch { return { ok: false, error: { code: 'unknown', message: 'Something went wrong.' } }; }
    },
    /** Forget the diary passphrase on this PC (the diary stops syncing here; nothing is deleted). Resolves the status. */
    clearDiaryPassphrase: async () => {
        const fn = bridge()?.sync?.clearDiaryPassphrase;
        if (typeof fn !== 'function') return SYNC_OFF;
        try { return await fn(); } catch { return SYNC_OFF; }
    },
    /** Forgot the passphrase: delete the cloud copy of the diary (ask the person to confirm first). The local diary stays. */
    resetDiaryCloud: async () => {
        const fn = bridge()?.sync?.resetDiaryCloud;
        if (typeof fn !== 'function') return { ok: false, error: { code: 'unavailable', message: 'Sync works in the desktop app.' } };
        try { return await fn(); } catch { return { ok: false, error: { code: 'unknown', message: 'Something went wrong.' } }; }
    },
    /** The diary PIN record this PC could adopt (or null): { ...vault, source: 'cloud' } the synced one it did not take because it has
     *  its own PIN-locked entries, or { ...vault, source: 'offer' } another PC's PIN, published sealed (DIARY-9). */
    getVaultConflict: async () => {
        const fn = bridge()?.sync?.getVaultConflict;
        if (typeof fn !== 'function') return null;
        try { return await fn(); } catch { return null; }
    },
    /** This PC adopted the synced diary PIN (or dismissed it): stop holding back its own vault. Pass { adopted: rec.source }.
     *  Resolves the status; `refused: true` when a conflict appeared meanwhile (nothing changed). */
    resolveVaultConflict: async (opts) => {
        const fn = bridge()?.sync?.resolveVaultConflict;
        if (typeof fn !== 'function') return SYNC_OFF;
        try { return await fn(opts); } catch { return SYNC_OFF; }
    },
    /** Hand the syncable settings to the sync engine. `data` has no device-only keys; `at` is an ISO time. */
    pushSettings: async (data, at) => {
        const fn = bridge()?.sync?.pushSettings;
        if (typeof fn !== 'function') return false;
        try { return Boolean(await fn(data, at)); } catch { return false; }
    },
    /** Newest settings payload from the cloud: { data, updatedAt } or null. */
    getSettings: async () => {
        const fn = bridge()?.sync?.getSettings;
        if (typeof fn !== 'function') return null;
        try { return (await fn()) || null; } catch { return null; }
    },
};

/** This PC's sync device id (reward ledger chains are per device), or null on the web. */
export const deviceId = async () => {
    const fn = bridge()?.sync?.deviceId;
    if (typeof fn !== 'function') return null;
    try { return (await fn()) || null; } catch { return null; }
};

/** Settings from another device arrived: callback({ data, updatedAt }). Returns an unsubscribe. */
export const onSyncSettings = (callback) => {
    const api = bridge();
    return api?.sync?.onSettings ? api.sync.onSettings(callback) : noop;
};

/** Status changed. Returns an unsubscribe. */
export const onSyncStatus = (callback) => {
    const api = bridge();
    return api?.sync?.onStatus ? api.sync.onStatus(callback) : noop;
};
/** Data from the cloud was applied: callback(tableNames). Reload what you show. Returns an unsubscribe. */
export const onSyncApplied = (callback) => {
    const api = bridge();
    return api?.sync?.onApplied ? api.sync.onApplied(callback) : noop;
};
/** First sync on a PC that holds another account's data: callback({ email }). Returns an unsubscribe. */
export const onSyncNeedsDecision = (callback) => {
    const api = bridge();
    return api?.sync?.onNeedsDecision ? api.sync.onNeedsDecision(callback) : noop;
};

/* ---------- Grove: friends (SOC-2) ----------
 * The engine runs in the Electron main process (social/). Every call resolves { ok: true, ... } or
 * { ok: false, error: { code, message } } and never throws. Codes: offline, auth, not_signed_in, needs_profile, not_found,
 * not_allowed, rate_limited, limit, unavailable, unknown. On the web (no desktop shell) Grove is off. */

const SOCIAL_UNAVAILABLE = { ok: false, error: { code: 'unavailable', message: 'Grove works in the desktop app.' } };
const SOCIAL_OFF = { state: 'off', me: null, counts: { requests: 0, invites: 0, leaves: 0 }, pendingShared: 0, queued: 0, lastRefreshedAt: null, error: null };
const socialCall = async (name, payload) => {
    const fn = bridge()?.social?.[name];
    if (typeof fn !== 'function') return SOCIAL_UNAVAILABLE;
    try { return await fn(payload); } catch { return SOCIAL_UNAVAILABLE; }
};

/** True when Grove can work here (desktop shell). */
export const socialAvailable = () => typeof bridge()?.social?.status === 'function';

export const social = {
    /** { state: 'off'|'signedOut'|'needsProfile'|'ready'|'offline'|'error', me, counts: { requests, invites, leaves }, pendingShared, queued, lastRefreshedAt, error } */
    status: async () => {
        const fn = bridge()?.social?.status;
        if (typeof fn !== 'function') return SOCIAL_OFF;
        try { return await fn(); } catch { return SOCIAL_OFF; }
    },
    /** Run a cycle now; resolves the status. */
    refresh: async () => {
        const fn = bridge()?.social?.refresh;
        if (typeof fn !== 'function') return SOCIAL_OFF;
        try { return await fn(); } catch { return SOCIAL_OFF; }
    },
    /** "Use Grove" (per PC): false stops polling and every action; true resumes. Resolves the status. */
    setEnabled: async (on) => {
        const fn = bridge()?.social?.setEnabled;
        if (typeof fn !== 'function') return SOCIAL_OFF;
        try { return await fn(Boolean(on)); } catch { return SOCIAL_OFF; }
    },
    getMe: () => socialCall('getMe'),
    /** { displayName, avatar, about, approveFollowers, findable, leavesFrom } (any of them) -> { ok, me } */
    saveMe: (patch) => socialCall('saveMe', patch),
    /** { displayName, avatar } -> { ok, me } (creates the Grove card and the grove code) */
    startGrove: (p) => socialCall('startGrove', p),
    rotateCode: () => socialCall('rotateCode'),
    findByCode: (code) => socialCall('findByCode', { code }),
    growWith: (userId) => socialCall('growWith', { userId }),
    stopGrowingWith: (userId) => socialCall('stopGrowingWith', { userId }),
    respond: (userId, accept) => socialCall('respond', { userId, accept }),
    removeFollower: (userId) => socialCall('removeFollower', { userId }),
    block: (userId) => socialCall('block', { userId }),
    unblock: (userId) => socialCall('unblock', { userId }),
    grove: (opts) => socialCall('grove', opts),
    person: (userId) => socialCall('person', { userId }),
    /** -> { ok, items, counts, cachedAt } (cached: works offline) */
    inbox: () => socialCall('inbox'),
    /** { leafIds, eventIds } -> { ok, counts } */
    markSeen: (p) => socialCall('markSeen', p),
    /** { to, kind, targetId, word } -> { ok, queued, sent } (queued while offline) */
    sendLeaf: (p) => socialCall('sendLeaf', p),
    /** { data } -> { ok, data } (cached here, uploaded in a cycle) */
    publishSnapshot: (data) => socialCall('publishSnapshot', { data }),
    /** SOC-10: share a personal goal (online + Grove ready) -> { goalId: newId, oldId }; the goal has new ids, navigate with replace. */
    shareGoal: (goalId) => socialCall('shareGoal', { goalId }),
    shareHabit: (habitId) => socialCall('shareHabit', { habitId }),
    invite: (itemId, userIds) => socialCall('invite', { itemId, userIds }),
    respondInvite: (itemId, accept, habitId) => socialCall('respondInvite', { itemId, accept, habitId }),
    /** A habit stays mine. A goal (SOC-10): keepCopy true = a personal copy with new ids ({ goalId }), else it leaves this PC. */
    leave: (itemId, keepCopy) => socialCall('leave', { itemId, keepCopy }),
    removeMember: (itemId, userId) => socialCall('removeMember', { itemId, userId }),
    /** Owner stops sharing. Goal: keepCopy defaults to true (the owner keeps a personal copy, { goalId }); members get an 'ended' notice. */
    endShare: (itemId, keepCopy) => socialCall('endShare', { itemId, keepCopy }),
    /** A member's answer to an ended goal: keep true -> { goalId } (personal copy), false -> removed from this PC. Local only. */
    endedChoice: (itemId, keep) => socialCall('endedChoice', { itemId, keep }),
    /** The shared goals on this PC from the cache: { items: [{ id, title, ownerId, amOwner, ended: { at, by, byName } | null, members, room, cap }], pendingShared, stale } */
    sharedGoals: () => socialCall('sharedGoals'),
    members: (itemId) => socialCall('members', { itemId }),
    checkins: (itemId) => socialCall('checkins', { itemId }),
    /** SOC-11: delete my Grove data (online). The cloud forgets me, then cache, queue, shared goals and habit links leave this PC -> { ok }. */
    forgetMe: () => socialCall('forgetMe'),
    /** SOC-11: "Pause Grove": findable off and the snapshot emptied in the cloud (best effort) -> { ok, findable, snapshot }. */
    pause: () => socialCall('pause'),
};

/** Grove status changed. Returns an unsubscribe. */
export const onSocialStatus = (callback) => {
    const api = bridge();
    return api?.social?.onStatus ? api.social.onStatus(callback) : noop;
};
/** Something Grove shows changed: callback({ parts: ['me'|'inbox'|'queue'|...] }). Returns an unsubscribe. */
export const onSocialChanged = (callback) => {
    const api = bridge();
    return api?.social?.onChanged ? api.social.onChanged(callback) : noop;
};
/** Shared rows were applied to the local tables (SOC-9 onward): callback(tableNames). Returns an unsubscribe. */
export const onSocialApplied = (callback) => {
    const api = bridge();
    return api?.social?.onApplied ? api.social.onApplied(callback) : noop;
};
