/*
 * npm run test:smoke  [flow names or numbers, e.g.  tasks focus 5]   [--offline] [--dist] [--exe "<Shuuchuu.exe>"]  (BETA step 2/3)
 * Runs each flow on its own fresh temp data folder. Uses the Vite dev server on :5173 (starts one if needed).
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT, runFlow, sleep } from './lib.mjs';
import { FLOWS } from './flows.mjs';

const args = process.argv.slice(2);
const forceOffline = args.includes('--offline');
// --exe "<path to Shuuchuu.exe>": run against the INSTALLED app (REL-0 step 3). Always on a fresh temp data folder.
const exeAt = args.indexOf('--exe');
const exePath = exeAt >= 0 ? args[exeAt + 1] : null;
if (exeAt >= 0 && (!exePath || exePath.startsWith('--'))) { console.error('--exe needs a path to the installed Shuuchuu.exe'); process.exit(2); }
if (exePath) process.env.SHUUCHUU_EXE = path.resolve(exePath);
const dist = args.includes('--dist') || Boolean(exePath); // run against the built dist/ over file:// (run `npx vite build` first)
if (dist) process.env.SHUUCHUU_DIST = '1';
const picks = args.filter((a, i) => !a.startsWith('--') && !(exeAt >= 0 && i === exeAt + 1));

const up = async () => { try { return (await fetch('http://localhost:5173/')).ok; } catch { return false; } };

let vite = null;
if (!dist && !(await up())) {
    console.log('Starting Vite on :5173 ...');
    vite = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')], { cwd: ROOT, stdio: 'ignore' });
    for (let i = 0; i < 60 && !(await up()); i++) await sleep(500);
    if (!dist && !(await up())) { console.error('Vite did not start'); vite.kill(); process.exit(2); }
}

const selected = FLOWS.filter((f, i) => !picks.length || picks.some((p) => String(i + 1) === p || f.id === p));
const results = [];
for (const f of selected) {
    const t0 = Date.now();
    let status = 'PASS'; let detail = '';
    try {
        await f.run({ runFlow: (fn, opts = {}) => runFlow(fn, { label: f.id, ...(forceOffline ? { offline: true } : {}), ...opts }) });
    } catch (e) { status = 'FAIL'; detail = e.message; }
    results.push({ ...f, status, detail, secs: ((Date.now() - t0) / 1000).toFixed(1) });
    console.log(`${status}  ${String(FLOWS.indexOf(f) + 1).padStart(2)}. ${f.id.padEnd(10)} ${((Date.now() - t0) / 1000).toFixed(1)}s${detail ? '\n      ' + detail.replace(/\n/g, '\n      ') : ''}`);
}
if (vite) vite.kill();
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} flows passed${forceOffline ? ' (network blocked)' : ''}`);
process.exit(failed ? 1 : 0);
