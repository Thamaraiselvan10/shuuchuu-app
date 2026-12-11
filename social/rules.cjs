/* Grove rules (SOC-2). Pure: no Electron, no database, no network. Brief: docs/phase-one/briefs/friends.md.
 * Codes, limits, the snapshot whitelist (Section 7.5), leaf words, and the one error type the engine and IPC use. */

// Crockford base32 without I, L, O, U (matches public.social_new_code in the SQL).
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 8;

/** "shu-7k3m-qx9p", "7K3MQX9P", "SHU7K3MQX9P" -> "7K3MQX9P"; O -> 0, I and L -> 1. null when it cannot be a code. */
const normalizeCode = (input) => {
    let c = String(input == null ? '' : input).toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (c.length === 11 && c.startsWith('SHU')) c = c.slice(3);
    c = c.replace(/O/g, '0').replace(/[IL]/g, '1');
    return c.length === CODE_LENGTH && [...c].every((ch) => ALPHABET.includes(ch)) ? c : null;
};
/** "7K3MQX9P" -> "SHU-7K3M-QX9P" (anything else -> ''). */
const formatCode = (code) => {
    const c = normalizeCode(code);
    return c ? `SHU-${c.slice(0, 4)}-${c.slice(4)}` : '';
};
const isValidCode = (code) => /^[0-9A-HJKMNP-TV-Z]{8}$/.test(String(code || ''));

const LEAF_WORDS = ['nice', 'keep_going', 'proud', 'with_you'];
const LEAF_KINDS = ['checkin', 'step', 'milestone', 'goal', 'streak', 'profile'];
const LIMITS = { name: 40, about: 140, targetId: 80, avatarImage: 60000, snapshotBytes: 8000, queueMax: 200, queueTries: 8, inboxEventDays: 30, inboxEventsMax: 50 };

const AVATAR_RE = /^(mascot:[a-z0-9-]{1,24}|initials:[A-Za-z]{1,12})$/;
const validAvatar = (a) => a == null || (typeof a === 'string' && (AVATAR_RE.test(a) || (a.startsWith('data:image/webp;base64,') && a.length <= LIMITS.avatarImage)));

/* ---------- Errors ---------- */

const ERROR_CODES = ['offline', 'auth', 'not_signed_in', 'needs_profile', 'not_found', 'not_allowed', 'rate_limited', 'limit', 'unavailable', 'unknown'];
const MESSAGES = {
    offline: 'You\'re offline. Your grove will refresh when you\'re back. Everything else works as usual.',
    auth: 'Your sign-in has expired. Please sign in again to use Grove.',
    not_signed_in: 'Grove needs a free account. Sign in or create one to use it.',
    needs_profile: 'Choose how friends see you first.',
    not_found: 'No one has that code. Codes change when people rotate them; ask for a fresh one.',
    not_allowed: 'That is not allowed.',
    rate_limited: 'That is a lot at once. Please try again a little later.',
    limit: 'That is the most Grove allows for now.',
    unavailable: 'Can\'t reach the cloud right now. Your data is safe on this PC.',
    unknown: 'Grove ran into a problem. Your data is safe on this PC; we will try again.',
};

class SocialError extends Error {
    constructor(code, message, cause) {
        super(message || MESSAGES[code] || code);
        this.name = 'SocialError';
        this.code = ERROR_CODES.includes(code) ? code : 'unknown';
        if (cause) this.cause = cause;
    }
}

/** Any thrown thing -> SocialError. A SyncError (sync/errors.cjs) maps offline -> offline, auth -> auth, unreachable -> unavailable;
 *  a plain cloud error keeps the code the SQL functions raise (needs_profile, rate_limited, ...) when its text names one. */
const mapSocialError = (err) => {
    if (err instanceof SocialError) return err;
    const raw = String((err && (err.raw || err.message)) || err || '').toLowerCase();
    const direct = ERROR_CODES.find((c) => c !== 'unknown' && c !== 'unavailable' && c !== 'offline' && c !== 'auth' && new RegExp(`\\b${c}\\b`).test(raw));
    if (direct) return new SocialError(direct, undefined, err instanceof Error ? err : undefined);
    const k = err && err.name === 'SyncError' ? err.code : null;
    if (k === 'offline') return new SocialError('offline', undefined, err);
    if (k === 'auth') return new SocialError('auth', undefined, err);
    if (k === 'unreachable') return new SocialError('unavailable', undefined, err);
    if (/failed to fetch|fetch failed|network|enotfound|econnrefused|etimedout|econnreset|getaddrinfo|socket|offline/.test(raw)) return new SocialError('offline', undefined, err);
    if (/jwt|not authenticated|refresh token|auth session missing/.test(raw)) return new SocialError('auth', undefined, err);
    if (/paused|unreachable|bad gateway|service unavailable|gateway time/.test(raw)) return new SocialError('unavailable', undefined, err);
    return new SocialError('unknown', undefined, err instanceof Error ? err : undefined);
};
/** Keep trying later (network and sign-in trouble) versus give up on a queued item. */
const isTransient = (e) => ['offline', 'auth', 'unavailable', 'rate_limited', 'unknown'].includes(e.code);
const toError = (e) => { const m = mapSocialError(e); return { code: m.code, message: m.message }; };

/* ---------- Snapshot whitelist (Section 7.5): keys that are off are never uploaded ---------- */

const str = (v, max) => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null);
const int = (v, min, max) => (Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Math.round(Number(v)))) : null);
const SNAPSHOT_FIELDS = {
    showUpWeek: (v) => (Array.isArray(v) && v.length === 7 ? v.map(Boolean) : null),
    shelf: (v) => (Array.isArray(v) ? v.map((x) => str(x, 40)).filter(Boolean).slice(0, 5) : null),
    focusWeekMinutes: (v) => int(v, 0, 10080),
    level: (v) => int(v, 0, 999),
    identity: (v) => (Array.isArray(v) ? v.map((x) => str(x, 40)).filter(Boolean).slice(0, 3) : null),
    habitsWeek: (v) => int(v, 0, 1000),
    since: (v) => (typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) ? v : null),
};
/** Anything outside the whitelist (or malformed) is dropped. Returns an object, never throws. */
const sanitizeSnapshot = (data) => {
    const out = {};
    if (data && typeof data === 'object') {
        for (const [k, fn] of Object.entries(SNAPSHOT_FIELDS)) {
            if (!(k in data)) continue;
            const v = fn(data[k]);
            if (v != null) out[k] = v;
        }
    }
    return out;
};

/* ---------- Profile ---------- */

const cleanName = (n) => String(n == null ? '' : n).trim().slice(0, LIMITS.name);
/** Renderer-shaped patch -> cloud column patch ({ display_name, avatar, about, approve_followers, findable, leaves_from }). Unknown or bad keys are dropped. */
const profilePatch = (p) => {
    const out = {};
    if (!p || typeof p !== 'object') return out;
    if (p.displayName !== undefined && cleanName(p.displayName)) out.display_name = cleanName(p.displayName);
    if (p.avatar !== undefined && validAvatar(p.avatar)) out.avatar = p.avatar || null;
    if (p.about !== undefined) out.about = p.about == null || p.about === '' ? null : String(p.about).slice(0, LIMITS.about);
    if (typeof p.approveFollowers === 'boolean') out.approve_followers = p.approveFollowers;
    if (typeof p.findable === 'boolean') out.findable = p.findable;
    if (p.leavesFrom === 'grove' || p.leavesFrom === 'off') out.leaves_from = p.leavesFrom;
    return out;
};
/** Cloud profile row + code -> the shape the renderer sees. */
const toMe = (userId, row, code) => (row ? {
    userId, displayName: row.display_name, avatar: row.avatar || null, about: row.about || null,
    approveFollowers: row.approve_followers !== false, findable: row.findable !== false, leavesFrom: row.leaves_from || 'grove',
    code: code || null, codeText: formatCode(code), createdAt: row.created_at || null,
} : null);

/* ---------- Habit buddies (SOC-8) ---------- */

const BUDDY_CAP = 4;                 // people in one buddy habit (active + invited), you included
const GOAL_CAP = 8;                  // people in one shared goal (SOC-10), you included
const capOf = (kind) => (kind === 'goal' ? GOAL_CAP : BUDDY_CAP);
const CHECKIN_WINDOW_DAYS = 21;      // my last 21 days are kept in step with the cloud
const pad2 = (n) => String(n).padStart(2, '0');
/** Local calendar day of a time (ms), 'yyyy-MM-dd' (the same day habit_logs.day uses). */
const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
/** 'yyyy-MM-dd' minus n calendar days. */
const dayMinus = (day, n) => { const [y, m, d] = day.split('-').map(Number); return localDay(new Date(y, m - 1, d - n, 12).getTime()); };
/** habit_logs.kind -> what a partner sees: done | more | rest (a rest day). Nothing else about a check-in ever leaves this PC. */
const checkinKind = (kind) => (kind === 'more' ? 'more' : kind === 'skip' ? 'rest' : 'done');
const KIND_RANK = { rest: 0, done: 1, more: 2 };
const isCheckinKind = (k) => k === 'done' || k === 'more' || k === 'rest';

/** What I published last (pushed: { day: kind }) against my logs now (logs: [{ day, kind }]) for the last 21 days.
 *  -> { rows: [{ day, kind, deleted }], next }. A changed or new day is a row; a day I cleared is a row with deleted = true (the day goes away
 *  for partners); days that fell out of the window are simply forgotten. Pure. */
const diffCheckins = (logs, pushed, today, windowDays = CHECKIN_WINDOW_DAYS) => {
    const from = dayMinus(today, windowDays - 1);
    const cur = {};
    for (const l of logs || []) {
        if (!l || typeof l.day !== 'string' || l.day < from || l.day > today) continue;
        const k = checkinKind(l.kind);
        if (!(l.day in cur) || KIND_RANK[k] > KIND_RANK[cur[l.day]]) cur[l.day] = k;
    }
    const old = {};
    for (const [d, k] of Object.entries(pushed || {})) if (d >= from && isCheckinKind(k)) old[d] = k;
    const rows = [];
    for (const d of Object.keys(cur).sort()) if (old[d] !== cur[d]) rows.push({ day: d, kind: cur[d], deleted: false });
    for (const d of Object.keys(old).sort()) if (!(d in cur)) rows.push({ day: d, kind: old[d], deleted: true });
    return { rows, next: cur };
};

const showedUp = (k) => k === 'done' || k === 'more';
/** Days both I and at least one partner showed up (a rest day is not a check-in). It never goes down: `previous` is the high-water mark. */
const togetherDays = (mine, others, previous = 0) => {
    const days = new Set();
    for (const [d, k] of Object.entries(mine || {})) {
        if (!showedUp(k)) continue;
        if ((others || []).some((o) => o && showedUp(o[d]))) days.add(d);
    }
    return Math.max(Number(previous) || 0, days.size);
};

/** A habit's shareable look: only these fields reach a partner (never cue, place or identity: each person writes their own). */
const habitShareData = (h) => {
    const out = {};
    const put = (k, v, max) => { if (v !== undefined && v !== null && v !== '') out[k] = typeof v === 'string' ? v.slice(0, max) : v; };
    put('tiny', h.tiny_version, 80); put('emoji', h.emoji, 16); put('color', h.color, 20);
    put('scheduleType', h.schedule_type, 12); put('scheduleDays', h.schedule_days, 20);
    put('weeklyTarget', h.weekly_target, 2);
    return out;
};

const INTERVALS = { active: 90 * 1000, idle: 10 * 60 * 1000 };
const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
const STATE_NAMES = ['off', 'signedOut', 'needsProfile', 'ready', 'offline', 'error'];

module.exports = {
    ALPHABET, CODE_LENGTH, normalizeCode, formatCode, isValidCode, LEAF_WORDS, LEAF_KINDS, LIMITS, validAvatar,
    ERROR_CODES, MESSAGES, SocialError, mapSocialError, isTransient, toError,
    sanitizeSnapshot, cleanName, profilePatch, toMe, INTERVALS,
    BUDDY_CAP, GOAL_CAP, capOf, CHECKIN_WINDOW_DAYS, localDay, dayMinus, checkinKind, isCheckinKind, diffCheckins, togetherDays, habitShareData, SNAPSHOT_EVERY_MS, STATES: STATE_NAMES,
};
