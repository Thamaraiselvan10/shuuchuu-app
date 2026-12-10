import { expect, sleep } from '../lib.mjs';

export const id = 'calendar';
export const title = 'Calendar: add event, 4 views, delete a repeating event (all 3 choices)';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/calendar');
        await page.getByRole('button', { name: 'New', exact: true }).click();
        const d = page.getByRole('dialog');
        await d.getByLabel('Title').fill('Standup');
        // The picker (not the native inputs): a start at or past the end pushes the end forward (capped at 23:59). 11:30 pm is past the default end at any hour, so the check does not depend on the clock.
        await d.getByRole('button', { name: 'Start time' }).click();
        const pop = page.getByRole('dialog', { name: 'Start time' });
        await pop.getByLabel('Type a time').fill('11:30 pm');
        await pop.getByRole('button', { name: 'Done' }).click();
        await pop.waitFor({ state: 'detached' });
        const endTxt = await d.getByRole('button', { name: 'End time' }).innerText();
        expect(/(11:(59|[3-5]\d))|(23:(59|[3-5]\d))/.test(endTxt), `end time moved to keep the length (got ${endTxt})`);
        await d.locator('select').selectOption({ label: 'Every day' });
        await d.getByRole('button', { name: 'Add', exact: true }).click();
        await d.waitFor({ state: 'detached' });
        expect((await c.sql('SELECT COUNT(*) AS n FROM events'))[0].n === 1, 'event stored');

        // The four views
        for (const view of ['Day', 'Month', 'Agenda', 'Week']) {
            await page.getByRole('radio', { name: view, exact: true }).click();
            await sleep(500);
            expect(await page.getByRole('radio', { name: view, exact: true }).getAttribute('aria-checked') === 'true', `${view} view selected`);
            await page.getByText('Standup').first().waitFor({ timeout: 5000 });
        }

        // Delete one occurrence in the week view
        const chips = page.locator('main').getByRole('button', { name: /Standup/ });
        const pickOccurrence = async (n) => {
            if (await chips.count() <= n) { await page.getByRole('button', { name: 'Next', exact: true }).click(); await sleep(500); }
            await chips.nth(n).click();
            await page.getByRole('button', { name: 'Delete…' }).click();
        };
        const dlg = page.getByRole('dialog').filter({ hasText: 'This event repeats' });
        await pickOccurrence(1);
        await dlg.getByRole('button', { name: 'This event' }).waitFor();
        await dlg.getByRole('button', { name: 'This and following' }).waitFor();
        await dlg.getByRole('button', { name: 'All events' }).waitFor();
        await dlg.getByRole('button', { name: 'This event' }).click();
        await sleep(600);
        let ev = (await c.sql('SELECT exdates, repeat_until FROM events'))[0];
        expect(ev.exdates, 'one occurrence skipped (exdates set)');
        await page.getByRole('button', { name: 'Undo' }).last().click();
        await sleep(600);
        ev = (await c.sql('SELECT exdates FROM events'))[0];
        expect(!ev.exdates, 'Undo restored the occurrence');

        // This and following
        await pickOccurrence(1);
        await dlg.getByRole('button', { name: 'This and following' }).click();
        await sleep(600);
        ev = (await c.sql('SELECT repeat_until FROM events'))[0];
        expect(ev.repeat_until, 'series now ends (repeat_until set)');

        // All events, then Undo
        await page.getByRole('radio', { name: 'Week', exact: true }).click();
        await chips.first().click();
        await page.getByRole('button', { name: 'Delete…' }).click();
        await dlg.getByRole('button', { name: 'This and following' }).waitFor({ state: 'detached', timeout: 1500 }).catch(() => {});
        await dlg.getByRole('button', { name: 'All events' }).click();
        await sleep(600);
        expect((await c.sql('SELECT COUNT(*) AS n FROM events'))[0].n === 0, 'series deleted');
        await page.getByRole('button', { name: 'Undo' }).last().click();
        await sleep(700);
        expect((await c.sql('SELECT COUNT(*) AS n FROM events'))[0].n === 1, 'Undo restored the series');
        await c.assertClean('calendar');
    });
}
