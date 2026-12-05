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
            CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_ledger_source ON reward_ledger(source, source_id);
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
        // One ledger row per seq, so two writers can never fork the hash chain (ANTI-5).
        // Separate and guarded: an old database with a forked chain must not block startup.
        try {
            this.db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_ledger_seq ON reward_ledger(seq)');
        } catch (e) {
            console.error('reward_ledger seq index not created (duplicate seq rows exist):', e.message);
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
        'tasks', 'task_completions', 'pomodoro_sessions', 'goals', 'goal_phases', 'goal_steps', 'goal_activity',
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
