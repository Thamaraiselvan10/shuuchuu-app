import { dismissCelebration, expect, sleep, toastShown } from '../lib.mjs';

export const id = 'tasks';
export const title = 'Tasks: category, add, menu items, done, delete + Undo';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/tasks');
        await page.getByRole('button', { name: 'Create a category' }).click();
        await page.getByPlaceholder('e.g. Shopping').fill('Errands');
        await page.getByRole('button', { name: 'Add category' }).click();
        await page.getByRole('button', { name: /Add a task to Errands/ }).click();
        await page.getByLabel('Task title').fill('Buy milk');
        await page.getByRole('radio', { name: 'Today' }).click(); // a due date, so Move to tomorrow shows
        await page.getByRole('radio', { name: '30m' }).click();
        await page.getByRole('button', { name: 'Create task' }).click();
        await page.getByRole('button', { name: /Errands: 1 open/ }).waitFor();
        await page.getByRole('button', { name: /Errands: 1 open/ }).click();
        await page.locator('button.tw-check').waitFor();
        const menu = async () => { await page.getByRole('button', { name: 'More options', exact: true }).first().click(); };

        // Priority
        await menu();
        await page.getByRole('menuitemradio', { name: 'High' }).or(page.getByRole('menuitem', { name: 'High' })).first().click();
        await sleep(400);
        let r = await c.sql("SELECT priority, due_at FROM tasks WHERE title = 'Buy milk'");
        expect(r[0].priority === 2, `priority set to High (got ${r[0]?.priority})`);

        // Move to tomorrow
        const before = r[0].due_at;
        await menu();
        await page.getByRole('menuitem', { name: 'Move to tomorrow' }).click();
        await sleep(500);
        r = await c.sql("SELECT due_at FROM tasks WHERE title = 'Buy milk'");
        expect(r[0].due_at !== before, 'due date moved');

        // Add to Today's Focus
        await menu();
        await page.getByRole('menuitem', { name: "Add to Today's Focus" }).click();
        await sleep(400);
        r = await c.sql("SELECT is_today_focus FROM tasks WHERE title = 'Buy milk'");
        expect(r[0].is_today_focus === 1, "added to Today's Focus");

        // Mark done via the check, then undone via the menu
        await page.locator('button.tw-check').click();
        await sleep(500);
        await toastShown(page, /is clear\./); // quiet toast, no popup
        expect(!(await dismissCelebration(page, { wait: 300 })), 'a cleared category is a toast, not a card');
        r = await c.sql("SELECT status FROM tasks WHERE title = 'Buy milk'");
        expect(r[0].status === 'completed', 'task completed');
        await menu();
        await page.getByRole('menuitem', { name: 'Mark not done' }).click();
        await sleep(400);

        // Start focus (leaves for the Focus page with the task linked)
        await menu();
        await page.getByRole('menuitem', { name: 'Start focus' }).click();
        await page.waitForFunction(() => location.hash.startsWith('#/focus'), null, { timeout: 8000 });
        await page.getByText('Buy milk').first().waitFor({ timeout: 8000 });
        await c.go('/tasks');
        await page.getByRole('button', { name: /Errands: / }).click();

        // Delete + Undo
        await menu();
        await page.getByRole('menuitem', { name: 'Delete task' }).click();
        await sleep(500);
        let n = await c.sql("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Buy milk'");
        expect(n[0].n === 0, 'task deleted');
        await page.getByRole('button', { name: 'Undo' }).click();
        await sleep(600);
        n = await c.sql("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Buy milk'");
        expect(n[0].n === 1, 'Undo brought the task back');
        await page.locator('button.tw-check').waitFor();
        await c.assertClean('tasks');
    });
}
