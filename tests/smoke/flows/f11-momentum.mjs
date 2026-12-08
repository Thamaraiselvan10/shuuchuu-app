import { expect, sleep } from '../lib.mjs';

export const id = 'momentum';
export const title = 'Momentum: coins, quests, garden (plant, water), room (place)';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        // Earn a real coin: add a task on Today and finish it.
        await c.go('/');
        await page.getByLabel('New task', { exact: true }).fill('Write the report');
        await page.getByRole('button', { name: 'Add', exact: true }).click();
        const section = page.locator('[data-card]').filter({ has: page.getByRole('heading', { name: "Today's three" }) }).first();
        await section.getByRole('button', { name: /Write the report/ }).click();
        await page.getByRole('button', { name: 'Mark "Write the report" done' }).click();
        await sleep(2000);
        const coinsInDb = (await c.sql('SELECT COALESCE(SUM(coins),0) AS n FROM reward_ledger'))[0].n;
        expect(coinsInDb >= 1, `the finished task paid a coin (ledger has ${coinsInDb})`);

        await c.go('/momentum');
        await page.getByRole('heading', { name: "Today's quests" }).waitFor();
        await page.getByText(/coins to spend/).waitFor();
        const shown = await page.evaluate(() => {
            const t = document.querySelector('main').innerText;
            const m = t.match(/(\d+)\s*\n?\s*coins to spend/);
            return m ? Number(m[1]) : null;
        });
        expect(shown === coinsInDb, `coins on the page (${shown}) match the ledger (${coinsInDb})`);
        const side = await page.getByRole('link', { name: /Level \d/ }).getAttribute('aria-label').catch(() => null)
            || await page.getByRole('link', { name: /Level \d/ }).textContent();
        expect(new RegExp(String(coinsInDb) + '\\s*coins').test(side), `sidebar shows ${coinsInDb} coins (got "${side}")`);
        // The three daily quests are picked from a pool by date, so check the count and the titles, not fixed names.
        await page.locator('.mo-quests').first().locator('.mo-quest-title').first().waitFor();
        expect(await page.locator('.mo-quests').first().locator('.mo-quest-title').count() === 3, 'three daily quests are shown');
        await page.getByText(/Finished "Write the report"/).waitFor();
        await page.getByRole('heading', { name: /Your collection/ }).waitFor();

        // Garden: skip the coach marks, pick a seed, click soil in the 3D scene, water
        await page.getByRole('button', { name: 'Visit your garden' }).click();
        await page.getByRole('heading', { name: 'Your cozy garden' }).waitFor();
        const skip = page.getByRole('button', { name: 'Skip', exact: true });
        await skip.waitFor({ timeout: 8000 }).catch(() => {});
        if (await skip.count()) await skip.click();
        await page.getByRole('tab', { name: 'Seeds' }).click();
        await page.getByRole('button', { name: 'Plant', exact: true }).first().click();
        const box = await page.locator('canvas').first().boundingBox();
        let planted = 0;
        for (let fy = 0.3; fy <= 0.85 && !planted; fy += 0.05) {
            for (let fx = 0.2; fx <= 0.8 && !planted; fx += 0.05) {
                await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
                await sleep(120);
                planted = (await c.sql('SELECT COUNT(*) AS n FROM garden_plants'))[0].n;
            }
        }
        expect(planted === 1, 'a seed was planted on a soil tile');

        // GAME-3: the camera turns all the way round, pans, and a drag is not a tool click.
        const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
        const differs = async (before) => !(await page.screenshot({ clip })).equals(before);
        let base = await page.screenshot({ clip });
        const mx = box.x + box.width * 0.5, my = box.y + box.height * 0.45;
        await page.mouse.move(mx, my); await page.mouse.down(); await page.mouse.move(mx + 220, my, { steps: 12 }); await page.mouse.up();
        await sleep(300);
        expect(await differs(base), 'left-dragging the garden turns the view');
        base = await page.screenshot({ clip });
        await page.mouse.move(mx, my); await page.mouse.down({ button: 'right' }); await page.mouse.move(mx - 120, my + 60, { steps: 12 }); await page.mouse.up({ button: 'right' });
        await sleep(300);
        expect(await differs(base), 'right-dragging the garden moves the view');
        base = await page.screenshot({ clip });
        await page.getByRole('button', { name: 'Turn right' }).click();
        await sleep(700);
        expect(await differs(base), 'the Turn right button rotates the view');
        await page.getByRole('button', { name: 'Reset view' }).click();
        await sleep(700);
        expect((await c.sql('SELECT COUNT(*) AS n FROM garden_plants'))[0].n === 1, 'camera drags did not plant or water anything');
        await page.getByRole('group', { name: 'Camera' }).waitFor();
        await page.getByRole('button', { name: /Water everything/ }).click().catch(() => {});
        await page.getByRole('tab', { name: 'Almanac' }).click();
        await page.getByRole('tab', { name: 'Shop' }).click();
        await sleep(500);

        // Room: place the starter cactus
        await c.go('/momentum/room');
        await page.getByRole('heading', { name: 'Your cozy room' }).waitFor();
        await sleep(2500);
        const skipR = page.getByRole('button', { name: 'Skip', exact: true });
        if (await skipR.count()) await skipR.click();
        // The starter cactus is already in the room: pick it up (click it in the 3D scene), put it away, place it again.
        const rb = await page.locator('canvas').first().boundingBox();
        const bar = page.getByRole('toolbar', { name: 'Little cactus' });
        for (let fy = 0.3; fy <= 0.9 && !(await bar.count()); fy += 0.04) {
            for (let fx = 0.2; fx <= 0.8 && !(await bar.count()); fx += 0.04) {
                await page.mouse.click(rb.x + rb.width * fx, rb.y + rb.height * fy);
                await sleep(60);
            }
        }
        expect(await bar.count() === 1, 'clicking the cactus in the room selects it');
        await bar.getByRole('button', { name: 'Put away' }).click();
        await page.getByRole('tab', { name: 'Your things' }).click();
        await page.getByRole('button', { name: 'Place', exact: true }).first().click();
        const here = page.getByRole('button', { name: /Place here/ });
        await here.waitFor();
        for (let fy = 0.4; fy <= 0.85 && await here.isDisabled(); fy += 0.07) {
            for (let fx = 0.25; fx <= 0.75 && await here.isDisabled(); fx += 0.07) {
                await page.mouse.move(rb.x + rb.width * fx, rb.y + rb.height * fy); await sleep(60);
            }
        }
        await here.click();
        await sleep(600);
        expect((await c.sql('SELECT COUNT(*) AS n FROM room_items'))[0].n >= 1, 'an item was placed in the room');
        await page.getByRole('tab', { name: 'Shop' }).click();
        await c.assertClean('momentum');
    });
}
