import { dismissCelebration, expect, sleep } from '../lib.mjs';

export const id = 'goals';
export const title = 'Goals: create with milestone, step to Tasks, delete (confirm + alternative)';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/goals');
        await page.getByRole('button', { name: 'New goal' }).first().click();
        await page.getByLabel('Goal title').fill('Run a 10k');
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByRole('button', { name: '3 months' }).click();
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByPlaceholder(/First milestone/).fill('Run 5k without stopping');
        await page.getByRole('button', { name: 'Add milestone' }).click();
        await page.getByRole('button', { name: 'Create goal' }).click();
        await page.getByRole('heading', { name: 'Run a 10k' }).waitFor();
        // GOAL-5: every goal has a cover. Pick another preset, reject a bad upload, keep a good one, remove it.
        await page.locator('.gl-hero .gl-cover-art svg.gl-cv').waitFor();
        expect((await c.sql('SELECT cover FROM goals'))[0].cover === null, 'a new goal stores no cover (the default is picked from its id)');
        await page.getByRole('button', { name: 'Change cover' }).click();
        const cp = page.getByRole('dialog', { name: 'Goal cover' });
        await cp.waitFor();
        expect(await cp.locator('.gl-cp-item').count() === 12, 'the picker offers 12 built-in covers');
        await cp.getByRole('button', { name: 'Sunrise cover' }).click();
        await cp.waitFor({ state: 'detached' });
        await page.locator('.gl-hero .gl-cover-art svg.gl-cv-sunrise').waitFor();
        expect((await c.sql('SELECT cover FROM goals'))[0].cover === 'preset:sunrise', 'the chosen preset is saved');
        const pngOf = (noisy, w, h) => page.evaluate(async ({ noisy, w, h }) => {
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            const g = cv.getContext('2d');
            if (noisy) { const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
            else { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#2b5876'); gr.addColorStop(1, '#f6d365'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
            return cv.toDataURL('image/png').split(',')[1];
        }, { noisy, w, h });
        await page.getByRole('button', { name: 'Change cover' }).click();
        await cp.waitFor();
        await cp.getByTestId('cover-file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
        await page.getByText(/Pick a picture file/).waitFor({ timeout: 5000 });
        expect(await cp.isVisible(), 'a rejected upload leaves the picker open');
        // The worst case for compression (pure noise, large): it is shrunk until it fits, or refused. Never stored big.
        await cp.getByTestId('cover-file').setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: Buffer.from(await pngOf(true, 2400, 1400), 'base64') });
        const use = cp.getByRole('button', { name: 'Use this image' });
        await Promise.race([use.waitFor({ timeout: 45000 }), page.getByText(/too detailed/).waitFor({ timeout: 45000 })]);
        if (await use.count()) {
            await use.click();
            await cp.waitFor({ state: 'detached' });
            await page.locator('.gl-hero .gl-cover-art img').waitFor();
            const up = (await c.sql('SELECT cover, cover_pos FROM goals'))[0];
            expect(/^data:image\/(webp|jpeg);base64,/.test(up.cover) && up.cover.length <= 280000 && up.cover_pos === 50, `an uploaded cover is stored within the size limit (${up.cover.length} chars, pos ${up.cover_pos})`);
        } else {
            expect((await c.sql('SELECT cover FROM goals'))[0].cover === 'preset:sunrise', 'a picture that stays too big is refused and nothing changes');
            await page.keyboard.press('Escape');
            await cp.waitFor({ state: 'detached' });
        }
        await page.getByRole('button', { name: 'Change cover' }).click();
        await cp.waitFor();
        await cp.getByRole('button', { name: 'Remove cover' }).click();
        await cp.waitFor({ state: 'detached' });
        await page.locator('.gl-hero .gl-cover-art svg.gl-cv').waitFor();
        const rm = (await c.sql('SELECT cover, cover_pos FROM goals'))[0];
        expect(rm.cover === null && rm.cover_pos === null, 'Remove cover goes back to the default');
        await page.getByLabel('New step').fill('Buy shoes');
        await page.keyboard.press('Enter');
        await page.getByRole('button', { name: 'Mark "Buy shoes" done' }).waitFor();

        // Send the step to Tasks
        await page.getByRole('button', { name: 'Tasks', exact: true }).click();
        await page.getByText(/In Tasks/).waitFor({ timeout: 6000 });
        const t = await c.sql("SELECT title FROM tasks WHERE title = 'Buy shoes'");
        expect(t.length === 1, 'step became a task');
        await page.getByRole('button', { name: 'Tasks', exact: true }).waitFor({ state: 'detached' }).catch(() => {});

        // Goal achieved: one small moment card (UI-3), Enter on the focused button closes it. Then reopen.
        await page.getByRole('button', { name: 'Goal actions' }).click();
        await page.getByRole('menuitem', { name: 'Mark achieved' }).click();
        const card = page.getByRole('dialog', { name: 'Goal achieved' });
        await card.waitFor({ timeout: 6000 });
        expect(await card.getByText('You finished "Run a 10k".').count() === 1, 'moment card names the goal');
        expect(await page.getByRole('button', { name: 'Keep going' }).evaluate(el => el === document.activeElement), 'focus starts on Keep going');
        expect(await dismissCelebration(page, { esc: true }), 'Esc closes the moment card');
        await page.getByRole('button', { name: 'Goal actions' }).click();
        await page.getByRole('menuitem', { name: 'Reopen' }).click();
        await sleep(500);

        // Delete: the dialog offers a gentler way. Keep it first, then Move to someday, then delete.
        const openMenu = async () => { await page.getByRole('button', { name: 'Goal actions' }).click(); };
        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        const dlg = page.getByRole('dialog').filter({ hasText: /Delete .*Run a 10k/ });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Keep it' }).click();
        await dlg.waitFor({ state: 'detached' });
        expect((await c.sql('SELECT COUNT(*) AS n FROM goals'))[0].n === 1, 'Keep it keeps the goal');

        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Move to someday' }).click();
        await sleep(700);
        const g = await c.sql('SELECT status FROM goals');
        expect(g.length === 1 && g[0].status === 'someday', `alternative moved it to someday (got ${JSON.stringify(g)})`);

        await openMenu();
        await page.getByRole('menuitem', { name: 'Delete goal' }).click();
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Delete goal' }).click();
        await page.waitForFunction(() => location.hash === '#/goals', null, { timeout: 6000 });
        await sleep(500);
        expect((await c.sql('SELECT COUNT(*) AS n FROM goals'))[0].n === 0, 'goal deleted');
        await c.assertClean('goals');
    });
}
