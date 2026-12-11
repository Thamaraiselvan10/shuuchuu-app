import { expect, makeTmp, rmTmp, launchApp, sleep } from '../lib.mjs';

export const id = 'offline';
export const title = 'Offline (rule 2): the blocker works, then flows 1-14 run with every non-local request blocked, then Grove pages (SOC-11) from the cache';

/** Set by flows.mjs: the other flows, so this one can replay them with the network blocked. */
export const others = [];

export async function run({ runFlow }) {
    // 1) The blocker itself: an outside request is cancelled and recorded (otherwise the rest proves nothing).
    const tmp = makeTmp('offline-check');
    try {
        const c = await launchApp({ tmp, offline: true });
        const res = await c.page.evaluate(() => fetch('https://example.com/ping').then(() => 'reached').catch(() => 'blocked'));
        expect(res === 'blocked', `an outside request is blocked (got ${res})`);
        const urls = await c.app.evaluate(() => globalThis.__blockedRequests || []);
        expect(urls.some((u) => u.includes('example.com')), 'the blocked request was recorded');
        await c.app.evaluate(() => { globalThis.__blockedRequests = []; });
        c.problems.length = 0;
        await c.close();
    } finally { rmTmp(tmp); }

    // 2) The real flows, offline. Any non-local request, console error or failed request fails the flow.
    const failures = [];
    for (const f of others) {
        try {
            await f.run({ runFlow: (fn, opts = {}) => runFlow(fn, { ...opts, offline: true, label: `offline-${f.id}` }) });
        } catch (e) { failures.push(`${f.id}: ${e.message}`); }
    }
    // 3) Grove (SOC-11): with the network blocked and the cloud unreachable, the Grove page, a person card and a shared goal show from the cache,
    //    say "Last updated" / offline, and raise no errors. (The fake auth backend and fake Grove world stand in for the cloud; no real account.)
    try {
        await runFlow(async (c) => {
            const { page } = c;
            const social = (fn, arg) => page.evaluate(([f, a]) => window.electronAPI.social[f](a), [fn, arg]);
            const fake = (cmd) => page.evaluate((x) => window.electronAPI.invoke('test-fake-social', x), cmd);
            const until = async (fn, what, ms = 15000) => {
                const t = Date.now();
                while (Date.now() - t < ms) { if (await fn()) return; await sleep(150); }
                throw new Error(`Expected: ${what}`);
            };
            await c.go('/');
            expect((await page.evaluate(() => window.electronAPI.auth.signIn({ email: 'existing@shuuchuu.test', password: 'password123' }))).ok, 'fake sign-in');
            expect((await social('startGrove', { displayName: 'Mira', avatar: 'mascot:fox' })).ok, 'start grove');
            expect((await social('growWith', { userId: 'fake-aiko' })).ok, 'grow with Aiko');
            await fake({ actAs: 'aiko', do: 'follow' });
            await social('respond', { userId: 'fake-aiko', accept: true });
            await fake({ actAs: 'aiko', do: 'goalInvite', args: { itemId: 'aiko-off-1', title: 'Offline goal', phases: [{ id: 'op1', title: 'Plan' }], steps: [{ id: 'os1', title: 'First step', phaseId: 'op1' }] } });
            await social('refresh'); await sleep(500);
            expect((await social('respondInvite', { itemId: 'aiko-off-1', accept: true })).ok, 'join the goal');
            await c.go('/grove');
            await page.getByTestId('grove-person').filter({ hasText: 'Aiko' }).waitFor();
            await c.go('/grove/fake-aiko'); // cache the card while online
            await page.getByTestId('grove-person-card').getByRole('heading', { name: 'Aiko' }).waitFor();
            await fake({ offline: true });
            await social('refresh');
            await until(async () => (await social('status')).state === 'offline', 'the engine says offline');
            await c.go('/grove');
            await page.getByTestId('grove-stale').waitFor();
            expect(await page.getByRole('button', { name: 'Add a friend' }).isDisabled(), 'Add a friend is disabled offline');
            await page.getByTestId('grove-person').filter({ hasText: 'Aiko' }).waitFor();
            await c.go('/grove/fake-aiko');
            await page.getByTestId('grove-person-card').getByRole('heading', { name: 'Aiko' }).waitFor();
            await c.go('/goals/aiko-off-1');
            await page.getByRole('heading', { name: 'Offline goal' }).waitFor();
            await page.getByTestId('shared-chip').waitFor();
            await page.getByRole('button', { name: 'First step', exact: true }).waitFor();
            expect(await page.getByRole('button', { name: 'Leave', exact: true }).isDisabled(), 'Leave is disabled offline');
            await c.assertClean('grove offline');
        }, { label: 'offline-grove', extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' } });
    } catch (e) { failures.push(`grove: ${e.message}`); }

    if (failures.length) throw new Error(`${failures.length} flow(s) failed offline\n${failures.join('\n')}`);
}
