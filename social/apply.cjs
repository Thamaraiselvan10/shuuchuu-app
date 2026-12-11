/* Shared goals, cloud <-> local row mapping (SOC-10, brief Section 7.4). Pure: no Electron, no database, no network.
 *
 * Local rows keep the meaning the UI already has: assignee_id / done_by / actor_id are NULL for "me". In the cloud they are real user ids.
 *   pull:  my user id -> NULL (a partner's id stays). A cloud NULL assignee means "no one", which must not read as me, so it becomes ''
 *          (an unassigned step of a shared goal). Timestamps are normalised to ISO (the string compare of last-write-wins needs one format).
 *   push:  NULL -> my user id (assignee_id, done_by only when the step is done; activity actor is always the caller), '' -> NULL.
 *          done / is_completed go up as 0/1 integers. goal_steps.task_id is member-local: never sent, and kept on apply.
 *   goals row <-> shared_items: title + data { description, why, emoji, color, start_date, deadline, status, achieved_at, cover }.
 *          cover is kept only when it is 'preset:<id>' (an uploaded image stays on this PC). "Why we're doing this" is shared (the confirm says so). */

const isoOf = (v, fallback = null) => {
    if (v == null || v === '') return fallback;
    const t = new Date(v).getTime();
    return Number.isNaN(t) ? fallback : new Date(t).toISOString();
};
const clip = (v, max) => (v == null ? null : String(v).slice(0, max));
const bit = (v) => (Number(v) ? 1 : 0);
const intOrNull = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

/** My user id -> NULL; anything else stays. Cloud NULL -> '' when `emptyIsNobody` (assignee), else NULL. */
const idIn = (v, me, { nobody = false } = {}) => {
    if (v == null || v === '') return nobody ? '' : null;
    return v === me ? null : String(v);
};
/** NULL (me) -> my id; '' (nobody) -> NULL. */
const idOut = (v, me, { nobody = false } = {}) => {
    if (v == null) return me;
    if (v === '' && nobody) return null;
    return String(v);
};

const GOAL_DATA_KEYS = ['description', 'why', 'emoji', 'color', 'start_date', 'deadline', 'status', 'achieved_at'];

/** The shared_items.data of a goal row. Stays well under the 4000-byte cap. */
const goalData = (g) => {
    const out = {};
    const put = (k, v, max) => { if (v !== undefined && v !== null && v !== '') out[k] = typeof v === 'string' ? v.slice(0, max) : v; };
    put('description', g.description, 1200); put('why', g.why, 600); put('emoji', g.emoji, 16); put('color', g.color, 20);
    put('start_date', g.start_date, 40); put('deadline', g.deadline, 40); put('status', g.status, 20); put('achieved_at', g.achieved_at, 40);
    if (typeof g.cover === 'string' && /^preset:[A-Za-z0-9_-]{1,40}$/.test(g.cover)) out.cover = g.cover;
    return out;
};

/* ---------- push: local row -> cloud row ---------- */

/** -> { item_id, title, data, updated_at } for p_tbl 'items'. */
const goalToItem = (g) => ({ item_id: g.id, title: String(g.title || 'Goal').slice(0, 200) || 'Goal', data: goalData(g), updated_at: isoOf(g.updated_at, new Date().toISOString()) });

const phaseToCloud = (r) => ({
    id: r.id, item_id: r.shared_id || r.goal_id, title: String(r.title || 'Milestone').slice(0, 200), description: clip(r.description, 2000),
    start_date: r.start_date || null, deadline: r.deadline || null, status: clip(r.status, 20), order_index: intOrNull(r.order_index),
    is_completed: bit(r.is_completed), completion_comment: clip(r.completion_comment, 500), created_at: r.created_at || null,
    updated_at: isoOf(r.updated_at, new Date().toISOString()),
});

const stepToCloud = (r, me) => {
    const done = bit(r.done);
    return {
        id: r.id, item_id: r.shared_id || r.goal_id, phase_id: r.phase_id || null, title: String(r.title || 'Step').slice(0, 200), done,
        done_at: r.done_at || null, done_by: done ? idOut(r.done_by, me) : null, estimate_minutes: intOrNull(r.estimate_minutes), due_at: r.due_at || null,
        assignee_id: idOut(r.assignee_id, me, { nobody: true }), order_index: intOrNull(r.order_index), created_at: r.created_at || null,
        updated_at: isoOf(r.updated_at, new Date().toISOString()),
    };
};

const activityToCloud = (r) => {
    let payload = {};
    try { payload = r.payload ? JSON.parse(r.payload) : {}; } catch { payload = {}; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) payload = {};
    if (JSON.stringify(payload).length > 1800) payload = {};
    return { id: r.id, item_id: r.shared_id || r.goal_id, type: String(r.type || 'note').slice(0, 40), payload, created_at: r.created_at || null };
};

/** The cloud table name shared_push wants for a local table. */
const CLOUD_TABLE = { goals: 'items', goal_phases: 'goal_phases', goal_steps: 'goal_steps', goal_activity: 'goal_activity' };

/** Local row -> cloud row for push. */
const toCloud = (tbl, row, me) => {
    if (tbl === 'goals') return goalToItem(row);
    if (tbl === 'goal_phases') return phaseToCloud(row);
    if (tbl === 'goal_steps') return stepToCloud(row, me);
    if (tbl === 'goal_activity') return activityToCloud(row);
    return null;
};

/* ---------- pull: cloud row -> local-shaped row for db.applyShared ---------- */

/** A shared_items row of kind goal -> a goals row (local-only columns such as cover_pos, priority, category are not touched). */
const itemToGoal = (it) => {
    const d = it.data && typeof it.data === 'object' ? it.data : {};
    const row = {
        id: it.id, title: it.title, description: d.description ?? '', why: d.why ?? '', emoji: d.emoji || '🎯', color: d.color || 'blue',
        start_date: d.start_date ?? null, deadline: d.deadline ?? null, status: d.status || 'active', achieved_at: d.achieved_at ?? null,
        created_at: isoOf(it.created_at, null), updated_at: isoOf(it.updated_at, new Date().toISOString()), shared_id: it.id,
    };
    // An uploaded cover stays on each PC; only a preset travels. Without one the local cover is left as it is.
    if (typeof d.cover === 'string' && d.cover.startsWith('preset:')) row.cover = d.cover;
    return row;
};

const phaseFromCloud = (r) => ({
    id: r.id, goal_id: r.item_id, shared_id: r.item_id, title: r.title, description: r.description ?? '', start_date: r.start_date ?? null, deadline: r.deadline ?? null,
    status: r.status || 'pending', order_index: r.order_index ?? 0, is_completed: bit(r.is_completed), completion_comment: r.completion_comment ?? null,
    created_at: r.created_at ?? null, updated_at: isoOf(r.updated_at, new Date().toISOString()),
});

const stepFromCloud = (r, me) => {
    const done = bit(r.done);
    // task_id is member-local and deliberately absent: applyShared keeps the local value.
    return {
        id: r.id, goal_id: r.item_id, shared_id: r.item_id, phase_id: r.phase_id ?? null, title: r.title, done, done_at: done ? (r.done_at ?? null) : null,
        done_by: done ? idIn(r.done_by, me) : null, estimate_minutes: r.estimate_minutes ?? 0, due_at: r.due_at ?? null,
        assignee_id: idIn(r.assignee_id, me, { nobody: true }), order_index: r.order_index ?? 0, created_at: r.created_at ?? null,
        updated_at: isoOf(r.updated_at, new Date().toISOString()),
    };
};

const activityFromCloud = (r, me) => ({
    id: r.id, goal_id: r.item_id, shared_id: r.item_id, actor_id: idIn(r.actor_id, me), type: r.type,
    payload: typeof r.payload === 'string' ? r.payload : JSON.stringify(r.payload ?? {}), created_at: r.created_at || isoOf(r.synced_at, new Date().toISOString()),
    updated_at: isoOf(r.synced_at, null) || undefined,
});

/** A cloud row of a goal table (not shared_items) -> local-shaped row. */
const fromCloud = (tbl, row, me) => {
    if (tbl === 'goal_phases') return phaseFromCloud(row);
    if (tbl === 'goal_steps') return stepFromCloud(row, me);
    if (tbl === 'goal_activity') return activityFromCloud(row, me);
    return null;
};

/** A tombstone (deleted_at set) -> { id, at } for db.applyShared's deletes. */
const tombstone = (row) => ({ id: row.id, at: isoOf(row.deleted_at, new Date().toISOString()) });

module.exports = { isoOf, idIn, idOut, goalData, goalToItem, toCloud, CLOUD_TABLE, itemToGoal, fromCloud, tombstone, GOAL_DATA_KEYS };
