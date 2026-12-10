import { expect, sleep } from '../lib.mjs';

export const id = 'wellness';
export const title = 'Wellness: open an article, bookmark it, eye rest';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/wellness');
        await page.locator('article.wl-card').first().waitFor();
        await page.locator('article.wl-card').first().click();
        await page.getByRole('heading', { level: 1 }).first().waitFor();
        const name = await page.getByRole('heading', { level: 1 }).first().textContent();
        await page.getByRole('button', { name: 'Read later', exact: true }).click();
        await sleep(600);
        const st = await c.sql('SELECT * FROM article_state');
        expect(st.length === 1 && st[0].bookmarked === 1, `article bookmarked (got ${JSON.stringify(st)})`);
        await page.getByRole('button', { name: /Library/ }).first().click();
        await page.getByRole('radio', { name: 'Read later' }).click();
        await page.getByText(name).first().waitFor({ timeout: 5000 });
        await page.getByRole('radio', { name: 'All' }).click();

        // Eye rest practice: starts, pauses, closes
        await page.getByRole('button', { name: /Eye rest/ }).first().click();
        const pause = page.getByRole('button', { name: 'Pause', exact: true });
        await pause.waitFor();
        await pause.click();
        await page.getByRole('button', { name: /Resume|Play/ }).first().waitFor();
        await page.getByRole('button', { name: 'Close', exact: true }).click();
        await pause.waitFor({ state: 'detached' });

        // WELL-5: evening routine keeps its progress across a trip to the Diary, and never duplicates tasks
        await c.go('/wellness?winddown=1');
        const dlg = page.getByRole('dialog');
        await dlg.getByLabel('Top 1 for tomorrow').waitFor();
        await dlg.getByLabel('Top 1 for tomorrow').fill('Smoke top one');
        await dlg.getByLabel('Top 2 for tomorrow').fill('Smoke top two');
        await dlg.getByRole('button', { name: 'Save for tomorrow' }).click();
        await dlg.getByTestId('evening-saved').waitFor();
        await dlg.getByRole('button', { name: /Open in Diary/ }).click();
        await page.getByTestId('diary-back-routine').waitFor();
        await page.getByTestId('diary-back-routine').click();
        await page.getByRole('dialog').getByTestId('evening-saved').waitFor({ timeout: 8000 });
        await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
        await page.getByRole('dialog').getByLabel('Top 2 for tomorrow').fill('Smoke top two edited');
        await page.getByRole('dialog').getByRole('button', { name: 'Update the list' }).click();
        await page.getByRole('dialog').getByTestId('evening-saved').waitFor();
        await sleep(400);
        const tk = await c.sql("SELECT title, category FROM tasks WHERE title LIKE 'Smoke top%'");
        expect(tk.length === 2 && tk.every(t => t.category === 'Inbox') && tk.some(t => t.title === 'Smoke top two edited'), `top 3 saved once and edited in place (got ${JSON.stringify(tk)})`);
        const ev = await c.sql("SELECT id FROM diary_entries WHERE entry_type = 'evening'");
        expect(ev.length === 1, `one evening entry (got ${ev.length})`);
        await c.assertClean('wellness');
    });
}
