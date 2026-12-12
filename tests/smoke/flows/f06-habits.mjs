import { expect, sleep } from '../lib.mjs';

export const id = 'habits';
export const title = 'Habits: intro, create, check in, archive';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/habits');
        const dlg = page.getByRole('dialog');
        // First visit: the reader opens at idea 1; the five animated ideas play in it (HABIT-7).
        await dlg.getByRole('heading', { name: 'Tiny changes, remarkable results' }).waitFor();
        for (let i = 0; i < 4; i++) await dlg.getByRole('button', { name: 'Next' }).click();
        await dlg.getByRole('heading', { name: /Start tiny/ }).waitFor();
        await page.getByRole('button', { name: 'Build a habit' }).click(); // the reader hands over to the builder
        await page.getByRole('button', { name: /Build a good habit/ }).click();
        await dlg.getByRole('button', { name: 'reads every day' }).click();
        await dlg.getByRole('button', { name: /^Next/ }).click();
        await dlg.getByLabel('Habit name').fill('Read');
        await dlg.getByPlaceholder('Read 1 page').fill('Read one page');
        await dlg.getByRole('button', { name: /^Next/ }).click();
        await dlg.getByRole('button', { name: 'pour my morning coffee' }).first().click();
        await dlg.getByRole('button', { name: /^Next/ }).click();
        await dlg.getByRole('button', { name: /^Next/ }).click();
        await dlg.getByRole('button', { name: 'Start this habit' }).click();

        const got = page.getByRole('button', { name: 'Got it' });
        if (await got.count()) await got.click();
        await page.getByRole('button', { name: 'Check in Read', exact: true }).click();
        await page.getByRole('button', { name: 'Undo Read', exact: true }).waitFor();
        expect((await c.sql('SELECT COUNT(*) AS n FROM habit_logs'))[0].n === 1, 'check-in stored');

        // HABIT-9: the visible button and the (aria-hidden) ring both check in and undo. Only the button has the name.
        const undoBtn = page.getByRole('button', { name: 'Undo Read', exact: true });
        expect(/Done|Undo/.test(await undoBtn.textContent()), 'button shows Done/Undo');
        await page.locator('.hb-row .hb-check').click(); // the ring clears today
        await page.getByRole('button', { name: 'Check in Read', exact: true }).waitFor();
        expect((await c.sql('SELECT COUNT(*) AS n FROM habit_logs'))[0].n === 0, 'ring cleared the check-in');
        await page.getByRole('button', { name: 'Check in Read', exact: true }).click(); // the button checks in again
        await undoBtn.waitFor();
        expect((await c.sql('SELECT COUNT(*) AS n FROM habit_logs'))[0].n === 1, 'button checked in again');

        // Archive from the details page
        await page.getByRole('button', { name: /After I pour my morning coffee/ }).click();
        await page.getByRole('button', { name: 'Habit actions' }).click();
        await page.getByRole('menuitem', { name: 'Archive' }).click();
        await sleep(600);
        expect((await c.sql("SELECT status FROM habits"))[0].status === 'archived', 'habit archived');
        await page.getByRole('button', { name: /Habits/ }).first().click();
        await page.getByRole('heading', { name: 'Habits', exact: true }).waitFor();
        await page.getByRole('button', { name: /Check in Read/ }).waitFor({ state: 'detached', timeout: 4000 });
        await c.assertClean('habits');
    });
}
