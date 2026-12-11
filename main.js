const { app, BrowserWindow, ipcMain, protocol, shell, Tray, Menu, nativeImage, Notification, screen, globalShortcut, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const dbManager = require('./database.cjs');
const accounts = require('./auth.cjs');
const pdfEngine = require('./pdf.cjs'); // NOTE-12 / DIARY-7: shared PDF export
let cloudSync = null; // SYNC-1: sync engine, main process only (sync/index.cjs)
let grove = null; // SOC-2: Grove (friends) engine, main process only (social/index.cjs)

// TEST-ONLY (tests/smoke): run against a throwaway data folder so tests never touch real data.
// Must run before anything reads userData (database, localStorage, caches).
if (process.env.SHUUCHUU_USER_DATA) {
    app.setPath('userData', process.env.SHUUCHUU_USER_DATA);
}
const IS_TEST = process.env.SHUUCHUU_TEST === '1';

// Fix for Windows Notifications to show correct App Name
if (process.platform === 'win32') {
    app.setAppUserModelId('com.focusbro.app');
}

let mainWindow;
let tray;
let isMiniMode = false;

// Floating mini timer (like the Windows Clock focus-session compact view).
// The main window keeps running the timer; the mini window only mirrors it.
let miniWindow = null;
let miniBounds = null;        // last position, so the widget reopens where the user left it
let lastTimerState = null;    // latest snapshot published by the main window renderer
const MINI_WIDTH = 260;
const MINI_HEIGHT = 330;

const isDev = () => process.env.NODE_ENV === 'development' || !app.isPackaged;
// TEST-ONLY: SHUUCHUU_DIST=1 loads the built dist/ over file:// (like the installed app) instead of the Vite server.
const distMode = () => IS_TEST && process.env.SHUUCHUU_DIST === '1';

function loadRenderer(win, query) {
    if (isDev() && !distMode()) {
        const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
        win.loadURL(`http://localhost:5173/${qs}`);
    } else {
        win.loadFile(path.join(__dirname, 'dist/index.html'), query ? { query } : undefined);
    }
}

function createMiniWindow() {
    if (miniWindow) return miniWindow;

    let bounds = miniBounds;
    if (!bounds) {
        const { workArea } = screen.getPrimaryDisplay();
        bounds = {
            x: workArea.x + workArea.width - MINI_WIDTH - 24,
            y: workArea.y + workArea.height - MINI_HEIGHT - 24,
        };
    }

    miniWindow = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: MINI_WIDTH,
        height: MINI_HEIGHT,
        frame: false,
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        skipTaskbar: true,           // the minimized main app stays in the taskbar
        alwaysOnTop: true,
        show: false,
        backgroundColor: '#1a1a1a',
        title: 'Shuuchuu Timer',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        },
        icon: path.join(__dirname, 'assets/icon.png'),
    });
    miniWindow.setAlwaysOnTop(true, 'screen-saver');
    loadRenderer(miniWindow, { view: 'mini' });

    miniWindow.once('ready-to-show', () => miniWindow?.showInactive());
    miniWindow.on('moved', () => {
        if (miniWindow) miniBounds = miniWindow.getBounds();
    });
    // Closing the widget (Alt+F4 etc.) brings the full app back.
    miniWindow.on('closed', () => {
        miniWindow = null;
        if (isMiniMode) setMiniMode(false);
    });
    return miniWindow;
}

function setMiniMode(shouldEnter) {
    if (shouldEnter === isMiniMode) return isMiniMode;
    isMiniMode = shouldEnter;

    if (shouldEnter) {
        createMiniWindow();
        mainWindow?.minimize();
    } else {
        if (miniWindow) {
            miniBounds = miniWindow.getBounds();
            miniWindow.close();
        }
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore(); // keeps its maximized state
            mainWindow.show();
            mainWindow.focus();
        }
    }

    mainWindow?.webContents.send('mini-mode-change', isMiniMode);
    return isMiniMode;
}

// Quick capture (NOTE-4, NOTE-5): a global hotkey opens a tiny box from anywhere,
// even when the app is minimized. The window is kept hidden between uses so it opens instantly.
const DEFAULT_CAPTURE_HOTKEY = 'CommandOrControl+Shift+Space';
let captureWindow = null;
let captureHotkey = null;
let captureShownAt = 0;

function showCaptureWindow() {
    if (captureWindow && !captureWindow.isDestroyed()) {
        const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const [w] = captureWindow.getSize();
        captureWindow.setPosition(Math.round(workArea.x + (workArea.width - w) / 2), Math.round(workArea.y + workArea.height * 0.22));
        captureShownAt = Date.now();
        captureWindow.show();
        captureWindow.focus();
        captureWindow.webContents.send('capture-open');
        return;
    }
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const width = 580;
    const height = 176;
    captureWindow = new BrowserWindow({
        x: Math.round(workArea.x + (workArea.width - width) / 2),
        y: Math.round(workArea.y + workArea.height * 0.22),
        width,
        height,
        frame: false,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        show: false,
        backgroundColor: '#1f1f22',
        title: 'Shuuchuu capture',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
        },
    });
    captureWindow.setAlwaysOnTop(true, 'screen-saver');
    loadRenderer(captureWindow, { view: 'capture' });
    captureWindow.once('ready-to-show', () => {
        captureShownAt = Date.now();
        captureWindow?.show();
        captureWindow?.focus();
    });
    // Clicking away hides the box. A focus flicker right after opening (another app
    // grabbing focus back) is ignored, so the box never flashes and vanishes.
    captureWindow.on('blur', () => {
        if (!captureWindow) return;
        if (Date.now() - captureShownAt < 500) { captureWindow.focus(); return; }
        captureWindow.hide();
    });
    captureWindow.on('closed', () => { captureWindow = null; });
}

/** (Re)register the capture hotkey. Returns false if Windows or another app already uses it. */
function registerCaptureHotkey(accelerator) {
    if (IS_TEST) return true; // TEST-ONLY: never grab the user's global hotkey while testing
    if (captureHotkey) {
        try { globalShortcut.unregister(captureHotkey); } catch (e) { /* not registered */ }
        captureHotkey = null;
    }
    if (!accelerator) return true;
    try {
        const ok = globalShortcut.register(accelerator, showCaptureWindow);
        if (ok) captureHotkey = accelerator;
        return ok;
    } catch (e) {
        return false;
    }
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        frame: true, // Standard Windows frame
        autoHideMenuBar: true, // Hide default Electron menu
        transparent: false,
        backgroundColor: '#121212',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            devTools: true,
            // The timer runs here even while the window is minimized behind the
            // floating mini timer, so its ticks must not be throttled.
            backgroundThrottling: false,
        },
        icon: path.join(__dirname, 'assets/icon.png')
    });

    loadRenderer(mainWindow);

    mainWindow.on('closed', () => {
        mainWindow = null;
        miniWindow?.close();
        captureWindow?.destroy(); // hidden between uses; must not keep the app alive
    });

    // Tell the renderer when the window goes out of sight (Diary auto-lock). The page
    // visibility API can't be used: backgroundThrottling is off for the timer.
    mainWindow.on('minimize', () => mainWindow?.webContents.send('app-hidden'));
    mainWindow.on('hide', () => mainWindow?.webContents.send('app-hidden'));

    // Opening the app from the taskbar while the mini timer floats = back to full app.
    mainWindow.on('restore', () => {
        if (isMiniMode) setMiniMode(false);
    });

    // Optimization: Don't show until ready to prevent flicker
    mainWindow.once('ready-to-show', () => {
        mainWindow.maximize();
        mainWindow.show();
    });
}

function createTray() {
    // tray.png (32) and tray@2x.png (64): the growing h alone, made by scripts/make-icons.mjs (BRAND-1).
    // The tray is 16 logical px: tray.png serves 200% scaling, tray@2x.png serves 400%.
    const small = nativeImage.createFromPath(path.join(__dirname, 'assets/tray.png'));
    const large = nativeImage.createFromPath(path.join(__dirname, 'assets/tray@2x.png'));
    let resizedIcon = null;
    if (!small.isEmpty()) {
        resizedIcon = nativeImage.createEmpty();
        resizedIcon.addRepresentation({ scaleFactor: 1, width: 16, height: 16, buffer: small.resize({ width: 16, height: 16, quality: 'best' }).toPNG() });
        resizedIcon.addRepresentation({ scaleFactor: 2, width: 32, height: 32, buffer: small.toPNG() });
        if (!large.isEmpty()) resizedIcon.addRepresentation({ scaleFactor: 4, width: 64, height: 64, buffer: large.toPNG() });
    }

    tray = new Tray(resizedIcon || nativeImage.createEmpty());
    const contextMenu = Menu.buildFromTemplate([
        {
            label: 'Show App',
            click: () => {
                if (isMiniMode) setMiniMode(false);
                else mainWindow?.show();
            }
        },
        { label: 'Quit', click: () => app.quit() }
    ]);
    tray.setToolTip('Shuuchuu');
    tray.setContextMenu(contextMenu);
}

app.whenReady().then(async () => {
    console.time('Startup Duration');
    
    // 1. Initialize Database FIRST
    try {
        await dbManager.init();
        console.log('Database initialized successfully');
    } catch (err) {
        console.error('Failed to initialize database:', err);
    }

    // Accounts (AUTH-1): handlers must exist before the first window asks for the status.
    try { accounts.register(); } catch (err) { console.error('Accounts could not start (the app works without them):', err); }
    // Cloud sync (SYNC-1): runs here, never in the renderer. Does nothing until someone signs in.
    try {
        cloudSync = require('./sync/index.cjs').register({ db: dbManager, auth: accounts, electron: require('electron') });
    } catch (err) { console.error('Sync could not start (the app works without it):', err); }
    // Grove (SOC-2): friends, runs here beside sync. Does nothing until someone signs in. If it throws, the app starts anyway.
    try {
        grove = require('./social/index.cjs').register({ db: dbManager, auth: accounts, electron: require('electron') });
    } catch (err) { console.error('Grove could not start (the app works without it):', err); grove = null; }

    createWindow();
    createTray();
    // The renderer re-sends the user's chosen hotkey on start (Notes settings).
    registerCaptureHotkey(DEFAULT_CAPTURE_HOTKEY);

    // Register custom protocol for local assets
    protocol.registerFileProtocol('app', (request, callback) => {
        const url = request.url.replace('app://', '');
        try {
            return callback(path.normalize(path.join(__dirname, url)));
        } catch (error) {
            console.error(error);
        }
    });

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
    console.timeEnd('Startup Duration');
});

app.on('will-quit', () => globalShortcut.unregisterAll());

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// IPC Handlers
ipcMain.on('close-app', () => app.quit());
ipcMain.on('minimize-app', () => mainWindow?.minimize());
ipcMain.on('maximize-app', () => {
    if (mainWindow?.isMaximized()) {
        mainWindow.unmaximize();
    } else {
        mainWindow?.maximize();
    }
});

ipcMain.handle('toggle-always-on-top', (event, shouldBeOnTop) => {
    mainWindow?.setAlwaysOnTop(shouldBeOnTop, 'screen-saver');
    return true;
});

// SQLite Query Handler
ipcMain.handle('db-query', async (event, sql, params) => {
    // The sync queue and sync state (SYNC-1) and Grove's cache and queue (SOC-2) belong to the main process. The renderer must not read or write them.
    if (dbManager.isPrivateSql(sql)) throw new Error('That table is not available to the app screens.');
    const result = await dbManager.query(sql, params);
    if (cloudSync && /^\s*(insert|update|delete|replace|commit)\b/i.test(String(sql))) cloudSync.nudge(); // SYNC-1: sync soon after a write
    // SOC-10: a write that touches a shared goal reaches partners soon (a sign-out in the poll gap would lose it). Cheap when signed out or not shared.
    if (grove && /^\s*(insert|update|delete|replace)\b[\s\S]*\b(goals|goal_phases|goal_steps|goal_activity)\b/i.test(String(sql))) grove.nudge();
    return result;
});

// Mini Mode Handlers: pin = minimize the app and float a small timer window.
ipcMain.handle('mini-mode-toggle', async (event, shouldEnter) => setMiniMode(Boolean(shouldEnter)));

ipcMain.handle('get-mini-mode', () => isMiniMode);

// Main window renderer -> mini window: timer snapshot (about once a second).
ipcMain.on('timer-state', (event, state) => {
    lastTimerState = state;
    if (miniWindow && !miniWindow.isDestroyed()) {
        miniWindow.webContents.send('timer-state', state);
    }
});
ipcMain.handle('get-timer-state', () => lastTimerState);

// Save a text file the user picks the location for (Diary export).
ipcMain.handle('save-text-file', async (event, { defaultName, content, filters }) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
        defaultPath: path.join(app.getPath('documents'), defaultName || 'export.txt'),
        filters: filters || [{ name: 'All files', extensions: ['*'] }],
    });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, content, 'utf8');
    return { saved: true, filePath };
});

// Shared PDF engine: render HTML offline in a hidden window, then save (dialog, or a temp-folder file in tests).
ipcMain.handle('export-pdf', (event, payload) =>
    pdfEngine.exportPdf(payload, { parent: BrowserWindow.fromWebContents(event.sender) || mainWindow, isTest: IS_TEST }));

// ---- Settings: backup / restore / storage / startup ----

const BACKUP_FORMAT = 1;

ipcMain.handle('data-backup', async (event, { local } = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const stamp = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
        defaultPath: path.join(app.getPath('documents'), `shuuchuu-backup-${stamp}.json`),
        filters: [{ name: 'Shuuchuu backup', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { saved: false };
    const tables = await dbManager.exportAll();
    const payload = {
        app: 'shuuchuu',
        format: BACKUP_FORMAT,
        appVersion: app.getVersion(),
        createdAt: new Date().toISOString(),
        tables,
        local: local || {},
    };
    fs.writeFileSync(filePath, JSON.stringify(payload), 'utf8');
    const rows = Object.values(tables).reduce((n, r) => n + (r?.length || 0), 0);
    return { saved: true, filePath, rows };
});

ipcMain.handle('data-restore', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        properties: ['openFile'],
        filters: [{ name: 'Shuuchuu backup', extensions: ['json'] }],
    });
    if (canceled || !filePaths?.[0]) return { restored: false };
    let data;
    try {
        data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    } catch (e) {
        return { restored: false, error: 'That file could not be read as a backup.' };
    }
    // New format has { app, tables, local }; the old format was the plain { table: rows } object.
    const tables = data && data.tables ? data.tables : data;
    try {
        const { counts, safetyCopy } = dbManager.importAll(tables);
        const rows = Object.values(counts).reduce((a, b) => a + b, 0);
        return { restored: true, rows, safetyCopy, local: data?.local || null };
    } catch (e) {
        return { restored: false, error: e.message || 'Restore failed. Your data was not changed.' };
    }
});

ipcMain.handle('open-data-folder', () => shell.openPath(app.getPath('userData')));
ipcMain.handle('get-storage-info', () => dbManager.storageInfo());
ipcMain.handle('get-app-version', () => app.getVersion());

// Start with Windows. Only for the installed app: in development this would register Electron itself.
ipcMain.handle('get-launch-at-login', () => ({
    supported: app.isPackaged && process.platform === 'win32',
    enabled: app.isPackaged ? app.getLoginItemSettings().openAtLogin : false,
}));
ipcMain.handle('set-launch-at-login', (event, enabled) => {
    if (!app.isPackaged || process.platform !== 'win32') return { supported: false, enabled: false };
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
    return { supported: true, enabled: app.getLoginItemSettings().openAtLogin };
});

// TEST-ONLY hooks (SHUUCHUU_TEST=1): flags for the renderer, and a way to open the capture box without the global hotkey.
ipcMain.on('get-test-flags', (event) => {
    event.returnValue = { test: IS_TEST, prodOnboarding: IS_TEST && process.env.SHUUCHUU_PROD_ONBOARDING === '1' };
});
if (IS_TEST) ipcMain.handle('test-show-capture', () => showCaptureWindow());

// Quick capture
ipcMain.handle('set-capture-hotkey', (event, accelerator) => registerCaptureHotkey(accelerator || null));
ipcMain.on('capture-close', () => captureWindow?.hide());
// Any window changed notes (capture box, Focus Time) -> tell the main window to reload.
ipcMain.on('notes-changed', () => mainWindow?.webContents.send('notes-changed'));

// Mini window -> main window renderer: start / pause / resume.
ipcMain.on('mini-command', (event, command) => {
    mainWindow?.webContents.send('mini-command', command);
});

// Windows notification. Optional `route` (e.g. '/wellness?practice=eyes'):
// clicking brings the app back and opens that page.
ipcMain.handle('show-notification', (event, { title, body, route }) => {
    const n = new Notification({ title, body, silent: false });
    n.on('click', () => {
        if (!mainWindow) return;
        if (isMiniMode) setMiniMode(false);
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        if (route) mainWindow.webContents.send('navigate', route);
    });
    n.show();
    return true;
});

app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: 'deny' };
    });
});
