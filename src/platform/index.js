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

const bridge = () => (typeof window !== 'undefined' ? window.electronAPI : undefined);

/** True when running inside the Electron desktop shell. */
export const isDesktop = () => Boolean(bridge());

/** Run a SQL statement against the local SQLite database. */
export const dbQuery = async (sql, params = []) => {
    const api = bridge();
    if (!api || typeof api.dbQuery !== 'function') return [];
    return await api.dbQuery(sql, params);
};

/** Show a native OS notification. No-op outside the desktop shell. */
export const sendNativeNotification = (payload) => {
    const api = bridge();
    if (api && typeof api.sendNotification === 'function') {
        api.sendNotification(payload);
    }
};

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

/** Mini window -> main window: 'start' | 'pause' | 'resume'. */
export const sendMiniCommand = (command) => {
    const api = bridge();
    if (api && typeof api.sendMiniCommand === 'function') api.sendMiniCommand(command);
};
export const onMiniCommand = (callback) => {
    const api = bridge();
    if (!api || typeof api.onMiniCommand !== 'function') return noop;
    return api.onMiniCommand(callback);
};

/** Generic IPC call to the Electron main process. Returns undefined outside desktop. */
export const invokeNative = async (channel, ...args) => {
    const api = bridge();
    if (!api || typeof api.invoke !== 'function') return undefined;
    return await api.invoke(channel, ...args);
};
