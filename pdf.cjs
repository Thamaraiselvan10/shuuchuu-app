// Shared PDF engine (NOTE-12, DIARY-6/7). Main process only.
// The renderer sends a complete HTML string (fonts inlined as data URLs); we print it in a hidden,
// sandboxed, offline window and let the person pick where to save. The HTML goes in as a data URL,
// never a temp file or a URL, so decrypted diary text is never written anywhere except the final PDF.
const { BrowserWindow, dialog, app } = require('electron');
const path = require('path');
const fs = require('fs');

const MAX_HTML = 60 * 1024 * 1024; // sanity cap (fonts + sketches can be a few MB)

function safeName(name) {
    const base = String(name || 'export').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'export';
    return /\.pdf$/i.test(base) ? base : `${base}.pdf`;
}

async function renderPdf(html) {
    const win = new BrowserWindow({
        show: false,
        width: 794,
        height: 1123,
        webPreferences: {
            sandbox: true,
            nodeIntegration: false,
            contextIsolation: true,
            javascript: true,
            webSecurity: true,
            partition: `pdf-${Date.now()}`, // throwaway in-memory session
        },
    });
    try {
        // No network: only data: and file: may load. Everything else is cancelled.
        win.webContents.session.webRequest.onBeforeRequest((details, cb) => {
            cb({ cancel: !/^(data|file|blob):/i.test(details.url) && !/^devtools:/i.test(details.url) });
        });
        win.webContents.on('will-navigate', (e) => e.preventDefault());
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        // Not a giant data: URL (Chromium caps those at ~2 MB and sketches are big): load an empty page, then write the
        // document into it over IPC. Still nothing touches the disk.
        await win.loadURL('data:text/html;charset=utf-8,<!doctype html><title>pdf</title>');
        await win.webContents.executeJavaScript(`document.open(); document.write(${JSON.stringify(html)}); document.close(); true`);
        await win.webContents.executeJavaScript(
            '(async () => { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))]);'
            + ' if (window.__pdfReady) await window.__pdfReady();'
            + ' await new Promise(r => requestAnimationFrame(() => r())); return true; })()'
        );
        return await win.webContents.printToPDF({
            pageSize: 'A4',
            printBackground: true,
            preferCSSPageSize: true,
            margins: { marginType: 'none' },
        });
    } finally {
        if (!win.isDestroyed()) win.destroy();
    }
}

/**
 * @param {{ html: string, suggestedName?: string }} payload
 * @param {{ parent?: BrowserWindow, isTest?: boolean }} ctx
 * @returns {Promise<{ok:true,path:string}|{ok:false,cancelled?:true,error?:string}>}
 */
async function exportPdf(payload, ctx = {}) {
    try {
        const html = payload && payload.html;
        if (typeof html !== 'string' || !html.length) return { ok: false, error: 'No content to export.' };
        if (html.length > MAX_HTML) return { ok: false, error: 'This is too large to export in one file.' };
        const name = safeName(payload.suggestedName);
        const pdf = await renderPdf(html);
        let filePath;
        if (ctx.isTest) {
            // TEST-ONLY (SHUUCHUU_TEST=1): no dialog, write inside the throwaway data folder.
            const dir = path.join(app.getPath('userData'), 'pdf-exports');
            fs.mkdirSync(dir, { recursive: true });
            filePath = path.join(dir, name);
        } else {
            const res = await dialog.showSaveDialog(ctx.parent || undefined, {
                defaultPath: path.join(app.getPath('documents'), name),
                filters: [{ name: 'PDF document', extensions: ['pdf'] }],
            });
            if (res.canceled || !res.filePath) return { ok: false, cancelled: true };
            filePath = res.filePath;
        }
        fs.writeFileSync(filePath, pdf);
        return { ok: true, path: filePath };
    } catch (e) {
        return { ok: false, error: e && e.message ? e.message : 'Could not create the PDF.' };
    }
}

module.exports = { exportPdf };
