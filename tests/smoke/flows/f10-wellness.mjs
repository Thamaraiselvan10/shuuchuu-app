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
        await c.assertClean('wellness');
    });
}
