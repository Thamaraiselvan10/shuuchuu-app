import fs from 'node:fs';
import path from 'node:path';
import { expect, sleep, waitForPdf } from '../lib.mjs';

export const id = 'diary';
export const title = 'Diary: write, PIN lock, unlock, export';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/diary');
        await page.getByRole('button', { name: /Free write/ }).click();
        await page.getByLabel('Title').fill('A calm day');
        await page.getByRole('radio', { name: /Good/ }).click();
        await page.locator('.ProseMirror').click();
        await page.keyboard.type('Today I tested the diary and it felt fine.');
        await sleep(1500); // autosave
        let rows = await c.sql('SELECT title, content, mood FROM diary_entries');
        expect(rows.length === 1 && rows[0].title === 'A calm day' && /tested the diary/.test(rows[0].content), `entry saved in plain form (got ${JSON.stringify(rows)})`);

        // PIN lock
        await page.getByRole('button', { name: 'Protect' }).first().click();
        await page.getByRole('button', { name: 'Choose a PIN' }).click();
        await page.getByLabel('PIN', { exact: true }).fill('4321');
        await page.getByLabel('Repeat PIN').fill('4321');
        await page.getByRole('button', { name: 'Lock my diary' }).click();
        await page.getByText(/recovery code/i).first().waitFor({ timeout: 15000 });
        await page.getByRole('checkbox', { name: /saved my recovery code/ }).check();
        await page.getByRole('button', { name: 'Done', exact: true }).click();
        await sleep(800);
        rows = await c.sql('SELECT content FROM diary_entries');
        expect(!/tested the diary/.test(rows[0].content), 'entry text is encrypted at rest once protected');

        // Lock now, wrong PIN, right PIN
        await page.getByRole('button', { name: /^Lock/ }).first().click();
        const press = async (digits) => { for (const d of digits) await page.getByRole('button', { name: d, exact: true }).click(); };
        await page.getByRole('button', { name: 'Open', exact: true }).waitFor();
        await press('1111');
        await page.getByRole('button', { name: 'Open', exact: true }).click();
        await sleep(1200);
        expect(await page.getByRole('button', { name: 'Open', exact: true }).count() === 1, 'wrong PIN keeps the diary locked');
        for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Delete', exact: true }).click();
        await press('4321');
        await page.getByRole('button', { name: 'Open', exact: true }).click();
        await page.getByRole('button', { name: /Export/ }).waitFor({ timeout: 15000 });
        await page.getByText('A calm day').first().waitFor();

        // Export (the native save dialog is answered by the test)
        const out = path.join(c.tmp, 'diary-export.md');
        await c.stubDialog('save', out);
        await page.getByRole('button', { name: /Export/ }).click();
        await page.getByRole('radio', { name: /Markdown/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: /Export|Save/ }).last().click();
        await page.getByText(/Saved 1 entr/).waitFor({ timeout: 8000 });
        const md = fs.readFileSync(out, 'utf8');
        expect(/A calm day/.test(md) && /tested the diary/.test(md), 'exported file holds the decrypted entry');

        // DIARY-7: the journal PDF (only while unlocked; test mode writes to <data folder>/pdf-exports, no dialog)
        await page.getByRole('button', { name: /Export/ }).click();
        await page.getByRole('radio', { name: /Journal/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Save PDF' }).click();
        const pdf = await waitForPdf(c.tmp, /^My diary .*\.pdf$/);
        expect(pdf.size > 5000, `diary PDF has content (${pdf.size} bytes)`);

        // DIARY-8: an entry this PC cannot open (another PIN) gets no editor and is never erased by clicking away
        const FOREIGN = 'AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
        await c.sql("INSERT INTO diary_entries (id, encrypted, cipher, entry_type, entry_date, word_count, created_at, updated_at) VALUES ('foreign-1', 1, ?, 'free', '2026-01-02', 42, '2026-01-02T08:00:00.000Z', '2026-01-02T08:00:00.000Z')", [FOREIGN]);
        await c.go('/wellness');
        await c.go('/diary');
        await page.getByRole('button', { name: /Export/ }).waitFor({ timeout: 15000 });
        await page.getByText('Locked with another PIN').first().click();
        await page.getByTestId('diary-cant-open').waitFor({ timeout: 8000 });
        expect(await page.locator('.dy-entry .ProseMirror').count() === 0, 'a locked entry opens without an editor');
        await page.getByText('A calm day').first().click();
        await sleep(600);
        rows = await c.sql("SELECT cipher, updated_at FROM diary_entries WHERE id = 'foreign-1'");
        expect(rows.length === 1 && rows[0].cipher === FOREIGN && rows[0].updated_at === '2026-01-02T08:00:00.000Z', 'clicking away leaves the locked entry untouched');
        await c.assertClean('diary');
    });
}
