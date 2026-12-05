import { expect, sleep } from '../lib.mjs';

export const id = 'habits';
export const title = 'Habits: intro, create, check in, archive';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/habits');
        const dlg = page.getByRole('dialog');
        // First visit: the reader opens at idea 1; the four idea cards sit on the page (HABIT-6).
        await dlg.getByRole('heading', { name: 'A habit is a shortcut' }).waitFor();
        for (let i = 0; i < 3; i++) await dlg.getByRole('button', { name: 'Next' }).click();
        await dlg.getByRole('heading', { name: /replaced/ }).waitFor();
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
