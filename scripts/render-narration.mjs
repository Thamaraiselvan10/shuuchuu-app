/*
 * render-narration.mjs (WELL-6, PLAN Q-5). DEV-ONLY: never part of the app or the installer.
 *
 * Renders the 20 fixed articles (src/data/articles.js) to audio with Kokoro (kokoro-js, Apache-2.0, runs fully offline
 * once the ~90 MB model is cached), one clip per block (h3 / p / li, the same order ArticleReader highlights), encodes
 * each to mono Opus in an .ogg at ~24 kbps with ffmpeg, and writes:
 *   public/narration/<articleId>-<blockIndex>.ogg   (public/ is copied into dist/ by Vite)
 *   src/data/narration.js                           (the manifest the reader uses)
 *
 * How to run (needs network ONCE, for the model download and the ffmpeg binary):
 *   npm i --no-save kokoro-js ffmpeg-static
 *   node scripts/render-narration.mjs                 # all articles
 *   node scripts/render-narration.mjs 1 4 7           # only these article ids (others kept from the existing manifest)
 *   node scripts/render-narration.mjs --voice af_bella --speed 0.95 --bitrate 24k
 * Re-run after editing an article. Without ffmpeg-static it uses an `ffmpeg` on PATH.
 * Voices: af_heart (default, warm), af_bella, af_nicole, am_michael, bf_emma ... see the kokoro-js README.
 * To go back to the system voice only, restore src/data/narration.js to `{ voice: null, clips: {} }` and empty public/narration/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'narration');
const manifestPath = path.join(root, 'src', 'data', 'narration.js');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const ids = args.filter((a, i) => /^\d+$/.test(a) && !args[i - 1]?.startsWith('--')).map(Number);
const VOICE = opt('voice', 'af_heart');
const SPEED = Number(opt('speed', 0.95));
const BITRATE = opt('bitrate', '24k');

const decode = (t) => t
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&mdash;/g, ' - ').replace(/&ldquo;|&rdquo;/g, '"');
const norm = (t) => t.replace(/\s+/g, ' ').trim();

/** The text of every h3 / p / li in document order. The same elements ArticleReader reads with querySelectorAll. */
const blocksOf = (html) => [...html.matchAll(/<(h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(m => norm(decode(m[2])));

/** Spoken form: "e.g." and similar read badly, so expand a few. */
const spoken = (t) => t.replace(/\be\.g\.,?/gi, 'for example,').replace(/\bi\.e\.,?/gi, 'that is,').replace(/\bvs\.?\b/gi, 'versus')
    .replace(/\s[-\u2013\u2014]\s/g, ', ');

const ffmpegBin = async () => {
    try { const m = await import('ffmpeg-static'); if (m.default) return m.default; } catch { /* use PATH */ }
    return 'ffmpeg';
};

const { articles } = await import(pathToFileURL(path.join(root, 'src', 'data', 'articles.js')).href);
let kokoro;
try { kokoro = await import('kokoro-js'); } catch {
    console.error('kokoro-js is not installed. Run: npm i --no-save kokoro-js ffmpeg-static');
    process.exit(1);
}
const ffmpeg = await ffmpegBin();
if (spawnSync(ffmpeg, ['-version']).status !== 0) { console.error('ffmpeg not found. Run: npm i --no-save ffmpeg-static'); process.exit(1); }

console.log('Loading Kokoro (the first run downloads the model, about 90 MB)...');
const tts = await kokoro.KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });

fs.mkdirSync(outDir, { recursive: true });
let manifest = { voice: VOICE, clips: {} };
if (ids.length) {
    try { manifest = (await import(pathToFileURL(manifestPath).href + `?t=${Date.now()}`)).narration; manifest.voice = VOICE; } catch { /* fresh */ }
}

let bytes = 0;
for (const a of articles) {
    if (ids.length && !ids.includes(a.id)) continue;
    const texts = blocksOf(a.content);
    manifest.clips[a.id] = [];
    for (let i = 0; i < texts.length; i++) {
        const text = texts[i];
        if (!text) { manifest.clips[a.id].push(null); continue; }
        const audio = await tts.generate(spoken(text), { voice: VOICE, speed: SPEED });
        // Raw float samples go straight into ffmpeg's stdin (no temp file).
        const pcm = Buffer.from(audio.audio.buffer, audio.audio.byteOffset, audio.audio.byteLength);
        const name = `${a.id}-${i}.ogg`;
        const r = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(audio.sampling_rate), '-ac', '1', '-i', 'pipe:0', '-ac', '1', '-ar', '24000', '-c:a', 'libopus', '-b:a', BITRATE, '-application', 'voip', path.join(outDir, name)], { input: pcm, maxBuffer: 1 << 28 });
        if (r.status !== 0) { console.error(String(r.stderr)); process.exit(1); }
        bytes += fs.statSync(path.join(outDir, name)).size;
        manifest.clips[a.id].push([name, text.length]);
    }
    console.log(`article ${a.id}: ${texts.length} clips`);
}

fs.writeFileSync(manifestPath, `/*
 * Narration manifest (WELL-6). GENERATED by scripts/render-narration.mjs, do not edit by hand.
 * clips[articleId][blockIndex] = [file in public/narration/, text length]. Block index is the position of the
 * h3 / p / li element in the article body (the same order ArticleReader highlights). The text length is a safety
 * check: if an article is edited later, a clip whose length no longer matches is ignored and the system voice reads that block.
 * Empty until the script has been run; the reader then uses the system voice.
 */
export const narration = ${JSON.stringify(manifest)};
`);
const total = fs.readdirSync(outDir).reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0);
console.log(`Done. Voice ${VOICE}. Total in public/narration: ${(total / 1048576).toFixed(1)} MB.`);
