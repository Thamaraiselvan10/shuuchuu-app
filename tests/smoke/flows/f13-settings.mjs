import fs from 'node:fs';
import path from 'node:path';
import { expect, sleep } from '../lib.mjs';

export const id = 'settings';
export const title = 'Settings: theme, accent, sections, backup and restore';

export async function run({ runFlow }) {
    await runFlow(async (c) => {
        const { page } = c;
        await c.go('/settings');
        await page.getByRole('heading', { name: 'General', exact: true }).waitFor();

        // Theme and accent
        await page.getByRole('radio', { name: 'Light', exact: true }).click();
        await sleep(300);
        const read = () => page.evaluate(() => ({ theme: localStorage.getItem('theme'), accent: localStorage.getItem('accent'), bg: getComputedStyle(document.body).backgroundColor, primary: getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim() }));
        const light = await read();
        expect(light.theme === 'light', `theme saved as light (got ${light.theme})`);
        await page.getByRole('radio', { name: 'Dark', exact: true }).click();
        await sleep(300);
        const dark = await read();
        expect(dark.theme === 'dark' && dark.bg !== light.bg, 'dark theme changes the page colour');
        await page.getByRole('radio', { name: /Neon Rain/ }).click();
        await sleep(300);
        const neon = await read();
        expect(neon.primary !== dark.primary && neon.accent, `accent changes the primary colour (${dark.primary} -> ${neon.primary})`);

        const flip = (label) => page.locator('label.st-switch').filter({ has: page.locator(`input[aria-label="${label}"]`) }).click();
        // Sections: switch rows hide sidebar items
        await page.getByRole('button', { name: 'Sections', exact: true }).click();
        const sidebarHas = (name) => page.locator('[data-tour="sidebar"]').getByRole('link', { name: new RegExp(name) }).count();
        expect(await sidebarHas('Extensions') === 1, 'Extensions is in the sidebar');
        await flip('Extensions in the sidebar');
        await sleep(400);
        expect(await sidebarHas('Extensions') === 0, 'switching it off hides Extensions');
        await flip('Extensions in the sidebar');
        await sleep(400);
        expect(await sidebarHas('Extensions') === 1, 'switching it on brings it back');
        expect(await sidebarHas('Level') === 1, 'Momentum entry is shown');
        await flip('Momentum rewards');
        await sleep(500);
        expect(await sidebarHas('Level') === 0, 'turning Momentum off hides it');
        await flip('Momentum rewards');
        await sleep(500);

        // UI-5 sounds: the Sound group, a sample plays without errors, and soundEnabled=false keeps everything silent
        await page.getByRole('button', { name: 'Sound', exact: true }).click();
        await page.getByRole('heading', { name: 'Sound', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Play a sample' }).first().click();
        await page.getByRole('button', { name: 'Play a sample' }).nth(3).click();
        const sound = await page.evaluate(async () => {
            let m;
            if (location.protocol === 'file:') return { skipped: true }; try { m = await import('/src/services/sound.js'); } catch { return { skipped: true }; } // built dist/ over file://
            const s = JSON.parse(localStorage.getItem('app-settings') || '{}');
            m.configureSound({ ...s, soundEnabled: false });
            const off = { play: m.play('timerEnd'), sample: m.play('timerEnd', { sample: true }), why: m.silenceReason('habitCheck') };
            m.configureSound({ ...s, soundEnabled: true, soundCategories: { focus: true, wins: true, notifications: true, ui: false } });
            return { ...off, uiOff: m.silenceReason('undo'), winsOn: m.silenceReason('habitCheck'), render: (await m.renderSoundBuffer('timerEnd')).duration };
        });
        if (!sound.skipped) {
            expect(sound.play === false && sound.sample === false && sound.why === 'off', `sounds off means silent (got ${JSON.stringify(sound)})`);
            expect(sound.uiOff === 'category' && sound.winsOn === null, 'Interface clicks are off by default, wins are on');
            expect(sound.render > 1.5, `the timer-end sound renders (${sound.render}s)`);
        }
        // FOCUS-9: the Focus sound list: built-ins as radios with a Built-in tag, no remove button, a music volume row
        await page.getByRole('button', { name: 'Focus & breaks', exact: true }).click();
        const rain = page.getByRole('radio', { name: /Soft rain/ });
        await rain.waitFor();
        expect(await rain.getAttribute('aria-checked') === 'true', 'Soft rain is the checked focus sound by default');
        expect(await page.getByRole('radiogroup', { name: 'Focus sound' }).getByText('Built-in', { exact: true }).count() === 12, 'twelve built-in sounds (8 lo-fi beats, 4 ambient) are tagged Built-in');
        expect(await page.getByRole('button', { name: 'Remove Soft rain' }).count() === 0, 'a built-in sound has no remove button');
        const picker = page.getByRole('radiogroup', { name: 'Focus sound' });
        expect(await picker.getByText('Lo-fi beats', { exact: true }).count() === 1 && await picker.getByText('Ambient', { exact: true }).count() === 1, 'the list has Lo-fi beats and Ambient headings');
        await page.getByRole('radio', { name: /Morning dew/ }).click();
        await sleep(300);
        const dew = await page.evaluate(() => JSON.parse(localStorage.getItem('app-settings') || '{}'));
        expect(dew.currentTrack?.id === 'builtin:lofi-dew' && !('src' in dew.currentTrack), 'Morning dew is stored as a reference, never the file');
        // FOCUS-10: every built-in renders offline; lo-fi sits near Soft rain in loudness and never peaks high
        const levels = await page.evaluate(async () => {
            let m;
            if (location.protocol === 'file:') return { skipped: true }; try { m = await import('/src/services/sound.js'); } catch { return { skipped: true }; }
            const ids = ['builtin:rain', 'builtin:brown', 'builtin:lofi', 'builtin:drone', 'builtin:lofi-dew', 'builtin:lofi-moss', 'builtin:lofi-window', 'builtin:lofi-lanterns', 'builtin:lofi-orchard', 'builtin:lofi-night', 'builtin:lofi-desk', 'builtin:lofi-lastlight'];
            const out = {};
            for (const id of ids) {
                const buf = await m.renderSoundscapeBuffer(id, 10);
                let sum = 0; let n = 0; let peak = 0;
                for (let ch = 0; ch < buf.numberOfChannels; ch += 1) {
                    const d = buf.getChannelData(ch);
                    for (let i = Math.floor(3 * buf.sampleRate); i < d.length; i += 1) { sum += d[i] * d[i]; n += 1; }
                    for (let i = 0; i < d.length; i += 1) peak = Math.max(peak, Math.abs(d[i]));
                }
                out[id] = { db: 20 * Math.log10(Math.sqrt(sum / n) || 1e-9), peak };
            }
            return out;
        });
        if (!levels.skipped) {
            const base = levels['builtin:rain'].db;
            const bad = Object.entries(levels).filter(([id, v]) => id.startsWith('builtin:lofi-') && (Math.abs(v.db - base) > 3 || v.peak > 0.4));
            expect(bad.length === 0, `lo-fi tracks are within 3 dB of Soft rain (${base.toFixed(1)} dB) and peak at most 0.4 (got ${JSON.stringify(bad)})`);
            expect(Object.values(levels).every((v) => v.peak > 0), 'every built-in sound renders audio');
        }
        await page.getByRole('radio', { name: /Brown noise/ }).click();
        await sleep(300);
        expect(await page.getByRole('radio', { name: /Brown noise/ }).getAttribute('aria-checked') === 'true', 'picking Brown noise checks it');
        expect(await page.getByLabel('Music volume').count() === 1, 'a Music volume row exists');
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('app-settings') || '{}'));
        expect(stored.currentTrack?.id === 'builtin:brown' && !('src' in stored.currentTrack), 'the choice is stored as a reference, never the file');
        // Old settings (no track, empty playlist) migrate to Soft rain on load
        await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('app-settings') || '{}'); s.currentTrack = null; s.playlist = []; localStorage.setItem('app-settings', JSON.stringify(s)); });
        await page.reload(); await page.waitForSelector('[data-tour="sidebar"]');
        const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem('app-settings') || '{}'));
        expect(migrated.currentTrack?.id === 'builtin:rain', `old settings migrate to Soft rain (got ${JSON.stringify(migrated.currentTrack)})`);
        await c.go('/settings');
        await page.getByRole('button', { name: 'General', exact: true }).click();

        // Backup and restore
        await c.sql("INSERT INTO tasks (id, title, created_at) VALUES ('t1', 'Backup me', datetime('now'))");
        await page.getByRole('button', { name: 'Privacy & data' }).click();
        const out = path.join(c.tmp, 'backup.json');
        await c.stubDialog('save', out);
        await page.getByRole('button', { name: 'Back up to a file' }).click();
        await page.getByText(/Backup saved/).waitFor({ timeout: 8000 });
        const file = JSON.parse(fs.readFileSync(out, 'utf8'));
        expect(file.tables.tasks?.length === 1 && file.tables.tasks[0].title === 'Backup me', 'backup file holds the task');
        expect(file.local && 'theme' in file.local, 'backup carries local settings (theme)');

        await c.sql("DELETE FROM tasks");
        await c.stubDialog('open', out);
        await page.getByRole('button', { name: 'Restore from a file' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Choose a backup file' }).click();
        await page.getByText(/Restored \d+ items/).first().waitFor({ timeout: 10000 });
        await page.waitForEvent('load', { timeout: 10000 }); // the app reloads itself after a restore
        await page.waitForSelector('[data-tour="sidebar"]');
        await sleep(500);
        const back = await c.sql('SELECT title FROM tasks');
        expect(back.length === 1 && back[0].title === 'Backup me', `restore brought the task back (got ${JSON.stringify(back)})`);

        // Bad file is refused without harm
        await c.go('/settings');
        await page.getByRole('button', { name: 'Privacy & data' }).click();
        const bad = path.join(c.tmp, 'bad.json');
        fs.writeFileSync(bad, 'not json');
        await c.stubDialog('open', bad);
        await page.getByRole('button', { name: 'Restore from a file' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Choose a backup file' }).click();
        await sleep(1200);
        expect((await c.sql('SELECT COUNT(*) AS n FROM tasks'))[0].n === 1, 'a bad file leaves the data alone');
        await c.assertClean('settings');
    });
}
