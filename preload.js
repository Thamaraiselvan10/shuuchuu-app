console.log("PRELOAD SCRIPT LOADED");
const { contextBridge, ipcRenderer } = require('electron');

// Grove (SOC-2): one invoke per social:<name> channel (see social/index.cjs). The engine runs in the main process.
const SOCIAL_CALLS = ['status', 'refresh', 'setEnabled', 'getMe', 'saveMe', 'startGrove', 'rotateCode', 'findByCode', 'growWith', 'stopGrowingWith', 'respond',
    'removeFollower', 'block', 'unblock', 'grove', 'person', 'inbox', 'markSeen', 'sendLeaf', 'publishSnapshot', 'shareGoal', 'shareHabit',
    'invite', 'respondInvite', 'leave', 'removeMember', 'endShare', 'members', 'checkins', 'endedChoice', 'sharedGoals', 'forgetMe', 'pause'];
const socialEvent = (channel) => (callback) => {
    const handler = (event, payload) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
};
const social = {
    ...Object.fromEntries(SOCIAL_CALLS.map((name) => [name, (payload) => ipcRenderer.invoke(`social:${name}`, payload)])),
    onStatus: socialEvent('social:status'),
    onChanged: socialEvent('social:changed'),
    onApplied: socialEvent('social:applied'),
};

contextBridge.exposeInMainWorld('electronAPI', {
    // TEST-ONLY flags (always false outside SHUUCHUU_TEST=1)
    testFlags: ipcRenderer.sendSync('get-test-flags'),
    dbQuery: (sql, params) => ipcRenderer.invoke('db-query', sql, params),
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),

    // Mini Mode
    toggleMiniMode: (shouldEnter) => ipcRenderer.invoke('mini-mode-toggle', shouldEnter),
    onMiniModeChange: (callback) => ipcRenderer.on('mini-mode-change', (event, isMini) => callback(isMini)),
    getMiniMode: () => ipcRenderer.invoke('get-mini-mode'),
    minimizeApp: () => ipcRenderer.send('minimize-app'),
    toggleAlwaysOnTop: (shouldBeOnTop) => ipcRenderer.invoke('toggle-always-on-top', shouldBeOnTop),

    // Floating mini timer window <-> main window (listeners return an unsubscribe)
    publishTimerState: (state) => ipcRenderer.send('timer-state', state),
    getTimerState: () => ipcRenderer.invoke('get-timer-state'),
    onTimerState: (callback) => {
        const handler = (event, state) => callback(state);
        ipcRenderer.on('timer-state', handler);
        return () => ipcRenderer.removeListener('timer-state', handler);
    },
    sendMiniCommand: (command) => ipcRenderer.send('mini-command', command),
    onMiniCommand: (callback) => {
        const handler = (event, command) => callback(command);
        ipcRenderer.on('mini-command', handler);
        return () => ipcRenderer.removeListener('mini-command', handler);
    },
    exportPdf: (payload) => ipcRenderer.invoke('export-pdf', payload),
    saveTextFile: (opts) => ipcRenderer.invoke('save-text-file', opts),
    // Settings: backup/restore, data folder, startup (these handlers were missing before)
    backupData: (opts) => ipcRenderer.invoke('data-backup', opts),
    restoreData: () => ipcRenderer.invoke('data-restore'),
    openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
    getStorageInfo: () => ipcRenderer.invoke('get-storage-info'),
    getAppVersion: () => ipcRenderer.invoke('get-app-version'),
    getLaunchAtLogin: () => ipcRenderer.invoke('get-launch-at-login'),
    setLaunchAtLogin: (enabled) => ipcRenderer.invoke('set-launch-at-login', enabled),
    // Was referenced by platform.sendNativeNotification but never defined, so desktop
    // notifications silently did nothing. { title, body, route? }
    sendNotification: (payload) => ipcRenderer.invoke('show-notification', payload),
    onNavigate: (callback) => {
        const handler = (event, route) => callback(route);
        ipcRenderer.on('navigate', handler);
        return () => ipcRenderer.removeListener('navigate', handler);
    },
    onAppHidden: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('app-hidden', handler);
        return () => ipcRenderer.removeListener('app-hidden', handler);
    },

    // Quick capture + notes sync (listeners return an unsubscribe)
    setCaptureHotkey: (accelerator) => ipcRenderer.invoke('set-capture-hotkey', accelerator),
    closeCapture: () => ipcRenderer.send('capture-close'),
    notifyNotesChanged: () => ipcRenderer.send('notes-changed'),
    onNotesChanged: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('notes-changed', handler);
        return () => ipcRenderer.removeListener('notes-changed', handler);
    },
    onCaptureOpen: (callback) => {
        const handler = () => callback();
        ipcRenderer.on('capture-open', handler);
        return () => ipcRenderer.removeListener('capture-open', handler);
    },
    onMiniModeChanged: (callback) => {
        const handler = (event, isMini) => callback(isMini);
        ipcRenderer.on('mini-mode-change', handler);
        return () => ipcRenderer.removeListener('mini-mode-change', handler);
    },

    // Accounts (AUTH-1). Tokens stay in the main process; the renderer only gets { signedIn, email, userId }.
    auth: {
        signUp: (p) => ipcRenderer.invoke('auth:signUp', p),
        verifySignup: (p) => ipcRenderer.invoke('auth:verifySignup', p),
        resendSignup: (p) => ipcRenderer.invoke('auth:resendSignup', p),
        signIn: (p) => ipcRenderer.invoke('auth:signIn', p),
        forgot: (p) => ipcRenderer.invoke('auth:forgot', p),
        verifyRecovery: (p) => ipcRenderer.invoke('auth:verifyRecovery', p),
        setNewPassword: (p) => ipcRenderer.invoke('auth:setNewPassword', p),
        signOut: (p) => ipcRenderer.invoke('auth:signOut', p),
        status: () => ipcRenderer.invoke('auth:status'),
        onChanged: (callback) => {
            const handler = (event, status) => callback(status);
            ipcRenderer.on('auth:changed', handler);
            return () => ipcRenderer.removeListener('auth:changed', handler);
        },
    },

    // Grove (SOC-2). Same rule as sync: this only asks and listens.
    social,

    // Cloud sync (SYNC-1). The engine runs in the main process; this only asks and listens.
    sync: {
        status: () => ipcRenderer.invoke('sync:status'),
        now: () => ipcRenderer.invoke('sync:now'),
        decide: (choice) => ipcRenderer.invoke('sync:decide', choice),
        signOut: (p) => ipcRenderer.invoke('sync:signOut', p),
        setDiaryPassphrase: (passphrase) => ipcRenderer.invoke('sync:setDiaryPassphrase', passphrase),
        clearDiaryPassphrase: () => ipcRenderer.invoke('sync:clearDiaryPassphrase'),
        resetDiaryCloud: () => ipcRenderer.invoke('sync:resetDiaryCloud'),
        getVaultConflict: () => ipcRenderer.invoke('sync:getVaultConflict'),
        resolveVaultConflict: (opts) => ipcRenderer.invoke('sync:resolveVaultConflict', opts),
        pushSettings: (data, at) => ipcRenderer.invoke('sync:pushSettings', { data, at }),
        getSettings: () => ipcRenderer.invoke('sync:getSettings'),
        deviceId: () => ipcRenderer.invoke('sync:deviceId'),
        onSettings: (callback) => {
            const handler = (event, payload) => callback(payload);
            ipcRenderer.on('sync:settings', handler);
            return () => ipcRenderer.removeListener('sync:settings', handler);
        },
        onStatus: (callback) => {
            const handler = (event, status) => callback(status);
            ipcRenderer.on('sync:status', handler);
            return () => ipcRenderer.removeListener('sync:status', handler);
        },
        onApplied: (callback) => {
            const handler = (event, tables) => callback(tables);
            ipcRenderer.on('sync:applied', handler);
            return () => ipcRenderer.removeListener('sync:applied', handler);
        },
        onNeedsDecision: (callback) => {
            const handler = (event, info) => callback(info);
            ipcRenderer.on('sync:needsDecision', handler);
            return () => ipcRenderer.removeListener('sync:needsDecision', handler);
        },
    },

    invoke: (channel, data) => ipcRenderer.invoke(channel, data)
});
