import { launchApp, makeTmp, rmTmp, expect, sleep } from '../lib.mjs';

export const id = 'first-run';
export const title = 'First run: Welcome, 7-stop tour, existing-user path';

const STEP_TITLES = ['Everything lives here', 'Today', "Today's Focus", 'Focus', 'Goals and habits', 'Momentum', 'Search and jump'];

export async function run({ runFlow }) {
    // A) True first run on an empty folder.
    await runFlow(async (c) => {
        const { page } = c;
        await page.locator('.ob-welcome').waitFor({ timeout: 15000 });
        expect(await page.locator('[aria-label="Start of your day"]').count() === 0, 'no Arrival under the Welcome');
        await page.locator('#ob-name').fill('Mira');
        await page.getByRole('radio', { name: 'Light' }).click();
        expect(await page.evaluate(() => document.documentElement.dataset.theme || localStorage.getItem('theme')) !== undefined, 'theme applies');
        await page.getByRole('button', { name: 'Take the 2-minute tour' }).click();
        const card = page.getByRole('dialog', { name: 'Quick tour' });
        await card.waitFor();
        for (let i = 0; i < 7; i++) {
            await card.getByText(`${i + 1} of 7`).waitFor({ timeout: 6000 });
            await card.getByRole('heading', { name: STEP_TITLES[i] }).waitFor({ timeout: 6000 });
            // the spotlight needs a real target on every stop
            await page.locator('.ob-spot').waitFor({ timeout: 6000 }).catch(() => { throw new Error(`step ${i + 1} (${STEP_TITLES[i]}) has no spotlight target`); });
            if (i === 0) expect(await page.locator('.sb.is-expanded').count() === 1, 'step 1 shows sidebar names');
            if (i === 1) {
                await sleep(500);
                expect(await page.locator('.sb.is-expanded').count() === 0, 'sidebar goes back to the rail after step 1');
            }
            await card.getByRole('button', { name: i === 6 ? 'Start my day' : 'Next' }).click();
        }
        await page.getByRole('dialog', { name: 'Quick tour' }).waitFor({ state: 'detached' });
        const prof = JSON.parse(await page.evaluate(() => localStorage.getItem('user-profile')));
        expect(prof?.name === 'Mira', `name saved to profile (got ${prof?.name})`);
        const ob = await c.meta('onboarding');
        expect(ob?.welcomed && ob?.tour === 'done', `onboarding.welcomed set and tour done (got ${JSON.stringify(ob)})`);
        await sleep(1500);
        expect(await page.locator('[aria-label="Start of your day"]').count() === 0, 'Arrival does not show on day one');
        await c.assertClean('first run');
    }, { prodOnboarding: true, label: 'first-run' });

    // B) Esc skips the tour and records it.
    await runFlow(async (c) => {
        const { page } = c;
        await page.locator('.ob-welcome').waitFor({ timeout: 15000 });
        await page.getByRole('button', { name: 'Take the 2-minute tour' }).click();
        await page.getByRole('dialog', { name: 'Quick tour' }).waitFor();
        await page.keyboard.press('ArrowRight');
        await page.getByText('2 of 7').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Quick tour' }).waitFor({ state: 'detached' });
        await sleep(300);
        expect((await c.meta('onboarding'))?.tour === 'skipped', 'Esc records tour: skipped');
    }, { prodOnboarding: true, label: 'first-run-skip' });

    // C) Existing user: no Welcome, one toast, only once across two launches.
    const tmp = makeTmp('existing');
    try {
        // prodOnboarding on this first launch too: against dist/ or an installed app the launcher would otherwise dismiss Welcome, which makes the user "welcomed", not "existing".
        let c = await launchApp({ tmp, prodOnboarding: true });
        await c.sql("INSERT INTO tasks (id, title, created_at) VALUES ('t-seed', 'Seeded task', datetime('now'))");
        await c.close();
        c = await launchApp({ tmp, prodOnboarding: true });
        await c.page.getByText('New: take a 2-minute tour').waitFor({ timeout: 15000 });
        expect(await c.page.locator('.ob-welcome').count() === 0, 'no Welcome for an existing user');
        expect(await c.page.getByText('New: take a 2-minute tour').count() === 1, 'exactly one toast');
        const ob = await c.meta('onboarding');
        expect(ob?.welcomed && ob?.existing, 'existing user marked welcomed');
        await c.assertClean('existing user');
        await c.close();
        c = await launchApp({ tmp, prodOnboarding: true });
        await sleep(3500);
        expect(await c.page.getByText('New: take a 2-minute tour').count() === 0, 'toast not shown on the second launch');
        expect(await c.page.locator('.ob-welcome').count() === 0, 'no Welcome on the second launch');
        await c.assertClean('existing user relaunch');
        await c.close();
    } finally { rmTmp(tmp); }
}
