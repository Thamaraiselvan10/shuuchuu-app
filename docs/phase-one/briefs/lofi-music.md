# FOCUS-10: Lo-fi focus beats (procedural), with an optional slot for verified CC0 tracks

Brief for the developer agents. Planned 2026-12-11. Product answers are at the bottom (filled in after the user replies).

## Finding: public/music/ holds junk and unlicensed files that ship today

- `public/music/lofi.mp3` and `public/music/piano.mp3` (~155 KB each) are not audio. They are saved Internet Archive error HTML pages.
- `public/music/focus.mp3` (590 KB) has ID3 tags from a ringtone site ("Download From MobCup.Com.Co"). No licence; almost certainly copyrighted.
- Nothing references them. The only hit is `OLD_BUNDLED = /\/music\/(lofi|piano)\.mp3$/` in `src/utils/focusMusic.js:49`, which strips them from old saved playlists. Keep that migration.
- Vite copies `public/` into `dist/` and `build.files` includes `dist/**/*`, so the installer ships them.
- **Action (WP1):** delete all three. Add `public/music/README.md`: this folder only holds verified CC0 / public-domain files, listed in CREDITS.md.

## What exists today

- `src/services/sound.js`: the one AudioContext and music bus (gain, then compressor threshold -6 dB, ratio 4). Fades: in 1.6 s, pause 0.6 s, stop 1.2 s, swap 0.8 s. Pausing a built-in ramps down then releases the soundscape; resume rebuilds it. Music ignores Settings > Sound, quiet hours and the focus-session rule (own switch). User MP3s play through one `Audio` element.
- `src/services/soundscapes.js`: `buildSoundscape(ctx, id, out, {makeImpulse})`, recipes and helpers (`loopSource`, `filter`, `gain`, `lfo`, `reverbSend`, `burst`), lookahead scheduler (250 ms setInterval filling 2 s ahead; `stop()` clears it). Recipes target about -18 dBFS before music volume.
- `main.js:209` sets `backgroundThrottling: false`, so the scheduler runs while minimised.
- `src/data/soundscapes.js`: `BUILTIN_TRACKS` (4 entries).
- `src/utils/focusMusic.js`: `resolveTrack`, `allTracks`, `trackRef`, `migrateMusic`. Imports `'../data/soundscapes'` without extension (plain Node cannot import it).
- UI: `src/pages/Timer.jsx:465-474` `<select>` with "Built-in" / "Yours" optgroups; `src/components/settings/controls.jsx:147` `MusicBlock` radio list with "Built-in" / "Yours" tag; `settingsRows.jsx:304-318` rows `music-on`, `music`, `music-volume`.
- `currentTrack` and `playlist` are in `DEVICE_ONLY_KEYS` (`src/utils/settingsSync.js:15`).
- Smoke: `f04-focus.mjs:24-50` (default Soft rain, playing, paused, Ctrl+M, stopped); `f13-settings.mjs:66-83` expects exactly 4 "Built-in" tags (line 71, will change) plus migration check and a render check importing `/src/services/sound.js` (skipped over `file://`).
- Next free ID: FOCUS-10.

## Decision: C (hybrid), built as procedural lo-fi now + optional empty CC0 slot

Procedural: zero licence risk, 0 bytes, never repeats the same way, offline. Recorded CC0 files: best sound, but many "CC0 lo-fi" uploads sample copyrighted records and Claude cannot verify licences; the user would download and verify each (source URL, uploader, exact licence CC0-1.0 or PDM-1.0, date, PDF/screenshot). Not acceptable for the installer: Pixabay Content License, YouTube Audio Library, "free for personal use", ringtone sites. Format: Ogg Opus 96 kbps (precedent: `public/narration/*.ogg`).

## Design

### Track IDs and catalog
- New IDs: `builtin:lofi-<slug>`. Existing IDs unchanged; `builtin:lofi` ("Lo-fi pad") stays in Ambient.
- Compare IDs by equality only. Code comment: never `startsWith('builtin:lofi')`.
- No settings migration: IDs are only added, `resolveTrack` falls back to Soft rain for unknown IDs, `currentTrack` is device-only. `DEFAULT_SETTINGS` and `migrateMusic` unchanged.

| id | name | blurb | BPM / key | Feel |
|---|---|---|---|---|
| builtin:lofi-dew | Morning dew | Bright keys, a gentle beat | 76, F | Fmaj9 Em7 Dm9 Cmaj7; Rhodes, rimshot, light hats, sparse kalimba lead |
| builtin:lofi-moss | Moss and tea | Brushed drums and warm chords | 72, D dorian | Dm9 G13 Cmaj9 Am7; felt keys, brush snare, 58% swing |
| builtin:lofi-window | Window seat | Rain on the glass, slow keys | 70, Ab | Dbmaj9 Cm7 Bbm9 Eb13sus; Rhodes plus quiet rain layer |
| builtin:lofi-lanterns | Paper lanterns | A music box over a soft groove | 82, A minor | Am9 Dm9 G13 Cmaj7 / Fmaj7 E7b9; music-box lead |
| builtin:lofi-orchard | Slow orchard | Half-time, deep and unhurried | 68, Eb | Ebmaj9 Gm7 Abmaj7 Bb7sus; half-time drums, bass glides |
| builtin:lofi-night | Night garden | Dark and quiet, crickets far off | 66, C# minor | C#m9 F#m9 Bmaj7 Emaj7; low-pass 2.6 kHz, rare cricket chirps |
| builtin:lofi-desk | Sunlit desk | A little more lift for busy work | 86, G | Gmaj9 Bm7 Em9 Cmaj9 / Am9 D9sus; 16th hats, plucked lead |
| builtin:lofi-lastlight | Last light | Sparse and soft, for winding down | 74, Bb | Gm9 Cm9 F13 Bbmaj9; no hats, longer reverb |

- `BUILTIN_TRACKS` entries gain `group: 'ambient' | 'lofi'`; existing 4 are `'ambient'`.
- Picker order: "Lo-fi beats" (8), "Ambient" (4), "Yours", then "Included" (only if the CC0 slot is on).

### Pure layer (no WebAudio; Node-checkable)
All imports in these files use explicit `.js` extensions so `node scripts/check-*.mjs` can load them.

- `src/data/lofiTracks.js` exports `LOFI_TRACKS`. Entry fields: `id, name, blurb, group:'lofi', seed, bpm, swing (0.5-0.62), key, progressions: [[chord symbols], ...]` (A and B sections); `drums: { family: 'boombap'|'halftime'|'laidback'|'sparse', kick, snare, hat }` as 16-step strings plus `ghostProb, hatSkipProb, fillEvery`; `keys: 'rhodes'|'felt'`, `comp: 'whole'|'push'|'stabs'`; `lead: null|'kalimba'|'bell'|'musicbox'|'pluck'`, `leadDensity`; `bass: 'root'|'rootFifth'|'glide'`; `texture: { vinyl, rain, crickets }`; `tone: { lowpass, lfoDepth, wowCents, drive, reverb }`; `trimDb` (calibrated in WP2).
- `src/utils/lofiPlan.js` exports:
  - `rng(seed)` (mulberry32), `hashSeed(...ints)`.
  - `parseChord('Dm9') -> { root, intervals }`: maj7/9, m7/9/11, 7, 9, 13, sus, b9/b13, m7b5.
  - `voiceChord(chord, prevVoicing)`: rootless, 4 notes in MIDI 48-74, inversion with least movement from previous chord.
  - `songForm(cycle)`: 32-bar cycle: intro 2 (first cycle only; keys and vinyl), A 8, A' 8, B 8 (second progression, thinner hats), breakdown 4 (no drums, filter dip), ending on a turnaround.
  - `planBar(recipe, absBar, startCycle) -> { section, chord, events[] }`; event `{ step (0-15), offset (s), inst: 'kick'|'snare'|'hat'|'bass'|'keys'|'lead'|'fill', midi?, vel (0..1), dur (beats) }`. Randomness only from `rng(hashSeed(recipe.seed, cycle, bar))` (deterministic). Each cycle varies inversions, lead motifs (2-bar motif from chord-tone pentatonic, repeated with variation), ghost notes, fills; the track keeps its character.
  - `stepTime(step, bpm, swing)`: swing on odd 16ths, ±8 ms seeded humanising.
  - `MAX_EVENTS_PER_BAR = 48`.
- `src/data/soundscapes.js`: `BUILTIN_TRACKS = [...LOFI_TRACKS.map(pick id,name,blurb,type,group), ...AMBIENT]`. Expose lo-fi entries only in WP2.
- `src/utils/focusMusic.js`: import `'../data/soundscapes.js'`; add `trackGroups(playlist) -> [{ key:'lofi', label:'Lo-fi beats', tracks }, { key:'ambient', label:'Ambient', ... }, { key:'yours', label:'Yours', ... }]`, empty groups removed. Both UIs use it.

### Engine: `src/services/lofiEngine.js` (WebAudio; imported only by soundscapes.js)
UI-5: never creates an AudioContext or Audio element. Receives `ctx` and a kit from `buildSoundscape`.

Refactor `buildSoundscape`: move helpers into `kit = { ctx, bus, gain, filter, lfo, loopSource, burst, reverbSend, between, addLong, addTick }`; `if (LOFI_BY_ID[id]) buildLofi(kit, recipe) else <existing recipes>`. `stop()` and the scheduler stay in one place. Existing vinyl hiss/tick moves to shared `kit.vinyl(amount)` (Lo-fi pad and beats). Rain body moves to `kit.rain(level)`; Window seat reuses it.

Scheduler: reuse the 2 s lookahead filled every 250 ms. The lo-fi tick keeps `nextBarTime`, `absBar`, plans whole bars:
```
while (nextBarTime < upTo) { schedule(planBar(recipe, absBar, startCycle), nextBarTime); nextBarTime += 4 * 60 / bpm; absBar++ }
```
`startCycle = Math.floor(Math.random() * 64)`. Intro only at the very start of a build. Resume after pause rebuilds with a fresh short intro (fine).

Instruments (every note: short attack ramp, exponential release; no clicks):
- Rhodes (FM): carrier sine f + modulator sine f×1 with gain f×index; index envelope 1.6 → 0.25 over 0.7 s. Tine partial sine f×4, gain 0.04, decay 0.15 s. Amp: 6 ms attack, decay to 35% over 1.8 s, hold to chord end, 0.4 s release. Strum 10-25 ms. Keys bus: 3.5 Hz StereoPanner LFO, depth 0.25.
- Felt keys: sine + 0.25 sine at 2f, 20 ms attack, short decay, low-pass 1.8 kHz.
- Lead voices: reuse `VOICES` from `data/soundKit.js` (`kalimba`, `bell`, `soft`); add `musicbox` and `pluck` (triangle, filter env 3 kHz → 600 Hz).
- Bass: sine + triangle at 0.18, low-pass 380 Hz; roots/fifths/glides in E1-E2, 90% legato.
- Kick: sine 115 → 46 Hz over 90 ms, amp decay 0.38 s, plus 4 ms noise click low-passed 1.2 kHz.
- Snare/rim: `burst` through band-pass 1.8 kHz (Q 0.8), decay 160 ms + triangle body 185 Hz decay 60 ms. Brush: decay 280 ms, lower Q. Rim: short band-pass 1.1 kHz.
- Hats: `burst` through high-pass 7 kHz, decay 25-45 ms, vel 0.2-0.5.
- Drum bus: low-pass 4.5 kHz → WaveShaper (tanh, drive 1.5, oversample '2x').
- Sidechain feel: `duck` gain on keys+bass+lead bus; on each kick `setValueAtTime(1,t); linearRamp(0.72,t+0.01); setTarget(1,t+0.02,0.09)`.
- Tape wobble: shared `wowDepth` gain (5-12 cents) fed by 0.45 Hz sine + 0.07 Hz drift sine → `.detune` of every pitched oscillator.
- Textures: `kit.vinyl(texture.vinyl)`, `kit.rain(...)` for Window seat, crickets = `burst`s band-pass 4.6 kHz in groups of 3 every 4-9 s, panned.

Master chain per track: `mix` gain = `dbToGain(trimDb)` → low-pass `tone.lowpass` (2.6-4.5 kHz, Q 0.5) moved by 0.05 Hz LFO ±`lfoDepth` → WaveShaper tape (gentle tanh) → high-pass 35 Hz → `bus`, with reverb send (`makeImpulse` 2.2 s, `tone.reverb` 0.12-0.25).

Gain staging (before music volume): keys note 0.08 (4-note chord ≈ 0.22), bass 0.16, kick 0.28, snare 0.11, hats 0.025, lead 0.06, vinyl hiss 0.012. Target RMS ≈ Soft rain − 1.5 dB; peak ≤ 0.35 so the bus compressor barely acts.

CPU: ~45 short-lived nodes per bar (~15/s). No worklets; only the cached noise buffer. Target < 3% renderer CPU.

Behaviour (no change to sound.js policy): fades from sound.js; volume via `musicSetVolume`; quiet hours / Settings > Sound / focus-session rule do NOT apply to music (FOCUS-9 decision; do not add checks); mini/capture windows never play music. `stop(at)` clears the interval; scheduled one-shots play into a bus that ramps to 0 and disconnects 600 ms later; long nodes register via `addLong`.

Offline render for tests: `buildSoundscape(ctx, id, out, { makeImpulse, renderSecs })` runs ticks once up to `renderSecs` with no setInterval. `sound.js` gets `renderSoundscapeBuffer(id, secs = 12)` using `OfflineAudioContext(2, 44100*secs, 44100)`; add to the default export beside `renderSoundBuffer`.

### Picker UI
- `Timer.jsx:465`: map `trackGroups(playlist)` to `<optgroup label=...>`; keep "(default)" suffix and the blurb line.
- `controls.jsx` `MusicBlock`: group headings `<li role="presentation" className="st-track-group">` (styled in `settings.css`); icons `Headphones` (lo-fi), `Waves` (ambient). Tag text stays "Built-in" for every procedural track.
- `settingsRows.jsx:304-306` `music` desc: "Lo-fi beats and calm sounds made in the app; they work offline and never repeat the same way. Add your own MP3s; they stay on this computer." Keywords add `lofi beats chill study hip hop jazz`.

### Optional CC0 slot (WP3, only if the user said yes)
- `src/data/bundledMusic.js`: `export const BUNDLED_TRACKS = []`. Shape `{ id:'bundled:<slug>', name, blurb, group:'lofi', file:'music/<slug>.ogg', credit:{ title, artist, sourceUrl, licence:'CC0-1.0'|'PDM-1.0', retrieved:'YYYY-MM-DD' } }`.
- `focusMusic.js`: `resolveTrack`/`allTracks` include bundled entries with `src: './' + file`; `trackRef` type `'bundled'`; `trackGroups` adds "Included".
- `sound.js`: no change (track has `src`; plays and loops via the existing Audio element).
- `public/music/CREDITS.md` one block per file (ships in dist, like `public/fonts/Caveat-OFL.txt`). Settings > Help & about `about` row (`settingsRows.jsx:421`) shows "Music credits" when the list is non-empty.
- Licence evidence: `docs/licences/music/<slug>.pdf` (repo, not dist).
- `scripts/check-bundled-music.mjs`: licence in `['CC0-1.0','PDM-1.0']`, URL, date, file exists, matching CREDITS.md block; total `public/music` ≤ 15 MB; no file in `public/music` without an entry (README.md and CREDITS.md excepted).

## Work packages (sequential, one developer agent each)

### WP1: FOCUS-10 (1/3): pure planner, catalog data, cleanup
- Create `src/data/lofiTracks.js` (8 recipes, `trimDb: 0`), `src/utils/lofiPlan.js`, `scripts/check-lofi-plan.mjs` (style of `scripts/check-onboarding-rules.mjs`, `node:assert/strict`), `public/music/README.md`.
- Modify `src/data/soundscapes.js` (add `group: 'ambient'` to the 4; do not add lo-fi entries yet), `src/utils/focusMusic.js` (`.js` import, `trackGroups`).
- ~~Delete `public/music/focus.mp3`, `lofi.mp3`, `piano.mp3`.~~ Already deleted 2026-12-11 at the user's request (not committed). The `public/music/` folder is now empty; still add the README.
- Docs: TODO.md `- [~] **FOCUS-10 Lo-fi focus beats.**` above FOCUS-9; PLAN.md FOCUS-10 row after FOCUS-9 (Partial); WEB_PORT_LOG.md entry "FOCUS-10 (1/3)" (portable; web app should delete the same three files).
- Acceptance: `node scripts/check-lofi-plan.mjs` asserts: unique ids with `builtin:lofi-` prefix, no clash with existing ids; BPM 60-90; every chord parses; voicings in MIDI 48-74, chord tones only, top voice moves ≤ 7 semitones; deterministic; events step 0-15, vel 0-1, ≤ 48 per bar; intro and breakdown bars have no kick/snare/hat; odd-16th swing offset = `(swing-0.5)*2*sixteenth` ±8 ms; lead notes in key scale; two tracks differ over bars 0-7; cycles 0-3 give 4 distinct 32-bar hashes; `trackGroups` drops empty groups and puts lo-fi first. `npx vite build` (PowerShell) passes and `dist/music/` has no MP3s. Smoke 4 and 13 still pass.

### WP2: FOCUS-10 (2/3): engine, wiring, loudness calibration
- Create `src/services/lofiEngine.js`.
- Modify `src/services/soundscapes.js` (kit refactor, shared vinyl/rain, lo-fi dispatch, `renderSecs`, header comment on chain and gain staging), `src/services/sound.js` (`renderSoundscapeBuffer`, header comment), `src/data/soundKit.js` (`musicbox`, `pluck`), `src/data/soundscapes.js` (expose 8 lo-fi entries first), `src/data/lofiTracks.js` (calibrated `trimDb`).
- Calibration: render each built-in 12 s offline; RMS over 3-12 s and peak; set `trimDb` so each lo-fi track = Soft rain RMS − 1.5 dB (±1 dB), peak ≤ 0.35. Record measured numbers in the `lofiTracks.js` header comment. (A Node or Playwright-driven script is fine for measuring, since agents cannot listen.)
- Sanity (agent cannot listen; check numerically): no discontinuities at note boundaries (all envelopes ramp), node count bounded over a long offline render.
- Docs: CLAUDE.md layout lines for `services/lofiEngine.js` (only imported by soundscapes.js), `data/lofiTracks.js`, `utils/lofiPlan.js`; UI-5 note "the lo-fi engine receives ctx; never creates one". WEB_PORT_LOG entry (2/3); web note: hidden-tab timer throttling is survived by the 2 s lookahead; audible tabs are exempt from intensive throttling.
- Acceptance: WP1 check passes; smoke 13 render check passes; every lo-fi track within ±2.5 dB of target, peak ≤ 0.35; picking a lo-fi track and starting a session plays it; `npx vite build` passes.

### WP3: FOCUS-10 (3/3): grouped picker, smoke, docs (+ CC0 slot if yes)
- Modify `src/pages/Timer.jsx` (optgroups), `src/components/settings/controls.jsx` + `settings.css` (group headings), `settingsRows.jsx` (desc, keywords), `focus.css` if needed.
- `tests/smoke/flows/f04-focus.mjs` (after line 28): optgroups "Lo-fi beats" and "Ambient" exist; `selectOption('builtin:lofi-dew')` while running; wait `data-music-state="playing"`; pause → `paused`; resume → `playing`; switch back to `builtin:rain`.
- `f13-settings.mjs`: line 71 count = number of built-ins (12); headings "Lo-fi beats" and "Ambient"; pick Morning dew and assert stored ref `builtin:lofi-dew` without `src`; `page.evaluate` importing `/src/services/sound.js`, render each built-in 10 s with `renderSoundscapeBuffer`, lo-fi RMS within ±3 dB of Soft rain and peak ≤ 0.4; skip over `file://`.
- If CC0 slot is yes: build it (see above).
- Docs: TODO.md `[x]` with date, "Smoke 4 and 13 cover it"; PLAN.md row Done; CLAUDE.md note on `public/music/` if the slot is in; WEB_PORT_LOG (3/3).
- Acceptance: `npm run test:smoke -- 4 13`, `npm run test:smoke -- --offline 4 13`, `npx vite build` (PowerShell), `npm run test:smoke -- --dist 4 13` (render check skips), `node scripts/check-lofi-plan.mjs` (+ bundled check) all pass.

## Product answers

Answered 2026-12-11:
- Q1 default sound: **keep Soft rain**. Do not change `DEFAULT_SETTINGS`, `migrateMusic` or the default in `utils/focusMusic.js`.
- Q2 CC0 slot: **no, generated tracks only**. Skip the whole "Optional CC0 slot" section in WP3 (no bundledMusic.js, no CREDITS.md, no check-bundled-music script). `public/music/README.md` should then say the folder is intentionally empty: built-in music is generated in code, and no audio file may be added without a verified CC0/public-domain licence.
