import { expect, makeTmp, rmTmp, launchApp } from '../lib.mjs';

export const id = 'offline';
export const title = 'Offline (rule 2): the blocker works, then flows 1-14 run with every non-local request blocked';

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
    if (failures.length) throw new Error(`${failures.length} flow(s) failed offline\n${failures.join('\n')}`);
}
