import { dismissCelebration, expect, sleep } from '../lib.mjs';

export const id = 'goals';
export const title = 'Goals: create with milestone, step to Tasks, delete (confirm + alternative)';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/goals');
        await page.getByRole('button', { name: 'New goal' }).first().click();
        await page.getByLabel('Goal title').fill('Run a 10k');
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByRole('button', { name: '3 months' }).click();
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByPlaceholder(/First milestone/).fill('Run 5k without stopping');
        await page.getByRole('button', { name: 'Add milestone' }).click();
        await page.getByRole('button', { name: 'Create goal' }).click();
        await page.getByRole('heading', { name: 'Run a 10k' }).waitFor();
        await page.getByLabel('New step').fill('Buy shoes');
        await page.keyboard.press('Enter');
        await page.getByRole('button', { name: 'Mark "Buy shoes" done' }).waitFor();

        // Send the step to Tasks
        await page.getByRole('button', { name: 'Tasks', exact: true }).click();
        await page.getByText(/In Tasks/).waitFor({ timeout: 6000 });
        const t = await c.sql("SELECT title FROM tasks WHERE title = 'Buy shoes'");
        expect(t.length === 1, 'step became a task');
        await page.getByRole('button', { name: 'Tasks', exact: true }).waitFor({ state: 'detached' }).catch(() => {});

        // Goal achieved: one small moment card (UI-3), Enter on the focused button closes it. Then reopen.
        await page.getByRole('button', { name: 'Goal actions' }).click();
        await page.getByRole('menuitem', { name: 'Mark achieved' }).click();
        const card = page.getByRole('dialog', { name: 'Goal achieved' });
        await card.waitFor({ timeout: 6000 });
        expect(await card.getByText('You finished "Run a 10k".').count() === 1, 'moment card names the goal');
        expect(await page.getByRole('button', { name: 'Keep going' }).evaluate(el => el === document.activeElement), 'focus starts on Keep going');
        expect(await dismissCelebration(page, { esc: true }), 'Esc closes the moment card');
        await page.getByRole('button', { name: 'Goal actions' }).click();
        await page.getByRole('menuitem', { name: 'Reopen' }).click();
        await sleep(500);

        // Delete: the dialog offers a gentler way. Keep it first, then Move to someday, then delete.
        const openMenu = async () => { await page.getByRole('button', { name: 'Goal actions' }).click(); };
        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        const dlg = page.getByRole('dialog').filter({ hasText: /Delete .*Run a 10k/ });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Keep it' }).click();
        await dlg.waitFor({ state: 'detached' });
        expect((await c.sql('SELECT COUNT(*) AS n FROM goals'))[0].n === 1, 'Keep it keeps the goal');

        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Move to someday' }).click();
        await sleep(700);
        const g = await c.sql('SELECT status FROM goals');
        expect(g.length === 1 && g[0].status === 'someday', `alternative moved it to someday (got ${JSON.stringify(g)})`);

        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Delete goal' }).click();
        await page.waitForFunction(() => location.hash === '#/goals', null, { timeout: 6000 });
        await sleep(500);
        expect((await c.sql('SELECT COUNT(*) AS n FROM goals'))[0].n === 0, 'goal deleted');
        await c.assertClean('goals');
    });
}
