import { expect } from '../lib.mjs';

// Second half of f18-sync: Settings > Account & sync (signed in), the diary passphrase and the sign-out choices.
export async function settingsPart(c, { fs, calls, names, synced, signIn, confirmDlg }) {
    const { page } = c;
    const toSettings = async () => {
        await c.go('/settings?row=account');
        await page.getByTestId('sync-status-row').waitFor();
    };
    const lastCall = async (name) => (await calls(page)).filter((x) => x.name === name).pop();
    const signOutBtn = () => page.locator('.acc-settings').getByRole('button', { name: 'Sign out', exact: true });
    const resignIn = async () => {
        await signIn(page);
        await synced({ diary: 'needsPassphrase', email: 'existing@shuuchuu.test' });
        await toSettings();
    };

    // --- Signed-in rows
    await synced({ diary: 'needsPassphrase', pending: 2, lastSyncedAt: new Date(Date.now() - 2 * 3600000).toISOString() });
    await toSettings();
    const row = page.getByTestId('sync-status-row');
    expect(/Saved to cloud · 2 hours ago/.test(await row.innerText()), 'status row shows the synced line');
    expect(/Waiting: 2 changes/.test(await row.innerText()), 'status row shows pending');
    await fs(page, { clearCalls: true });
    await row.getByRole('button', { name: 'Sync now' }).click();
    expect((await names(page)).includes('now'), 'Settings Sync now');
    await fs(page, { status: { state: 'error', error: { code: 'other', message: 'x' } } });
    await row.getByRole('button', { name: 'Retry' }).waitFor();
    await synced({ diary: 'needsPassphrase' });

    // --- Diary passphrase: weak, mismatch, wrong, offline, ok
    const form = page.getByTestId('diary-sync-form');
    await form.waitFor();
    expect(await form.getByText("If you forget it, the diary copy in the cloud can't be read. Your diary on this PC is not affected.").isVisible(), 'forget warning is shown');
    await fs(page, { clearCalls: true, results: { setDiaryPassphrase: [
        { ok: false, error: { code: 'wrong_passphrase', message: 'raw' } },
        { ok: false, error: { code: 'offline', message: 'raw' } },
        { ok: true, created: true },
    ] } });
    const submit = form.getByRole('button', { name: 'Turn on diary sync' });
    await form.getByLabel('Diary passphrase', { exact: true }).fill('short');
    await form.getByLabel('Confirm passphrase', { exact: true }).fill('short');
    await submit.click();
    await form.getByRole('alert').filter({ hasText: 'at least 8' }).waitFor();
    expect(!(await names(page)).includes('setDiaryPassphrase'), 'a weak passphrase never leaves the window');
    await form.getByLabel('Diary passphrase', { exact: true }).fill('a long enough phrase');
    await submit.click();
    await form.getByRole('alert').filter({ hasText: 'not the same' }).waitFor();
    await form.getByLabel('Confirm passphrase', { exact: true }).fill('a long enough phrase');
    await submit.click();
    await form.getByRole('alert').filter({ hasText: "doesn't match the one you set on another device" }).waitFor();
    await submit.click();
    await form.getByRole('alert').filter({ hasText: "You're offline" }).waitFor();
    await submit.click();
    const on = page.getByTestId('diary-sync-on');
    await on.waitFor();
    expect(await on.getByText('Diary syncs encrypted').isVisible(), 'diary sync is on');
    expect((await lastCall('setDiaryPassphrase')).arg === 'a long enough phrase', 'the passphrase is sent to the main process');

    // --- Forget on this PC
    await on.getByRole('button', { name: 'Forget passphrase on this PC' }).click();
    await page.getByTestId('diary-sync-form').waitFor();
    expect((await names(page)).includes('clearDiaryPassphrase'), 'forget passphrase calls the engine');
    await fs(page, { status: { diary: 'on' } });
    await on.waitFor();

    // --- Reset cloud diary needs typing "delete"
    await fs(page, { clearCalls: true });
    await on.getByRole('button', { name: 'Reset cloud diary' }).click();
    const dlg = confirmDlg('Reset the cloud diary?');
    await dlg.waitFor();
    expect(await dlg.getByText('This deletes the diary copy in the cloud for all your devices. The diary on this PC stays.').isVisible(), 'reset warning text');
    const go = dlg.getByRole('button', { name: 'Delete cloud diary' });
    expect(await go.isDisabled(), 'confirm is disabled until the word is typed');
    await dlg.getByRole('textbox').fill('delet');
    expect(await go.isDisabled(), 'a partial word is not enough');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    expect(!(await names(page)).includes('resetDiaryCloud'), 'cancel does not reset');
    await on.getByRole('button', { name: 'Reset cloud diary' }).click();
    await dlg.getByRole('textbox').fill('delete');
    await go.click();
    await page.getByTestId('diary-sync-form').waitFor();
    expect((await names(page)).includes('resetDiaryCloud'), 'reset calls the engine');

    // --- Sign out: keep data on this PC (the default button)
    await fs(page, { clearCalls: true });
    await signOutBtn().click();
    const choose = confirmDlg('Sign out of Shuuchuu?');
    await choose.waitFor();
    expect(await choose.getByRole('button', { name: 'Keep data on this PC' }).isVisible(), 'keep is offered');
    await choose.getByRole('button', { name: 'Keep data on this PC' }).click();
    await page.locator('.acc-settings').getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    expect((await lastCall('signOut')).arg.wipe === false, 'keep: wipe is false');

    // --- Remove from this PC, with changes not yet in the cloud
    await resignIn();
    await fs(page, { clearCalls: true, results: { signOut: [{ ok: false, error: { code: 'unsynced', message: 'raw' } }, { ok: true }] } });
    await signOutBtn().click();
    await choose.waitFor();
    await choose.getByRole('button', { name: 'Remove from this PC' }).click();
    const sure = confirmDlg('Remove your data from this PC?');
    await sure.waitFor();
    await sure.getByRole('button', { name: 'Cancel' }).click();
    expect(!(await names(page)).includes('signOut'), 'cancelling the remove dialog signs nothing out');
    await signOutBtn().click();
    await choose.getByRole('button', { name: 'Remove from this PC' }).click();
    await sure.getByRole('button', { name: 'Remove and sign out' }).click();
    const lose = confirmDlg("Some changes haven't reached the cloud");
    await lose.waitFor();
    expect(await lose.getByText("Some changes haven't reached the cloud yet. Sign out anyway and lose them on this PC?").isVisible(), 'unsynced text');
    await lose.getByRole('button', { name: 'Sign out anyway' }).click();
    await page.locator('.acc-settings').getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    const outs = (await calls(page)).filter((x) => x.name === 'signOut');
    expect(outs.length === 2 && outs[0].arg.wipe === true && !outs[0].arg.force && outs[1].arg.force === true, `remove tries first, then forces (got ${JSON.stringify(outs)})`);

    // --- Remove, diary not in the cloud: set a passphrase first (stays signed in), or remove anyway
    await resignIn();
    await fs(page, { clearCalls: true, results: { signOut: [{ ok: false, error: { code: 'diaryNotSynced', message: 'raw' } }, { ok: false, error: { code: 'diaryNotSynced', message: 'raw' } }, { ok: true }] } });
    await signOutBtn().click();
    await choose.getByRole('button', { name: 'Remove from this PC' }).click();
    await sure.getByRole('button', { name: 'Remove and sign out' }).click();
    const noDiary = confirmDlg("Your diary isn't in the cloud yet");
    await noDiary.waitFor();
    expect(await noDiary.getByText("Your diary isn't in the cloud yet (no diary passphrase). Removing it from this PC would lose it.").isVisible(), 'diaryNotSynced text');
    await noDiary.getByRole('button', { name: 'Set a passphrase first' }).click();
    await page.getByTestId('diary-sync-form').waitFor();
    expect((await page.evaluate(() => window.electronAPI.auth.status())).signedIn, 'still signed in after choosing to set a passphrase');
    await signOutBtn().click();
    await choose.getByRole('button', { name: 'Remove from this PC' }).click();
    await sure.getByRole('button', { name: 'Remove and sign out' }).click();
    await noDiary.waitFor();
    await noDiary.getByRole('button', { name: 'Remove anyway' }).click();
    await page.locator('.acc-settings').getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    const last = await lastCall('signOut');
    expect(last.arg.wipe === true && last.arg.force === true, 'remove anyway forces');

    await c.assertClean('sync-settings');
}
