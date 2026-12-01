console.log("PRELOAD SCRIPT LOADED");
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    dbQuery: (sql, params) => ipcRenderer.invoke('db-query', sql, params),
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    onAlarmTriggered: (callback) => ipcRenderer.on('alarm-triggered', (event, alarm) => callback(alarm)),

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
    onMiniModeChanged: (callback) => {
        const handler = (event, isMini) => callback(isMini);
        ipcRenderer.on('mini-mode-change', handler);
        return () => ipcRenderer.removeListener('mini-mode-change', handler);
    },

    invoke: (channel, data) => ipcRenderer.invoke(channel, data)
});
