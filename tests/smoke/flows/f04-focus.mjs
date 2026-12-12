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

        // FOCUS-9: Soft rain is the default and starts with the session; the card shows live state
        const musicCard = page.locator('.fx-music');
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 6000 });
        expect(await page.getByLabel('Track').inputValue() === 'builtin:shuffle-lofi', 'Shuffle lo-fi beats is the default focus track');
        expect(await musicCard.getByText('Playing').count() === 1, 'the music card says Playing');

        // FOCUS-10: the picker is grouped; a lo-fi track plays, pauses and resumes while the session runs
        expect(await page.locator('select[aria-label="Track"] optgroup[label="Lo-fi beats"] option').count() === 9, 'the picker has Shuffle plus 8 Lo-fi beats');
        expect(await page.locator('select[aria-label="Track"] optgroup[label="Ambient"] option').count() === 4, 'the picker has 4 Ambient sounds');
        await page.getByLabel('Track').selectOption('builtin:lofi-dew');
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 6000 });
        expect(await page.getByLabel('Track').inputValue() === 'builtin:lofi-dew', 'Morning dew is picked');
        await page.getByRole('button', { name: 'Pause' }).click();
        await page.locator('.fx-music[data-music-state="paused"]').waitFor({ timeout: 4000 });
        await page.getByRole('button', { name: 'Resume' }).click();
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 4000 });
        await page.getByLabel('Track').selectOption('builtin:rain');
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 6000 });

        // Parking lot while running
        await page.getByLabel('Park a thought').fill('Email Sam about lunch');
        await page.getByRole('button', { name: 'Park it' }).click();
        await page.getByText('Email Sam about lunch').waitFor();

        // Pause and resume
        await page.getByRole('button', { name: 'Pause' }).click();
        await page.getByRole('button', { name: 'Resume' }).waitFor();
        await page.locator('.fx-music[data-music-state="paused"]').waitFor({ timeout: 4000 });
        await page.getByRole('button', { name: 'Resume' }).click();
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 4000 });
        // Ctrl+M switches the music off and on again
        await page.keyboard.press('Control+m');
        await page.locator('.fx-music[data-music-state="stopped"]').waitFor({ timeout: 4000 });
        await page.keyboard.press('Control+m');
        await page.locator('.fx-music[data-music-state="playing"]').waitFor({ timeout: 4000 });

        // Let it run out
        await skipMinutes(page, 16);
        await page.getByRole('heading', { name: '15 minutes of focus' }).waitFor({ timeout: 8000 });
        await page.locator('.fx-music[data-music-state="stopped"]').waitFor({ timeout: 3000 });
        await sleep(600);
        const rows = await c.sql('SELECT duration_minutes AS minutes, interrupted, task_id FROM pomodoro_sessions');
        expect(rows.length === 1 && rows[0].minutes === 15 && !rows[0].interrupted, `one 15-min session recorded (got ${JSON.stringify(rows)})`);
        expect(rows[0].task_id === 't1', 'session linked to the task');

        // The end card: finish the task check-in if it asks, then take the break
        const done = page.getByRole('button', { name: /Yes, it.s done/ });
        if (await done.count()) { await done.click(); await dismissCelebration(page); }
        await page.getByRole('button', { name: /Take a .*break|Rest your eyes/ }).first().click();
        await page.getByRole('button', { name: 'End' }).waitFor();
        await page.getByRole('tab', { name: /Breaks/, selected: true }).waitFor().catch(() => {});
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

        // FOCUS-8: a session that ends on another page, under an open modal, shows the card on top, and Esc
        // answers the card, not the modal underneath.
        await page.getByRole('button', { name: '15m', exact: true }).click();
        await page.getByRole('button', { name: 'Start focus' }).click();
        await page.getByRole('button', { name: "I'm ready to focus" }).click();
        await page.getByRole('button', { name: 'End' }).waitFor();
        await c.go('/tasks');
        await page.getByRole('button', { name: /New task/ }).first().click();
        await page.locator('.modal-overlay').first().waitFor();
        await skipMinutes(page, 16);
        await page.locator('.fx-end-back').waitFor({ timeout: 8000 });
        const topmost = await page.evaluate(() => {
            const r = document.querySelector('.fx-end-card').getBoundingClientRect();
            const el = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
            return Boolean(el && el.closest('.fx-end-back'));
        });
        expect(topmost, 'session-end card is topmost over an open modal');
        await page.keyboard.press('Escape');
        await page.locator('.fx-end-back').waitFor({ state: 'detached', timeout: 4000 });
        expect(await page.locator('.modal-overlay').count() > 0, 'Esc on the card did not close the modal underneath');
        await page.keyboard.press('Escape');
        await c.assertClean('focus');
    });
}
