const fs = require('fs');
const path = require('path');
const { app } = require('electron');

class DatabaseManager {
    constructor() {
        this.db = null;
        this.dbPath = null;
        this.initPromise = null;
    }

    async init() {
        if (this.initPromise) return this.initPromise;

        this.initPromise = (async () => {
            this.dbPath = path.join(app.getPath('userData'), 'productivity.db');

            // Lazy load sql.js
            const initSqlJs = require('sql.js');

            try {
                const SQL = await initSqlJs();

                if (fs.existsSync(this.dbPath)) {
                    const filebuffer = fs.readFileSync(this.dbPath);
                    this.db = new SQL.Database(filebuffer);
                    console.log('Database loaded from:', this.dbPath);
                    this.createTables(); // Ensure new tables are created
                    this.save();
                } else {
                    this.db = new SQL.Database();
                    console.log('New database created at:', this.dbPath);
                    this.createTables();
                    this.save();
                }
                return true;
            } catch (err) {
                console.error('Could not initialize database', err);
                throw err;
            }
        })();

        return this.initPromise;
    }

    save() {
        if (!this.db) return;
        const data = this.db.export();
        const buffer = Buffer.from(data);
        fs.writeFileSync(this.dbPath, buffer);
    }

    createTables() {
        this.db.run(`
            CREATE TABLE IF NOT EXISTS tasks (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              description TEXT,
              category TEXT,
              priority INTEGER DEFAULT 0,
              is_today_focus INTEGER DEFAULT 0,
              status TEXT DEFAULT 'pending',
              due_at TEXT,
              estimated_minutes INTEGER,
              is_recurring INTEGER DEFAULT 0,
              recurrence_rule TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS subtasks (
              id TEXT PRIMARY KEY,
              task_id TEXT NOT NULL,
              title TEXT NOT NULL,
              is_done INTEGER DEFAULT 0,
              FOREIGN KEY (task_id) REFERENCES tasks(id)
            );

            CREATE TABLE IF NOT EXISTS pomodoro_sessions (
              id TEXT PRIMARY KEY,
              task_id TEXT,
              start_at TEXT,
              end_at TEXT,
              duration_minutes INTEGER,
              interrupted INTEGER DEFAULT 0,
              type TEXT DEFAULT 'focus'
            );

            CREATE TABLE IF NOT EXISTS diary_entries (
              id TEXT PRIMARY KEY,
              title TEXT,
              content TEXT,
              mood TEXT,
              attachments TEXT,
              created_at TEXT,
              updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS goals (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT,
                category TEXT,
                priority INTEGER DEFAULT 0,
                deadline TEXT,
                status TEXT DEFAULT 'active',
                created_at TEXT,
                updated_at TEXT
            );

            CREATE TABLE IF NOT EXISTS goal_phases (
                id TEXT PRIMARY KEY,
                goal_id TEXT,
                title TEXT NOT NULL,
                description TEXT,
                start_date TEXT,
                deadline TEXT,
                status TEXT DEFAULT 'pending',
                order_index INTEGER,
                is_completed INTEGER DEFAULT 0,
                completion_comment TEXT,
                created_at TEXT,
                updated_at TEXT,
                FOREIGN KEY(goal_id) REFERENCES goals(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS habits (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT,
                created_at TEXT
            );

            CREATE TABLE IF NOT EXISTS habit_logs (
                id TEXT PRIMARY KEY,
                habit_id TEXT,
                completed_at TEXT,
                FOREIGN KEY(habit_id) REFERENCES habits(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                title TEXT,
                content TEXT,
                created_at TEXT,
                updated_at TEXT
            );
        `);

        this.migrate();
        this.save();
    }

    migrate() {
        // Add missing columns to goal_phases if they don't exist
        const columns = [
            { name: 'description', type: 'TEXT' },
            { name: 'start_date', type: 'TEXT' },
            { name: 'status', type: 'TEXT DEFAULT "pending"' },
            { name: 'completion_comment', type: 'TEXT' },
            { name: 'created_at', type: 'TEXT' },
            { name: 'updated_at', type: 'TEXT' }
        ];

        columns.forEach(col => {
            try {
                this.db.run(`ALTER TABLE goal_phases ADD COLUMN ${col.name} ${col.type}`);
                console.log(`Migrated: Added ${col.name} to goal_phases`);
            } catch (e) {
                // Column likely exists, ignore
            }
        });

        // Add is_today_focus to tasks
        try {
            this.db.run('ALTER TABLE tasks ADD COLUMN is_today_focus INTEGER DEFAULT 0');
            console.log('Migrated: Added is_today_focus to tasks');
        } catch (e) {
            // Column exists
        }

        // Add missing columns to diary_entries if they don't exist
        try {
            this.db.run(`ALTER TABLE diary_entries ADD COLUMN attachments TEXT`);
            console.log(`Migrated: Added attachments to diary_entries`);
        } catch (e) {
            // Column likely exists, ignore
        }

        // Tasks redesign (TASK-1): Today's Focus is per-day. A task is in
        // today's focus only when focus_date equals today's YYYY-MM-DD.
        try {
            this.db.run('ALTER TABLE tasks ADD COLUMN focus_date TEXT');
            console.log('Migrated: Added focus_date to tasks');
        } catch (e) {
            // Column exists
        }

        // Tasks redesign (TASK-3, progress stats): one row per completion.
        // Kept even when the task itself is auto-deleted, so history survives.
        this.db.run(`
            CREATE TABLE IF NOT EXISTS task_completions (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                title TEXT,
                category TEXT,
                priority INTEGER DEFAULT 0,
                estimated_minutes INTEGER,
                was_focus INTEGER DEFAULT 0,
                completed_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_task_completions_completed_at ON task_completions(completed_at);
        `);

        // Add max_streak to habits
        try {
            this.db.run('ALTER TABLE habits ADD COLUMN max_streak INTEGER DEFAULT 0');
            console.log('Migrated: Added max_streak to habits');
        } catch (e) {
            // Column exists
        }

        // Goals & Projects redesign (brief: docs/phase-one/briefs/goals.md).
        // goals.status is reused as active | someday | achieved.
        [
            { name: 'why', type: 'TEXT' },
            { name: 'emoji', type: 'TEXT' },
            { name: 'color', type: 'TEXT' },
            { name: 'start_date', type: 'TEXT' },
            { name: 'achieved_at', type: 'TEXT' },
            // GOAL-5: cover banner. NULL = the default cover picked from the goal id; 'preset:<id>' or a small image data URL.
            // cover_pos is the vertical focal point (0-100) for an uploaded image. Both sync (cloud columns: SUPABASE_SETUP.md).
            { name: 'cover', type: 'TEXT' },
            { name: 'cover_pos', type: 'INTEGER' },
        ].forEach(col => {
            try {
                this.db.run(`ALTER TABLE goals ADD COLUMN ${col.name} ${col.type}`);
                console.log(`Migrated: Added ${col.name} to goals`);
            } catch (e) {
                // Column exists
            }
        });

        // Habits redesign (brief: docs/phase-one/briefs/habits.md).
        [
            { table: 'habits', name: 'emoji', type: 'TEXT' },
            { table: 'habits', name: 'color', type: 'TEXT' },
            { table: 'habits', name: 'identity', type: 'TEXT' },
            { table: 'habits', name: 'tiny_version', type: 'TEXT' },
            { table: 'habits', name: 'full_version', type: 'TEXT' },
            { table: 'habits', name: 'cue_type', type: 'TEXT' },          // after | time
            { table: 'habits', name: 'cue', type: 'TEXT' },
            { table: 'habits', name: 'place', type: 'TEXT' },
            { table: 'habits', name: 'schedule_type', type: 'TEXT' },     // daily | weekdays | weekly
            { table: 'habits', name: 'schedule_days', type: 'TEXT' },     // "1,3,5" (0 = Sunday)
            { table: 'habits', name: 'weekly_target', type: 'INTEGER' },
            { table: 'habits', name: 'time_of_day', type: 'TEXT' },       // morning | afternoon | evening | anytime
            { table: 'habits', name: 'goal_id', type: 'TEXT' },
            { table: 'habits', name: 'status', type: 'TEXT' },            // active | paused | archived
            { table: 'habits', name: 'is_replacement', type: 'INTEGER DEFAULT 0' },
            { table: 'habits', name: 'paused_at', type: 'TEXT' },
            { table: 'habits', name: 'updated_at', type: 'TEXT' },
            { table: 'habits', name: 'shared_habit_id', type: 'TEXT' },   // SOC-8: links my habit to a habit buddy item (shared_items.id); NULL = personal
            { table: 'habit_logs', name: 'kind', type: 'TEXT' },          // done | more | skip (NULL = done)
            { table: 'habit_logs', name: 'day', type: 'TEXT' },           // yyyy-MM-dd (local)
        ].forEach(col => {
            try {
                this.db.run(`ALTER TABLE ${col.table} ADD COLUMN ${col.name} ${col.type}`);
                console.log(`Migrated: Added ${col.name} to ${col.table}`);
            } catch (e) {
                // Column exists
            }
        });

        // Calendar redesign (brief: docs/phase-one/briefs/calendar.md).
        // A task's due_at is its deadline; planned_start/planned_minutes is when it will be done.
        // TASK-15: a reminder (minutes before the deadline) and one level of subtasks that sync like goal_steps.
        ['tasks ADD COLUMN remind_before INTEGER', 'subtasks ADD COLUMN order_index INTEGER DEFAULT 0',
            'subtasks ADD COLUMN created_at TEXT', 'subtasks ADD COLUMN updated_at TEXT'].forEach(stmt => {
            try { this.db.run(`ALTER TABLE ${stmt}`); } catch (e) { /* column exists */ }
        });

        ['planned_start TEXT', 'planned_minutes INTEGER'].forEach(col => {
            try {
                this.db.run(`ALTER TABLE tasks ADD COLUMN ${col}`);
                console.log(`Migrated: Added ${col} to tasks`);
            } catch (e) {
                // Column exists
            }
        });
        this.db.run(`
            CREATE TABLE IF NOT EXISTS events (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                start_at TEXT NOT NULL,
                end_at TEXT,
                all_day INTEGER DEFAULT 0,
                place TEXT,
                color TEXT,
                repeat TEXT,
                exdates TEXT,
                notes TEXT,
                created_at TEXT,
                updated_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_at);

            CREATE TABLE IF NOT EXISTS rest_blocks (
                id TEXT PRIMARY KEY,
                start_at TEXT NOT NULL,
                end_at TEXT NOT NULL,
                all_day INTEGER DEFAULT 0,
                label TEXT,
                created_at TEXT
            );

            CREATE TABLE IF NOT EXISTS app_migrations (
                id TEXT PRIMARY KEY,
                ran_at TEXT
            );
        `);
                // UI-1: "This and following" ends a repeating series on a day (yyyy-MM-dd, last day included).
        try {
            this.db.run('ALTER TABLE events ADD COLUMN repeat_until TEXT');
            console.log('Migrated: Added repeat_until to events');
        } catch (e) {
            // Column exists
        }
this.runOnce('calendar-events-from-tasks', () => {
            // The old calendar saved events as tasks in fixed categories. Move the clearly
            // event-like ones (Event, Meeting) into the events table, once.
            const stmt = this.db.prepare("SELECT * FROM tasks WHERE category IN ('Event', 'Meeting') AND due_at IS NOT NULL");
            const rows = [];
            while (stmt.step()) rows.push(stmt.getAsObject());
            stmt.free();
            rows.forEach(t => {
                const start = new Date(t.due_at);
                if (Number.isNaN(start.getTime())) return;
                const end = new Date(start.getTime() + 60 * 60 * 1000);
                this.db.run(
                    'INSERT OR IGNORE INTO events (id, title, start_at, end_at, all_day, color, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [t.id, t.title, start.toISOString(), end.toISOString(), 0, t.category === 'Meeting' ? 'teal' : 'violet', t.description || null, t.created_at, new Date().toISOString()]
                );
                this.db.run('DELETE FROM tasks WHERE id = ?', [t.id]);
            });
            if (rows.length) console.log(`Migrated: moved ${rows.length} calendar events out of tasks`);
        });

        // Wellness redesign (brief: docs/phase-one/briefs/wellness.md).
        this.db.run(`
            CREATE TABLE IF NOT EXISTS wellness_log (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                seconds INTEGER DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_wellness_log_created ON wellness_log(created_at);
            CREATE TABLE IF NOT EXISTS article_state (
                article_id INTEGER PRIMARY KEY,
                bookmarked INTEGER DEFAULT 0,
                progress REAL DEFAULT 0,
                read_at TEXT,
                updated_at TEXT
            );
        `);

        // Diary redesign (brief: docs/phase-one/briefs/diary.md).
        [
            'entry_date TEXT', "entry_type TEXT DEFAULT 'free'", 'prompt TEXT', 'mood_score INTEGER', 'emotions TEXT',
            'tags TEXT', 'stickers TEXT', 'word_count INTEGER DEFAULT 0', 'encrypted INTEGER DEFAULT 0', 'cipher TEXT',
        ].forEach(col => {
            try {
                this.db.run(`ALTER TABLE diary_entries ADD COLUMN ${col}`);
                console.log(`Migrated: Added ${col.split(' ')[0]} to diary_entries`);
            } catch (e) {
                // Column exists
            }
        });
        this.db.run(`
            CREATE TABLE IF NOT EXISTS stickers (
                id TEXT PRIMARY KEY,
                name TEXT,
                src TEXT NOT NULL,
                kind TEXT DEFAULT 'photo',
                created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS diary_vault (
                id TEXT PRIMARY KEY,
                salt_pin TEXT NOT NULL,
                wrapped_pin TEXT NOT NULL,
                salt_rec TEXT NOT NULL,
                wrapped_rec TEXT NOT NULL,
                auto_lock_min INTEGER DEFAULT 5,
                created_at TEXT
            );
        `);
        this.runOnce('diary-mood-scale', () => {
            // Old 5-icon moods -> 1..5 scale (+ an emotion word), and a day key from created_at.
            const map = { happy: [4, 'content'], neutral: [3, null], sad: [2, 'sad'], productive: [4, 'proud'], stressed: [2, 'stressed'] };
            const stmt = this.db.prepare('SELECT id, mood, created_at FROM diary_entries WHERE mood_score IS NULL');
            const rows = [];
            while (stmt.step()) rows.push(stmt.getAsObject());
            stmt.free();
            rows.forEach(r => {
                const [score, emotion] = map[r.mood] || [3, null];
                const d = new Date(r.created_at || Date.now());
                const pad = (n) => String(n).padStart(2, '0');
                const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                this.db.run('UPDATE diary_entries SET mood_score = ?, emotions = ?, entry_date = COALESCE(entry_date, ?), entry_type = COALESCE(entry_type, ?) WHERE id = ?',
                    [score, JSON.stringify(emotion ? [emotion] : []), day, 'free', r.id]);
            });
        });

        // Notes redesign (brief: docs/phase-one/briefs/notes.md).
        [
            'plain_text TEXT', 'color TEXT', 'pinned INTEGER DEFAULT 0', 'archived INTEGER DEFAULT 0',
            'trashed_at TEXT', 'inbox INTEGER DEFAULT 0', "kind TEXT DEFAULT 'note'", 'sketch TEXT',
        ].forEach(col => {
            try {
                this.db.run(`ALTER TABLE notes ADD COLUMN ${col}`);
                console.log(`Migrated: Added ${col.split(' ')[0]} to notes`);
            } catch (e) {
                // Column exists
            }
        });
        this.db.run(`
            CREATE TABLE IF NOT EXISTS labels (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT,
                created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS note_labels (
                note_id TEXT NOT NULL,
                label_id TEXT NOT NULL,
                PRIMARY KEY (note_id, label_id)
            );
            CREATE TABLE IF NOT EXISTS note_links (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL,
                target_type TEXT NOT NULL,
                target_id TEXT NOT NULL,
                created_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links(target_type, target_id);
        `);

        // Steps: small actions inside a milestone (goal_phases row).
        // assignee_id / actor_id are NULL for "me"; phase two points them at real users.
        this.db.run(`
            CREATE TABLE IF NOT EXISTS goal_steps (
                id TEXT PRIMARY KEY,
                goal_id TEXT NOT NULL,
                phase_id TEXT,
                title TEXT NOT NULL,
                done INTEGER DEFAULT 0,
                done_at TEXT,
                estimate_minutes INTEGER DEFAULT 0,
                due_at TEXT,
                assignee_id TEXT,
                task_id TEXT,
                order_index INTEGER DEFAULT 0,
                created_at TEXT,
                updated_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_goal_steps_goal ON goal_steps(goal_id);

            CREATE TABLE IF NOT EXISTS goal_activity (
                id TEXT PRIMARY KEY,
                goal_id TEXT NOT NULL,
                actor_id TEXT,
                type TEXT NOT NULL,
                payload TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_goal_activity_goal ON goal_activity(goal_id, created_at);
        `);

        // SOC-9 (Grove shared goals): shared_id marks a row that belongs to a shared goal (= the goal id; NULL = personal). Those rows
        // never reach the personal cloud (trigger filter, allRows, coerce strip, pull guard). done_by: NULL = me, else a Grove user id,
        // so a partner's ticks pay nothing and do not count in stats (rule 5). All four are device-only columns.
        [
            { table: 'goals', name: 'shared_id' },
            { table: 'goal_phases', name: 'shared_id' },
            { table: 'goal_steps', name: 'shared_id' },
            { table: 'goal_steps', name: 'done_by' },
            { table: 'goal_activity', name: 'shared_id' },
        ].forEach(col => {
            try { this.db.run(`ALTER TABLE ${col.table} ADD COLUMN ${col.name} TEXT`); } catch (e) { /* column exists */ }
        });
        this.db.run('CREATE INDEX IF NOT EXISTS idx_goals_shared ON goals(shared_id)');
        this.db.run('CREATE INDEX IF NOT EXISTS idx_goal_steps_shared ON goal_steps(shared_id)');

        // Momentum reward engine (MOM-1..4, ANTI-1..5, STREAK-1/2). Brief: docs/phase-one/briefs/momentum.md
        // reward_ledger is append-only and hash-chained (tamper-evident, ANTI-5). One row per
        // (source, source_id), so the same task, session or check-in can never pay twice.
        this.db.run(`
            CREATE TABLE IF NOT EXISTS reward_ledger (
                id TEXT PRIMARY KEY,
                seq INTEGER NOT NULL,
                day TEXT NOT NULL,
                source TEXT NOT NULL,
                source_id TEXT NOT NULL,
                coins INTEGER DEFAULT 0,
                xp INTEGER DEFAULT 0,
                note TEXT,
                meta TEXT,
                created_at TEXT NOT NULL,
                prev_hash TEXT,
                hash TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_reward_ledger_day ON reward_ledger(day);

            CREATE TABLE IF NOT EXISTS reward_badges (
                badge_id TEXT PRIMARY KEY,
                unlocked_at TEXT NOT NULL,
                seen INTEGER DEFAULT 0
            );

            -- App-level key-value notes that are not rewards (Extensions interest and suggestions, EXT-1).
            CREATE TABLE IF NOT EXISTS app_meta (
                key TEXT PRIMARY KEY,
                value TEXT
            );

            CREATE TABLE IF NOT EXISTS reward_meta (
                key TEXT PRIMARY KEY,
                value TEXT
            );

            -- Cozy room (GAME-1): furniture you own. placed = 0 means it is in storage.
            -- x, z = grid cell; rot = 0..3 quarter turns (wall items: 0 back wall, 1 left wall).
            CREATE TABLE IF NOT EXISTS room_items (
                id TEXT PRIMARY KEY,
                item_id TEXT NOT NULL,
                placed INTEGER DEFAULT 0,
                x INTEGER DEFAULT 0,
                z INTEGER DEFAULT 0,
                rot INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT
            );

            -- Cozy garden (GAME-2). Brief: docs/phase-one/briefs/garden.md
            -- Growth is stored as growth_ms + last_tick + watered_at so it can be recomputed after any absence.
            CREATE TABLE IF NOT EXISTS garden_plants (
                id TEXT PRIMARY KEY,
                species TEXT NOT NULL,
                x INTEGER DEFAULT 0,
                z INTEGER DEFAULT 0,
                planted_at TEXT,
                watered_at TEXT,
                growth_ms INTEGER DEFAULT 0,
                last_tick TEXT,
                bloomed_at TEXT,
                variant TEXT,
                gathered INTEGER DEFAULT 0
            );
            -- Decor (G2). Created now so backups and later versions agree on the shape.
            CREATE TABLE IF NOT EXISTS garden_items (
                id TEXT PRIMARY KEY,
                item_id TEXT NOT NULL,
                placed INTEGER DEFAULT 0,
                x INTEGER DEFAULT 0,
                z INTEGER DEFAULT 0,
                rot INTEGER DEFAULT 0,
                created_at TEXT,
                updated_at TEXT
            );
            CREATE TABLE IF NOT EXISTS garden_seeds (
                species TEXT PRIMARY KEY,
                count INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS garden_land (
                patch_id TEXT PRIMARY KEY,
                bought_at TEXT
            );
            -- Free seeds and sunshine, one row per unique key (starter, gift:YYYY-MM-DD, sun:<sessionId>).
            CREATE TABLE IF NOT EXISTS garden_gifts (
                key TEXT PRIMARY KEY,
                kind TEXT,
                payload TEXT,
                created_at TEXT
            );
        `);
        // reward_ledger uniqueness is per device (SYNC-1 step 4a); the indexes are created in setupSyncTracking,
        // after device_id exists and legacy rows are filled.
        // SYNC-1 Step 2: local change tracking (updated_at, outbox, triggers). Never blocks startup.
        try {
            this.setupSyncTracking();
        } catch (e) {
            console.error('Sync tracking setup failed (the app still works, sync will not):', e);
        }
        // SOC-2: Grove's local cache and queue (device-only: not in SYNC_TABLES or BACKUP_TABLES). Never blocks startup.
        try {
            this.setupSocial();
        } catch (e) {
            console.error('Grove tables setup failed (the app still works, Grove will not):', e);
        }
    }

    /* ---------- Grove local state (SOC-2) ----------
     * Brief: docs/phase-one/briefs/friends.md Section 7.2. Main process only; the renderer is refused these tables
     * (see isPrivateSql). Social bookkeeping (user id, cursors) lives in sync_state under keys that start with social_. */

    /** Tables the app screens may never read or write through db-query (sync and Grove bookkeeping). */
    static PRIVATE_TABLE_RE = /\b(sync_(outbox|state)|shared_outbox|social_(cache|queue))\b/i;
    isPrivateSql(sql) { return DatabaseManager.PRIVATE_TABLE_RE.test(String(sql)); }

    setupSocial() {
        this.db.run(`
            CREATE TABLE IF NOT EXISTS social_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS social_queue (
                id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, payload TEXT NOT NULL, at TEXT NOT NULL,
                tries INTEGER DEFAULT 0, last_error TEXT
            );
        `);
    }

    /** { value (parsed), updatedAt } or null. */
    socialCacheGet(key) {
        const r = this._all('SELECT value, updated_at FROM social_cache WHERE key = ?', [key])[0];
        if (!r) return null;
        try { return { value: JSON.parse(r.value), updatedAt: r.updated_at }; } catch { return null; }
    }
    socialCacheSet(key, value, { save = true } = {}) {
        this.db.run('INSERT OR REPLACE INTO social_cache (key, value, updated_at) VALUES (?, ?, ?)', [key, JSON.stringify(value), new Date().toISOString()]);
        if (save) this.save();
    }
    socialCacheDelete(key, { save = true } = {}) {
        this.db.run('DELETE FROM social_cache WHERE key = ?', [key]);
        if (save) this.save();
    }
    socialCacheClear({ save = true } = {}) {
        this.db.run('DELETE FROM social_cache');
        if (save) this.save();
    }

    /** Oldest first: [{ id, action, payload (parsed), at, tries, lastError }]. */
    socialQueueList(limit = 100) {
        return this._all('SELECT id, action, payload, at, tries, last_error FROM social_queue ORDER BY id LIMIT ?', [limit]).map((r) => {
            let payload = null;
            try { payload = JSON.parse(r.payload); } catch { /* damaged row: dropped by the engine */ }
            return { id: r.id, action: r.action, payload, at: r.at, tries: r.tries || 0, lastError: r.last_error || null };
        });
    }
    socialQueuePush(action, payload, { save = true } = {}) {
        this.db.run('INSERT INTO social_queue (action, payload, at, tries) VALUES (?, ?, ?, 0)', [action, JSON.stringify(payload), new Date().toISOString()]);
        const id = this._all('SELECT last_insert_rowid() AS id')[0].id;
        if (save) this.save();
        return id;
    }
    socialQueueDone(id, { save = true } = {}) {
        this.db.run('DELETE FROM social_queue WHERE id = ?', [id]);
        if (save) this.save();
    }
    socialQueueFail(id, error, { save = true } = {}) {
        this.db.run('UPDATE social_queue SET tries = COALESCE(tries, 0) + 1, last_error = ? WHERE id = ?', [error == null ? null : String(error), id]);
        if (save) this.save();
    }
    socialQueueCount() { return this._all('SELECT COUNT(*) AS n FROM social_queue')[0].n; }

    /* ---------- Habit buddies (SOC-8): the engine's view of my linked habits ----------
     * Partners' check-ins are never written to habit_logs (rule 5); only my own logs are read here, to publish them. */

    getHabitRow(id) { return this._all('SELECT id, title, tiny_version, emoji, color, schedule_type, schedule_days, weekly_target, shared_habit_id FROM habits WHERE id = ?', [id])[0] || null; }
    linkedHabits() { return this._all('SELECT id, title, shared_habit_id FROM habits WHERE shared_habit_id IS NOT NULL AND shared_habit_id <> \'\''); }
    /** [{ day: 'yyyy-MM-dd', kind: 'done'|'more'|'skip' }] for one habit from `fromDay` on (rows without a day use the local date of completed_at). */
    habitLogsSince(habitId, fromDay) {
        const pad = (n) => String(n).padStart(2, '0');
        const out = [];
        for (const r of this._all('SELECT day, kind, completed_at FROM habit_logs WHERE habit_id = ?', [habitId])) {
            let day = r.day;
            if (!day && r.completed_at) { const d = new Date(r.completed_at); if (!Number.isNaN(d.getTime())) day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
            if (day && day >= fromDay) out.push({ day, kind: r.kind || 'done' });
        }
        return out;
    }
    setHabitLink(habitId, itemId) {
        this.db.run('UPDATE habits SET shared_habit_id = ?, updated_at = ? WHERE id = ?', [itemId || null, new Date().toISOString(), habitId]);
        const n = this.db.getRowsModified();
        if (n > 0) this.save();
        return n;
    }
    /** My habits stay mine when a buddy item ends or I leave: only the link goes. -> number of habits unlinked. */
    unlinkHabitsOfItem(itemId, { save = true } = {}) {
        this.db.run('UPDATE habits SET shared_habit_id = NULL, updated_at = ? WHERE shared_habit_id = ?', [new Date().toISOString(), itemId]);
        const n = this.db.getRowsModified();
        if (n > 0 && save) this.save();
        return n;
    }

    /* ---------- Shared goals, local layer (SOC-9) ----------
     * Brief: docs/phase-one/briefs/friends.md Sections 7.1-7.4. Rows of a shared goal live in goals / goal_phases / goal_steps /
     * goal_activity with shared_id = the goal id. INVARIANT: they never exist in the personal cloud. It is enforced in four places:
     * the personal trigger filter (setupSyncTracking), allRows, the coerce strip (sync/coerce.cjs) and the pull guard (sync/pull.cjs);
     * sync/push.cjs also refuses to upload one. Changes to them go to shared_outbox (only while Grove is signed in). Main process only. */

    /** Local-only columns the personal cloud has never heard of (stripped before upload). */
    static SHARED_LOCAL_COLUMNS = { goals: ['shared_id'], goal_phases: ['shared_id'], goal_steps: ['shared_id', 'done_by'], goal_activity: ['shared_id'] };

    _isoNow() { return new Date().toISOString(); }
    _cols(tbl) { return (this.db.exec(`PRAGMA table_info(${tbl})`)[0]?.values || []).map(r => r[1]); }
    _sharedTable(tbl) {
        if (!DatabaseManager.SHARED_TABLES.includes(tbl)) throw new Error(`Not a shared-goal table: ${tbl}`);
        return tbl;
    }
    /** Run fn with both outboxes silenced (sync_state.applying = 1), in one transaction. All or nothing. */
    _silently(fn) {
        this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '1')");
        try {
            this.db.run('BEGIN');
            try { const out = fn(); this.db.run('COMMIT'); return out; }
            catch (e) { try { this.db.run('ROLLBACK'); } catch (e2) { /* none */ } throw e; }
        } finally {
            this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '0')");
        }
    }
    _insertRow(tbl, row) {
        const cols = Object.keys(row).filter(c => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
        this.db.run(`INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map(c => (row[c] === undefined ? null : row[c])));
    }

    /** Oldest unsent shared changes first: [{ id, tbl, pk (JSON text), op, at }]. */
    getSharedOutbox(limit = 500) { return this._all('SELECT id, tbl, pk, op, at FROM shared_outbox ORDER BY id LIMIT ?', [limit]); }
    sharedOutboxCount() { return this._all('SELECT COUNT(*) AS n FROM shared_outbox')[0].n; }
    clearSharedOutbox(ids) {
        const list = (ids || []).map(Number).filter(Number.isInteger);
        for (let i = 0; i < list.length; i += 500) {
            const chunk = list.slice(i, i + 500);
            this.db.run(`DELETE FROM shared_outbox WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk);
        }
        this.save();
        return list.length;
    }
    /** Pending shared changes as a Map 'tbl|{pk}' -> { tbl, pk, ids, op, at } (latest op per key), like pendingMap(). */
    sharedPending() {
        const map = new Map();
        for (const r of this._all('SELECT id, tbl, pk, op, at FROM shared_outbox ORDER BY id')) {
            let pk; try { pk = JSON.stringify(JSON.parse(r.pk)); } catch { pk = r.pk; }
            const k = `${r.tbl}|${pk}`;
            const e = map.get(k) || { tbl: r.tbl, pk: JSON.parse(r.pk), ids: [], op: r.op, at: r.at };
            e.ids.push(r.id); e.op = r.op; e.at = r.at;
            map.set(k, e);
        }
        return map;
    }
    /** Queue an upsert of every shared row (or of one item's rows): used after a sign-in, when edits made while signed out were not tracked.
     * The cloud keeps the newer row by updated_at, so re-sending is safe. Returns the number queued. */
    requeueShared(itemId = null) {
        let n = 0;
        const at = this._isoNow();
        for (const t of DatabaseManager.SHARED_TABLES) {
            const rows = this._all(`SELECT id FROM ${t} WHERE ${itemId ? 'shared_id = ?' : 'shared_id IS NOT NULL'}`, itemId ? [itemId] : []);
            for (const r of rows) { this.db.run('INSERT INTO shared_outbox (tbl, pk, op, at) VALUES (?, ?, ?, ?)', [t, JSON.stringify({ id: r.id }), 'upsert', at]); n += 1; }
        }
        if (n) this.save();
        return n;
    }
    /** The current row of a shared-goal table or null (shared and personal alike). */
    getSharedRow(tbl, id) { this._sharedTable(tbl); return this._all(`SELECT * FROM ${tbl} WHERE id = ?`, [id])[0] || null; }
    /** Every local row of one shared goal: { goals, goal_phases, goal_steps, goal_activity }. */
    sharedRowsOf(itemId) {
        return Object.fromEntries(DatabaseManager.SHARED_TABLES.map(t => [t, this._all(`SELECT * FROM ${t} WHERE shared_id = ?`, [itemId])]));
    }
    /** Item ids (goals.shared_id) of the shared goals on this PC. */
    sharedItemIds() { return this._all('SELECT DISTINCT shared_id AS id FROM goals WHERE shared_id IS NOT NULL').map(r => r.id); }

    /**
     * Apply rows pulled from Grove into the shared goal tables. `rows` are local-shaped (the column mapping of Section 7.4 is done by
     * the caller); shared_id is forced (goals: the id itself, others: row.shared_id or row.goal_id). `deletes` are ids or { id, at }.
     * Last write wins by updated_at (strictly newer wins; a delete wins when its `at` is not older than the local row).
     * Never touches a personal row (shared_id NULL) and keeps local-only columns that are not in the row (task_id). Both outboxes are
     * silenced and updated_at is kept as given. All or nothing. Returns { upserted, deleted }.
     */
    applyShared(tbl, rows = [], deletes = []) {
        this._sharedTable(tbl);
        const allowed = new Set(this._cols(tbl));
        let upserted = 0, deleted = 0;
        try {
            this._silently(() => {
                for (const raw of rows) {
                    if (!raw || typeof raw !== 'object' || !raw.id) continue;
                    const sid = tbl === 'goals' ? raw.id : (raw.shared_id || raw.goal_id);
                    if (!sid) continue;
                    const row = { ...raw, shared_id: sid };
                    const local = this._all(`SELECT shared_id, updated_at FROM ${tbl} WHERE id = ?`, [row.id])[0];
                    if (local && local.shared_id == null) continue; // a personal row with the same id is never overwritten
                    if (local && String(row.updated_at || '') <= String(local.updated_at || '')) continue;
                    if (!row.updated_at) row.updated_at = this._isoNow();
                    const cols = Object.keys(row).filter(c => allowed.has(c) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
                    const rest = cols.filter(c => c !== 'id');
                    this.db.run(
                        `INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) ON CONFLICT(id) DO UPDATE SET ${rest.map(c => `${c} = excluded.${c}`).join(', ')}`,
                        cols.map(c => (row[c] === undefined ? null : row[c]))
                    );
                    upserted += 1;
                }
                for (const d of deletes) {
                    const id = d && typeof d === 'object' ? d.id : d;
                    const at = d && typeof d === 'object' ? d.at : null;
                    if (!id) continue;
                    const local = this._all(`SELECT shared_id, updated_at FROM ${tbl} WHERE id = ?`, [id])[0];
                    if (!local || local.shared_id == null) continue;
                    if (at && String(local.updated_at || '') > String(at)) continue; // edited after the delete: the edit wins
                    this.db.run(`DELETE FROM ${tbl} WHERE id = ?`, [id]);
                    deleted += 1;
                }
            });
        } finally {
            this.save();
        }
        return { upserted, deleted };
    }

    /** Forget queued shared changes for these row ids. */
    _purgeSharedOutbox(idsByTable) {
        for (const [t, ids] of Object.entries(idsByTable)) {
            for (const id of ids) this.db.run('DELETE FROM shared_outbox WHERE tbl = ? AND pk = ?', [t, JSON.stringify({ id })]);
        }
    }

    /**
     * Turn a personal goal into a shared one (Section 8.4), in one transaction. Fresh ids everywhere: the new goal id is the shared item id
     * (newIds.goalId), phases/steps/activity get ids from newIds.phases / .steps / .activity ({ oldId: newId }) or new uuids. The old personal
     * rows are deleted the normal way (personal outbox deletes), so the personal cloud never has to hold a shared row; the new rows reach
     * shared_outbox as upserts (when Grove is signed in). habits.goal_id follows. Returns { goalId, phases, steps, activity } (id maps) or null.
     */
    shareGoalLocal(oldId, newIds = {}) {
        const goal = this._all('SELECT * FROM goals WHERE id = ? AND shared_id IS NULL', [oldId])[0];
        if (!goal) return null;
        const uuid = () => require('crypto').randomUUID();
        const now = this._isoNow();
        const gid = newIds.goalId || uuid();
        if (gid === oldId || this._all('SELECT 1 FROM goals WHERE id = ?', [gid]).length) throw new Error('The shared goal id is already in use');
        const phases = this._all('SELECT * FROM goal_phases WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
        const steps = this._all('SELECT * FROM goal_steps WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
        const acts = this._all('SELECT * FROM goal_activity WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
        const maps = { phases: {}, steps: {}, activity: {} };
        phases.forEach(r => { maps.phases[r.id] = (newIds.phases && newIds.phases[r.id]) || uuid(); });
        steps.forEach(r => { maps.steps[r.id] = (newIds.steps && newIds.steps[r.id]) || uuid(); });
        acts.forEach(r => { maps.activity[r.id] = (newIds.activity && newIds.activity[r.id]) || uuid(); });
        this.db.run('BEGIN');
        try {
            this._insertRow('goals', { ...goal, id: gid, shared_id: gid, updated_at: now });
            for (const r of phases) this._insertRow('goal_phases', { ...r, id: maps.phases[r.id], goal_id: gid, shared_id: gid, updated_at: now });
            for (const r of steps) this._insertRow('goal_steps', { ...r, id: maps.steps[r.id], goal_id: gid, phase_id: r.phase_id ? (maps.phases[r.phase_id] || null) : null, shared_id: gid, done_by: null, assignee_id: r.assignee_id, updated_at: now }); // SOC-10: NULL (mine) stays NULL; only steps created later on a shared goal default to '' (nobody)
            for (const r of acts) this._insertRow('goal_activity', { ...r, id: maps.activity[r.id], goal_id: gid, shared_id: gid });
            // Old personal rows go the normal way: the personal outbox records the deletes.
            this.db.run('DELETE FROM goal_steps WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
            this.db.run('DELETE FROM goal_phases WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
            this.db.run('DELETE FROM goal_activity WHERE goal_id = ? AND shared_id IS NULL', [oldId]);
            this.db.run('DELETE FROM goals WHERE id = ? AND shared_id IS NULL', [oldId]);
            this.db.run('UPDATE habits SET goal_id = ? WHERE goal_id = ?', [gid, oldId]);
            this.db.run("UPDATE note_links SET target_id = ? WHERE target_type = 'goal' AND target_id = ?", [gid, oldId]);
            this.db.run('COMMIT');
        } catch (e) { try { this.db.run('ROLLBACK'); } catch (e2) { /* none */ } throw e; }
        this.save();
        return { goalId: gid, ...maps };
    }

    /**
     * Leave or end a shared goal but keep it as a personal goal ("Leave and keep a copy"): the shared rows go (silently: the team's cloud rows
     * are NOT deleted) and personal copies with NEW ids and shared_id NULL appear, so the personal outbox gets upserts. A step a partner finished comes back open on the copy
     * (done_by is local only and the personal cloud has no column for it, so it could not stay out of stats on other PCs); assignees are cleared (they were Grove users). habits.goal_id follows.
     * Returns { goalId, phases, steps, activity } (id maps) or null when the item is not here.
     */
    keepSharedCopy(itemId) {
        const goal = this._all('SELECT * FROM goals WHERE id = ? AND shared_id = ?', [itemId, itemId])[0];
        if (!goal) return null;
        const uuid = () => require('crypto').randomUUID();
        const rows = this.sharedRowsOf(itemId);
        const gid = uuid();
        const maps = { phases: {}, steps: {}, activity: {} };
        rows.goal_phases.forEach(r => { maps.phases[r.id] = uuid(); });
        rows.goal_steps.forEach(r => { maps.steps[r.id] = uuid(); });
        rows.goal_activity.forEach(r => { maps.activity[r.id] = uuid(); });
        const now = this._isoNow();
        this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '1')");
        try {
            this.db.run('BEGIN');
            try {
                // 1. silent: remove the shared rows and their queued shared changes
                this._purgeSharedOutbox(Object.fromEntries(DatabaseManager.SHARED_TABLES.map(t => [t, rows[t].map(r => r.id)])));
                for (const t of DatabaseManager.SHARED_TABLES) this.db.run(`DELETE FROM ${t} WHERE shared_id = ?`, [itemId]);
                // 2. loud: the copies are ordinary personal rows, so the personal triggers queue upserts
                this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '0')");
                this._insertRow('goals', { ...goal, id: gid, shared_id: null, updated_at: now });
                for (const r of rows.goal_phases) this._insertRow('goal_phases', { ...r, id: maps.phases[r.id], goal_id: gid, shared_id: null, updated_at: now });
                for (const r of rows.goal_steps) this._insertRow('goal_steps', { ...r, id: maps.steps[r.id], goal_id: gid, phase_id: r.phase_id ? (maps.phases[r.phase_id] || null) : null, shared_id: null, assignee_id: null, updated_at: now, ...(r.done_by ? { done: 0, done_at: null, done_by: null } : {}) }); // SOC-11: done_by never reaches the personal cloud (LOCAL_ONLY) and the cloud has no column for it, so a partner's step cannot stay done on the copy (other PCs would count it as mine, rule 5): it comes back open
                for (const r of rows.goal_activity) this._insertRow('goal_activity', { ...r, id: maps.activity[r.id], goal_id: gid, shared_id: null });
                this.db.run('UPDATE habits SET goal_id = ? WHERE goal_id = ?', [gid, itemId]);
                this.db.run("UPDATE note_links SET target_id = ? WHERE target_type = 'goal' AND target_id = ?", [gid, itemId]);
                this.db.run('COMMIT');
            } catch (e) { try { this.db.run('ROLLBACK'); } catch (e2) { /* none */ } throw e; }
        } finally {
            this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '0')");
            this.save();
        }
        return { goalId: gid, ...maps };
    }

    /** Leave or end a shared goal and remove it from this PC ("Leave and remove it from this PC"). Silent: nothing is deleted in the cloud.
     * Habits that pointed at it lose the link. Returns the number of rows removed. */
    dropShared(itemId) {
        const rows = this.sharedRowsOf(itemId);
        let n = 0;
        this._silently(() => {
            this._purgeSharedOutbox(Object.fromEntries(DatabaseManager.SHARED_TABLES.map(t => [t, rows[t].map(r => r.id)])));
            for (const t of DatabaseManager.SHARED_TABLES) { this.db.run(`DELETE FROM ${t} WHERE shared_id = ?`, [itemId]); n += this.db.getRowsModified(); }
        });
        this.db.run('UPDATE habits SET goal_id = NULL WHERE goal_id = ?', [itemId]);
        this.save();
        return n;
    }

    /** Sign-out / account switch: forget everything Grove keeps on this PC (cache, queue, social_* state, unsent shared changes). */
    clearSocial() {
        let n = 0;
        for (const sql of ['DELETE FROM social_cache', 'DELETE FROM social_queue', 'DELETE FROM shared_outbox', "DELETE FROM sync_state WHERE key LIKE 'social\\_%' ESCAPE '\\'"]) {
            this.db.run(sql);
            n += this.db.getRowsModified();
        }
        if (n > 0) this.save(); // nothing to forget: no file write
        return n;
    }

    /* ---------- Sync tracking (SYNC-1 Step 2) ----------
     * Brief: docs/phase-one/briefs/cloud-sync.md. Local deletes stay hard deletes; every change to a
     * synced table is recorded in sync_outbox by triggers, so no page or service changes.
     * Triggers only record when sync_state.enabled = '1' and never while sync_state.applying = '1'. */

    /** Synced tables and their natural key (cloud primary key minus user_id). Same list as BACKUP_TABLES. */
    static SYNC_TABLES = [
        { table: 'tasks', key: ['id'] }, { table: 'subtasks', key: ['id'] }, { table: 'task_completions', key: ['id'] },
        { table: 'pomodoro_sessions', key: ['id'] },
        { table: 'goals', key: ['id'] }, { table: 'goal_phases', key: ['id'] },
        { table: 'goal_steps', key: ['id'] }, { table: 'goal_activity', key: ['id'] },
        { table: 'events', key: ['id'] }, { table: 'rest_blocks', key: ['id'] },
        { table: 'habits', key: ['id'] }, { table: 'habit_logs', key: ['id'] },
        { table: 'notes', key: ['id'] }, { table: 'labels', key: ['id'] },
        { table: 'note_labels', key: ['note_id', 'label_id'] }, { table: 'note_links', key: ['id'] },
        { table: 'stickers', key: ['id'] },
        // DIARY-8: the vault comes BEFORE the entries so a pull judges the vault against the entries this PC had before the pull
        { table: 'diary_vault', key: ['id'] }, { table: 'diary_entries', key: ['id'] },
        { table: 'wellness_log', key: ['id'] }, { table: 'article_state', key: ['article_id'] },
        { table: 'reward_ledger', key: ['id'] }, { table: 'reward_badges', key: ['badge_id'] },
        { table: 'reward_meta', key: ['key'] }, { table: 'app_meta', key: ['key'] },
        { table: 'room_items', key: ['id'] },
        { table: 'garden_plants', key: ['id'] }, { table: 'garden_items', key: ['id'] },
        { table: 'garden_seeds', key: ['species'] }, { table: 'garden_land', key: ['patch_id'] },
        { table: 'garden_gifts', key: ['key'] },
    ];

    /** SOC-9: tables whose rows may belong to a shared goal (column shared_id). Key is always id. Local-only columns are listed in sync/coerce.cjs. */
    static SHARED_TABLES = ['goals', 'goal_phases', 'goal_steps', 'goal_activity'];

    /** app_meta keys that belong to this PC only (onboarding/tour state). Never tracked, never uploaded. */
    static LOCAL_APP_META_KEYS = ['onboarding'];
    /** Any app_meta key starting with this prefix is also device-only. */
    static LOCAL_APP_META_PREFIX = 'local_';
    /** reward_meta keys that belong to this PC only (the garden's "last visit" clock). Never tracked, never uploaded. */
    static LOCAL_REWARD_META_KEYS = ['garden_last_visit'];

    setupSyncTracking() {
        const SQLQ = (v) => `'${String(v).replace(/'/g, "''")}'`;
        const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
        const ST = (k) => `(SELECT value FROM sync_state WHERE key = ${SQLQ(k)})`;
        const NOT_APPLYING = `COALESCE(${ST('applying')}, '0') <> '1'`;
        const ENABLED = `COALESCE(${ST('enabled')}, '0') = '1'`;
        // 4a-2: while signed out, a delete is still recorded if this PC has synced for a user (user_id set), so the
        // cloud copy gets removed at the next sign-in by that same user. Only deletes; edits are not queued.
        const HAS_USER = `COALESCE(${ST('user_id')}, '') <> ''`;
        const colsOf = (t) => (this.db.exec(`PRAGMA table_info(${t})`)[0]?.values || []).map(r => r[1]);

        // Triggers must not re-fire themselves (SQLite default; set explicitly, it is per connection).
        this.db.run('PRAGMA recursive_triggers = OFF');
        this.db.run('BEGIN');
        try {
            this.db.run(`
                CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY, value TEXT);
                CREATE TABLE IF NOT EXISTS sync_outbox (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tbl TEXT NOT NULL,
                    pk TEXT NOT NULL,
                    op TEXT NOT NULL,
                    at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sync_outbox_key ON sync_outbox(tbl, pk);
                CREATE TABLE IF NOT EXISTS shared_outbox (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    tbl TEXT NOT NULL,
                    pk TEXT NOT NULL,
                    op TEXT NOT NULL,
                    at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_shared_outbox_key ON shared_outbox(tbl, pk);
                INSERT OR IGNORE INTO sync_state (key, value) VALUES ('enabled', '0');
                UPDATE sync_state SET value = '0' WHERE key = 'applying';
                INSERT OR IGNORE INTO sync_state (key, value) VALUES ('applying', '0');
            `);
            if (!this.getSyncState('device_id')) {
                this.db.run('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', ['device_id', require('crypto').randomUUID()]);
            }

            // Drop old triggers first so the backfill below is never recorded.
            for (const { table } of DatabaseManager.SYNC_TABLES) {
                for (const sfx of ['ai', 'au', 'ad']) this.db.run(`DROP TRIGGER IF EXISTS sync_${table}_${sfx}`);
            }

            // Columns and backfill.
            const stamps = ['created_at', 'completed_at', 'unlocked_at', 'bought_at', 'start_at'];
            for (const { table } of DatabaseManager.SYNC_TABLES) {
                let cols = colsOf(table);
                if (!cols.includes('updated_at')) {
                    this.db.run(`ALTER TABLE ${table} ADD COLUMN updated_at TEXT`);
                    cols = colsOf(table);
                }
                if (table === 'reward_ledger' && !cols.includes('device_id')) {
                    this.db.run('ALTER TABLE reward_ledger ADD COLUMN device_id TEXT');
                }
                const stamp = stamps.find(c => cols.includes(c));
                this.db.run(`UPDATE ${table} SET updated_at = COALESCE(${stamp || 'NULL'}, ${NOW}) WHERE updated_at IS NULL`);
            }
            this.db.run(`UPDATE reward_ledger SET device_id = ${ST('device_id')} WHERE device_id IS NULL`);
            // Ledger uniqueness is per device: two devices may reuse a seq, and each pays its own (source, source_id).
            // The cross-device "already paid" check lives in rewardService (any device). rowText/hash exclude device_id.
            this.db.run('DROP INDEX IF EXISTS idx_reward_ledger_source');
            this.db.run('DROP INDEX IF EXISTS idx_reward_ledger_seq');
            try {
                this.db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_ledger_dev_seq ON reward_ledger(device_id, seq)');
                this.db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_ledger_dev_source ON reward_ledger(device_id, source, source_id)');
            } catch (e) {
                console.error('reward_ledger per-device indexes not created (duplicate rows exist):', e.message);
            }

            // Triggers.
            const localFilter = (row, table) => {
                if (table === 'reward_meta') return ` AND ${row}.key NOT IN (${DatabaseManager.LOCAL_REWARD_META_KEYS.map(SQLQ).join(', ')})`;
                if (table !== 'app_meta') return '';
                return ` AND ${row}.key NOT IN (${DatabaseManager.LOCAL_APP_META_KEYS.map(SQLQ).join(', ')})` +
                    ` AND ${row}.key NOT LIKE '${DatabaseManager.LOCAL_APP_META_PREFIX}%'`;
            };
            for (const { table, key } of DatabaseManager.SYNC_TABLES) {
                const pk = (row) => `json_object(${key.map(k => `${SQLQ(k)}, ${row}.${k}`).join(', ')})`;
                const ledger = table === 'reward_ledger';
                const fill = ledger ? `, device_id = COALESCE(device_id, ${ST('device_id')})` : '';
                const needFill = ledger ? ' OR NEW.device_id IS NULL' : '';
                const filled = ledger ? ' AND NEW.device_id IS NOT NULL' : '';
                // SOC-9: rows of a shared goal never enter the personal outbox, but the updated_at bump below still runs for them.
                const shareable = DatabaseManager.SHARED_TABLES.includes(table);
                const personal = (row) => (shareable ? ` AND ${row}.shared_id IS NULL` : '');
                const enqueue = (op, row, extra = '') =>
                    `INSERT INTO sync_outbox (tbl, pk, op, at) SELECT ${SQLQ(table)}, ${pk(row)}, ${SQLQ(op)}, ${NOW} WHERE ${op === 'delete' ? `(${ENABLED} OR ${HAS_USER})` : ENABLED}${personal(row)}${extra};`;

                // Insert: fill updated_at (and device_id) when missing. That fill is an UPDATE, whose own
                // trigger records the change, so only record here when nothing had to be filled.
                this.db.run(`
                    CREATE TRIGGER sync_${table}_ai AFTER INSERT ON ${table}
                    WHEN ${NOT_APPLYING}${localFilter('NEW', table)}
                    BEGIN
                        UPDATE ${table} SET updated_at = COALESCE(updated_at, ${NOW})${fill}
                            WHERE rowid = NEW.rowid AND (NEW.updated_at IS NULL${needFill});
                        ${enqueue('upsert', 'NEW', ` AND NEW.updated_at IS NOT NULL${filled}`)}
                    END;`);
                // Update: bump updated_at unless the statement changed it. Key change also deletes the old key.
                this.db.run(`
                    CREATE TRIGGER sync_${table}_au AFTER UPDATE ON ${table}
                    WHEN ${NOT_APPLYING}${localFilter('NEW', table)}
                    BEGIN
                        UPDATE ${table} SET updated_at = ${NOW} WHERE rowid = NEW.rowid AND NEW.updated_at IS OLD.updated_at;
                        ${enqueue('upsert', 'NEW')}
                        ${enqueue('delete', 'OLD', ` AND ${pk('OLD')} <> ${pk('NEW')}`)}
                        ${shareable ? enqueue('delete', 'OLD', ' AND NEW.shared_id IS NOT NULL') : ''}
                    END;`);
                this.db.run(`
                    CREATE TRIGGER sync_${table}_ad AFTER DELETE ON ${table}
                    WHEN ${NOT_APPLYING}${localFilter('OLD', table)}
                    BEGIN
                        ${enqueue('delete', 'OLD')}
                    END;`);
            }

            // SOC-9: shared rows go to shared_outbox instead, only while Grove is signed in (social_user_id is set; sign-out clears it),
            // never while a pull/apply is running (applying = 1). Same key shape as sync_outbox. updated_at is bumped by the triggers above.
            const SIGNED_IN = `COALESCE(${ST('social_user_id')}, '') <> ''`;
            for (const table of DatabaseManager.SHARED_TABLES) {
                for (const sfx of ['ai', 'au', 'ad']) this.db.run(`DROP TRIGGER IF EXISTS social_${table}_${sfx}`);
                const sq = (op, row) => `INSERT INTO shared_outbox (tbl, pk, op, at) VALUES (${SQLQ(table)}, json_object('id', ${row}.id), ${SQLQ(op)}, ${NOW});`;
                this.db.run(`CREATE TRIGGER social_${table}_ai AFTER INSERT ON ${table}
                    WHEN ${NOT_APPLYING} AND NEW.shared_id IS NOT NULL AND NEW.updated_at IS NOT NULL AND ${SIGNED_IN} BEGIN ${sq('upsert', 'NEW')} END;`); // a missing updated_at is filled by the personal trigger, whose UPDATE queues it below
                this.db.run(`CREATE TRIGGER social_${table}_au AFTER UPDATE ON ${table}
                    WHEN ${NOT_APPLYING} AND NEW.shared_id IS NOT NULL AND ${SIGNED_IN} BEGIN ${sq('upsert', 'NEW')} END;`);
                this.db.run(`CREATE TRIGGER social_${table}_ad AFTER DELETE ON ${table}
                    WHEN ${NOT_APPLYING} AND OLD.shared_id IS NOT NULL AND ${SIGNED_IN} BEGIN ${sq('delete', 'OLD')} END;`);
            }
            this.db.run('COMMIT');
        } catch (e) {
            try { this.db.run('ROLLBACK'); } catch (e2) { /* nothing to roll back */ }
            throw e;
        }
    }

    _all(sql, params = []) {
        const stmt = this.db.prepare(sql);
        stmt.bind(params);
        const rows = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        stmt.free();
        return rows;
    }

    _syncTable(tbl) {
        const t = DatabaseManager.SYNC_TABLES.find(x => x.table === tbl);
        if (!t) throw new Error(`Not a synced table: ${tbl}`);
        return t;
    }

    isLocalAppMetaKey(k) {
        return DatabaseManager.LOCAL_APP_META_KEYS.includes(k) || String(k).startsWith(DatabaseManager.LOCAL_APP_META_PREFIX);
    }

    /** True for a row of a synced table that never leaves this PC (device-only app_meta / reward_meta keys). */
    isLocalRow(tbl, row) {
        if (tbl === 'app_meta') return this.isLocalAppMetaKey(row.key);
        if (tbl === 'reward_meta') return DatabaseManager.LOCAL_REWARD_META_KEYS.includes(row.key);
        return false;
    }

    getSyncState(key) {
        const rows = this._all('SELECT value FROM sync_state WHERE key = ?', [key]);
        return rows.length ? rows[0].value : null;
    }

    setSyncState(key, value) {
        this.db.run('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', [key, value == null ? null : String(value)]);
        this.save();
    }

    /** Oldest pending changes first: [{ id, tbl, pk (JSON text), op, at }]. */
    getOutbox(limit = 500) {
        return this._all('SELECT id, tbl, pk, op, at FROM sync_outbox ORDER BY id LIMIT ?', [limit]);
    }

    outboxCount() {
        return this._all('SELECT COUNT(*) AS n FROM sync_outbox')[0].n;
    }

    clearOutbox(ids) {
        const list = (ids || []).map(Number).filter(Number.isInteger);
        for (let i = 0; i < list.length; i += 500) {
            const chunk = list.slice(i, i + 500);
            this.db.run(`DELETE FROM sync_outbox WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk);
        }
        this.save();
        return list.length;
    }

    /** Every row of a synced table, for the first full upload (device-only app_meta keys left out). */
    allRows(tbl) {
        this._syncTable(tbl);
        if (tbl === 'app_meta' || tbl === 'reward_meta') return this._all(`SELECT * FROM ${tbl}`).filter(r => !this.isLocalRow(tbl, r));
        // SOC-9: rows of a shared goal never go up in a personal full upload.
        if (DatabaseManager.SHARED_TABLES.includes(tbl)) return this._all(`SELECT * FROM ${tbl} WHERE shared_id IS NULL`);
        return this._all(`SELECT * FROM ${tbl}`);
    }

    /** The current row for a natural key (object { col: value }) or null. */
    getRow(tbl, keyObj) {
        const { key } = this._syncTable(tbl);
        const rows = this._all(`SELECT * FROM ${tbl} WHERE ${key.map(k => `${k} = ?`).join(' AND ')}`, key.map(k => keyObj[k]));
        return rows[0] || null;
    }

    /**
     * Apply rows pulled from the cloud. `rows` are full rows (extra cloud columns such as user_id, synced_at,
     * deleted_at are ignored; updated_at is kept as given). `deletes` are natural-key objects.
     * Triggers are silenced (sync_state.applying) so nothing is queued and updated_at is not touched.
     * All or nothing. Returns { upserted, deleted }.
     */
    applyRemote(tbl, rows = [], deletes = []) {
        const { key } = this._syncTable(tbl);
        const allowed = new Set((this.db.exec(`PRAGMA table_info(${tbl})`)[0]?.values || []).map(r => r[1]));
        let upserted = 0, deleted = 0;
        this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '1')");
        try {
            this.db.run('BEGIN');
            try {
                for (const row of rows) {
                    if (this.isLocalRow(tbl, row)) continue;
                    const cols = Object.keys(row).filter(c => allowed.has(c) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
                    if (key.some(k => !cols.includes(k))) continue;
                    const rest = cols.filter(c => !key.includes(c));
                    const conflict = rest.length
                        ? `DO UPDATE SET ${rest.map(c => `${c} = excluded.${c}`).join(', ')}`
                        : 'DO NOTHING';
                    this.db.run(
                        `INSERT INTO ${tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) ON CONFLICT(${key.join(',')}) ${conflict}`,
                        cols.map(c => (row[c] === undefined ? null : row[c]))
                    );
                    upserted += 1;
                }
                for (const k of deletes) {
                    if (key.some(c => k[c] === undefined)) continue;
                    this.db.run(`DELETE FROM ${tbl} WHERE ${key.map(c => `${c} = ?`).join(' AND ')}`, key.map(c => k[c]));
                    deleted += 1;
                }
                this.db.run('COMMIT');
            } catch (err) {
                try { this.db.run('ROLLBACK'); } catch (e) { /* nothing to roll back */ }
                throw err;
            }
        } finally {
            this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '0')");
            this.save();
        }
        return { upserted, deleted };
    }

    /** Pending outbox as { 'tbl|{pk}': { ids: [], op, at } } using the latest op per key (pk normalised). */
    pendingMap() {
        const map = new Map();
        for (const r of this._all('SELECT id, tbl, pk, op, at FROM sync_outbox ORDER BY id')) {
            let pk; try { pk = JSON.stringify(JSON.parse(r.pk)); } catch { pk = r.pk; }
            const k = `${r.tbl}|${pk}`;
            const e = map.get(k) || { tbl: r.tbl, pk: JSON.parse(r.pk), ids: [], op: r.op, at: r.at };
            e.ids.push(r.id); e.op = r.op; e.at = r.at;
            map.set(k, e);
        }
        return map;
    }

    /** Remove every synced row and the outbox (sign out > "remove from this PC"). Triggers silenced. */
    wipeSynced() {
        this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '1')");
        try {
            this.db.run('BEGIN');
            try {
                for (const { table } of DatabaseManager.SYNC_TABLES) {
                    if (table === 'app_meta') this.db.run("DELETE FROM app_meta WHERE key NOT IN ('onboarding') AND key NOT LIKE 'local_%'");
                    else if (table === 'reward_meta') this.db.run("DELETE FROM reward_meta WHERE key NOT IN ('garden_last_visit')");
                    else if (DatabaseManager.SHARED_TABLES.includes(table)) this.db.run(`DELETE FROM ${table} WHERE shared_id IS NULL`); // SOC-9: Grove's rows are not sync's to remove
                    else this.db.run(`DELETE FROM ${table}`);
                }
                this.db.run('DELETE FROM sync_outbox');
                this.db.run('COMMIT');
            } catch (e) { try { this.db.run('ROLLBACK'); } catch (e2) { /* none */ } throw e; }
        } finally {
            this.db.run("INSERT OR REPLACE INTO sync_state (key, value) VALUES ('applying', '0')");
            this.save();
        }
    }

    /** Run a data migration exactly once (recorded in app_migrations). */
    runOnce(id, fn) {
        const stmt = this.db.prepare('SELECT id FROM app_migrations WHERE id = ?');
        stmt.bind([id]);
        const done = stmt.step();
        stmt.free();
        if (done) return;
        try {
            fn();
            this.db.run('INSERT INTO app_migrations (id, ran_at) VALUES (?, ?)', [id, new Date().toISOString()]);
        } catch (e) {
            console.error(`Migration ${id} failed:`, e);
        }
    }

    query(sql, params = []) {
        return new Promise(async (resolve, reject) => {
            try {
                if (!this.db) {
                    if (this.initPromise) {
                        await this.initPromise;
                    } else {
                        // If query is called before init, verify if we should auto-init or fail.
                        // Ideally init() is called by main, but let's be safe.
                        throw new Error('Database not initialized');
                    }
                }

                if (sql.trim().toLowerCase().startsWith('select')) {
                    const stmt = this.db.prepare(sql);
                    stmt.bind(params);
                    const rows = [];
                    while (stmt.step()) {
                        rows.push(stmt.getAsObject());
                    }
                    stmt.free();
                    resolve(rows);
                } else {
                    this.db.run(sql, params);
                    this.save();
                    resolve({ success: true });
                }
            } catch (err) {
                console.error('Query error:', err);
                reject(err);
            }
        });
    }

    /* ---------- Backup / restore (Settings > Privacy & data) ---------- */

    /** Tables that belong in a backup. Anything else in a backup file is ignored (never interpolated into SQL). */
    static BACKUP_TABLES = [
        'tasks', 'subtasks', 'task_completions', 'pomodoro_sessions', 'goals', 'goal_phases', 'goal_steps', 'goal_activity',
        'events', 'rest_blocks', 'labels', 'note_labels', 'note_links', 'stickers', 'diary_vault', 'wellness_log',
        'article_state', 'habits', 'habit_logs', 'notes', 'diary_entries',
        'reward_ledger', 'reward_badges', 'reward_meta', 'room_items', 'app_meta',
        'garden_plants', 'garden_items', 'garden_seeds', 'garden_land', 'garden_gifts',
    ];

    /** All rows of every backup table: { table: rows[] }. */
    async exportAll() {
        const tables = {};
        for (const table of DatabaseManager.BACKUP_TABLES) {
            try {
                tables[table] = await this.query(`SELECT * FROM ${table}`);
            } catch (e) {
                console.warn(`Could not export table ${table}:`, e.message);
            }
        }
        return tables;
    }

    /**
     * Replace the content of the backup tables with `tables` ({ table: rows[] }), all or nothing.
     * Unknown tables (e.g. the removed `alarms`) and unknown columns are skipped.
     * A copy of the current database file is kept first. Returns per-table row counts.
     */
    importAll(tables) {
        if (!tables || typeof tables !== 'object') throw new Error('This file is not a Shuuchuu backup.');
        const known = new Set(DatabaseManager.BACKUP_TABLES);
        const given = Object.keys(tables).filter(t => known.has(t));
        if (given.length === 0) throw new Error('This file is not a Shuuchuu backup (no known data found).');

        const safetyCopy = this.dbPath.replace(/\.db$/, '.before-restore.db');
        try { fs.copyFileSync(this.dbPath, safetyCopy); } catch (e) { console.warn('Could not write safety copy:', e.message); }

        const counts = {};
        this.db.run('BEGIN');
        try {
            for (const table of given) {
                const rows = Array.isArray(tables[table]) ? tables[table] : [];
                // Allowed columns = the real columns of this table.
                const info = this.db.exec(`PRAGMA table_info(${table})`);
                const allowed = new Set((info[0]?.values || []).map(r => r[1]));
                this.db.run(`DELETE FROM ${table}`);
                counts[table] = 0;
                for (const row of rows) {
                    const cols = Object.keys(row).filter(c => allowed.has(c) && /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
                    if (!cols.length) continue;
                    this.db.run(
                        `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
                        cols.map(c => (row[c] === undefined ? null : row[c]))
                    );
                    counts[table] += 1;
                }
            }
            this.db.run('COMMIT');
        } catch (err) {
            try { this.db.run('ROLLBACK'); } catch (e) { /* nothing to roll back */ }
            throw err;
        }
        this.save();
        return { counts, safetyCopy };
    }

    /** Size of the database file in bytes and where it lives. */
    storageInfo() {
        let bytes = 0;
        try { bytes = fs.statSync(this.dbPath).size; } catch (e) { /* not written yet */ }
        return { bytes, dbPath: this.dbPath, folder: path.dirname(this.dbPath) };
    }
}

module.exports = new DatabaseManager();
