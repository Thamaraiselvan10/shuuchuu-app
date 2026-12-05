import { expect, sleep } from '../lib.mjs';

export const id = 'profile-nav';
export const title = 'Profile, command palette, sidebar jumps, header menus, Arrival preview';

const hash = (page) => page.evaluate(() => location.hash);

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;

        const ob0 = JSON.stringify(await c.meta('onboarding')); // null in dev; the "Explore" record when run against dist/
        // Profile: edit and save
        await c.go('/profile');
        await page.getByRole('heading', { name: 'Tell Shuuchuu who you are' }).waitFor();
        await page.getByRole('button', { name: 'Edit profile' }).click();
        const sheet = page.getByRole('dialog', { name: 'Edit profile' });
        await sheet.getByLabel('Name').fill('Mira');
        await sheet.getByLabel(/About you/).fill('Making slow progress daily');
        await sheet.getByRole('radio', { name: 'Mascot 2' }).click();
        await sheet.getByRole('button', { name: 'Save profile' }).click();
        await page.getByRole('heading', { name: 'Mira' }).waitFor();
        const prof = JSON.parse(await page.evaluate(() => localStorage.getItem('user-profile')));
        expect(prof.name === 'Mira' && /slow progress/.test(prof.bio), 'profile saved');
        await page.getByRole('button', { name: /Profile menu for Mira/ }).waitFor();

        // Sidebar keyboard jumps (Ctrl+1..9)
        await c.go('/');
        const jumps = { 1: '#/', 2: '#/tasks', 3: '#/focus', 4: '#/calendar', 5: '#/goals', 6: '#/habits', 7: '#/notes', 8: '#/diary', 9: '#/wellness' };
        for (const [k, want] of Object.entries(jumps)) {
            await page.keyboard.press(`Control+${k}`);
            await sleep(250);
            expect(await hash(page) === want, `Ctrl+${k} goes to ${want} (got ${await hash(page)})`);
        }
        // Pin the sidebar open and back (Ctrl+B)
        await page.mouse.move(700, 400);
        await page.keyboard.press('Control+b');
        await page.locator('.sb.is-expanded').waitFor({ timeout: 4000 });
        await page.keyboard.press('Control+b');
        await page.locator('.sb.is-expanded').waitFor({ state: 'detached', timeout: 4000 });

        // Command palette: go to, do, settings row, tour
        await page.keyboard.press('Control+k');
        const box = page.getByRole('combobox', { name: /Search or jump to/ });
        await box.waitFor();
        await box.fill('goals');
        await page.getByRole('option', { name: /^Goals/ }).first().click();
        await page.waitForFunction(() => location.hash === '#/goals');
        await page.keyboard.press('Control+k');
        await box.fill('new task');
        await page.getByRole('option', { name: /New task/ }).first().click();
        // No categories yet: the app asks for one first, then carries on to the task form.
        await page.getByRole('heading', { name: 'Create your first category' }).waitFor();
        await page.getByPlaceholder('e.g. Shopping').fill('Errands');
        await page.getByRole('button', { name: 'Add category' }).click();
        await page.getByRole('dialog').getByLabel('Task title').waitFor();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Control+k');
        await box.fill('tidy finished');
        await page.getByRole('option', { name: /Tidy finished tasks/ }).first().click();
        await page.waitForFunction(() => location.hash.startsWith('#/settings'));
        await page.keyboard.press('Control+k');
        await box.fill('take the tour');
        await page.getByRole('option', { name: /Take the tour/ }).first().click();
        await page.getByRole('dialog', { name: 'Quick tour' }).waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Quick tour' }).waitFor({ state: 'detached' });
        expect(JSON.stringify(await c.meta('onboarding')) === ob0, 'a replayed tour does not change the stored onboarding state');

        // Header: bell and profile menu
        await page.locator('button.hd-bell').click();
        await page.getByRole('dialog', { name: 'Notifications' }).waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /Profile menu for Mira/ }).click();
        const menu = page.getByRole('menu', { name: 'Profile menu' });
        await menu.waitFor();
        await menu.getByRole('radio', { name: 'Light' }).click();
        await sleep(300);
        expect(await page.evaluate(() => localStorage.getItem('theme')) === 'light', 'avatar menu changes the theme');
        await menu.getByRole('radio', { name: 'Dark' }).click();
        await page.keyboard.press('Escape');

        // Arrival preview (Settings > General)
        await c.go('/settings');
        await page.getByRole('button', { name: 'Preview Arrival' }).click();
        const arrival = page.getByRole('dialog', { name: 'Start of your day' });
        await arrival.waitFor({ timeout: 8000 });
        await sleep(1500);
        await page.keyboard.press('Escape');
        await arrival.waitFor({ state: 'detached', timeout: 8000 });
        // Welcome preview saves nothing
        await page.getByRole('button', { name: 'Preview welcome' }).click();
        await page.locator('.ob-welcome').waitFor();
        await page.getByRole('button', { name: 'Explore on my own' }).click();
        await page.locator('.ob-welcome').waitFor({ state: 'detached' });
        expect(JSON.stringify(await c.meta('onboarding')) === ob0, 'welcome preview stores nothing');
        await c.assertClean('profile-nav');
    });
}
