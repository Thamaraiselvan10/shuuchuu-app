import { expect, sleep } from '../lib.mjs';

// SOC-3 (part 1): your Grove card and grove code from Profile, Settings > Grove, "Use Grove" off. Against the fake auth backend
// and the fake Grove world (SHUUCHUU_FAKE_AUTH=1, SHUUCHUU_FAKE_SOCIAL=1): no network, no real account.
export const id = 'grove';
export const title = 'Grove: start from Profile, code, copy, rotate, privacy settings, Use Grove off; part 2: add by code, requests, bell, stop/remove/block, offline, sidebar';

const CODE = /^SHU-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const social = (page, fn, arg) => page.evaluate(([f, a]) => window.electronAPI.social[f](a), [fn, arg]);
const fake = (page, cmd) => page.evaluate((c) => window.electronAPI.invoke('test-fake-social', c), cmd);

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        const flip = (label) => page.locator('label.st-switch').filter({ has: page.locator(`input[aria-label="${label}"]`) }).click();
        const friends = page.getByTestId('with-friends');

        // Signed out: a calm invitation, nothing starts
        await c.go('/profile');
        await friends.waitFor();
        await friends.getByText(/needs a free account/).first().waitFor();
        expect(await friends.getByRole('button', { name: 'Create account' }).isVisible(), 'signed out: Create account');
        expect(await friends.getByText('Only people you let grow with you see your Grove card. Your diary, notes and tasks are never shared.').isVisible(), 'privacy line');
        expect((await social(page, 'status')).state === 'signedOut', 'engine says signedOut');

        // Sign in: start-grove form, then the code
        const res = await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }));
        expect(res.ok, 'fake sign-in');
        await friends.getByText('Choose how friends see you.').waitFor();
        await friends.getByLabel('Name friends will see').fill('Mira');
        await friends.getByRole('button', { name: 'Start my grove' }).click();
        const codeEl = friends.getByTestId('grove-code');
        await codeEl.waitFor();
        const code1 = (await codeEl.innerText()).trim();
        expect(CODE.test(code1), `code looks like SHU-XXXX-XXXX (got ${code1})`);
        await friends.getByTestId('grove-card').getByText('Mira').waitFor();

        // Copy
        await friends.getByRole('button', { name: /^Copy/ }).click();
        await page.getByText('Grove code copied').first().waitFor();
        await friends.getByRole('button', { name: 'Copied' }).waitFor();
        const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
        expect(clip === '' || clip === code1, `clipboard holds the code (got ${clip})`);

        // Rotate asks first
        await friends.getByRole('button', { name: 'Rotate' }).click();
        let dlg = page.getByRole('dialog', { name: 'Rotate your grove code?' });
        await dlg.waitFor();
        await dlg.getByRole('button', { name: 'Keep this code' }).click();
        await dlg.waitFor({ state: 'detached' });
        expect((await codeEl.innerText()).trim() === code1, 'cancel keeps the code');
        await friends.getByRole('button', { name: 'Rotate' }).click();
        dlg = page.getByRole('dialog', { name: 'Rotate your grove code?' });
        await dlg.getByRole('button', { name: 'Rotate code' }).click();
        await page.waitForFunction((old) => { const e = document.querySelector('[data-testid="grove-code"]'); return e && e.textContent.trim() !== old; }, code1);
        const code2 = (await codeEl.innerText()).trim();
        expect(CODE.test(code2) && code2 !== code1, `a new code (got ${code2})`);
        expect((await social(page, 'getMe')).me.codeText === code2, 'main process holds the new code');

        // Settings round-trip through social:saveMe
        await c.go('/settings?group=grove');
        const approve = page.getByRole('checkbox', { name: 'Ask before people can grow with you' });
        const findable = page.getByRole('checkbox', { name: 'Let people find me by my grove code' });
        const leaves = page.getByRole('checkbox', { name: 'Leaves from my grove' });
        await approve.waitFor({ state: 'attached' });
        expect(await approve.isChecked() && await findable.isChecked() && await leaves.isChecked(), 'defaults are on');
        await flip('Ask before people can grow with you');
        await page.waitForFunction(() => window.electronAPI.social.getMe().then((r) => r.me.approveFollowers === false));
        await flip('Let people find me by my grove code');
        await page.waitForFunction(() => window.electronAPI.social.getMe().then((r) => r.me.findable === false));
        await flip('Leaves from my grove');
        await page.waitForFunction(() => window.electronAPI.social.getMe().then((r) => r.me.leavesFrom === 'off'));
        await flip('Ask before people can grow with you');
        await page.waitForFunction(() => window.electronAPI.social.getMe().then((r) => r.me.approveFollowers === true));
        expect(await page.getByRole('button', { name: 'Delete my Grove data' }).isEnabled(), 'Delete my Grove data is a real action now (SOC-11)');
        const native = page.getByRole('checkbox', { name: 'Tell me on this PC' });
        expect(!(await native.isChecked()), 'native notices are off by default');
        await page.getByRole('checkbox', { name: 'Focus time this week' }).check();
        const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('app-settings')));
        expect(saved.grove.visibility.focusWeekMinutes === true, 'visibility choice is saved');

        // Use Grove off: nothing Grove-related, engine stops
        await flip('Use Grove');
        await page.waitForFunction(() => window.electronAPI.social.status().then((s) => s.state === 'off'));
        expect(await approve.count() === 0, 'other Grove rows are hidden');
        await c.go('/profile');
        await page.getByRole('heading', { name: 'Achievements' }).waitFor();
        expect(await page.getByTestId('with-friends').count() === 0, 'Profile shows no friends section');
        expect((await social(page, 'refresh')).state === 'off', 'refresh does nothing while off');
        const blocked = await social(page, 'rotateCode');
        expect(blocked.ok === false, 'actions are refused while off');

        // On again: the card is still there
        await c.go('/settings?group=grove');
        await flip('Use Grove');
        await c.go('/profile');
        await page.getByTestId('grove-code').waitFor();
        expect((await page.getByTestId('grove-code').innerText()).trim() === code2, 'same code after turning Grove back on');
    }, { label: 'grove', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });

    // ---------- Part 2 (SOC-4, SOC-5): the Grove page, the bell, the sidebar ----------
    await runFlow(async (c) => {
        const { page } = c;
        const refresh = async () => { await social(page, 'refresh'); await sleep(450); };
        const bell = () => page.locator('button.hd-bell');
        const row = (name) => page.getByTestId('grove-person').filter({ hasText: name });
        const menuOf = async (name, item) => {
            await row(name).getByRole('button', { name: `More for ${name}` }).click();
            await page.getByRole('menuitem', { name: item }).click();
        };
        const codeOf = async (who) => (await fake(page, { codeOf: who })).code;
        const add = async (who) => {
            await page.getByRole('button', { name: 'Add a friend' }).click();
            const dlg = page.getByRole('dialog', { name: 'Add a friend by grove code' });
            await dlg.getByLabel('Their grove code').fill(await codeOf(who));
            await dlg.getByRole('button', { name: 'Find' }).click();
            return dlg;
        };

        // Signed out: the sidebar item is there and the page invites; no dot
        await c.go('/grove');
        await page.getByText('Grove is for growing alongside a few friends.').waitFor();
        expect(await page.locator('a[data-nav="grove"]').count() === 1, 'sidebar footer has Grove');
        await c.go('/');
        expect(await page.locator('a[data-nav="grove"] .sb-mark').count() === 0, 'no dot with nothing waiting');

        // Sign in, start the grove, open the page
        expect((await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }))).ok, 'fake sign-in');
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');
        await c.go('/grove');
        await page.getByTestId('grove-code').waitFor();
        await page.getByText('Your grove is quiet.').waitFor();

        // Ctrl+1..9 are unchanged by the new footer item
        await page.keyboard.press('Control+9');
        await page.waitForFunction(() => location.hash === '#/wellness');
        await c.go('/grove');

        // Add Aiko (open card): growing at once. Not-findable Dee: not found.
        let dlg = await add('aiko');
        await dlg.getByTestId('grove-add-result').getByText('Aiko').waitFor();
        await dlg.getByRole('button', { name: 'Grow with' }).click();
        await dlg.getByText("You're growing with Aiko now.").waitFor();
        await dlg.getByRole('button', { name: 'Done' }).click();
        await row('Aiko').waitFor();
        dlg = await add('dee');
        await dlg.getByTestId('grove-add-error').waitFor();
        expect(/No one has that code/.test(await dlg.getByTestId('grove-add-error').innerText()), 'Dee is not found');
        await dlg.getByRole('button', { name: 'Cancel' }).click();

        // Add Ben (approves): Requested; Ben says yes, the bell tells you once
        dlg = await add('ben');
        await dlg.getByRole('button', { name: 'Grow with' }).click();
        await dlg.getByText(/^Requested\./).waitFor();
        await dlg.getByRole('button', { name: 'Done' }).click();
        await row('Ben').getByText('Requested').waitFor();
        await fake(page, { actAs: 'ben', do: 'accept' });
        await refresh();
        await bell().click();
        const panel = page.getByRole('dialog', { name: 'Notifications' });
        await panel.getByText("You're growing with Ben now.").waitFor();
        expect(await panel.getByText("You're growing with Aiko now.").count() === 0, 'no news for my own open-card follow');
        await panel.getByRole('button', { name: /Dismiss: You're growing with Ben now/ }).click();
        await panel.getByText("You're growing with Ben now.").waitFor({ state: 'detached' });
        await page.keyboard.press('Escape');

        // Chen asks: the sidebar dot shows; the bell answers with Let them. Dee asks: Not now.
        await fake(page, { actAs: 'chen', do: 'follow' });
        await fake(page, { actAs: 'dee', do: 'follow' });
        await refresh();
        await page.locator('a[data-nav="grove"] .sb-mark').first().waitFor({ state: 'attached' });
        await bell().click();
        await panel.getByText('Chen wants to grow with you.').waitFor();
        await panel.getByText('Dee wants to grow with you.').waitFor();
        await panel.getByText('From your grove').waitFor();
        const chenRow = panel.locator('li', { hasText: 'Chen wants to grow with you.' });
        await chenRow.getByRole('button', { name: 'Let them' }).click();
        await panel.getByText('Chen wants to grow with you.').waitFor({ state: 'detached' });
        const deeRow = panel.locator('li', { hasText: 'Dee wants to grow with you.' });
        await deeRow.getByRole('button', { name: 'Not now' }).click();
        await panel.getByText('Dee wants to grow with you.').waitFor({ state: 'detached' });
        await page.keyboard.press('Escape');
        await page.locator('a[data-nav="grove"] .sb-mark').waitFor({ state: 'detached' });
        await page.getByRole('tab', { name: /Growing with you/ }).click();
        await row('Chen').waitFor();
        expect(await row('Dee').count() === 0, 'Dee was not let in');

        // Stop growing with: Undo toast, and Undo asks again
        await page.getByRole('tab', { name: /You grow with/ }).click();
        await menuOf('Aiko', 'Stop growing with');
        await page.getByText('You stopped growing with Aiko.').waitFor();
        await row('Aiko').waitFor({ state: 'detached' });
        await page.getByRole('button', { name: 'Undo' }).click();
        await row('Aiko').waitFor();

        // Search filters your own lists only
        await page.getByLabel('Search your grove').fill('zzz');
        await page.getByText(/No one in this list matches/).waitFor();
        await page.getByLabel('Search your grove').fill('');

        // Remove a follower: asks first
        await page.getByRole('tab', { name: /Growing with you/ }).click();
        await menuOf('Chen', 'Remove from your grove');
        const rm = page.getByRole('dialog', { name: 'Remove Chen from your grove?' });
        await rm.getByRole('button', { name: 'Keep them' }).click();
        await rm.waitFor({ state: 'detached' });
        expect(await row('Chen').count() === 1, 'Keep them keeps Chen');
        await menuOf('Chen', 'Remove from your grove');
        await page.getByRole('dialog', { name: 'Remove Chen from your grove?' }).getByRole('button', { name: 'Remove from your grove' }).click();
        await row('Chen').waitFor({ state: 'detached' });

        // Person page, then Block (asks first); the blocked person cannot find me; Settings lists them and Unblock works
        await page.getByRole('tab', { name: /You grow with/ }).click();
        await row('Ben').getByRole('button', { name: 'Open Ben' }).click();
        await page.getByTestId('grove-person-card').getByRole('heading', { name: 'Ben' }).waitFor();
        await page.getByRole('button', { name: 'Grove', exact: true }).click();
        expect((await fake(page, { actAs: 'ben', do: 'find' })).found === true, 'before blocking, Ben can find me');
        await menuOf('Ben', 'Block');
        const bl = page.getByRole('dialog', { name: 'Block Ben?' });
        await bl.getByRole('button', { name: 'Not now' }).click();
        await bl.waitFor({ state: 'detached' });
        expect(await row('Ben').count() === 1, 'Not now keeps Ben');
        await menuOf('Ben', 'Block');
        await page.getByRole('dialog', { name: 'Block Ben?' }).getByRole('button', { name: 'Block' }).click();
        await row('Ben').waitFor({ state: 'detached' });
        expect((await fake(page, { actAs: 'ben', do: 'find' })).found === false, 'a blocked person cannot find me');
        await c.go('/settings?group=grove');
        const blocked = page.getByTestId('blocked-list');
        await blocked.getByText('Ben').waitFor();
        await blocked.getByRole('button', { name: 'Unblock Ben' }).click();
        await page.getByTestId('blocked-empty').waitFor();
        expect((await fake(page, { actAs: 'ben', do: 'find' })).found === true, 'unblocked: Ben can find me again');

        // The command palette
        await page.keyboard.press('Control+k');
        const box = page.getByRole('combobox', { name: /Search or jump to/ });
        await box.fill('grove');
        await page.getByRole('option', { name: /Open Grove/ }).waitFor();
        await page.getByRole('option', { name: /Add a friend by grove code/ }).waitFor();
        await page.getByRole('option', { name: /Show my grove code/ }).waitFor();
        await box.fill('blocked');
        await page.getByRole('option', { name: /Blocked people/ }).waitFor();
        await box.fill('add a friend');
        await page.getByRole('option', { name: /Add a friend by grove code/ }).click();
        await page.getByRole('dialog', { name: 'Add a friend by grove code' }).waitFor();
        await page.keyboard.press('Escape');

        // Offline: the cached lists stay with "Last updated"; online-only buttons are disabled
        await c.go('/grove');
        await row('Aiko').waitFor();
        await fake(page, { offline: true });
        await refresh();
        await page.getByTestId('grove-stale').waitFor();
        expect(await page.getByRole('button', { name: 'Add a friend' }).isDisabled(), 'Add a friend is disabled offline');
        expect(await row('Aiko').count() === 1, 'cached list still shows offline');
        await row('Aiko').getByRole('button', { name: 'More for Aiko' }).click();
        expect(await page.getByRole('menuitem', { name: 'Stop growing with' }).isDisabled(), 'Stop growing with is disabled offline');
        await page.keyboard.press('Escape');
        await fake(page, { offline: false });
        await refresh();
        await page.getByTestId('grove-stale').waitFor({ state: 'detached' });

        // Rate limit: the 21st find in an hour
        const results = await page.evaluate(async (code) => {
            const out = [];
            for (let i = 0; i < 21; i++) out.push((await window.electronAPI.social.findByCode({ code })).error?.code || 'ok');
            return out;
        }, await codeOf('aiko'));
        // 3 finds were already used above (Aiko, Dee, Ben), so the limit of 20 an hour is reached on the 18th of these.
        expect(results.slice(0, 17).every((r) => r === 'ok'), 'finds work until the hourly limit');
        expect(results[17] === 'rate_limited' && results[20] === 'rate_limited', `the 21st find in an hour is rate limited (got ${results.slice(15).join(',')})`);
    }, { label: 'grove2', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });

    // ---------- Part 3 (SOC-6, SOC-7): what friends see, and leaves ----------
    await runFlow(async (c) => {
        const { page } = c;
        const until = async (fn, what, ms = 15000) => {
            const t = Date.now();
            while (Date.now() - t < ms) { if (await fn()) return; await sleep(150); }
            throw new Error(`Expected: ${what}`);
        };
        const flip = (label) => page.locator('label.st-switch').filter({ has: page.locator(`input[aria-label="${label}"]`) }).click();
        const calls = async (name) => (await fake(page, { calls: true })).calls.filter((x) => x.name === name);
        const leaves = async () => (await fake(page, { leaves: true })).leaves;
        const ledger = async () => (await c.sql('SELECT COUNT(*) AS n, COALESCE(SUM(coins), 0) AS s FROM reward_ledger'))[0];
        const bell = () => page.locator('button.hd-bell');
        const ME = 'fake-user-existing';

        await c.go('/');
        expect((await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }))).ok, 'fake sign-in');
        expect((await social(page, 'startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');
        await sleep(2500); // Momentum settles its first sync before the ledger is read
        const before = await ledger();

        // Only opted-in keys are uploaded: by default week, shelf and since; never focusWeekMinutes
        await until(async () => (await calls('publishSnapshot')).length > 0, 'a snapshot is published after Momentum syncs');
        const first = (await calls('publishSnapshot')).pop().args.data;
        expect(JSON.stringify(Object.keys(first).sort()) === JSON.stringify(['shelf', 'showUpWeek', 'since']), `default snapshot keys (got ${Object.keys(first)})`);
        expect(!('focusWeekMinutes' in first) && !('level' in first) && !('identity' in first) && !('habitsWeek' in first), 'nothing off by default is uploaded');
        expect(Array.isArray(first.showUpWeek) && first.showUpWeek.length === 7, 'a 7-day week');

        // Ticking "Focus time this week" adds exactly that key; unticking takes it off again
        await c.go('/settings?group=grove');
        const focusBox = page.getByRole('checkbox', { name: 'Focus time this week' });
        await focusBox.check();
        await until(async () => (await fake(page, { snapshotOf: 'me' })).snapshot?.focusWeekMinutes !== undefined, 'focus minutes are published once ticked');
        await focusBox.uncheck();
        await until(async () => { const s = (await fake(page, { snapshotOf: 'me' })).snapshot; return s && !('focusWeekMinutes' in s); }, 'focus minutes are gone once unticked');

        // Aiko (open card) and Ben (asks first); Aiko shares week, level and a badge
        expect((await social(page, 'growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko');
        expect((await social(page, 'growWith', { userId: 'fake-ben' })).ok, 'ask Ben');
        await fake(page, { actAs: 'ben', do: 'accept' });
        await fake(page, { setSnapshot: { who: 'aiko', data: { showUpWeek: [true, true, false, false, false, false, false], level: 3, shelf: ['first-focus'] } } });
        await social(page, 'refresh'); await sleep(500);

        // The person card shows exactly the opted-in fields
        await c.go('/grove/fake-aiko');
        const snapEl = page.getByTestId('grove-snapshot');
        await snapEl.waitFor();
        const shown = await snapEl.locator('[data-snap]').evaluateAll((els) => els.map((e) => e.getAttribute('data-snap')).sort());
        expect(JSON.stringify(shown) === JSON.stringify(['level', 'shelf', 'showUpWeek']), `Aiko's card shows exactly what she shared (got ${shown})`);
        expect(await snapEl.getByText('Focus this week').count() === 0, 'a field she did not share is not shown');

        // A leaf: four preset words, one per target, second press shows Sent
        await page.getByTestId('leaf-button').click();
        const picker = page.getByRole('dialog', { name: 'Send Aiko a leaf' });
        for (const w of ['Nice one', 'Keep going', 'Proud of you', 'With you']) await picker.getByRole('button', { name: w }).waitFor();
        await picker.getByRole('button', { name: 'Keep going' }).click();
        await picker.getByTestId('leaf-done').getByText('Sent').waitFor();
        await picker.getByRole('button', { name: 'Done' }).click();
        await picker.waitFor({ state: 'detached' });
        await page.getByTestId('leaf-button').getByText('Sent').waitFor();
        await page.getByTestId('leaf-button').click();
        await page.getByRole('dialog', { name: 'Send Aiko a leaf' }).getByTestId('leaf-done').waitFor();
        expect(await page.getByRole('dialog', { name: 'Send Aiko a leaf' }).getByRole('button', { name: 'Nice one' }).count() === 0, 'second press offers no more words');
        await page.getByRole('dialog', { name: 'Send Aiko a leaf' }).getByRole('button', { name: 'Done' }).click();
        expect((await leaves()).filter((l) => l.from === ME && l.to === 'fake-aiko').length === 1, 'exactly one leaf reached Aiko');
        expect((await calls('sendLeaf')).length === 1, 'the second press sent nothing');

        // The row menu has Send a leaf too (same thing, so already Sent)
        await c.go('/grove');
        await page.getByTestId('grove-person').filter({ hasText: 'Aiko' }).getByRole('button', { name: 'More for Aiko' }).click();
        await page.getByRole('menuitem', { name: 'Send a leaf' }).click();
        await page.getByRole('dialog', { name: 'Send Aiko a leaf' }).getByTestId('leaf-done').waitFor();
        await page.keyboard.press('Escape');

        // Offline: a leaf to Ben waits on this PC and goes out on reconnect
        await fake(page, { offline: true });
        await social(page, 'refresh'); await sleep(450);
        const benRow = page.getByTestId('grove-person').filter({ hasText: 'Ben' });
        await benRow.getByRole('button', { name: 'More for Ben' }).click();
        await page.getByRole('menuitem', { name: 'Send a leaf' }).click();
        const benPicker = page.getByRole('dialog', { name: 'Send Ben a leaf' });
        await benPicker.getByRole('button', { name: 'Proud of you' }).click();
        await benPicker.getByText("Will send when you're online.").waitFor();
        await benPicker.getByRole('button', { name: 'Done' }).click();
        expect((await leaves()).filter((l) => l.to === 'fake-ben').length === 0, 'nothing reached Ben while offline');
        await fake(page, { offline: false });
        await until(async () => (await leaves()).filter((l) => l.from === ME && l.to === 'fake-ben' && l.word === 'proud').length === 1, 'the queued leaf is sent on reconnect');

        // Received leaves appear in the bell and are marked seen when dismissed
        await fake(page, { actAs: 'aiko', do: 'leaf', args: { word: 'proud', kind: 'streak', targetId: 'week' } });
        await social(page, 'refresh'); await sleep(450);
        await bell().click();
        const panel = page.getByRole('dialog', { name: 'Notifications' });
        await panel.getByText('Aiko sent you a leaf: Proud of you.').waitFor();
        await panel.getByRole('button', { name: /Dismiss: Aiko sent you a leaf/ }).click();
        await panel.getByText('Aiko sent you a leaf: Proud of you.').waitFor({ state: 'detached' });
        await page.keyboard.press('Escape');
        await until(async () => (await leaves()).filter((l) => l.to === ME && l.word === 'proud').every((l) => l.seen), 'the received leaf is marked seen');
        await social(page, 'refresh'); await sleep(450);
        await bell().click();
        expect(await page.getByRole('dialog', { name: 'Notifications' }).getByText('Aiko sent you a leaf').count() === 0, 'a seen leaf does not come back');
        await page.keyboard.press('Escape');

        // Leaves from my grove: off stops delivery, quietly (nothing in the bell, no notice)
        await c.go('/settings?group=grove');
        await flip('Leaves from my grove');
        await page.waitForFunction(() => window.electronAPI.social.getMe().then((r) => r.me.leavesFrom === 'off'));
        const count = (await leaves()).length;
        const delivered = await fake(page, { actAs: 'aiko', do: 'leaf', args: { word: 'nice', kind: 'streak', targetId: 'week2' } });
        expect(delivered.delivered === false && (await leaves()).length === count, 'with leaves off nothing is delivered');
        await social(page, 'refresh'); await sleep(450);
        await bell().click();
        expect(await page.getByRole('dialog', { name: 'Notifications' }).getByText(/sent you a leaf/).count() === 0, 'and nothing shows in the bell');
        await page.keyboard.press('Escape');

        // No coins, no ledger rows for any social action
        const after = await ledger();
        expect(before.n === after.n && before.s === after.s, `reward_ledger unchanged by Grove (before ${before.n}/${before.s}, after ${after.n}/${after.s})`);
    }, { label: 'grove3', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });
}
