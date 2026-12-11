import { expect, sleep } from '../lib.mjs';

// SOC-8: habit buddies, against the fake auth backend and the fake Grove world (no network, no real account).
// Invite only mutual friends, partners' dots and "together days" (never down), my check-ins publish, partner check-ins never become
// habit_logs or coins, offline shows the cache, a partner leaving is quiet, Leave keeps my habit, accepting an invite opens the prefilled builder.
export const id = 'habit-buddies';
export const title = 'Habit buddies: invite mutual friends, partner dots, together days, publish, offline, leave, accept an invite (prefilled builder or link)';

const social = (page, fn, arg) => page.evaluate(([f, a]) => window.electronAPI.social[f](a), [fn, arg]);
const fake = (page, cmd) => page.evaluate((c) => window.electronAPI.invoke('test-fake-social', c), cmd);
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dayOf(new Date());
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayOf(d); };

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const until = async (fn, what, ms = 15000) => {
            const t = Date.now();
            while (Date.now() - t < ms) { if (await fn()) return; await sleep(150); }
            throw new Error(`Expected: ${what}`);
        };
        const refresh = async () => { await social(page, 'refresh'); await sleep(500); };
        const shared = async () => fake(page, { shared: true });
        const ledger = async () => (await c.sql('SELECT COUNT(*) AS n, COALESCE(SUM(coins), 0) AS s FROM reward_ledger'))[0];
        const logs = async () => (await c.sql('SELECT COUNT(*) AS n FROM habit_logs'))[0].n;
        const panel = () => page.getByTestId('partner-panel');
        const bell = () => page.locator('button.hd-bell');
        const ME = 'fake-user-existing';

        await c.go('/');
        expect((await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }))).ok, 'fake sign-in');
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');

        // Aiko and Ben are mutual friends; Chen only says yes to me (he does not grow with me)
        expect((await social(page, 'growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko');
        await fake(page, { actAs: 'aiko', do: 'follow' });
        expect((await social(page, 'respond', { userId: 'fake-aiko', accept: true })).ok, 'let Aiko in');
        await social(page, 'growWith', { userId: 'fake-ben' });
        await fake(page, { actAs: 'ben', do: 'accept' });
        await fake(page, { actAs: 'ben', do: 'follow' });
        await social(page, 'respond', { userId: 'fake-ben', accept: true });
        await social(page, 'growWith', { userId: 'fake-chen' });
        await fake(page, { actAs: 'chen', do: 'accept' });

        // A habit of mine
        await c.sql("INSERT INTO habits (id, title, tiny_version, status, schedule_type, time_of_day, color, emoji, created_at, updated_at) VALUES ('hb1', 'Read', 'Read one page', 'active', 'daily', 'anytime', 'teal', '📚', datetime('now'), datetime('now'))");
        await c.go('/habits');
        await page.reload(); // the habit was written behind the app's back: load it
        await page.waitForSelector('[data-tour="sidebar"]');
        await sleep(800);
        await page.keyboard.press('Escape'); // the first-visit intro
        await c.go('/habits/hb1');
        await panel().waitFor();
        await panel().getByRole('button', { name: 'Invite a friend' }).click();

        // Invite: only mutual friends are listed (Aiko and Ben, not Chen)
        const sheet = page.getByRole('dialog', { name: 'Invite a friend' });
        await sheet.getByLabel('Invite Aiko').waitFor();
        expect(await sheet.getByLabel('Invite Ben').count() === 1, 'Ben (mutual) is listed');
        expect(await sheet.getByLabel('Invite Chen').count() === 0, 'Chen (not mutual) is not listed');
        expect(/3 places left/.test(await sheet.innerText()), 'the cap of 4 shows 3 places left');
        await sheet.getByLabel('Invite Aiko').check();
        await sheet.getByLabel('Invite Ben').check();
        await sheet.getByRole('button', { name: 'Invite 2 friends' }).click();
        await page.getByText(/Invited Aiko, Ben\./).first().waitFor();
        await sheet.waitFor({ state: 'detached' });
        let w = await shared();
        expect(w.items.length === 1 && w.items[0].kind === 'habit' && w.items[0].title === 'Read', 'one habit item exists in the cloud');
        expect(JSON.stringify(Object.keys(w.items[0].data).sort()) === JSON.stringify(['color', 'emoji', 'scheduleType', 'tiny']), `only the look is shared (got ${Object.keys(w.items[0].data)})`);
        const itemId = w.items[0].id;
        expect((await c.sql("SELECT shared_habit_id AS s FROM habits WHERE id = 'hb1'"))[0].s === itemId, 'my habit is linked by shared_habit_id');
        expect(w.members.filter((m) => m.item_id === itemId && m.status === 'invited').length === 2, 'two people are invited');

        // Aiko joins: she shows in the panel with 14 quiet dots; Ben is still "Invited"
        await fake(page, { actAs: 'aiko', do: 'acceptInvite', args: { itemId } });
        await refresh();
        const row = (name) => panel().getByTestId('partner-row').filter({ hasText: name });
        await row('Aiko').waitFor();
        await row('Ben').getByText('Invited').waitFor();
        expect(await row('Aiko').locator('.gv-dot').count() === 14, 'partner dots show 14 days');

        // My check-in publishes (done), and clearing it removes the day
        const l0 = await logs();
        await c.go('/habits');
        await page.getByRole('button', { name: 'Check in Read', exact: true }).click();
        await until(async () => (await shared()).checkins.some((k) => k.user_id === ME && k.day === today() && k.kind === 'done' && !k.deleted_at), 'my check-in reaches the cloud');
        await page.getByRole('button', { name: 'Undo Read', exact: true }).click();
        await until(async () => (await shared()).checkins.some((k) => k.user_id === ME && k.day === today() && k.deleted_at), 'clearing removes the day for partners');

        // Partner check-ins: dots and "checked in today", never habit_logs or coins
        const led0 = await ledger();
        const logs0 = await logs();
        await fake(page, { actAs: 'aiko', do: 'checkin', args: { itemId, day: today(), kind: 'done' } });
        await fake(page, { actAs: 'aiko', do: 'checkin', args: { itemId, day: ago(1), kind: 'more' } });
        await fake(page, { actAs: 'aiko', do: 'checkin', args: { itemId, day: ago(2), kind: 'rest' } });
        await refresh();
        await page.getByTestId('row-buddies').first().waitFor();
        expect(await page.locator('.hb-buddy.is-today').count() === 1, 'the row shows Aiko checked in today');
        await c.go('/habits/hb1');
        await panel().waitFor();
        await row('Aiko').getByTestId('partner-today').getByText('Checked in today').waitFor();
        expect(await row('Aiko').locator('.gv-dot.is-done').count() === 1 && await row('Aiko').locator('.gv-dot.is-more').count() === 1 && await row('Aiko').locator('.gv-dot.is-rest').count() === 1, 'dots: done, did more, rest day');
        expect(await logs() === logs0 && logs0 === l0, 'partner check-ins created no habit_logs rows');
        const led1 = await ledger();
        expect(led1.n === led0.n && led1.s === led0.s, 'and no coins');

        // Together days: grows when both show up, never goes down
        await panel().getByTestId('together-days').getByText(/No days together yet/).waitFor();
        await c.go('/habits');
        await page.getByRole('button', { name: 'Check in Read', exact: true }).click();
        await c.go('/habits/hb1');
        await panel().getByTestId('together-days').getByText('1 day together').waitFor();
        await c.go('/habits');
        await page.getByRole('button', { name: 'Undo Read', exact: true }).click();
        await c.go('/habits/hb1');
        await panel().getByTestId('together-days').getByText('1 day together').waitFor();
        await fake(page, { actAs: 'aiko', do: 'checkin', args: { itemId, day: today(), kind: null } });
        await refresh();
        await panel().getByTestId('together-days').getByText('1 day together').waitFor();

        // Offline: the cached partner stays; actions are disabled with a calm note
        await fake(page, { offline: true });
        await social(page, 'refresh');
        await until(async () => (await social(page, 'status')).state === 'offline', 'engine goes offline');
        await panel().getByTestId('partner-stale').getByText(/You're offline/).waitFor();
        await row('Aiko').waitFor();
        expect(await panel().getByRole('button', { name: 'Leave' }).isDisabled(), 'Leave is disabled offline');
        await fake(page, { offline: false });
        await refresh();
        await until(async () => (await social(page, 'status')).state === 'ready', 'back online');

        // A partner leaving shows quietly
        await fake(page, { actAs: 'aiko', do: 'leave', args: { itemId } });
        await refresh();
        await row('Aiko').getByTestId('partner-left').waitFor();
        expect(/Aiko left this habit\./.test(await row('Aiko').innerText()), 'a quiet note, nothing in the bell');

        // Leave: asks first (Stay keeps it), then my habit stays and is personal again
        await panel().getByRole('button', { name: 'Leave' }).click();
        let dlg = page.getByRole('dialog', { name: 'Leave this buddy habit?' });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Stay' }).click();
        await dlg.waitFor({ state: 'detached' });
        expect((await c.sql("SELECT shared_habit_id AS s FROM habits WHERE id = 'hb1'"))[0].s === itemId, 'Stay keeps it linked');
        await panel().getByRole('button', { name: 'Leave' }).click();
        dlg = page.getByRole('dialog', { name: 'Leave this buddy habit?' });
        await dlg.getByRole('button', { name: 'Leave', exact: true }).click();
        await panel().getByRole('button', { name: 'Invite a friend' }).waitFor();
        expect((await c.sql("SELECT shared_habit_id AS s FROM habits WHERE id = 'hb1'"))[0].s === null, 'my habit is personal again');
        expect((await c.sql("SELECT COUNT(*) AS n FROM habits WHERE id = 'hb1'"))[0].n === 1, 'my habit is still here');
        w = await shared();
        expect(w.members.find((m) => m.user_id === ME && m.item_id === itemId).status === 'left', 'the cloud knows I left');

        // An invite to me: the bell opens the builder prefilled; I set my own cue
        await fake(page, { actAs: 'ben', do: 'invite', args: { title: 'Walk', tiny: 'Walk 5 minutes', itemId: 'ben-walk-001' } });
        await fake(page, { actAs: 'aiko', do: 'invite', args: { title: 'Stretch', tiny: 'Stretch for a minute', itemId: 'aiko-stretch-001' } });
        await fake(page, { actAs: 'aiko', do: 'invite', args: { title: 'Journal', tiny: 'Write one line', itemId: 'aiko-journal-001' } });
        await c.go('/');
        await refresh();
        await bell().click();
        const bellPanel = page.getByRole('dialog', { name: 'Notifications' });
        await bellPanel.getByText('Ben invited you to grow a habit together: Walk.').waitFor();
        // decline one
        await bellPanel.locator('li', { hasText: 'Journal' }).getByRole('button', { name: 'Not now' }).click();
        await bellPanel.getByText(/together: Journal/).waitFor({ state: 'detached' });
        await bellPanel.locator('li', { hasText: 'Walk' }).getByRole('button', { name: 'Accept' }).click();
        const builder = page.getByRole('dialog', { name: 'Join a habit buddy' });
        await builder.getByTestId('invite-banner').waitFor();
        await builder.getByLabel('After I…').fill('put on my shoes');
        await builder.getByRole('button', { name: /^Next/ }).click(); // Schedule
        await builder.getByRole('button', { name: /^Next/ }).click(); // Review
        await builder.getByText('Walk', { exact: true }).first().waitFor();
        await builder.getByRole('button', { name: 'Join this habit' }).click();
        await builder.waitFor({ state: 'detached' });
        const walk = (await c.sql("SELECT title, tiny_version, cue, identity, shared_habit_id AS s FROM habits WHERE title = 'Walk'"))[0];
        expect(walk && walk.s === 'ben-walk-001' && walk.tiny_version === 'Walk 5 minutes' && walk.cue === 'put on my shoes' && !walk.identity, 'accepting made my own linked habit (title and tiny from Ben, my own cue)');
        w = await shared();
        expect(w.members.find((m) => m.user_id === ME && m.item_id === 'ben-walk-001').status === 'active', 'the cloud has me as a member');
        expect(w.members.find((m) => m.user_id === ME && m.item_id === 'aiko-journal-001').status === 'declined', 'Not now declined the other');

        // Or link one of my own habits
        await c.go('/');
        await bell().click();
        await bellPanel.locator('li', { hasText: 'Stretch' }).getByRole('button', { name: 'Accept' }).click();
        const b2 = page.getByRole('dialog', { name: 'Join a habit buddy' });
        await b2.getByLabel('Link one of my habits').selectOption({ label: 'Read' });
        await b2.getByRole('button', { name: 'Link and join' }).click();
        await b2.waitFor({ state: 'detached' });
        expect((await c.sql("SELECT shared_habit_id AS s FROM habits WHERE id = 'hb1'"))[0].s === 'aiko-stretch-001', 'my own habit was linked');
        expect((await c.sql("SELECT COUNT(*) AS n FROM habits"))[0].n === 2, 'linking made no extra habit');
        await c.assertClean('habit buddies');
    }, { label: 'buddies', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });
}
