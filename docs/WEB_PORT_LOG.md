# Web port log

**Who reads this:** a Claude Code session that brings desktop changes into the separate web app.
**Rule:** every change to the desktop app adds one entry at the **top** of "Entries" (newest first). Keep each entry short and factual.

## How to use it (for the porting session)

1. Read the "Port status" line. Everything above the last ported entry still needs porting.
2. For each entry, open the files it lists and the commit(s) that touch them (`git log --oneline -- <file>`).
3. Port the **Portable** part as is. Rebuild the **Desktop-only** part with the web equivalent named under **Web notes**.
4. When an entry is ported, move the "Port status" marker above it.

## Desktop-only layers (never copy these to the web)

| Desktop | What the web needs instead |
|---|---|
| `main.js`, `preload.js`, IPC channels | Plain function calls or a web worker |
| `database.cjs` (sql.js in the main process) | sql.js (or IndexedDB) in the browser, same schema and triggers |
| `src/platform/index.js` (`window.electronAPI`) | A web build of the same `platform` API (rule F-1: the rest of `src/` only talks to `platform`) |
| `auth.cjs` + Electron `safeStorage` | supabase-js in the browser, session in its own storage |
| `sync/*.cjs` (main-process sync engine) | The same engine, run in the browser or a worker. Keep the diary rule: ciphertext only (rule 9) |
| Mini timer window, tray, global hotkeys, capture window | Leave out, or a PWA notification / in-page widget |

## Port status

Nothing ported yet. The web app has not started (waiting for the user's approval).

## Entries

<!-- New entries go here, newest first. Template:

### YYYY-MM-DD · ID · short title
- **What:** one or two lines on the user-visible change.
- **Files:** path, path, ...
- **Portable:** the parts that copy straight over (React, CSS, pure utils, data).
- **Desktop-only:** the parts behind Electron, with what to do on the web.
- **Web notes:** anything else the porting session must know (schema change, new setting key, migration).
-->

### 2026-12-05 · SET-9 · settings saved tick
- **What:** no more "changed" dot or always-visible Reset link. After a change a small "Saved" tick shows beside that row for about 1.5 s. Reset to default is in a hover "..." on changed rows.
- **Files:** `src/pages/Settings.jsx`, `src/components/settings/controls.jsx` (`SavedTick`), `src/components/settings/settingsRows.jsx` (per-row `reset`), `src/components/settings/settings.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · MOM-5 · activity log by date
- **What:** the log groups every entry under its date (newest first), with day totals, sticky day headers, and "Show older" in 7-day steps.
- **Files:** `src/components/momentum/MomentumParts.jsx` (`ActivityLog`), `src/components/momentum/momentum.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · TASK-7 · minimized windows dock
- **What:** minimized task windows sit in a floating glass pill dock with a name, open count, hover preview of 3 tasks, close "x", arrow-key toolbar, and a grow-from-chip restore.
- **Files:** `src/components/tasks/TaskDock.jsx`, `src/pages/Tasks.jsx`, `src/components/TaskWindow.jsx` (`originFrom`), `src/components/tasks/tasks.css` (`tk-dock-`), `taskWindow.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · TASK-6 · attention cue on "need a new date"
- **What:** the "N tasks need a new date" button breathes amber and has a bobbing calendar badge. "Not now" quiets it until tomorrow.
- **Files:** `src/components/tasks/ProgressPanel.jsx`, `src/components/tasks/AttentionBadge.jsx`, `src/hooks/useAttention.js`, `src/services/attentionService.js`, `src/utils/attentionRules.js`, `src/components/tasks/tasks.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** snooze is `app_meta` key `attention_snooze` (JSON `{ needdate: 'yyyy-MM-dd' }`), which syncs.

### 2026-12-05 · TASK-5 · kanban drag
- **What:** the dragged card stays under the cursor and drops into the column under the pointer.
- **Files:** `src/components/TaskWindow.jsx` (portal overlay, `boardCollision`), `src/components/tasks/taskWindow.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** the overlay must render in `document.body` because `.tw` has a CSS transform.

### 2026-12-05 · SYNC-1 fix · sync_pull row alias
- **What:** pull failed for tables with an `x` column (garden, room). The cloud function now uses the alias `sync_row__`.
- **Files:** Supabase migration `fix_sync_pull_row_alias`; `sync/pull.cjs` (skips malformed rows); `sync/engine.cjs` (stage names in errors); `src/utils/syncRules.js` (copy for code `other`).
- **Portable:** `syncRules.js`; the pull guard logic.
- **Desktop-only:** none. The fix is server-side, so the web gets it for free.
- **Web notes:** none.

### 2026-12-05 · FOCUS-5, HABIT-7 · focus companion lines, calm nudges, habit library
- **What:** the typed quotes were replaced by quiet lines that fit the moment. Nudges are calmer, one per interval. Identity chips and starter habits were refreshed.
- **Files:** `src/data/focusLines.js`, `src/utils/focusLines.js`, `src/components/focus/FocusLine.jsx`, `src/services/NotificationService.js`, `src/data/habitLibrary.js`, `src/components/habits/HabitBuilder.jsx`; setting `focusLines`. `Quote.jsx` was removed.
- **Portable:** all of it.
- **Desktop-only:** the mini timer line (`MiniTimer.jsx`). Native notifications become the Web Notifications API.
- **Web notes:** brief at `docs/phase-one/briefs/focus-words.md`.

### 2026-12-05 · SYNC-1, AUTH-1 · optional cloud sync with Supabase
- **What:** optional account (email, password, 6-digit code, forgot password). Offline-first sync with last-write-wins, a header sync indicator, the diary encrypted with a passphrase, and rewards on per-device hash chains.
- **Files:** `auth.cjs`, `sync/*`, `config/cloud.json`, `src/config/cloud.js`, `src/context/AccountContext.jsx`, `src/components/account/*`, `src/layouts/SyncIndicator.jsx`, `src/utils/syncRules.js`, `src/utils/settingsSync.js`, `src/utils/rewardChain.js`, `src/hooks/useSyncBridge.js`, `database.cjs` (updated_at, sync_outbox triggers).
- **Portable:** all UI and pure utils; the engine logic in `sync/` (CommonJS, injectable transport); the cloud schema is shared.
- **Desktop-only:** IPC and `safeStorage` (`auth.cjs`, `sync/keystore.cjs`, `sync/index.cjs`).
- **Web notes:**
  - The web signs into the same Supabase project (`jmplqgwojpnszvpslshd`), using the publishable key only.
  - Plan and decisions: `docs/phase-one/briefs/cloud-sync.md`.
  - Table mapping: `docs/phase-one/SUPABASE_SETUP.md`.

### 2026-12-05 · UI-3, HABIT-6 · quiet celebrations, habit idea cards
- **What:** the coin popup was replaced by toasts and one moment card. "How habits work" idea cards were added.
- **Files:** `src/context/CelebrationContext.jsx`, `src/components/celebrate/*`, `src/components/habits/HabitIdeas.jsx`, `HabitIdeaArt.jsx`, `src/data/habitIdeas.js`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** brief at `docs/phase-one/briefs/celebrations.md`.

### Before 2026-12-05 · Phase zero and phase one up to 0.9.0-beta.1
- **What:** the whole app up to the first beta. This is the baseline for the web app; port it first.
- **Files:** everything in `src/`, plus the plan in `docs/phase-one/PLAN.md` and `TODO.md`.
- **Portable:** `src/` except `src/platform/index.js`.
- **Desktop-only:** see "Desktop-only layers" above.
- **Web notes:** none.
