import { v4 as uuidv4 } from 'uuid';
import { dbQuery } from '../platform';

/*
 * Calendar data (brief: docs/phase-one/briefs/calendar.md).
 * Events and rest blocks live here. Planned task blocks are columns on tasks
 * (planned_start, planned_minutes) and go through TasksContext.updateTask.
 */

const now = () => new Date().toISOString();

const EVENT_FIELDS = ['title', 'start_at', 'end_at', 'all_day', 'place', 'color', 'repeat', 'exdates', 'notes'];

export const calendarService = {
    // ---------- Events ----------
    getEvents: async () => dbQuery('SELECT * FROM events ORDER BY start_at ASC'),

    createEvent: async (ev) => {
        const id = uuidv4();
        const ts = now();
        await dbQuery(
            `INSERT INTO events (id, title, start_at, end_at, all_day, place, color, repeat, exdates, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, ev.title, ev.start_at, ev.end_at || null, ev.all_day ? 1 : 0, ev.place || null, ev.color || 'violet',
                ev.repeat || null, null, ev.notes || null, ts, ts]
        );
        return id;
    },

    updateEvent: async (id, updates) => {
        const cols = Object.keys(updates).filter(k => EVENT_FIELDS.includes(k));
        if (!cols.length) return;
        await dbQuery(
            `UPDATE events SET ${cols.map(c => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
            [...cols.map(c => (c === 'all_day' ? (updates[c] ? 1 : 0) : updates[c])), now(), id]
        );
    },

    deleteEvent: async (id) => dbQuery('DELETE FROM events WHERE id = ?', [id]),

    /** Remove one occurrence of a repeating event (yyyy-MM-dd). */
    skipOccurrence: async (event, dayKey) => {
        const list = String(event.exdates || '').split(',').filter(Boolean);
        if (!list.includes(dayKey)) list.push(dayKey);
        await calendarService.updateEvent(event.id, { exdates: list.join(',') });
    },

    // ---------- Rest ----------
    getRest: async () => dbQuery('SELECT * FROM rest_blocks ORDER BY start_at ASC'),

    addRest: async ({ start_at, end_at, all_day = false, label = 'Rest' }) => {
        await dbQuery(
            'INSERT INTO rest_blocks (id, start_at, end_at, all_day, label, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [uuidv4(), start_at, end_at, all_day ? 1 : 0, label, now()]
        );
    },

    deleteRest: async (id) => dbQuery('DELETE FROM rest_blocks WHERE id = ?', [id]),

    // ---------- Other sections, read-only ----------
    getFocusSessions: async (fromIso, toIso) => dbQuery(
        `SELECT s.*, t.title AS task_title FROM pomodoro_sessions s LEFT JOIN tasks t ON t.id = s.task_id
         WHERE s.type = 'focus' AND s.start_at >= ? AND s.start_at < ? ORDER BY s.start_at ASC`,
        [fromIso, toIso]
    ),

    getDatedSteps: async () => dbQuery(
        `SELECT s.*, g.title AS goal_title, g.emoji AS goal_emoji, g.color AS goal_color
         FROM goal_steps s JOIN goals g ON g.id = s.goal_id
         WHERE s.due_at IS NOT NULL AND (g.status IS NULL OR g.status = 'active')`
    ),

    getOpenSteps: async () => dbQuery(
        `SELECT s.*, g.title AS goal_title, g.emoji AS goal_emoji, g.color AS goal_color, p.title AS phase_title
         FROM goal_steps s
         JOIN goals g ON g.id = s.goal_id
         LEFT JOIN goal_phases p ON p.id = s.phase_id
         WHERE s.done = 0 AND s.task_id IS NULL AND (g.status IS NULL OR g.status = 'active')
         ORDER BY COALESCE(p.order_index, 0) ASC, s.order_index ASC`
    ),

    getCompletionsBetween: async (fromIso, toIso) => dbQuery(
        'SELECT * FROM task_completions WHERE completed_at >= ? AND completed_at < ?',
        [fromIso, toIso]
    ),
};
