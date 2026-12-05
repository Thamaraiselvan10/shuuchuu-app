import { expect, sleep } from '../lib.mjs';

export const id = 'extensions';
export const title = "Extensions: toggle \"I'd use this\", add a suggestion";

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/extensions');
        await page.getByRole('heading', { name: 'Make Shuuchuu yours.' }).waitFor();
        const sw = page.getByRole('switch', { name: "I'd use this" }).first();
        expect(await sw.getAttribute('aria-checked') !== 'true', 'starts off');
        await sw.click();
        await sleep(500);
        expect(await sw.getAttribute('aria-checked') === 'true', 'toggle turns on');
        let interest = await c.meta('ext_interest');
        expect(interest && Object.values(interest).some(Boolean), `interest saved in app_meta (got ${JSON.stringify(interest)})`);

        // From the detail sheet
        await page.getByRole('button', { name: 'See what it adds' }).nth(1).click();
        const sheet = page.getByRole('dialog');
        await sheet.waitFor();
        await sheet.getByRole('switch', { name: "I'd use this" }).click();
        await sleep(400);
        await sheet.getByRole('button', { name: 'Close' }).click();
        interest = await c.meta('ext_interest');
        expect(Object.values(interest).filter(Boolean).length === 2, 'sheet toggle also saved');

        // Suggestion
        await page.getByLabel('What tool would you add?').fill('A plant watering tracker');
        await page.getByRole('button', { name: 'Save my idea' }).click();
        await page.getByText('A plant watering tracker').first().waitFor();
        const sug = await c.meta('ext_suggestions');
        expect(sug?.length === 1 && /watering/.test(sug[0].text), 'suggestion saved');

        // Survives a reload
        await page.reload();
        await page.getByRole('heading', { name: 'Make Shuuchuu yours.' }).waitFor();
        await c.go('/extensions');
        expect(await page.getByRole('switch', { name: "I'd use this" }).first().getAttribute('aria-checked') === 'true', 'toggle persists after reload');
        await page.getByText('A plant watering tracker').first().waitFor();
        await c.assertClean('extensions');
    });
}
