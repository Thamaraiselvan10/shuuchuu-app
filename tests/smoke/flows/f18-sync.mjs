import { expect } from '../lib.mjs';

// SYNC-1 step 4b: the sync status UI, driven by the scripted test source in sync/testFake.cjs (SHUUCHUU_TEST=1).
// The fake auth backend has no cloud client, so the real engine never runs here; this checks what the person sees and which calls the UI makes.
export const id = 'sync';
export const title = 'Sync: header indicator, popover, Account & sync settings, diary passphrase, sign-out choices';

const fs = (page, cmd) => page.evaluate((c) => window.electronAPI.invoke('test-fake-sync', c), cmd);
const calls = async (page) => (await fs(page, {})).calls;
const names = async (page) => (await calls(page)).map((x) => x.name);
const signIn = (page) => page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }));

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const indicator = page.getByTestId('sync-indicator');
        const kind = async () => indicator.getAttribute('data-sync-kind');
        const waitKind = (k) => page.waitForFunction((x) => document.querySelector('[data-testid="sync-indicator"]')?.getAttribute('data-sync-kind') === x, k, { timeout: 8000 });
        const pop = () => page.getByRole('dialog', { name: 'Cloud sync' });
        const confirmDlg = (name) => page.getByRole('dialog', { name });
        const synced = (extra = {}) => fs(page, { status: { state: 'synced', pending: 0, error: null, needsDecision: false, lastSyncedAt: new Date().toISOString(), ...extra } });

        // --- Signed out: no indicator
        await c.go('/');
        expect((await indicator.count()) === 0, 'no sync indicator while signed out');
        const res = await signIn(page);
        expect(res.ok, 'fake sign-in works');
        await c.go('/');
        expect((await indicator.count()) === 0, 'no indicator before the sync engine reports a state');

        // --- Header states
        await synced({ diary: 'needsPassphrase' });
        await waitKind('synced');
        expect(/Saved to cloud · just now/.test(await indicator.getAttribute('aria-label')), 'synced label says "Saved to cloud · just now"');
        await synced({ lastSyncedAt: new Date(Date.now() - 5 * 60000).toISOString() });
        await page.waitForFunction(() => /5 min ago/.test(document.querySelector('[data-testid="sync-indicator"]')?.getAttribute('aria-label') || ''));

        await fs(page, { status: { state: 'syncing', pending: 3 } });
        await waitKind('syncing');
        expect(/Syncing 3 changes…/.test(await indicator.getAttribute('aria-label')), 'syncing label counts changes');
        await indicator.hover();
        await page.locator('.hd-tip').filter({ hasText: 'Syncing 3 changes…' }).waitFor();
        // Reduced motion: the pulse is off
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.is-syncing .hd-sync-glyph')).animationName);
        expect(anim === 'none', `no pulse under reduced motion (got ${anim})`);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const anim2 = await page.evaluate(() => getComputedStyle(document.querySelector('.is-syncing .hd-sync-glyph')).animationName);
        expect(anim2 !== 'none', 'gentle pulse while syncing');

        await fs(page, { status: { state: 'offline', pending: 3 } });
        await waitKind('offline');
        await indicator.click();
        await pop().waitFor();
        const line = await page.getByTestId('sync-popover-line').innerText();
        expect(line === "Offline · 3 changes saved on this PC. They'll sync when you're back online.", `offline text (got ${line})`);
        expect(await pop().getByText('fake@shuuchuu.test').isVisible(), 'popover shows the account email');
        expect(await pop().getByText('Diary sync is off. Set a diary passphrase to turn it on.').isVisible(), 'popover shows the diary line');
        expect(/3 changes/.test(await pop().innerText()), 'popover shows the pending count');
        await page.keyboard.press('Escape');
        await pop().waitFor({ state: 'detached' });
        expect(await indicator.evaluate((el) => el === document.activeElement), 'focus returns to the indicator after Esc');
        // Outside click closes too
        await indicator.click();
        await pop().waitFor();
        await page.mouse.click(300, 400);
        await pop().waitFor({ state: 'detached' });

        // --- Error + Retry
        await fs(page, { clearCalls: true });
        await fs(page, { status: { state: 'error', error: { code: 'unknown', message: 'x' } } });
        await waitKind('error');
        await indicator.click();
        expect((await page.getByTestId('sync-popover-line').innerText()) === "Can't reach the cloud. Your data is safe on this PC.", 'error text');
        await fs(page, { onNow: { state: 'synced', error: null } });
        await pop().getByRole('button', { name: 'Retry' }).click();
        await waitKind('synced');
        expect((await names(page)).includes('now'), 'Retry asks for a sync');
        await page.keyboard.press('Escape');
        await fs(page, { status: { state: 'error', error: { code: 'unreachable', message: 'paused' } } });
        await waitKind('error');
        await indicator.click();
        expect(/The cloud is resting\. Your data is safe here; it will sync when it's back\./.test(await page.getByTestId('sync-popover-line').innerText()), 'paused project text');
        await page.keyboard.press('Escape');

        // --- Sync now and the settings link in the popover
        await synced();
        await waitKind('synced');
        await fs(page, { clearCalls: true });
        await indicator.click();
        await pop().getByRole('button', { name: 'Sync now' }).click();
        expect((await names(page)).includes('now'), 'Sync now calls the engine');
        await pop().getByRole('button', { name: /Account & sync settings/ }).click();
        await pop().waitFor({ state: 'detached' });
        await page.getByTestId('sync-status-row').waitFor();

        // --- Needs a decision
        await fs(page, { status: { state: 'off', needsDecision: true } });
        await waitKind('decision');
        await fs(page, { clearCalls: true });
        await indicator.click();
        await confirmDlg('This PC already has other data').waitFor();
        await page.getByRole('button', { name: 'Keep both and sync' }).click();
        await page.waitForFunction(() => document.querySelector('[data-testid="sync-indicator"]')?.getAttribute('data-sync-kind') !== 'decision');
        const decided = (await calls(page)).find((x) => x.name === 'decide');
        expect(decided && decided.arg === 'merge', 'the decision is sent');
        await synced();

        // --- Palette entries
        await fs(page, { clearCalls: true });
        await page.keyboard.press('Control+k');
        await page.keyboard.type('sync now');
        await page.getByRole('option', { name: /^Sync now/ }).first().click();
        await page.waitForFunction(() => true);
        expect((await names(page)).includes('now'), 'palette Sync now');
        await page.keyboard.press('Control+k');
        await page.keyboard.type('account & sync');
        expect((await page.getByRole('option', { name: /^Account & sync settings/ }).count()) > 0, 'palette has Account & sync settings');
        await page.keyboard.press('Escape');

        await c.assertClean('sync-header');
        await settingsPart(c, { fs, calls, names, synced, signIn, confirmDlg });
    }, { label: 'sync', extraEnv: { SHUUCHUU_FAKE_AUTH: '1' } });
}

import { settingsPart } from './f18-sync-settings.mjs';
