console.log("PRELOAD SCRIPT LOADED");
const { contextBridge, ipcRenderer } = require('electron');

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

    invoke: (channel, data) => ipcRenderer.invoke(channel, data)
});
