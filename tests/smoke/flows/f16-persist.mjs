import { expect, makeTmp, rmTmp, launchApp } from '../lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

export const id = 'persist';
export const title = 'Persistence: data written through sql.js survives closing and relaunching on the same folder';

export async function run() {
    const tmp = makeTmp('persist');
    try {
        let c = await launchApp({ tmp });
        await c.sql("INSERT INTO tasks (id, title, created_at) VALUES ('t-persist', 'Survives a relaunch', datetime('now'))");
        await c.sql("INSERT INTO app_meta (key, value) VALUES ('persist_probe', ?)", [JSON.stringify({ n: 42 })]);
        await c.assertClean('first launch');
        await c.close();
        const dbFile = path.join(tmp, 'productivity.db');
        expect(fs.existsSync(dbFile) && fs.statSync(dbFile).size > 1000, 'productivity.db was written to the data folder');

        c = await launchApp({ tmp });
        const t = await c.sql("SELECT title FROM tasks WHERE id = 't-persist'");
        expect(t?.[0]?.title === 'Survives a relaunch', 'the task is still there after relaunch');
        expect((await c.meta('persist_probe'))?.n === 42, 'app_meta survived the relaunch');
        await c.go('/tasks');
        await c.page.locator('[data-tour="sidebar"]').waitFor({ timeout: 8000 });
        await c.assertClean('relaunch');
        await c.close();
    } finally { rmTmp(tmp); }
}
