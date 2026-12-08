/*
 * App sounds (UI-5, FOCUS-7). One place for every sound: play('timerEnd').
 * Made in code with WebAudio, so nothing is bundled and nothing is fetched (offline first).
 * The notes live in data/soundKit.js. This file is the engine and the rules.
 *
 * Rules (checked in play): Settings > Sound on and volume above zero; the sound's category is on
 * (Interface clicks are off by default); not in quiet hours; during a focus session only Focus
 * sounds play; at most one sound per 150 ms (a higher-priority sound may still go); the same sound
 * never stacks on itself. "Play a sample" ({ sample: true }) skips the category, quiet-hours and
 * focus-session checks but still obeys the master switch and volume.
 *
 * Safety: every sound goes through a compressor and a master gain, notes have 3 to 30 ms attacks
 * and exponential decays (no clicks), and a short reverb is made from a generated impulse.
 * Only the main window plays sounds. The mini timer window sends commands to it, so the
 * timer-end sound plays exactly once.
 */
import { SOUNDS, VOICES, DEFAULT_SOUND_CATEGORIES, noteFreq } from '../data/soundKit';
import { isQuietNow } from '../utils/quietHours';

const MASTER = 0.9;       // headroom: volume 1 is still safe
const RATE_LIMIT_MS = 150;
const FLOOR = 0.0001;

let current = null;       // settings pushed by SettingsContext
export const configureSound = (settings) => { current = settings || null; };

const settingsNow = () => {
    if (current) return current;
    try { return JSON.parse(localStorage.getItem('app-settings') || '{}'); } catch { return {}; }
};

/* ---------- Graph ---------- */

const makeImpulse = (ctx, secs = 1.1) => {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * secs);
    const buf = ctx.createBuffer(2, len, rate);
    let seed = 20240607;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };
    for (let ch = 0; ch < 2; ch += 1) {
        const data = buf.getChannelData(ch);
        let y = 0;
        for (let i = 0; i < len; i += 1) {
            y += (rnd() - y) * 0.4; // one-pole smoothing darkens the tail: a warm room, not a hiss
            data[i] = y * Math.exp((-i / rate) * 5.5) * Math.min(1, i / (rate * 0.008));
        }
    }
    return buf;
};

const makeBus = (ctx, volume) => {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.25;
    const master = ctx.createGain();
    master.gain.value = volume * MASTER;
    comp.connect(master); master.connect(ctx.destination);
    const dry = ctx.createGain(); dry.connect(comp);
    const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx);
    const wetIn = ctx.createGain(); wetIn.connect(conv); conv.connect(comp);
    return { dry, wetIn, master };
};

/* ---------- Voices ---------- */

const pluck = (ctx, bus, send, ev, t0) => {
    const voice = VOICES[ev.voice] || VOICES.kalimba;
    const f = noteFreq(ev.n);
    const t = t0 + ev.t;
    voice.partials.forEach((p, i) => {
        const dec = Math.max(0.05, ev.d * p.d);
        const doubled = i === 0;
        const peak = 0.34 * ev.v * p.g * (doubled ? 0.6 : 1);
        const g = ctx.createGain();
        g.gain.setValueAtTime(FLOOR, t);
        g.gain.linearRampToValueAtTime(peak, t + voice.attack);
        g.gain.exponentialRampToValueAtTime(FLOOR, t + voice.attack + dec);
        g.connect(bus.dry); g.connect(send);
        (doubled ? [-voice.det, voice.det] : [0]).forEach((cents) => {
            const o = ctx.createOscillator();
            o.type = 'sine';
            o.detune.value = cents;
            if (ev.glide && i === 0) {
                o.frequency.setValueAtTime(f / ev.glide, t);
                o.frequency.exponentialRampToValueAtTime(f * p.r, t + 0.07);
            } else {
                o.frequency.value = f * p.r;
            }
            o.connect(g);
            o.start(t);
            o.stop(t + voice.attack + dec + 0.05);
        });
    });
};

const SWEEP_TIME = { pop: 0.07, rise: 0.11, thud: 0.25 };

const sweep = (ctx, bus, send, ev, t0) => {
    const t = t0 + ev.t;
    const [from, to] = ev.sweep;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + (SWEEP_TIME[ev.shape] || 0.08));
    const peak = 0.5 * ev.v;
    g.gain.setValueAtTime(FLOOR, t);
    if (ev.shape === 'rise') {
        // the reverse blip: swells up, then stops quickly
        g.gain.linearRampToValueAtTime(peak, t + ev.d);
        g.gain.linearRampToValueAtTime(FLOOR, t + ev.d + 0.025);
    } else {
        g.gain.linearRampToValueAtTime(peak, t + (ev.shape === 'thud' ? 0.008 : 0.004));
        g.gain.exponentialRampToValueAtTime(FLOOR, t + ev.d);
    }
    o.connect(g); g.connect(bus.dry); g.connect(send);
    o.start(t);
    o.stop(t + ev.d + 0.06);
};

const schedule = (ctx, bus, def, t0) => {
    const send = ctx.createGain();
    send.gain.value = def.wet;
    send.connect(bus.wetIn);
    def.events.forEach((ev) => (ev.sweep ? sweep(ctx, bus, send, ev, t0) : pluck(ctx, bus, send, ev, t0)));
};

/* ---------- Playing ---------- */

let ctx = null;
let bus = null;
let idleTimer = null;
let busyUntil = 0;
let lastAt = 0;
let lastPri = 0;
let protectUntil = 0;
const playingUntil = {};

const ensure = () => {
    if (ctx && ctx.state !== 'closed') return true;
    const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!Ctx) return false;
    ctx = new Ctx({ latencyHint: 'interactive' });
    bus = makeBus(ctx, 0.5);
    return true;
};

/** Why a sound would stay silent right now (or null). Exported for the smoke test. */
export const silenceReason = (name, opts = {}) => {
    const def = SOUNDS[name];
    if (!def) return 'unknown';
    const s = settingsNow();
    if (s.soundEnabled === false) return 'off';
    if (!(Number(s.soundVolume ?? 0.5) > 0)) return 'volume';
    if (opts.sample) return null;
    const cats = { ...DEFAULT_SOUND_CATEGORIES, ...(s.soundCategories || {}) };
    if (cats[def.cat] !== true) return 'category';
    if (isQuietNow(s.notifications?.quiet)) return 'quiet';
    if (def.cat !== 'focus') {
        try {
            const inSession = ['running', 'paused'].includes(localStorage.getItem('focus_mode'))
                && (localStorage.getItem('focus_session_type') || 'focus') === 'focus';
            if (inSession) return 'session';
        } catch { /* no storage */ }
    }
    return null;
};

/** Play one named sound. Returns true when it was started. Never throws. */
export const play = (name, opts = {}) => {
    try {
        if (silenceReason(name, opts)) return false;
        const def = SOUNDS[name];
        const now = Date.now();
        if ((playingUntil[name] || 0) > now) return false;                       // never stack the same sound
        if (now - lastAt < RATE_LIMIT_MS && def.pri <= lastPri) return false;    // one sound per 150 ms
        if (now < protectUntil && def.pri < 3) return false;                      // never talk over a timer end or an error
        if (!ensure()) return false;
        const volume = Math.min(1, Math.max(0, Number(settingsNow().soundVolume ?? 0.5)));
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        bus.master.gain.setTargetAtTime(volume * MASTER, ctx.currentTime, 0.01);
        schedule(ctx, bus, def, ctx.currentTime + 0.03);
        lastAt = now; lastPri = def.pri;
        playingUntil[name] = now + def.len * 1000;
        if (def.pri >= 3) protectUntil = now + def.len * 1000;
        busyUntil = Math.max(busyUntil, now + (def.len + 0.5) * 1000);
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            if (ctx && Date.now() >= busyUntil && ctx.state === 'running') ctx.suspend().catch(() => {});
        }, def.len * 1000 + 1600);
        return true;
    } catch {
        return false;
    }
};

/* ---------- Rendering to a file (offline) ---------- */

/** Render one sound to an AudioBuffer with an OfflineAudioContext (no speakers needed). */
export const renderSoundBuffer = (name, { volume = 0.8 } = {}) => {
    const def = SOUNDS[name];
    const rate = 44100;
    const off = new OfflineAudioContext(2, Math.ceil(rate * (def.len + 1.4)), rate);
    schedule(off, makeBus(off, volume), def, 0.02);
    return off.startRendering();
};

/** 16-bit PCM WAV bytes for an AudioBuffer. */
export const bufferToWav = (buf) => {
    const ch = buf.numberOfChannels;
    const len = buf.length;
    const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i += 1) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); str(8, 'WAVEfmt ');
    out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
    out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true);
    out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, len * ch * 2, true);
    const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
    let o = 44;
    for (let i = 0; i < len; i += 1) {
        for (let c = 0; c < ch; c += 1) {
            const s = Math.max(-1, Math.min(1, data[c][i]));
            out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            o += 2;
        }
    }
    return new Uint8Array(out.buffer);
};

export default { play, configureSound };
