import { expect, sleep } from '../lib.mjs';

// SOC-10: shared goals, against the fake auth backend and the fake Grove world (no network, no real account).
// Share from the wizard (invite sheet, cap 8), a partner's tick shows their name and pays nothing, assign a step and the "Assigned to you" filter,
// an offline edit goes up later, the owner stopping sharing is seen as "ended" with Keep a copy, a removed member gets a toast.
export const id = 'shared-goals';
export const title = 'Shared goals (+ SOC-11 exits: leave choices, ended remove, sign-out warning, delete my Grove data, account switch): share from the wizard, invite (cap 8), partner tick (name, no coins), assign, offline edit, ended by owner, removed';

const social = (page, fn, arg) => page.evaluate(([f, a]) => window.electronAPI.social[f](a), [fn, arg]);
const fake = (page, cmd) => page.evaluate((c) => window.electronAPI.invoke('test-fake-social', c), cmd);

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const until = async (fn, what, ms = 15000) => {
            const t = Date.now();
            while (Date.now() - t < ms) { if (await fn()) return; await sleep(150); }
            throw new Error(`Expected: ${what}`);
        };
        const refresh = async () => { await social(page, 'refresh'); await sleep(500); };
        const world = async () => fake(page, { shared: true });
        const ledger = async () => (await c.sql('SELECT COUNT(*) AS n, COALESCE(SUM(coins), 0) AS s FROM reward_ledger'))[0];
        const bell = () => page.locator('button.hd-bell');
        const people = () => page.getByTestId('goal-people');

        await c.go('/');
        expect((await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }))).ok, 'fake sign-in');
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');

        // Aiko and Ben are mutual friends
        expect((await social(page, 'growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko');
        await fake(page, { actAs: 'aiko', do: 'follow' });
        expect((await social(page, 'respond', { userId: 'fake-aiko', accept: true })).ok, 'let Aiko in');
        await social(page, 'growWith', { userId: 'fake-ben' });
        await fake(page, { actAs: 'ben', do: 'accept' });
        await fake(page, { actAs: 'ben', do: 'follow' });
        await social(page, 'respond', { userId: 'fake-ben', accept: true });

        // ---- Share from the wizard: "With friends", then the invite sheet (cap 8) ----
        await c.go('/goals');
        await page.getByRole('button', { name: 'New goal' }).first().click();
        await page.getByLabel('Goal title').fill('Run a 10k');
        await page.getByRole('radio', { name: 'With friends' }).click();
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByPlaceholder(/First milestone/).fill('Run 5k without stopping');
        await page.getByRole('button', { name: 'Add milestone' }).click();
        await page.getByRole('button', { name: 'Create goal' }).click();
        const sheet = page.getByRole('dialog', { name: 'Invite friends' });
        await sheet.waitFor();
        expect(/7 places left/.test(await sheet.innerText()), 'the cap of 8 shows 7 places left');
        await sheet.getByLabel('Invite Ben').check();
        await sheet.getByRole('button', { name: 'Send invite' }).click();
        await page.getByText(/Invited Ben\./).first().waitFor();
        await sheet.waitFor({ state: 'detached' });
        const goal = (await c.sql("SELECT id, shared_id FROM goals WHERE title = 'Run a 10k'"))[0];
        expect(goal && goal.shared_id === goal.id, 'the goal is shared (shared_id = its new id)');
        expect((await c.sql("SELECT COUNT(*) AS n FROM goal_phases WHERE goal_id = ? AND shared_id = ?", [goal.id, goal.id]))[0].n === 1, 'its milestone moved with it');
        const itemId = goal.id;
        await page.getByTestId('shared-chip').waitFor();
        let w = await world();
        expect(w.items.some((i) => i.id === itemId && i.kind === 'goal' && i.title === 'Run a 10k'), 'the goal item exists in the cloud');
        expect(w.members.filter((m) => m.item_id === itemId && m.status === 'invited').length === 1, 'Ben is invited');

        // ---- Ben joins; I add a step; Ben ticks it: his name shows and no coins are paid ----
        await fake(page, { actAs: 'ben', do: 'acceptInvite', args: { itemId } });
        await refresh();
        await people().getByTestId('goal-person').filter({ hasText: 'Ben' }).waitFor();
        await page.getByLabel('New step').fill('Lace up');
        await page.getByLabel('New step').press('Enter');
        await page.getByRole('button', { name: 'Lace up', exact: true }).waitFor();
        const step = (await c.sql("SELECT id, assignee_id, shared_id FROM goal_steps WHERE title = 'Lace up'"))[0];
        expect(step && step.shared_id === itemId, 'a step added to a shared goal carries shared_id');
        expect(step.assignee_id === '', 'a new step on a shared goal is assigned to nobody');
        await refresh();
        await until(async () => (await world()).goal_steps.some((s) => s.id === step.id), 'my step reaches the cloud');
        const led0 = await ledger();
        await fake(page, { actAs: 'ben', do: 'tickStep', args: { itemId, stepId: step.id } });
        await fake(page, { actAs: 'ben', do: 'note', args: { itemId, text: 'Good luck' } });
        await refresh();
        await page.getByTestId('done-by').getByText('Done by Ben').waitFor();
        const row = (await c.sql('SELECT done, done_by FROM goal_steps WHERE id = ?', [step.id]))[0];
        expect(row.done === 1 && row.done_by === 'fake-ben', "Ben's tick arrives with done_by = Ben");
        await sleep(1500); // give the rewards sync time to (wrongly) pay
        const led1 = await ledger();
        expect(led1.n === led0.n && led1.s === led0.s, "Ben's tick paid nothing");
        await page.getByTestId('log-actor').getByText('Ben:').first().waitFor();

        // ---- Assign: Ben, then "Assigned to you" ----
        await page.getByLabel('New step').fill('Buy shoes');
        await page.getByLabel('New step').press('Enter');
        await page.getByLabel('Assign "Buy shoes"').waitFor();
        await page.getByLabel('Assign "Buy shoes"').selectOption({ label: 'Ben' });
        await until(async () => (await c.sql("SELECT assignee_id AS a FROM goal_steps WHERE title = 'Buy shoes'"))[0].a === 'fake-ben', 'the step is assigned to Ben');
        await refresh();
        await until(async () => (await world()).goal_steps.some((s) => s.title === 'Buy shoes' && s.assignee_id === 'fake-ben'), 'the assignee reaches the cloud');
        await page.getByRole('button', { name: 'Assigned to you' }).click();
        await page.getByTestId('mine-empty').waitFor();
        await page.getByLabel('Assign "Buy shoes"').count().then((n) => expect(n === 0, 'the filter hides steps assigned to Ben'));
        await page.getByRole('button', { name: 'Assigned to you' }).click();
        await page.getByLabel('Assign "Buy shoes"').selectOption('__me');
        await until(async () => (await c.sql("SELECT assignee_id AS a FROM goal_steps WHERE title = 'Buy shoes'"))[0].a === null, 'assigned to me (NULL)');
        await page.getByRole('button', { name: 'Assigned to you' }).click();
        await page.getByLabel('Assign "Buy shoes"').waitFor();
        expect(await page.getByLabel('Assign "Lace up"').count() === 0, 'the filter now shows only my step');
        await page.getByRole('button', { name: 'Assigned to you' }).click();

        // ---- Offline edit, synced later ----
        await fake(page, { offline: true });
        await social(page, 'refresh');
        await until(async () => (await social(page, 'status')).state === 'offline', 'engine goes offline');
        await page.getByLabel('New step').fill('Offline step');
        await page.getByLabel('New step').press('Enter');
        await page.getByRole('button', { name: 'Offline step', exact: true }).waitFor();
        expect((await social(page, 'status')).pendingShared > 0, 'the edit waits (pendingShared > 0)');
        expect(await page.getByRole('button', { name: 'Leave' }).isDisabled(), 'Leave is disabled offline');
        await fake(page, { offline: false });
        await refresh();
        await until(async () => (await world()).goal_steps.some((s) => s.title === 'Offline step'), 'the offline step reaches the cloud');
        await until(async () => (await social(page, 'status')).pendingShared === 0, 'nothing is waiting any more');

        // ---- A goal Aiko invites me to: join from the bell; she stops sharing -> ended banner, Keep a copy ----
        await fake(page, { actAs: 'aiko', do: 'goalInvite', args: { itemId: 'aiko-books-001', title: 'Read 12 books', phases: [{ id: 'ap1', title: 'Pick books' }], steps: [{ id: 'as1', title: 'Choose five', phaseId: 'ap1' }] } });
        await c.go('/');
        await refresh();
        await bell().click();
        const bellPanel = page.getByRole('dialog', { name: 'Notifications' });
        await bellPanel.getByText('Aiko invited you to grow a goal together: Read 12 books.').waitFor();
        await bellPanel.locator('li', { hasText: 'Read 12 books' }).getByRole('button', { name: 'Accept' }).click();
        await page.getByRole('heading', { name: 'Read 12 books' }).waitFor();
        await page.getByRole('button', { name: 'Choose five', exact: true }).waitFor();
        expect((await c.sql("SELECT shared_id FROM goals WHERE id = 'aiko-books-001'"))[0].shared_id === 'aiko-books-001', 'the joined goal is shared');
        await page.getByTestId('goal-people').getByTestId('goal-person').filter({ hasText: 'Aiko' }).getByText('Owner').waitFor();
        expect(await page.getByRole('button', { name: 'Stop sharing' }).count() === 0, 'a member cannot stop sharing');
        await fake(page, { actAs: 'aiko', do: 'endShare', args: { itemId: 'aiko-books-001' } });
        await refresh();
        const banner = page.getByTestId('ended-banner');
        await banner.getByText('Aiko stopped sharing this goal. Keep a copy?').waitFor();
        await banner.getByRole('button', { name: 'Keep a copy' }).click();
        await page.getByRole('heading', { name: 'Read 12 books' }).waitFor();
        await page.getByTestId('ended-banner').waitFor({ state: 'detached' });
        const copy = (await c.sql("SELECT id, shared_id FROM goals WHERE title = 'Read 12 books'"));
        expect(copy.length === 1 && copy[0].shared_id === null && copy[0].id !== 'aiko-books-001', 'a personal copy with a new id');

        // ---- Owner (me): Stop sharing asks first ----
        await c.go(`/goals/${itemId}`);
        await page.getByTestId('shared-chip').waitFor();
        await page.getByRole('button', { name: 'Stop sharing' }).click();
        const dlg = page.getByRole('dialog', { name: /^Stop sharing/ });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Keep sharing' }).click();
        await dlg.waitFor({ state: 'detached' });
        expect((await c.sql('SELECT shared_id FROM goals WHERE id = ?', [itemId]))[0].shared_id === itemId, 'Keep sharing changes nothing');

        // ---- Removed by the owner: the goal leaves this PC with a toast ----
        await fake(page, { actAs: 'aiko', do: 'goalInvite', args: { itemId: 'aiko-cook-001', title: 'Cook weekly', phases: [{ id: 'cp1', title: 'Plan' }] } });
        await refresh();
        expect((await social(page, 'respondInvite', { itemId: 'aiko-cook-001', accept: true }) ?? {}) !== null, 'join by api');
        await c.go('/goals');
        await page.getByRole('heading', { name: 'Cook weekly' }).waitFor();
        await page.getByTestId('shared-badge').first().waitFor();
        await fake(page, { actAs: 'aiko', do: 'removeMember', args: { itemId: 'aiko-cook-001', who: 'me' } });
        await refresh();
        await page.getByText(/You were removed from “Cook weekly”/).first().waitFor();
        await until(async () => (await c.sql("SELECT COUNT(*) AS n FROM goals WHERE id = 'aiko-cook-001'"))[0].n === 0, 'the goal left this PC');
        await c.assertClean('shared goals');
    }, { label: 'shared-goals', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });

    // ---------- SOC-11: exits and polish ----------
    await runFlow(async (c) => {
        const { page } = c;
        const until = async (fn, what, ms = 15000) => {
            const t = Date.now();
            while (Date.now() - t < ms) { if (await fn()) return; await sleep(150); }
            throw new Error(`Expected: ${what}`);
        };
        const refresh = async () => { await social(page, 'refresh'); await sleep(500); };
        const world = async () => fake(page, { shared: true });
        const signInA = () => page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }));
        const goalCount = async (where = '1=1') => (await c.sql(`SELECT COUNT(*) AS n FROM goals WHERE ${where}`))[0].n;
        const invited = async (itemId, title) => {
            await fake(page, { actAs: 'aiko', do: 'goalInvite', args: { itemId, title, phases: [{ id: `${itemId}-p`, title: 'Plan' }], steps: [{ id: `${itemId}-s`, title: 'First step', phaseId: `${itemId}-p` }] } });
            await refresh();
            expect((await social(page, 'respondInvite', { itemId, accept: true })).ok, `join ${title}`);
            await sleep(1000); // the goal list reloads from social:applied
        };

        await c.go('/');
        expect((await signInA()).ok, 'fake sign-in');
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');
        expect((await social(page, 'growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko');
        await fake(page, { actAs: 'aiko', do: 'follow' });
        expect((await social(page, 'respond', { userId: 'fake-aiko', accept: true })).ok, 'let Aiko in');

        // ---- Leave: both choices ----
        await invited('aiko-leave-1', 'Leave one');
        await invited('aiko-leave-2', 'Leave two');
        await c.go('/goals/aiko-leave-1');
        await page.getByRole('button', { name: 'Leave', exact: true }).click();
        let dlg = page.getByRole('dialog', { name: 'Leave Leave one?' });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Leave and keep a copy' }).click();
        await until(async () => (await goalCount("title = 'Leave one' AND shared_id IS NULL AND id <> 'aiko-leave-1'")) === 1, 'keep: a personal copy with a new id');
        expect(await goalCount("id = 'aiko-leave-1'") === 0, 'keep: the shared goal row is gone');
        await page.waitForURL(/#\/goals\/[^/]+$/);
        await sleep(600);
        await c.go('/goals/aiko-leave-2');
        await page.getByRole('button', { name: 'Leave', exact: true }).click();
        dlg = page.getByRole('dialog', { name: 'Leave Leave two?' });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Leave and remove from this PC' }).click();
        await until(async () => (await goalCount("title = 'Leave two'")) === 0, 'remove: the goal left this PC');
        let w = await world();
        expect(w.members.filter((m) => m.user_id === 'fake-user-existing' && m.status === 'left').length >= 2, 'both leaves reached the cloud');

        // ---- Ended by the owner: Remove from this PC ----
        await invited('aiko-end-1', 'Ended one');
        await fake(page, { actAs: 'aiko', do: 'endShare', args: { itemId: 'aiko-end-1' } });
        await refresh();
        await c.go('/goals/aiko-end-1');
        const ended = page.getByTestId('ended-banner');
        await ended.getByText('Aiko stopped sharing this goal. Keep a copy?').waitFor();
        await ended.getByRole('button', { name: 'Remove from this PC' }).click();
        const rm = page.getByRole('dialog', { name: 'Remove this goal from this PC?' });
        await rm.waitFor();
        await rm.getByRole('button', { name: 'Remove', exact: true }).click();
        await until(async () => (await goalCount("title = 'Ended one'")) === 0, 'ended: removed from this PC');
        await page.waitForURL(/#\/goals$/); // the page moves away by itself; wait so it cannot undo the next navigation

        // ---- Sign-out warning with changes not sent yet ----
        await invited('aiko-pend-1', 'Pending one');
        await c.go('/goals/aiko-pend-1');
        await fake(page, { offline: true });
        await social(page, 'refresh');
        await until(async () => (await social(page, 'status')).state === 'offline', 'engine goes offline');
        for (const t of ['Pending A', 'Pending B']) {
            await page.getByLabel('New step').fill(t);
            await page.getByLabel('New step').press('Enter');
            await page.getByRole('button', { name: t, exact: true }).waitFor();
        }
        await until(async () => (await social(page, 'status')).pendingShared > 0, 'changes wait');
        await c.go('/settings?row=account');
        const signOutBtn = page.locator('.acc-settings').getByRole('button', { name: 'Sign out', exact: true });
        await signOutBtn.click();
        const warn = page.getByRole('dialog', { name: 'Some shared changes are not sent yet' });
        await warn.waitFor();
        expect(/\d+ shared changes are not sent yet/.test(await warn.innerText()), 'the warning counts the unsent shared changes');
        await warn.getByRole('button', { name: 'Stay signed in' }).click();
        await warn.waitFor({ state: 'detached' });
        expect((await social(page, 'status')).state !== 'signedOut', 'Stay signed in keeps the session');
        await signOutBtn.click();
        await warn.waitFor();
        await warn.getByRole('button', { name: 'Sign out anyway' }).click();
        await until(async () => (await social(page, 'status')).state === 'signedOut', 'signed out');
        expect(await goalCount('shared_id IS NOT NULL') === 0, 'signing out takes shared goals off this PC');
        await fake(page, { offline: false });
        expect((await signInA()).ok, 'sign in again');
        await refresh();

        // ---- Delete my Grove data: Pause instead, then the typed delete ----
        await invited('aiko-del-1', 'Delete me');
        await c.go('/');
        await c.go('/settings?group=grove');
        const delBtn = page.getByRole('button', { name: 'Delete my Grove data' });
        await delBtn.waitFor();
        await delBtn.click();
        dlg = page.getByRole('dialog', { name: 'Delete your Grove data?' });
        await dlg.waitFor();
        const confirmBtn = dlg.getByRole('button', { name: 'Delete my Grove data' });
        expect(await confirmBtn.isDisabled(), 'delete needs the typed word');
        await dlg.getByRole('button', { name: 'Pause Grove instead' }).click();
        await until(async () => (await social(page, 'status')).state === 'off', 'paused: polling stopped (state off)');
        expect((await fake(page, { me: true })).me?.findable === false, 'paused: findable is off in the cloud');
        expect((await fake(page, { actAs: 'aiko', do: 'find' })).found === false, 'paused: nobody can find me');
        expect((await fake(page, { snapshotOf: 'me' })).snapshot === null || Object.keys((await fake(page, { snapshotOf: 'me' })).snapshot).length === 0, 'paused: the snapshot is empty');
        await page.locator('label.st-switch').filter({ has: page.locator('input[aria-label="Use Grove"]') }).click();
        await until(async () => (await social(page, 'status')).state !== 'off', 'Use Grove back on');
        await c.go('/');
        await c.go('/settings?group=grove');
        await page.getByRole('button', { name: 'Delete my Grove data' }).click();
        dlg = page.getByRole('dialog', { name: 'Delete your Grove data?' });
        await dlg.waitFor();
        await dlg.getByLabel(/Type delete to continue/).fill('delete');
        await dlg.getByRole('button', { name: 'Delete my Grove data' }).click();
        await page.getByText('Your Grove data is deleted.').first().waitFor();
        expect((await fake(page, { me: true })).me === null, 'the cloud forgot my card');
        expect((await fake(page, { actAs: 'aiko', do: 'find' })).found === false, 'I cannot be found');
        await until(async () => (await goalCount('shared_id IS NOT NULL')) === 0, 'shared goals left this PC');
        const lists = await social(page, 'grove', { cached: true });
        expect(!lists.ok || (lists.following.length === 0 && lists.followers.length === 0 && lists.requests.length === 0), 'the lists are empty');
        expect((await social(page, 'sharedGoals')).items?.length === 0, 'no shared goals in the cache');
        await c.go('/profile');
        await page.getByTestId('with-friends').getByText('Choose how friends see you.').waitFor();

        // ---- Another account on this PC sees none of the first account's Grove data ----
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove again');
        expect((await social(page, 'growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko again');
        await fake(page, { actAs: 'aiko', do: 'follow' });
        expect((await social(page, 'respond', { userId: 'fake-aiko', accept: true })).ok, 'let Aiko in again');
        await invited('aiko-sw-1', 'First account goal');
        expect(await goalCount("id = 'aiko-sw-1'") === 1, 'the first account has its shared goal');
        expect((await page.evaluate(() => window.electronAPI.auth.signUp({ email: 'second@shuuchuu.test', password: 'password123' }))).ok, 'sign up the second account');
        expect((await page.evaluate(() => window.electronAPI.auth.verifySignup({ email: 'second@shuuchuu.test', token: '123456' }))).ok, 'verify the second account (signed in without a sign-out)');
        await until(async () => (await goalCount('shared_id IS NOT NULL')) === 0, "the first account's shared goals left this PC");
        const st = await social(page, 'status');
        expect(st.me === null, "the second account does not see the first account's card");
        const l2 = await social(page, 'grove', { cached: true });
        expect(!l2.ok || (l2.following.length === 0 && l2.followers.length === 0), "the second account does not see the first account's grove");
        expect((await social(page, 'sharedGoals')).items?.length === 0, 'no shared goals for the second account');
        await c.assertClean('shared goals exits');
    }, { label: 'shared-goals-exits', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });
}
