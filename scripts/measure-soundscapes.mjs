// Loudness and sanity measurements for the built-in focus sounds (FOCUS-9, FOCUS-10).
// Renders every BUILTIN_TRACKS entry offline in the real Electron renderer (fresh temp data folder, never your
// real data; starts Vite on :5173 if it is not up) and prints, per track: RMS (dBFS, over the window), peak,
// the same before the bus compressor, the biggest sample-to-sample jump, and how far the lo-fi RMS is from Soft rain.
// Then renders a long song at a low rate to prove the bookkeeping does not grow (long-lived nodes stay constant).
//
//   node scripts/measure-soundscapes.mjs [--secs 12] [--from 3] [--minutes 4] [--json]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { launchApp, makeTmp, rmTmp, ROOT } from '../tests/smoke/lib.mjs';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : def; };
const secs = arg('secs', 12);
const from = arg('from', 3);
const minutes = arg('minutes', 4);
const asJson = process.argv.includes('--json');

const up = async () => { try { return (await fetch('http://localhost:5173/')).ok; } catch { return false; } };
let vite = null;
if (!(await up())) {
    vite = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')], { cwd: ROOT, stdio: 'ignore' });
    for (let i = 0; i < 60 && !(await up()); i += 1) await new Promise((r) => setTimeout(r, 500));
    if (!(await up())) { console.error('Vite did not start'); vite.kill(); process.exit(2); }
}

const tmp = makeTmp('measure');
let app;
try {
    app = await launchApp({ tmp });
    const result = await app.page.evaluate(async ({ secs, from, minutes }) => {
        const sound = await import('/src/services/sound.js');
        const kit = await import('/src/data/soundscapes.js');
        const scapes = await import('/src/services/soundscapes.js');
        const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
        const stats = (buf) => {
            const rate = buf.sampleRate; const a = Math.floor(from * rate);
            let sum = 0; let n = 0; let peak = 0; let maxJump = 0; const jumps = [];
            for (let c = 0; c < buf.numberOfChannels; c += 1) {
                const d = buf.getChannelData(c);
                for (let i = a; i < d.length; i += 1) {
                    sum += d[i] * d[i]; n += 1;
                    const ab = Math.abs(d[i]); if (ab > peak) peak = ab;
                    if (i > a) { const j = Math.abs(d[i] - d[i - 1]); if (j > maxJump) maxJump = j; if (j > 0.02) jumps.push(j); }
                }
            }
            return { rms: db(Math.sqrt(sum / n)), peak, maxJump, bigJumps: jumps.length };
        };
        const rows = [];
        for (const t of kit.BUILTIN_TRACKS) {
            const bus = stats(await sound.renderSoundscapeBuffer(t.id, secs));
            const raw = stats(await sound.renderSoundscapeBuffer(t.id, secs, { raw: true }));
            rows.push({ id: t.id, group: t.group, rmsDb: bus.rms, peak: bus.peak, rawRmsDb: raw.rms, rawPeak: raw.peak, maxJump: raw.maxJump, bigJumps: raw.bigJumps });
        }
        // Long render: long-lived nodes must not grow with the length of the song; one-shot nodes grow linearly (they free themselves).
        const proto = OfflineAudioContext.prototype;
        const counts = { n: 0 };
        const names = ['createGain', 'createOscillator', 'createBufferSource', 'createBiquadFilter', 'createStereoPanner', 'createWaveShaper'];
        const orig = names.map((k) => proto[k]);
        names.forEach((k, i) => { proto[k] = function (...a) { counts.n += 1; return orig[i].apply(this, a); }; });
        const impulse = (ctx, s) => { const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * s), ctx.sampleRate); for (let c = 0; c < 2; c += 1) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i += 1) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / ctx.sampleRate * 5.5); } return b; };
        const long = [];
        const lengths = [60, minutes * 60];
        for (const len of lengths) {
            const rate = 22050;
            const off = new OfflineAudioContext(2, rate * len, rate);
            const g = off.createGain(); g.connect(off.destination);
            counts.n = 0;
            const sc = scapes.buildSoundscape(off, 'builtin:lofi-desk', g, { makeImpulse: impulse, renderSecs: len, startBar: 0 });
            const buf = await off.startRendering();
            const d = buf.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 1) pk = Math.max(pk, Math.abs(d[i]));
            long.push({ seconds: len, longNodes: sc.longCount(), nodesCreated: counts.n, nodesPerMinute: Math.round(counts.n / (len / 60)), peak: pk });
        }
        names.forEach((k, i) => { proto[k] = orig[i]; });
        return { rows, long };
    }, { secs, from, minutes });
    if (asJson) { console.log(JSON.stringify(result, null, 2)); } else {
        const rain = result.rows.find((r) => r.id === 'builtin:rain');
        console.log(`RMS over ${from}-${secs} s (dBFS), peak, before-compressor values, biggest jump; vs Soft rain ${rain.rmsDb.toFixed(2)} dB (target for lo-fi: ${(rain.rmsDb - 1.5).toFixed(2)})`);
        for (const r of result.rows) {
            console.log(`${r.id.padEnd(24)} ${r.group.padEnd(8)} rms ${r.rmsDb.toFixed(2).padStart(7)}  peak ${r.peak.toFixed(3)}  raw rms ${r.rawRmsDb.toFixed(2).padStart(7)}  raw peak ${r.rawPeak.toFixed(3)}  jump ${r.maxJump.toFixed(3)} (>0.02: ${r.bigJumps})  delta ${(r.rmsDb - rain.rmsDb).toFixed(2)} dB`);
        }
        console.log('Long render (lo-fi Sunlit desk, intro included):');
        result.long.forEach((l) => console.log(`  ${l.seconds} s: long-lived nodes ${l.longNodes}, nodes created ${l.nodesCreated} (${l.nodesPerMinute}/min), peak ${l.peak.toFixed(3)}`));
    }
} finally {
    if (app) await app.close();
    rmTmp(tmp);
    if (vite) vite.kill();
}
