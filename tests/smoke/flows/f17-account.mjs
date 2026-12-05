import { expect, sleep } from '../lib.mjs';

// AUTH-1: accounts, against the fake auth backend (SHUUCHUU_FAKE_AUTH=1). No email is sent, no real account is created.
export const id = 'account';
export const title = 'Account: create, code, sign out, sign in, forgot password, resend, offline';

const fake = (page, cmd) => page.evaluate((c) => window.electronAPI.invoke('test-fake-auth', c), cmd);
const status = (page) => page.evaluate(() => window.electronAPI.auth.status());

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const sheet = (name) => page.getByRole('dialog', { name });
        const typeCode = async (dlg, digits) => { await dlg.getByLabel('Digit 1 of 6').click(); await page.keyboard.type(digits); };
        const openFromSettings = async (button) => {
            await c.go('/settings?row=account');
            await page.getByText('Sync across devices').first().waitFor();
            await page.getByRole('button', { name: button, exact: true }).first().click();
        };

        // The raw db-query must not touch the sync tables (main-process blocks it)
        const blocked = await page.evaluate(() => window.electronAPI.dbQuery('SELECT * FROM sync_outbox').then(() => 'allowed', (e) => String(e.message || e)));
        expect(/not available/.test(blocked), `sync_outbox is blocked for the renderer (got ${blocked})`);
        const blocked2 = await page.evaluate(() => window.electronAPI.dbQuery("UPDATE sync_state SET value='1'").then(() => 'allowed', (e) => String(e.message || e)));
        expect(/not available/.test(blocked2), 'sync_state is blocked for the renderer');
        c.problems.length = 0; // those two rejections are expected console noise

        // --- Create account from Settings
        await openFromSettings('Create account');
        let dlg = sheet('Create account');
        await dlg.waitFor();
        await dlg.getByLabel('Email', { exact: true }).fill('new1@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('short');
        await dlg.getByRole('button', { name: 'Create account' }).click();
        await dlg.getByRole('alert').filter({ hasText: 'at least 8' }).waitFor();
        await dlg.getByLabel('Password', { exact: true }).fill('longpassword1');
        expect(await dlg.getByText(/good|strong/i).first().isVisible(), 'strength hint shows');
        await dlg.getByRole('button', { name: 'Create account' }).click();

        dlg = sheet('Enter your code');
        await dlg.waitFor();
        expect(await dlg.getByText('new1@shuuchuu.test').isVisible(), 'code screen names the email');
        // Resend countdown: disabled and counting, then enabled
        const resend = dlg.getByRole('button', { name: /^Resend code/ });
        expect(await resend.isDisabled(), 'resend is disabled while counting');
        expect(/Resend code in 0:0\d/.test(await resend.innerText()), `countdown text (got ${await resend.innerText()})`);

        // Wrong code, then the right one
        await typeCode(dlg, '000000');
        await dlg.getByRole('alert').filter({ hasText: /not right|expired/ }).waitFor();
        expect((await dlg.getByLabel('Digit 1 of 6').inputValue()) === '', 'boxes are cleared after a wrong code');

        // Resend becomes available (fake countdown is a few seconds), and works
        await resend.waitFor();
        await page.waitForFunction(() => [...document.querySelectorAll('.acc-sheet button')].some((b) => b.textContent === 'Resend code' && !b.disabled), null, { timeout: 8000 });
        await dlg.getByRole('button', { name: 'Resend code', exact: true }).click();
        await dlg.getByText('A new code is on its way.').waitFor();
        expect(await dlg.getByRole('button', { name: /Resend code in/ }).isDisabled(), 'countdown restarts after a resend');

        // Paste support: put all six digits in the first box's clipboard event
        await page.evaluate(() => {
            const el = document.querySelector('.acc-sheet input[aria-label="Digit 1 of 6"]');
            el.focus();
            const dt = new DataTransfer(); dt.setData('text', '123 456');
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        });
        dlg = sheet('Account');
        await dlg.waitFor();
        await dlg.getByText('new1@shuuchuu.test').waitFor();
        let st = await status(page);
        expect(st.signedIn && st.email === 'new1@shuuchuu.test', `signed in after the code (got ${JSON.stringify(st)})`);
        expect(!('access_token' in st) && !('token' in st), 'no tokens reach the renderer');
        await dlg.getByRole('button', { name: 'Done' }).click();
        await dlg.waitFor({ state: 'detached' });

        // Settings row shows the email; sign out from it
        await page.getByText('new1@shuuchuu.test').first().waitFor();
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.getByRole('button', { name: 'Sign in', exact: true }).first().waitFor();
        st = await status(page);
        expect(!st.signedIn, 'signed out');
        await c.go('/'); // local data is untouched: the app still works signed out
        await page.waitForSelector('[data-tour="sidebar"]');

        // --- Sign in: wrong password, then right
        await openFromSettings('Sign in');
        dlg = sheet('Sign in');
        await dlg.waitFor();
        await dlg.getByLabel('Email', { exact: true }).fill('new1@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('wrongpassword');
        await dlg.getByRole('button', { name: 'Sign in', exact: true }).click();
        await dlg.getByRole('alert').filter({ hasText: 'do not match' }).waitFor();
        await dlg.getByLabel('Password', { exact: true }).fill('longpassword1');
        await dlg.getByLabel('Password', { exact: true }).press('Enter'); // Enter submits
        await sheet('Account').waitFor();
        await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
        await sheet('Account').waitFor({ state: 'detached' });

        // --- Forgot password
        await openFromSettings('Sign in');
        dlg = sheet('Sign in');
        await dlg.getByRole('button', { name: 'Forgot password?' }).click();
        dlg = sheet('Reset your password');
        await dlg.waitFor();
        await dlg.getByLabel('Email', { exact: true }).fill('new1@shuuchuu.test');
        await dlg.getByRole('button', { name: 'Send code' }).click();
        dlg = sheet('Enter your code');
        await dlg.waitFor();
        await typeCode(dlg, '123456');
        dlg = sheet('Choose a new password');
        await dlg.waitFor();
        expect(!(await status(page)).signedIn, 'not signed in until the new password is saved');
        await dlg.getByLabel('New password', { exact: true }).fill('short');
        await dlg.getByRole('button', { name: 'Save password' }).click();
        await dlg.getByRole('alert').filter({ hasText: 'at least 8' }).waitFor();
        await dlg.getByRole('button', { name: 'Show password' }).click();
        expect(await dlg.getByLabel('New password', { exact: true }).getAttribute('type') === 'text', 'show password reveals it');
        await dlg.getByLabel('New password', { exact: true }).fill('brandnewpass9');
        await dlg.getByRole('button', { name: 'Save password' }).click();
        await sheet('Account').waitFor();
        st = await status(page);
        expect(st.signedIn, 'signed in after choosing a new password');
        await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
        await sheet('Account').waitFor({ state: 'detached' });
        const again = await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'new1@shuuchuu.test', password: 'brandnewpass9' }));
        expect(again.ok, 'the new password works');
        const old = await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'new1@shuuchuu.test', password: 'longpassword1' }));
        expect(!old.ok && old.error.code === 'invalid_credentials', 'the old password no longer works');
        await page.evaluate(() => window.electronAPI.auth.signOut({}));

        // --- Not confirmed yet: sign-in offers a new code
        await openFromSettings('Create account');
        dlg = sheet('Create account');
        await dlg.getByLabel('Email', { exact: true }).fill('new2@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('anotherpass22');
        await dlg.getByRole('button', { name: 'Create account' }).click();
        await sheet('Enter your code').waitFor();
        await page.keyboard.press('Escape'); // leave without confirming
        await sheet('Enter your code').waitFor({ state: 'detached' });
        await openFromSettings('Sign in');
        dlg = sheet('Sign in');
        await dlg.getByLabel('Email', { exact: true }).fill('new2@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('anotherpass22');
        await dlg.getByRole('button', { name: 'Sign in', exact: true }).click();
        await dlg.getByRole('button', { name: 'Send me a new code' }).click();
        await sheet('Enter your code').waitFor();
        await typeCode(sheet('Enter your code'), '123456');
        await sheet('Account').waitFor();
        await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();

        // --- Already registered: sign up says so and offers sign in
        await openFromSettings('Create account');
        dlg = sheet('Create account');
        await dlg.getByLabel('Email', { exact: true }).fill('existing@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('whatever123');
        await dlg.getByRole('button', { name: 'Create account' }).click();
        await dlg.getByRole('alert').filter({ hasText: 'already an account' }).waitFor();
        await dlg.getByRole('button', { name: 'Sign in instead' }).click();
        await sheet('Sign in').waitFor();
        await page.keyboard.press('Escape');

        // --- Offline
        await fake(page, { offline: true });
        await openFromSettings('Sign in');
        dlg = sheet('Sign in');
        await dlg.getByLabel('Email', { exact: true }).fill('existing@shuuchuu.test');
        await dlg.getByLabel('Password', { exact: true }).fill('password123');
        await dlg.getByRole('button', { name: 'Sign in', exact: true }).click();
        await dlg.getByRole('alert').filter({ hasText: "You're offline. Your data is safe on this PC; sign in when you're connected." }).waitFor();
        await fake(page, { offline: false });
        await dlg.getByRole('button', { name: 'Sign in', exact: true }).click();
        await sheet('Account').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();

        // --- Entry points: command palette and avatar menu
        await c.go('/');
        await page.keyboard.press('Control+k');
        await page.keyboard.type('sign in');
        await page.getByRole('option', { name: /^Sign in/ }).first().click();
        await sheet('Sign in').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /Profile menu|Set up your profile/ }).click();
        await page.getByRole('menuitem', { name: 'Sign in to sync' }).click();
        await sheet('Sign in').waitFor();
        await page.keyboard.press('Escape');

        await c.assertClean('account');
    }, { label: 'account', extraEnv: { SHUUCHUU_FAKE_AUTH: '1' } });
}
