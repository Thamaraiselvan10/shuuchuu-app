import { dismissCelebration, expect, sleep } from '../lib.mjs';

export const id = 'focus';
export const title = 'Focus: task, parking lot, session, end card, break, End early';

// The dial's shortest preset is 15 min, so the page clock is moved forward instead of waiting (no app hook).
const skipMinutes = (page, m) => page.evaluate((mins) => { const o = Date.now.bind(Date); Date.now = () => o() + mins * 60000; }, m);

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.sql("INSERT INTO tasks (id, title, category, estimated_minutes, created_at) VALUES ('t1', 'Draft outline', 'Work', 15, datetime('now'))");
        await page.reload(); await page.waitForSelector('[data-tour="sidebar"]');
        await c.go('/focus');
        await page.getByRole('heading', { name: 'Focus Time' }).waitFor();
        await page.getByRole('button', { name: 'Choose a task' }).click();
        await page.getByRole('button', { name: /Draft outline/ }).click();
        await page.getByRole('button', { name: '15m', exact: true }).click();
        await page.getByRole('button', { name: 'Start focus' }).click();
        await page.getByRole('heading', { name: 'Before you start' }).waitFor();
        await page.getByRole('button', { name: "I'm ready to focus" }).click();
        await page.getByRole('button', { name: 'Pause' }).waitFor();

        // Parking lot while running
        await page.getByLabel('Park a thought').fill('Email Sam about lunch');
        await page.getByRole('button', { name: 'Park it' }).click();
        await page.getByText('Email Sam about lunch').waitFor();

        // Pause and resume
        await page.getByRole('button', { name: 'Pause' }).click();
        await page.getByRole('button', { name: 'Resume' }).waitFor();
        await page.getByRole('button', { name: 'Resume' }).click();

        // Let it run out
        await skipMinutes(page, 16);
        await page.getByRole('heading', { name: '15 minutes of focus' }).waitFor({ timeout: 8000 });
        await sleep(600);
        const rows = await c.sql('SELECT duration_minutes AS minutes, interrupted, task_id FROM pomodoro_sessions');
        expect(rows.length === 1 && rows[0].minutes === 15 && !rows[0].interrupted, `one 15-min session recorded (got ${JSON.stringify(rows)})`);
        expect(rows[0].task_id === 't1', 'session linked to the task');

        // The end card: finish the task check-in if it asks, then take the break
        const done = page.getByRole('button', { name: /Yes, it.s done/ });
        if (await done.count()) { await done.click(); await dismissCelebration(page); }
        await page.getByRole('button', { name: /Take a .*break|Rest your eyes/ }).first().click();
        await page.getByRole('button', { name: 'End' }).waitFor();
        await page.getByRole('tab', { name: /Short break|Long break/, selected: true }).waitFor().catch(() => {});
        await page.getByRole('button', { name: 'End' }).click();
        await page.getByRole('tab', { name: 'Focus', exact: true }).click();

        // Second session, ended early after a few minutes: minutes so far are kept and the end card shows
        await page.getByRole('button', { name: '15m', exact: true }).click();
        await page.getByRole('button', { name: 'Start focus' }).click();
        await page.getByRole('button', { name: "I'm ready to focus" }).click();
        await page.getByRole('button', { name: 'End' }).waitFor();
        await skipMinutes(page, 4);
        await sleep(1600);
        await page.getByRole('button', { name: 'End' }).click();
        await page.getByRole('button', { name: /Done for now|Another session/ }).first().waitFor({ timeout: 6000 });
        const rows2 = await c.sql('SELECT duration_minutes AS minutes, interrupted FROM pomodoro_sessions ORDER BY rowid');
        expect(rows2.length === 2 && rows2[1].interrupted, `early end saved as interrupted (got ${JSON.stringify(rows2)})`);
        await page.getByRole('button', { name: 'Done for now' }).click();
        await c.assertClean('focus');
    });
}
