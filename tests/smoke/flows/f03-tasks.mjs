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

        // TASK-8: dragging a window hard into the header stops below it, and it can be grabbed again
        const head = page.locator('.tw-head').first();
        const hb = await head.boundingBox();
        await page.mouse.move(hb.x + 60, hb.y + 10);
        await page.mouse.down();
        await page.mouse.move(hb.x + 60, -200, { steps: 8 });
        await page.mouse.up();
        const afterUp = await head.boundingBox();
        const headerBottom = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.header')].map(e => e.getBoundingClientRect().bottom)));
        expect(afterUp.y >= headerBottom - 1, `window title bar stays below the header (y ${afterUp.y}, header bottom ${headerBottom})`);
        const topEl = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.tw-head') !== null, [afterUp.x + 40, afterUp.y + 8]);
        expect(topEl, 'the title bar is on top and can be grabbed');
        expect(await page.evaluate(() => localStorage.getItem('desktop_window_positions')) === null, 'window positions are not kept in localStorage');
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

    await undoRedoRewards({ runFlow });
}

/*
 * REL-0 / MOM: rewardService sync step 2. Marking a task not done takes its coins back, done again gives them
 * back, and the rows alternate (reverse "task:<id>", restore "task:<id>", reverse "task:<id>#1", ...).
 * The task is backdated 10 minutes so it is not a "quick task" (ANTI-3); the starting balance is 0.
 * The one-in-twelve Lucky find is a separate, never-reversed row, so it is left out of the balance compared here.
 */
async function undoRedoRewards({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const balance = async () => (await c.sql("SELECT COALESCE(SUM(coins),0) AS n FROM reward_ledger WHERE source <> 'lucky'"))[0].n;
        const waitBalance = async (want, label) => {
            let got;
            for (let i = 0; i < 40; i++) { got = await balance(); if (got === want) return; await sleep(250); }
            throw new Error(`Expected: ${label} (wanted ${want}, ledger has ${got})`);
        };
        const waitPaid = async (label) => {
            let got;
            for (let i = 0; i < 40; i++) { got = await balance(); if (got > 0) return got; await sleep(250); }
            throw new Error(`Expected: ${label} (ledger still ${got})`);
        };
        await c.go('/tasks');
        await page.getByRole('button', { name: 'Create a category' }).click();
        await page.getByPlaceholder('e.g. Shopping').fill('Work');
        await page.getByRole('button', { name: 'Add category' }).click();
        await page.getByRole('button', { name: /Add a task to Work/ }).click();
        await page.getByLabel('Task title').fill('Plan the quarterly review');
        await page.getByRole('radio', { name: '30m' }).click();
        await page.getByRole('button', { name: 'Create task' }).click();
        await page.getByRole('button', { name: /Work: 1 open/ }).click();
        await page.locator('button.tw-check').waitFor();
        const old = new Date(Date.now() - 10 * 60000).toISOString();
        await c.sql("UPDATE tasks SET created_at = ? WHERE title = 'Plan the quarterly review'", [old]);
        const taskId = (await c.sql("SELECT id FROM tasks WHERE title = 'Plan the quarterly review'"))[0].id;
        expect(await balance() === 0, 'a fresh app starts at 0 coins');

        const done = async () => { await page.locator('button.tw-check').click(); await dismissCelebration(page, { wait: 600 }); };
        const notDone = async () => {
            await page.getByRole('button', { name: 'More options', exact: true }).first().click();
            await page.getByRole('menuitem', { name: 'Mark not done' }).click();
        };

        await done();
        const paid = await waitPaid('finishing the task paid coins');
        const first = (await c.sql("SELECT coins FROM reward_ledger WHERE source = 'task' AND source_id = ?", [taskId]))[0];
        expect(first && first.coins === paid, `the task row paid the whole balance (${first?.coins} vs ${paid})`);
        expect(paid >= 4, `a task that is not a quick one pays more than the 1-coin quick reward (got ${paid})`);

        await notDone();
        await waitBalance(0, 'undo #1 takes the coins back');
        await done();
        await waitBalance(paid, 'redo #1 gives the coins back');
        await notDone();
        await waitBalance(0, 'undo #2 takes the coins back');

        const rows = await c.sql("SELECT source, source_id, coins FROM reward_ledger WHERE source IN ('reverse','restore') ORDER BY seq");
        const keys = rows.map((r) => `${r.source}:${r.source_id}`);
        const base = `task:${taskId}`;
        expect(JSON.stringify(keys) === JSON.stringify([`reverse:${base}`, `restore:${base}`, `reverse:${base}#1`]),
            `reverse / restore rows alternate with #n keys (got ${keys.join(', ')})`);

        // And once more up, so the last state is "done" with the coins on the Momentum page.
        await done();
        await waitBalance(paid, 'redo #2 gives the coins back');
        await c.go('/momentum');
        await page.getByText(/coins to spend/).waitFor();
        const shown = await page.evaluate(() => {
            const m = document.querySelector('main').innerText.match(/(\d+)\s*\n?\s*coins to spend/);
            return m ? Number(m[1]) : null;
        });
        const total = (await c.sql('SELECT COALESCE(SUM(coins),0) AS n FROM reward_ledger'))[0].n;
        expect(shown === total, `Momentum shows the ledger balance (${shown} vs ${total})`);
        await c.assertClean('tasks undo/redo rewards');
    });
}
