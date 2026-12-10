import { expect, sleep, waitForPdf } from '../lib.mjs';

export const id = 'notes';
export const title = 'Notes: create, type, label, capture box, trash, restore, delete forever';

const MILK = "SELECT trashed_at FROM notes WHERE (COALESCE(title,'') || COALESCE(content,'')) LIKE '%Remember the milk%'";

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page, app } = c;
        await c.go('/notes');
        await page.getByRole('button', { name: 'New label' }).click();
        await page.getByPlaceholder('Label name').fill('Ideas');
        await page.keyboard.press('Enter');
        await page.getByRole('button', { name: 'Ideas', exact: true }).waitFor();

        await page.getByRole('button', { name: 'New', exact: true }).click();
        await page.getByRole('button', { name: /Blank note/ }).click();
        await page.getByPlaceholder('Title').fill('Meeting notes');
        await page.locator('.ProseMirror').click();
        await page.keyboard.type('Hello **world** from the test');
        await sleep(1200);
        await page.getByRole('button', { name: 'Labels', exact: true }).click();
        await page.getByRole('checkbox', { name: 'Ideas' }).click();
        await sleep(700);
        let n = await c.sql('SELECT n.title, n.content, (SELECT COUNT(*) FROM note_labels nl WHERE nl.note_id = n.id) AS labels FROM notes n');
        expect(n.length === 1 && n[0].title === 'Meeting notes', `note saved with its title (got ${JSON.stringify(n.map(x => x.title))})`);
        expect(/Hello/.test(n[0].content) && /<strong>world<\/strong>/.test(n[0].content), 'typed text saved, bold applied');
        expect(n[0].labels === 1, 'label attached');

        // NOTE-12: Export as PDF (test mode writes to <data folder>/pdf-exports, no save dialog)
        await page.getByRole('button', { name: 'Export as PDF' }).click();
        const pdf = await waitForPdf(c.tmp, 'Meeting notes.pdf');
        expect(pdf.size > 2000, `note PDF has content (${pdf.size} bytes)`);

        // NOTE-14: a very long title truncates and never makes the list scroll sideways
        const LONG = 'recovery code : M767-LDWZ-AB12-CD34-EF56-GH78-JK90-LM12-NP34-QR56';
        await page.getByPlaceholder('Title').fill(LONG);
        await page.locator('.ProseMirror').click();
        await page.keyboard.press('Control+End');
        await page.keyboard.type(' AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA https://example.com/some/very/long/path/that/keeps/going/and/going?x=1234567890123456789012345678901234567890');
        await sleep(1200);
        const fit = await page.evaluate(() => {
            const b = document.querySelector('.nt-list-body');
            const t = [...document.querySelectorAll('.nt-row-title')].find((e) => e.textContent.startsWith('recovery code'));
            return { over: b.scrollWidth - b.clientWidth, cut: t ? t.scrollWidth > t.clientWidth : null };
        });
        expect(fit.over <= 1, `notes list does not scroll sideways (overflow ${fit.over}px)`);
        expect(fit.cut === true, 'long note title is truncated with an ellipsis');

        // Quick capture window (opened through the test hook instead of the global hotkey)
        await page.evaluate(() => window.electronAPI.invoke('test-show-capture'));
        let cap;
        for (let i = 0; i < 40 && !cap; i++) { cap = app.windows().find((w) => w.url().includes('view=capture')); if (!cap) await sleep(250); }
        expect(cap, 'capture window opened');
        await cap.waitForLoadState('domcontentloaded');
        await cap.getByLabel('Quick capture').fill('Remember the milk');
        await cap.keyboard.press('Enter');
        await sleep(1500);
        n = await c.sql("SELECT title, content, inbox FROM notes WHERE (COALESCE(title,'') || COALESCE(content,'')) LIKE '%Remember the milk%'");
        expect(n.length === 1 && n[0].inbox === 1, 'captured note landed in the Inbox');

        // Trash, restore, delete forever
        await page.getByRole('button', { name: /^Inbox/ }).click();
        await page.getByRole('button', { name: /Remember the milk/ }).first().click();
        await page.getByRole('button', { name: 'Move to Trash' }).click();
        await sleep(500);
        expect((await c.sql(MILK))[0].trashed_at !== null, 'note trashed');
        await page.getByRole('button', { name: /^Trash/ }).click();
        await page.getByRole('button', { name: /Remember the milk/ }).first().click();
        await page.getByRole('button', { name: 'Restore' }).click();
        await sleep(500);
        expect((await c.sql(MILK))[0].trashed_at === null, 'note restored');
        await page.getByRole('button', { name: /^Inbox/ }).click();
        await page.getByRole('button', { name: /Remember the milk/ }).first().click();
        await page.getByRole('button', { name: 'Move to Trash' }).click();
        await page.getByRole('button', { name: /^Trash/ }).click();
        await page.getByRole('button', { name: /Remember the milk/ }).first().click();
        await page.getByRole('button', { name: 'Delete forever' }).click();
        const dlg = page.getByRole('dialog').filter({ hasText: 'forever' });
        await dlg.getByRole('button', { name: 'Keep in Trash' }).click();
        await dlg.waitFor({ state: 'detached' });
        await page.getByRole('button', { name: 'Delete forever' }).click();
        await dlg.getByRole('button', { name: 'Delete forever' }).click();
        await sleep(600);
        expect((await c.sql("SELECT COUNT(*) AS n FROM notes WHERE (COALESCE(title,'') || COALESCE(content,'')) LIKE '%Remember the milk%'"))[0].n === 0, 'note deleted forever');
        await c.assertClean('notes');
    });
}
