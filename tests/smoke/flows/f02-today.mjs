import { dismissCelebration, expect, sleep } from '../lib.mjs';

export const id = 'today';
export const title = "Today: loads; Pick today's three";

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/');
        await page.getByRole('heading', { name: "What matters today" }).waitFor();
        for (const h of ['Focus progress', 'Wellness', 'Habits due today', 'Goal next steps']) {
            await page.getByRole('heading', { name: h }).waitFor();
        }
        // Capture two tasks from Today, then pick one.
        for (const t of ['Write the report', 'Call the dentist']) {
            await page.getByLabel('New task', { exact: true }).fill(t);
            await page.getByRole('button', { name: 'Add', exact: true }).click();
            await sleep(400);
        }
        const section = page.locator('[data-card]').filter({ has: page.getByRole('heading', { name: "What matters today" }) }).first();
        const hasPicker = await section.getByText(/Pick up to 3 things/).count();
        expect(hasPicker > 0 || await section.getByRole('button', { name: /Add to today/ }).count() > 0, 'a way to pick appears');
        if (!hasPicker) await section.getByRole('button', { name: /Add to today/ }).click();
        await section.getByRole('button', { name: /Write the report/ }).click();
        await page.getByRole('button', { name: 'Mark "Write the report" done' }).waitFor();
        await page.getByRole('button', { name: /Start focus on "Write the report"/ }).waitFor();
        // Mark it done.
        await page.getByRole('button', { name: 'Mark "Write the report" done' }).click();
        await dismissCelebration(page);
        const row = await c.sql("SELECT status, is_today_focus FROM tasks WHERE title = 'Write the report'");
        expect(row[0]?.status === 'completed', `task completed in DB (got ${JSON.stringify(row)})`);
        await c.assertClean('today');
    });
}
