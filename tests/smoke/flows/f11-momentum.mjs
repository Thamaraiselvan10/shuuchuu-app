import { dismissReveal, expect, sleep } from '../lib.mjs';

export const id = 'momentum';
export const title = 'Momentum: coins, quests, garden (plant, water), room (place)';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        // Earn a real coin: add a task on Today and finish it.
        await c.go('/');
        await page.getByLabel('New task', { exact: true }).fill('Write the report');
        await page.getByRole('button', { name: 'Add', exact: true }).click();
        const section = page.locator('[data-card]').filter({ has: page.getByRole('heading', { name: "What matters today" }) }).first();
        await section.getByRole('button', { name: /Write the report/ }).click();
        await page.getByRole('button', { name: 'Mark "Write the report" done' }).click();
        await sleep(2000);
        const coinsInDb = (await c.sql('SELECT COALESCE(SUM(coins),0) AS n FROM reward_ledger'))[0].n;
        expect(coinsInDb >= 1, `the finished task paid a coin (ledger has ${coinsInDb})`);

        // MOM-8: seed an unseen badge, open Momentum: the reveal plays and the badge ends up seen.
        await c.sql("INSERT OR IGNORE INTO reward_badges (badge_id, unlocked_at, seen) VALUES ('first-focus', ?, 0)", [new Date().toISOString()]);
        await page.evaluate(() => { window.location.hash = '/momentum'; });
        const reveal = page.locator('.mo-reveal');
        await reveal.waitFor({ state: 'visible', timeout: 8000 });
        const crateNames = [];
        for (let n = 0; n < 12 && await reveal.count(); n++) {
            const name = await page.locator('.mo-crate-stage .mo-badge-name').first().textContent({ timeout: 300 }).catch(() => null);
            if (name && !crateNames.includes(name)) crateNames.push(name);
            if (name) { await sleep(1700); } // let the crate open and the card come out
            await reveal.locator('.mo-reveal-foot .tk-btn').click().catch(() => {});
            await sleep(150);
        }
        await reveal.waitFor({ state: 'detached', timeout: 5000 });
        expect(crateNames.includes('Into the Zone'), `the seeded badge came out of a crate (saw: ${crateNames.join(', ') || 'none'})`);
        expect((await c.sql('SELECT COUNT(*) AS n FROM reward_badges WHERE seen = 0'))[0].n === 0, 'badges are marked seen after the reveal');
        await dismissReveal(page, { wait: 800 });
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
        // GAME-4: the view is remembered. Leave, come back: same saved key, same picture.
        await sleep(700);
        const camKey = () => page.evaluate(() => localStorage.getItem('game_camera_garden'));
        const savedView = await camKey();
        expect(!!savedView && JSON.parse(savedView).v === 1, 'the garden view is saved after moving the camera');
        await c.go('/momentum');
        await sleep(400);
        await c.go('/momentum/garden');
        await page.getByRole('heading', { name: 'Your cozy garden' }).waitFor();
        await sleep(1500);
        const skipG = page.getByRole('button', { name: 'Skip', exact: true });
        if (await skipG.count()) await skipG.click();
        expect(await camKey() === savedView, 'the saved garden view survives leaving and returning');
        const afterBack = await page.screenshot({ clip });
        await page.evaluate(() => localStorage.setItem('game_camera_garden', '{"v":1,"pos":[1e9,0,0],"target":[null,1,2]}'));
        await page.getByRole('button', { name: 'Reset view' }).click();
        await sleep(1300);
        expect(JSON.parse(await camKey()).pos.every(n => Math.abs(n) < 1000), 'Reset view goes home and saves home');
        expect(!(await page.screenshot({ clip })).equals(afterBack), 'coming back showed the saved view, not the home view');
        expect((await c.sql('SELECT COUNT(*) AS n FROM garden_plants'))[0].n === 1, 'camera drags did not plant or water anything');
        await page.getByRole('group', { name: 'Camera' }).waitFor();
        await page.getByRole('button', { name: /Water everything/ }).click().catch(() => {});
        await page.getByRole('tab', { name: 'Almanac' }).click();

        // GAME-6: pick a bloomed flower into the basket. It becomes an unplaced vase, the plant regrows, nothing is paid,
        // and a pressed flower from the old GAME-5 album migrates into the basket instead of being lost.
        await c.sql("UPDATE garden_plants SET bloomed_at = ?, growth_ms = 999999999", [new Date().toISOString()]);
        await page.evaluate(() => localStorage.setItem('garden_album', JSON.stringify([
            { id: 'press:legacy-plant', species: 'tulip', variant: 'rare', pressedAt: '2026-11-01T10:00:00.000Z', plantId: 'legacy-plant' },
        ])));
        await c.go('/momentum');
        await sleep(300);
        await c.go('/momentum/garden');
        await page.getByRole('heading', { name: 'Your cozy garden' }).waitFor();
        await sleep(800);
        const skipA = page.getByRole('button', { name: 'Skip', exact: true });
        if (await skipA.count()) await skipA.click();
        const coinsBefore = (await c.sql('SELECT COALESCE(SUM(coins), 0) AS n FROM reward_ledger'))[0]?.n;
        const seedsBefore = (await c.sql('SELECT COALESCE(SUM(count), 0) AS n FROM garden_seeds'))[0]?.n;
        expect(await page.getByRole('tab', { name: 'Album' }).count() === 0, 'the album tab is gone');
        await page.getByRole('tab', { name: /Basket/ }).click();
        await page.getByRole('button', { name: 'Pick', exact: true }).click();
        await page.getByText('Rare tulip bouquet').waitFor(); // the migrated album page
        await sleep(400);
        const vases = await c.sql("SELECT id, item_id, placed FROM room_items WHERE item_id LIKE 'vase:%' ORDER BY id");
        expect(vases.length === 2 && vases.every(r => Number(r.placed) === 0), 'a pick adds one unplaced vase and the old album page became another');
        expect(vases.some(r => r.id === 'press:legacy-plant' && r.item_id === 'vase:tulip:rare'), 'the pressed flower migrated to the basket with a stable id');
        expect(vases.filter(r => r.id.startsWith('pick:')).length === 1, 'picking creates exactly one new vase row');
        const pl = (await c.sql('SELECT gathered, bloomed_at, growth_ms FROM garden_plants'))[0];
        expect(pl.gathered === 1 && !pl.bloomed_at && pl.growth_ms < 999999999, 'picking sets gathered=1 and the plant is no longer in bloom');
        expect((await c.sql('SELECT COUNT(*) AS n FROM garden_plants'))[0].n === 1, 'the picked plant stays in the garden');
        expect((await c.sql('SELECT COALESCE(SUM(coins), 0) AS n FROM reward_ledger'))[0]?.n === coinsBefore, 'picking a flower pays no coins');
        expect((await c.sql('SELECT COALESCE(SUM(count), 0) AS n FROM garden_seeds'))[0]?.n === seedsBefore, 'picking a flower gives no seeds');
        expect(await page.getByRole('button', { name: 'Pick', exact: true }).count() === 0, 'a flower that is not in bloom cannot be picked again');
        await c.go('/momentum');
        await sleep(300);
        await c.go('/momentum/garden');
        await page.getByRole('heading', { name: 'Your cozy garden' }).waitFor();
        await page.getByRole('tab', { name: /Basket/ }).click();
        await page.getByText('Rare tulip bouquet').waitFor();
        expect((await c.sql("SELECT COUNT(*) AS n FROM room_items WHERE item_id LIKE 'vase:%'"))[0].n === 2, 'migrating again adds nothing');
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
        // The canvas renders on demand and the scene may still be loading: scan, and if nothing was hit wait for it to settle and scan once more.
        const scanForCactus = async () => {
            for (let fy = 0.3; fy <= 0.9 && !(await bar.count()); fy += 0.04) {
                for (let fx = 0.2; fx <= 0.8 && !(await bar.count()); fx += 0.04) {
                    await page.mouse.click(rb.x + rb.width * fx, rb.y + rb.height * fy);
                    await sleep(60);
                }
            }
        };
        await scanForCactus();
        if (!(await bar.count())) { await sleep(2500); await scanForCactus(); }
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
        // GAME-6: the basket opens the room with ?place=<rowId>; the vase can be placed there.
        const vaseId = (await c.sql("SELECT id FROM room_items WHERE item_id = 'vase:tulip:rare'"))[0].id;
        await c.go(`/momentum/room?place=${encodeURIComponent(vaseId)}`);
        await page.getByRole('heading', { name: 'Your cozy room' }).waitFor();
        const hereV = page.getByRole('button', { name: /Place here/ });
        await hereV.waitFor();
        await sleep(600);
        await hereV.click();
        await sleep(600);
        expect(Number((await c.sql('SELECT placed FROM room_items WHERE id = ?', [vaseId]))[0].placed) === 1, 'the vase from the basket was placed in the room');
        await page.getByRole('tab', { name: 'Shop' }).click();
        await c.assertClean('momentum');
    });
}
