// SOC-3 check: the renderer's Grove code rules (src/utils/groveRules.js), and that they agree with social/rules.cjs.
// Plain Node. Run: node scripts/check-grove-rules.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as G from '../src/utils/groveRules.js';
import { groveSignal, navSignals } from '../src/utils/navSignals.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = createRequire(path.join(root, 'package.json'))('./social/rules.cjs');

let failed = 0;
const eq = (a, b, what) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { failed++; console.log(`FAIL  ${what}\n      got  ${JSON.stringify(a)}\n      want ${JSON.stringify(b)}`); } };

eq(G.formatCode('7K3MQX9P'), 'SHU-7K3M-QX9P', 'format bare code');
eq(G.formatCode('shu-7k3m-qx9p'), 'SHU-7K3M-QX9P', 'format lowercase with dashes');
eq(G.formatCode('SHU7K3MQX9P'), 'SHU-7K3M-QX9P', 'format without dashes');
eq(G.formatCode('  shu 7k3m qx9p '), 'SHU-7K3M-QX9P', 'format with spaces');
eq(G.normalizeCode('O0IL1234'), '00111234', 'O -> 0, I and L -> 1');
eq(G.normalizeCode('SHU-OOIL-ABCD'), '00 11ABCD'.replace(' ', ''), 'prefix plus mapped letters');
eq(G.normalizeCode('7K3MQX9'), null, 'too short');
eq(G.normalizeCode('7K3MQX9PP'), null, 'too long');
eq(G.normalizeCode('7K3MQX9U'), null, 'U is not in the alphabet');
eq(G.normalizeCode(''), null, 'empty');
eq(G.normalizeCode(null), null, 'null');
eq(G.formatCode('abc'), '', 'format of a non-code is empty');
eq(G.typingCode('shu7k'), 'SHU-7K', 'typing: partial');
eq(G.typingCode('7k3mqx'), 'SHU-7K3M-QX', 'typing: past four');
eq(G.typingCode('7k3mqx9pzz'), 'SHU-7K3M-QX9P', 'typing: capped at eight');
eq(G.typingCode(''), '', 'typing: empty');

eq(G.groveAvatarFor({ photo: 'mascot:fox', name: 'Mira' }), 'mascot:fox', 'a mascot stays a mascot');
eq(G.groveAvatarFor({ photo: 'data:image/png;base64,AAA', name: 'Mira Das' }), 'initials:MD', 'a photo becomes initials');
eq(G.groveAvatarFor({ photo: null, name: 'mira' }), 'initials:MI', 'one word: two letters');
eq(G.groveAvatarFor({ photo: null, name: '' }), null, 'no name, no avatar');
eq(G.initialsFromAvatar('initials:MD'), 'MD', 'initials back out');
eq(G.initialsFromAvatar('mascot:fox'), null, 'mascot has no initials');
eq(G.ago('2026-01-01T10:00:00Z', Date.parse('2026-01-01T12:00:00Z')), '2 h ago', 'ago hours');

// The renderer and the main process must agree on every code.
for (const input of ['7K3MQX9P', 'shu-7k3m-qx9p', 'SHU7K3MQX9P', 'O0IL1234', 'SHU-OOIL-ABCD', '7K3MQX9U', 'abc', 'AKAK2345']) {
    eq(G.normalizeCode(input), R.normalizeCode(input), `agrees with social/rules.cjs for ${input}`);
    eq(G.formatCode(input), R.formatCode(input), `format agrees for ${input}`);
}
eq(G.CODE_ALPHABET, R.ALPHABET, 'same alphabet');
eq(Object.keys(G.DEFAULT_GROVE.visibility).sort(), ['focusWeekMinutes', 'habitsWeek', 'identity', 'level', 'shelf', 'showUpWeek', 'since'], 'visibility keys');
// Every visibility key is one the main process would accept in a snapshot.
const sample = R.sanitizeSnapshot({ showUpWeek: [1, 0, 1, 0, 1, 0, 1], shelf: ['a'], focusWeekMinutes: 5, level: 2, identity: ['x'], habitsWeek: 3, since: '2026-01' });
eq(Object.keys(sample).sort(), Object.keys(G.DEFAULT_GROVE.visibility).sort(), 'visibility keys match the snapshot whitelist');

// SOC-5: the sidebar dot (requests and invites only; quiet hours and focus hide it; off hides it)
eq(groveSignal({ enabled: false, requests: 3 }), null, 'dot: Grove off, no dot');
eq(groveSignal({ enabled: true }), null, 'dot: nothing waiting, no dot');
eq(groveSignal({ enabled: true, requests: 1 }), { count: 1, reason: 'Someone wants to grow with you' }, 'dot: one request');
eq(groveSignal({ enabled: true, requests: 2, invites: 1 }), { count: 3, reason: '2 people want to grow with you. You have an invite' }, 'dot: requests and an invite');
const GROVE_ON = { enabled: true, requests: 1, invites: 0 };
eq(Object.keys(navSignals({ grove: GROVE_ON })), ['grove'], 'dot: shows in a normal hour');
eq(navSignals({ grove: GROVE_ON, quietNow: true }), {}, 'dot: hidden in quiet hours');
eq(navSignals({ grove: GROVE_ON, focusSession: true }), {}, 'dot: hidden during a focus session');


// SOC-6: the snapshot is built from opted-in fields only, and the main process agrees on every key
import { buildSnapshot, SNAPSHOT_KEYS } from '../src/utils/groveSnapshot.js';
const NOW = new Date(2026, 11, 11, 12); // Friday 2026-12-11; the week is Mon 07 .. Sun 13
const byDay = new Map([['2026-12-07', { focus: 25, tasks: 0, habits: 1, steps: 0 }], ['2026-12-09', { focus: 40, tasks: 2, habits: 2, steps: 0 }], ['2026-12-06', { focus: 90, tasks: 0, habits: 0, steps: 0 }], ['2026-12-10', { focus: 0, tasks: 0, habits: 0, steps: 0 }]]);
const IN = { byDay, level: 4, badgeIds: ['a', 'b', 'c', 'd', 'e', 'f'], identity: ['reads daily', 'runs', 'writes', 'extra'], groveSince: '2026-03-15T10:00:00Z', firstDay: '2026-01-02', now: NOW };
eq(Object.keys(buildSnapshot({ ...IN, visibility: G.DEFAULT_GROVE.visibility })).sort(), ['shelf', 'showUpWeek', 'since'], 'snapshot: defaults share exactly week, shelf, since');
eq(buildSnapshot({ ...IN, visibility: G.DEFAULT_GROVE.visibility }).showUpWeek, [true, false, true, false, false, false, false], 'snapshot: week dots (diary and last week ignored)');
eq(buildSnapshot({ ...IN, visibility: G.DEFAULT_GROVE.visibility }).shelf, ['a', 'b', 'c', 'd', 'e'], 'snapshot: shelf is the latest five');
eq(buildSnapshot({ ...IN, visibility: { since: true } }), { since: '2026-03' }, 'snapshot: since from the grove card');
eq(buildSnapshot({ ...IN, visibility: { focusWeekMinutes: true, level: true, identity: true, habitsWeek: true } }).focusWeekMinutes, 65, 'snapshot: focus minutes this week only');
eq(buildSnapshot({ ...IN, visibility: { habitsWeek: true } }), { habitsWeek: 3 }, 'snapshot: habit check-ins this week');
eq(buildSnapshot({ ...IN, visibility: { identity: true } }), { identity: ['reads daily', 'runs', 'writes'] }, 'snapshot: three identity chips');
eq(buildSnapshot({ ...IN, visibility: { level: true } }), { level: 4 }, 'snapshot: level');
eq(buildSnapshot({ ...IN, visibility: {} }), {}, 'snapshot: nothing ticked, nothing built');
eq(buildSnapshot({ ...IN, visibility: { showUpWeek: 'yes', level: 1 } }), {}, 'snapshot: only a real true opts in');
eq(Object.keys(buildSnapshot({ ...IN, visibility: Object.fromEntries(SNAPSHOT_KEYS.map((k) => [k, true])) })).sort(), [...SNAPSHOT_KEYS].sort(), 'snapshot: every key can be built');
const full = buildSnapshot({ ...IN, visibility: Object.fromEntries(SNAPSHOT_KEYS.map((k) => [k, true])) });
eq(Object.entries(R.sanitizeSnapshot(full)).sort(), Object.entries(full).sort(), 'snapshot: the main-process whitelist keeps everything the renderer builds');
eq(Object.keys(R.sanitizeSnapshot({ ...full, coins: 5, diary: 'x', mood: 3, tasks: ['t'] })).sort(), [...SNAPSHOT_KEYS].sort(), 'snapshot: the whitelist drops diary, coins, mood and tasks');
eq(SNAPSHOT_KEYS.slice().sort(), Object.keys(G.DEFAULT_GROVE.visibility).sort(), 'snapshot keys equal the visibility keys');
eq(Object.keys(G.LEAF_WORDS), R.LEAF_WORDS, 'leaf words agree with social/rules.cjs');

// SOC-8: habit buddies. Partner dots, together days (never down), mutual friends, and the same rules as the main process.
{
    const t = '2026-12-11';
    eq(G.dayMinus(t, 1), '2026-12-10', 'dayMinus');
    eq(G.dayMinus('2026-03-01', 1), '2026-02-28', 'dayMinus across a month');
    const dots = G.partnerDots({ '2026-12-11': 'done', '2026-12-09': 'rest', '2026-11-20': 'done' }, t);
    eq(dots.length, 14, 'partner dots: 14 days');
    eq([dots[0].day, dots[13].day], ['2026-11-28', '2026-12-11'], 'partner dots: oldest first, today last');
    eq(dots.filter((d) => d.kind).map((d) => [d.day, d.kind]), [['2026-12-09', 'rest'], ['2026-12-11', 'done']], 'partner dots: only the last 14 days show');
    eq(G.checkedInToday({ [t]: 'rest' }, t), false, 'a rest day is not a check-in today');
    eq(G.checkedInToday({ [t]: 'more' }, t), true, 'more is a check-in');
    eq(G.togetherDays([{ day: 'a', kind: null }, { day: 'b', kind: 'skip' }, { day: 'c', kind: 'more' }], [{ a: 'done' }, { b: 'done', c: 'rest' }], 0), 1, 'together: only a day both showed up');
    eq(G.togetherDays({}, [{ a: 'done' }], 7), 7, 'together never decreases');
    for (const [mine, others, prev] of [[{ a: 'done', b: 'more', c: 'rest' }, [{ a: 'done', c: 'done' }, { b: 'more' }], 0], [{ a: 'done' }, [{}], 3], [{}, [], 0]]) eq(G.togetherDays(mine, others, prev), R.togetherDays(mine, others, prev), 'together agrees with social/rules.cjs');
    eq(['skip', null, 'done', 'more'].map(G.checkinKind), ['skip', null, 'done', 'more'].map(R.checkinKind), 'check-in kinds agree with social/rules.cjs');
    eq(G.BUDDY_CAP, R.BUDDY_CAP, 'buddy cap agrees');
    const lists = { following: [{ userId: 'a', status: 'accepted' }, { userId: 'b', status: 'accepted' }, { userId: 'c', status: 'pending' }, { userId: 'd', status: 'accepted' }], followers: [{ userId: 'a' }, { userId: 'c' }, { userId: 'd' }] };
    eq(G.mutualFriends(lists).map((p) => p.userId), ['a', 'd'], 'mutual friends: accepted both ways only');
    eq(G.mutualFriends(lists, [{ userId: 'a', status: 'active' }, { userId: 'd', status: 'left' }]).map((p) => p.userId), ['d'], 'mutual friends: already inside are not offered again (a person who left can be asked)');
    eq(G.buddyRoom([{ status: 'active' }, { status: 'invited' }, { status: 'left' }]), 2, 'room counts active and invited');
    eq(G.buddyRoom(Array.from({ length: 6 }, () => ({ status: 'active' }))), 0, 'room is never negative');
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('Grove rules: all checks passed');
