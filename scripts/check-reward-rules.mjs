// Check for the quest and badge rules (MOM-6, MOM-7): src/utils/rewardRules.js and rewardStats.js.
// Run: node scripts/check-reward-rules.mjs   (bundles the sources with esbuild into a temp file first)
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'shuuchuu-rr-'));
const entry = join(dir, 'entry.js');
const root = process.cwd().replace(/\\/g, '/');
await import('node:fs').then(fs => fs.writeFileSync(entry, `
export * from '${root}/src/utils/rewardRules.js';
export * from '${root}/src/utils/rewardStats.js';
export { ART_A } from '${root}/src/components/momentum/badgeArtA.js';
export { ART_B } from '${root}/src/components/momentum/badgeArtB.js';
export { ART_C } from '${root}/src/components/momentum/badgeArtC.js';
`));
const out = join(dir, 'out.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', nodePaths: [root + '/node_modules'] });
const R = await import(pathToFileURL(out).href);

// ---- Badges
const ids = R.BADGES.map(b => b.id);
assert.equal(new Set(ids).size, ids.length, 'badge ids are unique');
assert.ok(R.BADGES.length >= 50 && R.BADGES.length <= 60, `about 50 badges (${R.BADGES.length})`);
const OLD = { 'first-step': 'tasksDone', 'ten-tasks': 'tasksDone', 'hundred-tasks': 'tasksDone', 'five-hundred-tasks': 'tasksDone', 'first-focus': 'focusSessions', 'deep-dive': 'longestSession',
    'focus-10h': 'focusMinutes', 'focus-50h': 'focusMinutes', 'focus-100h': 'focusMinutes', 'habit-7': 'bestHabitStreak', 'habit-21': 'bestHabitStreak', 'habit-66': 'bestHabitStreak',
    'show-7': 'bestShowUpStreak', 'show-30': 'bestShowUpStreak', 'show-100': 'bestShowUpStreak', planner: 'planDays', closer: 'closedDays', 'early-bird': 'earlyTasks', 'step-taker': 'stepsDone',
    'goal-achieved': 'goalsAchieved', writer: 'diaryDays', caretaker: 'wellnessCount', comeback: 'comebacks' };
for (const [id, stat] of Object.entries(OLD)) assert.equal(R.BADGE_BY_ID[id]?.stat, stat, `old badge ${id} keeps its stat`);
const art = { ...R.ART_A, ...R.ART_B, ...R.ART_C };
for (const b of R.BADGES) {
    assert.ok(R.BADGE_GROUPS.includes(b.group), `${b.id} has a known group`);
    assert.ok(art[b.id]?.length, `${b.id} has an emblem`);
    assert.ok(R.RARITY[b.rarity] && R.ECONOMY.badgeXp[b.rarity] > 0, `${b.id} rarity pays XP`);
    assert.ok(b.target > 0 && b.desc.length < 130, `${b.id} target and one-line how`);
}
for (const g of R.BADGE_GROUPS) assert.ok(R.BADGES.some(b => b.group === g), `group ${g} is not empty`);
assert.equal(Object.keys(art).length, R.BADGES.length, 'no emblem without a badge');

// ---- Stats on empty data: every stat a badge or quest reads exists
const empty = { completions: [], tasks: [], sessions: [], habitLogs: [], habits: [], goals: [], steps: [], diaryDays: [], wellness: [], notes: [], events: [], plants: 0, roomPlaced: 0, restarts: 0, openSteps: 0 };
const e = R.computeAll(empty, { now: new Date('2026-12-08T12:00:00') });
for (const b of R.BADGES) assert.ok(b.stat in e.stats, `stat ${b.stat} exists (${b.id})`);
for (const q of R.DAILY_POOL) assert.ok(q.stat in e.today || q.stat === 'planned', `daily stat ${q.stat} exists (${q.id})`);
for (const q of R.WEEKLY_POOL) assert.ok(q.stat in e.week, `weekly stat ${q.stat} exists (${q.id})`);
assert.equal(R.DAILY_POOL.length, 20);
assert.ok(R.WEEKLY_POOL.length >= 8);
for (const old of ['tasks3', 'focus50', 'habits2', 'focustask', 'session25', 'wellness1', 'diary1', 'plan3']) assert.ok(R.DAILY_POOL.some(q => q.id === old), `old daily ${old} kept`);
for (const old of ['w-focus5h', 'w-show5', 'w-tasks15', 'w-habits12']) assert.ok(R.WEEKLY_POOL.some(q => q.id === old), `old weekly ${old} kept`);

// ---- Daily picks: 3, one per theme, deterministic, never the same set two days running, the whole pool is used
const caps = { habits1: true, habits2: true, goalsOpen: true };
const seen = new Set();
let prev = null;
for (let i = 0; i < 400; i++) {
    const d = new Date(2026, 0, 1 + i, 9);
    const day = R.dailyQuests(d, caps);
    assert.equal(day.length, 3);
    assert.equal(new Set(day.map(q => q.theme)).size, 3, 'three different themes');
    assert.deepEqual(day.map(q => q.key), R.dailyQuests(new Date(2026, 0, 1 + i, 20), caps).map(q => q.key), 'same all day');
    assert.ok(day.every(q => q.coins === 6 && q.xp === 20 && q.kind === 'daily'));
    const set = day.map(q => q.id).sort().join();
    if (prev) assert.notEqual(set, prev, `day ${i} differs from yesterday`);
    prev = set;
    day.forEach(q => seen.add(q.id));
}
assert.equal(seen.size, 20, 'every daily quest shows up sometime');
const noHabits = R.dailyQuests(new Date(2026, 5, 1), { goalsOpen: false });
assert.ok(noHabits.every(q => !q.needs), 'quests that need habits or goal steps are left out when there are none');

// ---- Weekly picks: 1 or 2, never two of one theme
const counts = new Set();
for (let i = 0; i < 60; i++) {
    const w = R.weeklyQuests(new Date(2026, 0, 5 + i * 7, 12), caps);
    assert.ok(w.length >= 1 && w.length <= 2);
    assert.equal(new Set(w.map(q => q.theme)).size, w.length);
    assert.ok(w.every(q => q.coins === 20 && q.xp === 80 && q.kind === 'weekly'));
    counts.add(w.length);
}
assert.deepEqual([...counts].sort(), [1, 2], 'some weeks have one mission, some two');
assert.equal(R.weeklyQuest(new Date(2026, 0, 7), caps).key, R.weeklyQuests(new Date(2026, 0, 7), caps)[0].key);

// ---- computeAll on a small history (Tue 2026-12-08 is "today")
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const data = {
    ...empty,
    completions: [
        { id: 'c1', task_id: 't1', completed_at: at(8, 8), priority: 2, was_focus: 1 },
        { id: 'c2', task_id: 't2', completed_at: at(8, 9), priority: 0, was_focus: 0 },
        { id: 'c3', task_id: 't3', completed_at: at(7, 10), priority: 0, was_focus: 0 },
    ],
    tasks: [{ id: 't1', planned_start: at(8, 9) }, { id: 't2' }],
    sessions: [
        { id: 's1', start_at: at(8, 9), end_at: at(8, 9, 30), duration_minutes: 30, interrupted: 0 },
        { id: 's2', start_at: at(8, 14), end_at: at(8, 14, 25), duration_minutes: 25, interrupted: 1 },
    ],
    habits: [{ id: 'h1', created_at: at(1, 8) }, { id: 'h2', created_at: at(1, 8) }],
    habitLogs: [{ habit_id: 'h1', day: '2026-12-08', kind: 'done' }, { habit_id: 'h2', day: '2026-12-08', kind: 'done' }, { habit_id: 'h1', day: '2026-12-07', kind: 'done' }],
    steps: [{ done_at: at(8, 11) }, { done_at: at(2, 11) }],
    diaryDays: ['2026-12-08', '2026-12-02'],
    wellness: [{ kind: 'eyes', seconds: 120, created_at: at(8, 10) }, { kind: 'walk', seconds: 60, created_at: at(8, 8) }],
    notes: [{ created_at: at(8, 7), has_sketch: 1 }, { created_at: at(8, 8), has_sketch: 0 }, { created_at: at(5, 8), has_sketch: 0 }],
    events: [{ created_at: at(8, 8) }],
    goals: [{ status: 'achieved' }, { status: 'active' }],
    plants: 1, openSteps: 3,
};
const r = R.computeAll(data, { now: new Date(2026, 11, 8, 18), closedDays: ['2026-12-08'] });
assert.equal(r.stats.tasksDone, 3);
assert.equal(r.stats.fullSessions, 1, 'uninterrupted 25+ only');
assert.equal(r.stats.bestDayFocus, 55);
assert.equal(r.stats.bestDayTasks, 2);
assert.equal(r.stats.plannedTasks, 1);
assert.equal(r.stats.habitCheckins, 3);
assert.equal(r.stats.perfectDays, 1, 'Dec 8 had both habits; Dec 7 only one');
assert.equal(r.stats.notesCount, 3);
assert.equal(r.stats.sketches, 1);
assert.equal(r.stats.wellnessKinds, 2);
assert.equal(r.stats.wellnessMinutes, 3);
assert.equal(r.stats.decemberDays, 2);
assert.equal(r.stats.decemberFocus, 55);
assert.equal(r.stats.sectionsTried, 9);
assert.equal(r.stats.diaryDays, 2);
assert.equal(r.stats.stepsDone, 2);
assert.equal(r.stats.goalsCreated, 2);
assert.equal(r.today.tasksDone, 2);
assert.equal(r.today.highTasksDone, 1);
assert.equal(r.today.focusTaskDone, 1);
assert.equal(r.today.fullSessions, 2);
assert.equal(r.today.earlySessions, 1, 'the 9:00 session started before 10');
assert.equal(r.today.habitsAllDone, 1);
assert.equal(r.today.closedToday, 1);
assert.equal(r.today.notesToday, 2);
assert.equal(r.today.stepsToday, 1);
assert.equal(r.today.eventsToday, 1);
assert.equal(r.today.breakAfter, 1, 'only the 10:00 eyes rest came after a session ended (the 8:00 walk did not)');
assert.equal(r.today.diary, 1);
assert.equal(r.week.perfectDays, 1);
assert.equal(r.week.stepsDone, 1);
assert.equal(r.week.diaryDays, 1);
assert.equal(r.week.tasksDone, 3);
assert.equal(r.caps.goalsOpen, true);
// badges that this history unlocks
const got = R.BADGES.filter(b => R.badgeProgress(b, r.stats).done).map(b => b.id);
for (const id of ['first-step', 'first-focus', 'full-pomodoro', 'first-habit', 'perfect-day', 'first-goal', 'first-note', 'sketcher', 'diary-first', 'first-breath', 'goal-achieved', 'green-thumb', 'explorer-all']) assert.ok(got.includes(id), `unlocks ${id}`);
assert.ok(!got.includes('big-day') && !got.includes('hundred-tasks'));
assert.equal(R.nextUp({}, r.stats, 3).length, 3);
assert.equal(R.nextUp(Object.fromEntries(ids.map(i => [i, 1])), r.stats, 3).length, 0);

// ---- Speed: a heavy history in one pass
const big = { ...empty, habits: data.habits };
for (let i = 0; i < 4000; i++) big.completions.push({ id: `c${i}`, task_id: `t${i}`, completed_at: new Date(2024, 0, 1 + (i % 700), 9).toISOString(), priority: i % 3 });
for (let i = 0; i < 3000; i++) big.sessions.push({ id: `s${i}`, start_at: new Date(2024, 0, 1 + (i % 700), 10).toISOString(), duration_minutes: 25, interrupted: 0 });
for (let i = 0; i < 6000; i++) big.habitLogs.push({ habit_id: i % 2 ? 'h1' : 'h2', day: `2025-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, kind: 'done' });
const t0 = performance.now();
R.computeAll(big, { now: new Date() });
const ms = performance.now() - t0;
assert.ok(ms < 800, `one pass over a heavy history is fast (${ms.toFixed(0)} ms)`);
console.log(`rewardRules: all checks passed (${R.BADGES.length} badges, ${R.DAILY_POOL.length} daily quests, ${R.WEEKLY_POOL.length} weekly missions, heavy pass ${ms.toFixed(0)} ms)`);
