/*
 * Smoke-test helpers (BETA step 2). Drives the real Electron app with Playwright.
 * Every launch uses a fresh throwaway data folder (SHUUCHUU_USER_DATA): the real data is never touched.
 */
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const REAL_DATA = path.join(process.env.APPDATA || '', 'focus-bro');

export const makeTmp = (label = 'run') => fs.mkdtempSync(path.join(os.tmpdir(), `shuuchuu-smoke-${label}-`));
export const rmTmp = (dir) => {
    if (!dir || !dir.startsWith(os.tmpdir())) return; // never delete anything outside the temp folder
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* best effort */ }
};

const IGNORED = [/localhost:11434/, /127\.0\.0\.1:11434/];
const ignored = (text) => IGNORED.some((re) => re.test(text));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Launch the app on `tmp`. Options:
 *   prodOnboarding  treat onboarding like a production build (Welcome auto-shows) -> SHUUCHUU_PROD_ONBOARDING
 *   offline         cancel and record every request that is not to localhost / file / data
 */
export async function launchApp({ tmp, prodOnboarding = false, offline = false, extraEnv = {} } = {}) {
    if (!tmp) throw new Error('launchApp needs a temp folder');
    if (path.resolve(tmp).toLowerCase().startsWith(path.resolve(REAL_DATA).toLowerCase())) throw new Error('refusing to use the real data folder');
    const env = {
        ...process.env,
        // --exe: the installed (packaged) app. Same temp data folder rule: it must never open the real data.
        NODE_ENV: process.env.SHUUCHUU_EXE ? 'production' : 'development',
        SHUUCHUU_USER_DATA: tmp,
        SHUUCHUU_TEST: '1',
        ...(prodOnboarding ? { SHUUCHUU_PROD_ONBOARDING: '1' } : {}),
        ...extraEnv,
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const exe = process.env.SHUUCHUU_EXE;
    if (exe && !fs.existsSync(exe)) throw new Error(`--exe not found: ${exe}`);
    const app = exe
        ? await electron.launch({ executablePath: exe, args: [], env })
        : await electron.launch({ args: ['.'], cwd: ROOT, env });
    const problems = [];
    const blocked = [];
    const watch = (page) => {
        page.on('console', (m) => { if (m.type() === 'error' && !ignored(m.text() + (m.location()?.url || ''))) problems.push(`console.error: ${m.text()} (${m.location()?.url || ''})`); });
        page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
        page.on('requestfailed', (r) => {
            const f = r.failure()?.errorText || '';
            if (ignored(r.url()) || /ERR_ABORTED/.test(f)) return;
            problems.push(`requestfailed: ${r.url()} (${f})`);
        });
        page.on('response', (r) => { if (r.status() >= 400 && !ignored(r.url())) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
    };
    app.windows().forEach(watch);
    app.on('window', watch);
    if (offline) {
        // On a cold start Playwright can lose this first evaluate ("Resulting promise was garbage collected"); retry that error only.
        for (let attempt = 1; ; attempt++) {
            try {
                await app.evaluate(({ session }) => {
                    session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
                        const u = details.url;
                        const local = /^(https?|ws)s?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u) || /^(file|data|blob|devtools|chrome-extension|chrome|about):/i.test(u);
                        if (!local) { (globalThis.__blockedRequests ||= []).push(u); cb({ cancel: true }); } else cb({});
                    });
                });
                break;
            } catch (err) {
                if (attempt >= 5 || !/garbage collected/i.test(String(err?.message))) throw err;
                await sleep(200);
            }
        }
        // Anything blocked counts as a failure (the app must not need the network).
        const origCheck = async () => {
            const urls = await app.evaluate(() => globalThis.__blockedRequests || []);
            urls.filter((u) => !ignored(u)).forEach((u) => blocked.push(u));
        };
        app.__checkBlocked = origCheck;
    }
    const page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    // Wait for the app shell
    await page.waitForSelector('[data-tour="sidebar"]', { timeout: 30000 }).catch(() => {});
    // Against the built dist/ (npm run test:smoke -- --dist) a fresh folder shows the real Welcome: leave it, unless the flow tests it.
    if (process.env.SHUUCHUU_DIST === '1' && !prodOnboarding) {
        const welcome = page.locator('.ob-welcome');
        if (await welcome.waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)) {
            await page.getByRole('button', { name: 'Explore on my own' }).click();
            await welcome.waitFor({ state: 'detached' });
        }
    }
    const ctx = {
        app, page, tmp, problems, blocked,
        async close() {
            try { await app.close(); } catch { /* already gone */ }
        },
        /** Throws if anything was logged since the last call. */
        async assertClean(label = '') {
            if (app.__checkBlocked) await app.__checkBlocked();
            const all = [...problems.splice(0), ...blocked.splice(0).map((u) => `non-local request: ${u}`)];
            if (all.length) throw new Error(`${label ? label + ': ' : ''}${all.length} problem(s)\n  - ${[...new Set(all)].slice(0, 12).join('\n  - ')}`);
        },
        /** SQL against the app's own database */
        sql: (q, params = []) => page.evaluate(([s, p]) => window.electronAPI.dbQuery(s, p), [q, params]),
        async meta(key) {
            const rows = await ctx.sql('SELECT value FROM app_meta WHERE key = ?', [key]);
            return rows?.[0] ? JSON.parse(rows[0].value) : null;
        },
        go: async (route) => {
            await page.evaluate((r) => { window.location.hash = r; }, route); await sleep(250);
            if (route === '/momentum') await dismissReveal(page); // MOM-8: never let the reveal block a flow
        },
        /** Stub a native dialog (save / open) so it answers without a window. */
        async stubDialog(kind, filePath) {
            await app.evaluate(({ dialog }, [k, f]) => {
                if (k === 'save') dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
                else dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
            }, [kind, filePath]);
        },
    };
    return ctx;
}

/** Run one flow on a fresh folder; always cleans up. */
export async function runFlow(fn, opts = {}) {
    const tmp = makeTmp(opts.label || 'flow');
    let ctx;
    try {
        ctx = await launchApp({ tmp, ...opts });
        await fn(ctx);
        await ctx.assertClean('end of flow');
    } finally {
        if (ctx) await ctx.close();
        rmTmp(tmp);
    }
}

export const expect = (cond, msg) => { if (!cond) throw new Error(`Expected: ${msg}`); };
export const visible = (page, selector, timeout = 8000) => page.locator(selector).first().waitFor({ state: 'visible', timeout });

/** UI-3: big wins show a small moment card ("Keep going"). Closes it if it is up (Esc or the button). Returns whether it showed. */
export async function dismissCelebration(page, { wait = 1500, esc = false } = {}) {
    const btn = page.getByRole('button', { name: 'Keep going' });
    try { await btn.waitFor({ state: 'visible', timeout: wait }); } catch { return false; }
    if (esc) await page.keyboard.press('Escape'); else await btn.click();
    await btn.waitFor({ state: 'detached' });
    return true;
}

/** MOM-8: the "Since last time" reveal on Momentum. Dismisses it if it is up (Skip all, or Continue/Done until gone). Returns whether it showed. */
export async function dismissReveal(page, { wait = 1200 } = {}) {
    const back = page.locator('.mo-reveal-back');
    try { await back.waitFor({ state: 'visible', timeout: wait }); } catch { return false; }
    for (let i = 0; i < 8 && await back.count(); i++) {
        const skip = back.getByRole('button', { name: 'Skip all' });
        if (await skip.count()) await skip.click();
        else await back.locator('.mo-reveal-foot .tk-btn').first().click().catch(() => {});
        await sleep(250);
    }
    await back.waitFor({ state: 'detached', timeout: 4000 });
    return true;
}

/** Waits for a toast whose text matches. */
export const toastShown = (page, text, timeout = 4000) => page.locator('.toast-text', { hasText: text }).first().waitFor({ state: 'visible', timeout });

/** PDF export (NOTE-12, DIARY-7): in test mode the main process writes to <data folder>/pdf-exports with no dialog. Waits for the file; returns its path and bytes. */
export async function waitForPdf(tmp, name, timeout = 30000) {
    const dir = path.join(tmp, 'pdf-exports');
    const find = () => (fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => (name instanceof RegExp ? name.test(f) : f === name) && fs.statSync(path.join(dir, f)).size > 0) : null);
    const t0 = Date.now();
    while (Date.now() - t0 < timeout && !find()) await sleep(300);
    const found = find();
    if (!found) throw new Error(`Expected a PDF named ${name} in ${dir}`);
    const file = path.join(dir, found);
    const buf = fs.readFileSync(file);
    if (buf.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('The exported file is not a PDF');
    return { file, size: buf.length };
}
