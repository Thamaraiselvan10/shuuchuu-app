# Plan: Accounts and Cloud Sync (SYNC-1, AUTH-1)

**Status:** Approved 2026-12-05. **Step 3 (accounts) done 2026-12-05, see Section 9.** **Step 1 (cloud setup) done:** Supabase project `jmplqgwojpnszvpslshd` (name shuuchuu, ap-south-1), 31 tables with RLS, advisors clean; dashboard steps in `docs/phase-one/SUPABASE_SETUP.md`. **Step 2 (local change tracking) done 2026-12-05**, see Section 8. Steps 3 to 5 planned. Decided: account optional; diary encrypted before upload; Brevo SMTP.
**Goal:** the same data on every device. Offline keeps working fully, and changes sync when the internet is back. A small indicator always shows whether your data is saved to the cloud or waiting.

---

## 1. Which cloud database

| Option | Free tier | Fit for Shuuchuu |
|---|---|---|
| **Supabase** (recommended) | 500 MB database, 50,000 monthly users, 2 free projects | Postgres with **email + password accounts, email codes and password reset built in**. Row Level Security means each user can only read their own rows, even with the public app key. |
| Firebase | Generous free plan | NoSQL (would mean reshaping every table); the repo's old Firebase files are leftovers. |
| Turso (cloud SQLite) | Generous | Closest to our SQLite, but **no accounts**: we'd need a second service for login. |
| PocketBase | Free, but self-hosted | You'd have to run and maintain a server. |

**Supabase it is.** Two free-tier limits to know:
- A free project **pauses after 7 days with no activity** (your existing `productivity-agent` project is paused now). While paused, sync just waits; the app keeps working offline. One click in the dashboard restores it; upgrade later if it becomes a problem.
- **Emails:** Supabase's built-in sender only delivers to your own team's addresses, a few per hour. To send codes to friends we must plug in a free email sender (SMTP). See Section 4.

## 2. What the user sees

### Account is optional (keeps decision D-2 alive)
- The app still opens straight in with **no account**, everything local, as now.
- **Settings → Account & sync**, the avatar menu and the Welcome screen offer **"Sync across devices"** → sign in or create an account.
- Signing in **uploads what's already on this PC**, then keeps it in sync. On a second device, signing in downloads everything and merges with anything already there (nothing is deleted).

### Login screen (one calm card, same look as Welcome)
1. **Create account:** email + password (8+ characters, a strength hint) → "We sent a 6-digit code to you@mail.com" → enter the code → done. Resend after 60 s.
2. **Sign in:** email + password. "Forgot password?" link.
3. **Forgot password:** email → 6-digit code by mail → new password → signed in.
- Codes, not email links: links don't open a desktop app reliably, codes always work.
- Clear, kind errors: wrong code, code expired, email already used ("Sign in instead?"), offline ("You're offline. Your data is safe here; sign in when you're connected.").
- **Sign out:** asks whether to keep this device's data (default) or remove it from this PC (cloud copy stays).

### Sync status (always visible, never noisy)
A small cloud glyph in the header next to the bell, with a tooltip and a popover:

| State | Glyph | Text |
|---|---|---|
| Synced | cloud with check | "Saved to cloud · just now" |
| Has changes, online | cloud with dots (slow pulse) | "Syncing 3 changes…" |
| Offline | cloud with slash | "Offline · 3 changes saved on this PC, will sync when you're back online" |
| Error (e.g. project paused) | cloud with ! | "Can't reach the cloud. Your data is safe here. Retry" |
| Not signed in | (hidden, or a quiet "Sync off" in Settings) | |

The popover shows last synced time, pending count, the account email, "Sync now" and "Account settings".

## 3. How sync works (technical)

**Local stays the source of truth.** The app keeps reading and writing local SQLite exactly as today, so offline is never different from online.

1. **Change tracking (local):** every synced table gets `updated_at` and `deleted_at` (soft delete, so deletes sync). A small trigger-free approach: `database.cjs` records each write to synced tables in a local `sync_outbox` table (table, row id, op, time). Hard deletes become soft deletes for synced tables; reads already filter, or get a `deleted_at IS NULL` filter.
2. **Cloud schema (Supabase):** one Postgres table per synced local table, same columns, plus `user_id uuid` (default `auth.uid()`) and `updated_at`. **Row Level Security on every table:** a user can only select/insert/update their own rows. Created through migrations with the Supabase connector.
3. **Sync engine in the main process** (`sync.cjs`, using `@supabase/supabase-js`): 
   - **Push:** send outbox rows in batches (upsert), clear them on success.
   - **Pull:** fetch rows changed since the last pull time per table, apply locally.
   - **Conflicts:** last write wins per row (by `updated_at`). Simple and predictable for one person on a few devices.
   - Runs at sign-in, every 60 s while online, shortly after local changes (debounced), and when the network comes back (`online` event). Exponential back-off on errors.
4. **Login session** is kept in the main process and stored encrypted with Electron `safeStorage`. The renderer never holds tokens; it talks through `src/platform/index.js` (rule F-1).
5. **Keys:** only the Supabase **publishable (anon) key** ships in the app. That key is designed to be public; Row Level Security is what protects data. The service-role key is never in the app.

### Special tables
- **Reward ledger (coins):** append-only rows sync by id. Each device keeps hash-chaining its own rows; the chain check becomes per device. The daily cap is checked across all devices' rows after a pull, so two devices can't pay 60 each on the same day (later rows that went over are reversed by the engine). Coins stay inside the engine (rule 5).
- **Diary (decided: encrypted before upload):** entries are encrypted on the device (WebCrypto AES-GCM, key from a diary passphrase via PBKDF2, reusing `services/diaryVault.js`) and only ciphertext is uploaded. A new device asks for the passphrase to read them. A forgotten passphrase means the cloud copy can't be read; the app says so plainly when the passphrase is set.
- **Settings** (theme, accent, sidebar mode): synced as one row per user. **Device-only:** window size, mini-timer position, hotkeys.
- **Not synced:** `app_migrations`, `sync_outbox`, caches.

## 4. Things you'll need to do in the Supabase dashboard (I'll give exact steps)
The connector can create the project, tables and security rules, but a few auth settings live only in the dashboard:
1. **Email templates:** change "Confirm signup" and "Reset password" to show the 6-digit code (`{{ .Token }}`) instead of a link. I'll give you the text to paste.
2. **SMTP sender** (so codes reach your friends): free options, no domain needed:
   - **Brevo** (decided): 300 emails a day free; verify one sender email; paste its SMTP login into Supabase.
3. Auth settings: minimum password length 8, code expiry 1 hour.

## 5. Build order (one Sonnet agent at a time, you approve between steps)
1. **Cloud setup:** create the Supabase project (free), the tables, Row Level Security, and check with Supabase's security advisor. Write the dashboard steps for you.
2. **Local changes:** `updated_at` / `deleted_at` / outbox in `database.cjs`, with a migration for existing data. Smoke suite must still pass (nothing visible changes).
3. **Login screens + account in Settings** (auth only, no sync yet).
4. **Sync engine + status indicator**, then tests: two temp data folders as "two devices" against the cloud, offline edits on both, reconnect, check they match. A **separate test project or test user** is used, never real data.
5. Update the installer (supabase-js adds about 1 MB) and the beta notes.

## 6. Decisions changed
- **D-2** becomes: "Offline-first. An account is optional and only adds sync across devices."
- CLAUDE.md "Firebase is leftover / local-only" note gets updated; Supabase becomes the cloud layer.

## 7. Capacity on free plans
Supabase free: 500 MB database (the real limit, about 200 to 500 active users at 1 to 5 MB each), 50,000 monthly users, 5 GB transfer a month. Brevo: 300 emails a day. Upgrade path: Supabase Pro ($25 a month, 8 GB, 100,000 users) with no app changes.

## 8. Step 2 built notes (local change tracking)

Nothing visible changes: pages and services read and write exactly as before. All tracking lives in `database.cjs` (`setupSyncTracking`, run from `migrate`, idempotent, wrapped in a transaction, and a failure there never blocks startup).

- **Tables:** `DatabaseManager.SYNC_TABLES` lists the 30 synced tables (same set as `BACKUP_TABLES`) with their natural key. It matches the cloud primary keys in `SUPABASE_SETUP.md` (Table mapping): `id` for most; `note_labels` (note_id, label_id); `article_state` article_id; `reward_badges` badge_id; `reward_meta`, `app_meta`, `garden_gifts` key; `garden_seeds` species; `garden_land` patch_id. `subtasks`, `app_migrations`, `sync_outbox`, `sync_state` are local-only. The mapping did not change.
- **`updated_at`:** added (ALTER) where missing and backfilled from `created_at` (or `completed_at`, `unlocked_at`, `bought_at`, `start_at`, else now). Triggers set it on insert when NULL and bump it on update unless the statement set it itself (format `YYYY-MM-DDTHH:MM:SS.mmmZ`, same as `toISOString()`).
- **Hard deletes stay.** The AFTER DELETE trigger writes a `delete` row into `sync_outbox`. Step 4 turns a tombstone into a cloud soft delete (`deleted_at` = time; the cloud row must stay a full row, so the engine should upload the last known row or only set `deleted_at` on the existing cloud row). No read query changed.
- **`sync_outbox`** `(id, tbl, pk, op, at)`: `pk` is JSON of the natural key (for example `{"note_id":"n1","label_id":"l1"}`), `op` is `upsert` or `delete`, index on `(tbl, pk)`. It is not coalesced: take the latest row per `(tbl, pk)`; an upsert after a delete of the same key means the row exists (an INSERT OR REPLACE writes only an upsert). Changing a key writes an upsert for the new key and a delete for the old one. Importing a backup counts as user edits.
- **`sync_state`** `(key, value)`: `enabled` ('0' default; triggers record only when '1', so with no account nothing piles up; step 4 does the first full upload with `allRows`, then sets it), `applying` (while '1' triggers do nothing at all, so pulled rows keep the cloud `updated_at`; reset to '0' at every startup and in `applyRemote`'s finally), `device_id` (random UUID, created once, local-only), `last_pull` (reserved, JSON per table, written by step 4). `recursive_triggers` is OFF (set explicitly); the insert trigger's "fill updated_at" UPDATE is recorded by the update trigger, so each change gives one outbox row.
- **`app_meta`:** per-device keys are excluded from tracking, upload and `allRows`/`applyRemote`: `onboarding` (Welcome and tour state) and any key starting with `local_` (`LOCAL_APP_META_KEYS`, `LOCAL_APP_META_PREFIX`). Synced keys today: `ext_interest`, `ext_suggestions`. `reward_meta` is fully synced (note `garden_last_visit` is per-device in spirit; step 4 may filter it).
- **`reward_ledger`:** new local column `device_id` (backfilled with this device's id, filled for new rows by the insert trigger). The hash text is unchanged (`rowText` has no device_id), so existing chains verify.
- **Helpers (main process, not wired to IPC yet):** `getOutbox(limit)`, `outboxCount()`, `clearOutbox(ids)`, `getSyncState(k)`, `setSyncState(k, v)`, `allRows(tbl)`, `getRow(tbl, keyObj)`, `applyRemote(tbl, rows, deletes)` (sets applying, one transaction, upsert by natural key with `ON CONFLICT ... DO UPDATE`, ignores unknown cloud columns, resets applying in finally, saves).
- **Watch-outs for step 4:** (1) the local unique indexes `idx_reward_ledger_seq` and `idx_reward_ledger_source` will reject pulled ledger rows from another device that reuse a `seq` or `(source, source_id)`; relax them (per-device seq) before the first pull, and make `rewardService.verify` check per device. (2) `diary_vault` holds a PIN-wrapped key: decide before uploading it. (3) `applyRemote` needs full rows (NOT NULL columns). (4) Each synced write now runs a small trigger; smoke timing did not change noticeably.
- **Check:** `node scripts/check-sync-tracking.mjs` (temp folders only; builds an old-schema database from commit `7a08d66`).

## 9. Step 3 built notes (accounts, AUTH-1; no data sync yet)

- **Main process:** `auth.cjs` (registered from `main.js` after the database starts). `@supabase/supabase-js` 2.120 is in `dependencies`; `auth.cjs` and `config/cloud.json` are in `build.files`. **Electron 29 runs Node 20, which has no native WebSocket, and supabase-js refuses to start without one.** We never use Realtime, so the client gets a stand-in `realtime.transport` that is never constructed. supabase-js also prints a "Node 20 and below are deprecated" warning in the console; it goes away when Electron is upgraded (Electron 35+ ships Node 22).
- **One source for the project address and key:** `config/cloud.json` (read by `auth.cjs` with `require`, and by `src/config/cloud.js` through a JSON import). Publishable key only.
- **Session:** `persistSession`, `autoRefreshToken`, `detectSessionInUrl: false`, custom storage = one JSON map encrypted with `safeStorage` and written to `userData/auth-session.bin` (temp file, then rename). If `safeStorage` is unavailable the session is memory-only and a warning is logged. The renderer only ever gets `{ signedIn, email, userId, resendSeconds }`. Offline, a stored session still reads as signed in (read from the file, not refreshed over the network).
- **Flows (all in the main process, none throw):** `signUp` (sends the Confirm signup code; an address that already has an account comes back with empty `identities`, mapped to `user_exists`), `verifySignup` (`verifyOtp` type `signup`, signs in), `resendSignup`, `signIn` (`email_not_confirmed` makes the sheet offer a new code), `forgot` (`resetPasswordForEmail`), `verifyRecovery` (type `recovery`; until the new password is saved the app reports signed out, `recoveryPending`), `setNewPassword` (`updateUser`), `signOut`. Sign out always keeps the data on this PC and always clears the stored session, even if the server call fails offline. "Remove from this PC" is NOT built: it belongs with Step 4 (it needs the first upload to have finished, so nothing is lost).
- **IPC:** `auth:signUp`, `auth:verifySignup`, `auth:resendSignup`, `auth:signIn`, `auth:forgot`, `auth:verifyRecovery`, `auth:setNewPassword`, `auth:signOut`, `auth:status`, event `auth:changed`. Results are `{ ok: true, ... }` or `{ ok: false, error: { code, message } }`. Codes: `invalid_credentials`, `email_not_confirmed`, `user_exists`, `invalid_code`, `weak_password`, `same_password`, `rate_limited`, `offline`, `invalid_email`, `unavailable`, `unknown`. Preload exposes `electronAPI.auth.*` and `auth.onChanged`; `src/platform/index.js` wraps them as `auth.*`, `onAuthChanged`, `authAvailable` (web fallback: "not available"). The two-`invoke` quirk in `preload.js` is untouched.
- **db-query guard:** `main.js` rejects any SQL that mentions `sync_outbox` or `sync_state` (main-process helpers in `database.cjs` are not affected).
- **Renderer:** `AccountContext` (mounted in `App.jsx` inside `CelebrationProvider`) owns the status and renders the one Account sheet. Entry points: Settings > Account & sync, avatar menu ("Sign in to sync" or the email), command palette (Sign in, Create account; Sign out when signed in), and a quiet "Already use Shuuchuu? Sign in" link on Welcome (not shown in the preview).
- **Test backend:** with `SHUUCHUU_TEST=1` and `SHUUCHUU_FAKE_AUTH=1` the fake backend replaces supabase-js: code `123456` is always valid, `existing@shuuchuu.test` / `password123` exists, the resend wait is 4 s instead of 60 s, and `electronAPI.invoke('test-fake-auth', { offline: true })` turns the offline mode on. Smoke flow `tests/smoke/flows/f17-account.mjs`.
- **Copy Step 4 must update:** the sheet and the Settings row only say "An account is optional ... your data stays on this PC" and "Signed in as ...". Once data syncs, change: the sign-up intro in `AccountSheet.jsx` ("...your data stays on this PC"), the Settings row description in `settingsRows.jsx` (both signed-out and signed-in text), the Welcome line "Everything stays on this computer. No account needed." (keep "No account needed", drop or qualify "stays"), the signed-in view ("Signing out keeps all your data on this PC" stays true), and add the sync status and "remove from this PC" to the sign-out choice.
- **Edge to know:** if the app is closed after a reset code was accepted but before the new password was saved, the stored session is restored as signed in at the next start (the person did prove they own the email).

## 10. Step 4a-1 built notes (sync engine core)

**Where it runs:** the main process, in `sync/` (CommonJS, started from `main.js` after accounts). Nothing syncs until someone signs in with the real backend (the fake test backend has no cloud client, so smoke tests never sync).

- **Modules:** `errors.cjs` (SyncError: `offline | auth | unreachable | other`), `coerce.cjs` (float to bigint rounding, numeric strings, strips `user_id/synced_at/deleted_at` coming back), `cloud.cjs` (transport over the signed-in supabase client from `auth.getSyncSession()`; contract `pull(since, limit)`, `push(tbl, rows)`, `del(tbl, keys, at)`, `pushSettings(data, at)`; injectable, tests pass a fake), `tables.cjs` (the SKIP list), `push.cjs`, `pull.cjs`, `engine.cjs`, `scheduler.cjs`, `index.cjs`.
- **Cycle:** (0) a table not yet fully uploaded is pushed with `allRows` (the cloud keeps the newer `updated_at`); list kept in `sync_state.bulk_pushed`. (1) Push: outbox, latest op per `(tbl, pk)`, current local row via `getRow` (skipped if gone), deletes grouped by their time and sent with `sync_delete(tbl, keys, at)`; batches of 200; outbox ids cleared only after the batch was accepted. (2) Pull: per-table cursor in `sync_state.last_pull`, pages of 500 until a table runs dry, cursor stored 2 s behind the newest `synced_at` (a late commit is not missed; re-applying an equal row is a no-op). A remote row is applied only if `remote.updated_at > local.updated_at` and the key has no pending outbox entry; a remote tombstone deletes the local row (same pending rule, and not if the local row is newer). Applied through `applyRemote`, so nothing echoes into the outbox. (3) `user_id` and `last_synced_at` stored.
- **First sync:** never-synced device = merge (upload everything, full pull, `enabled = 1`). If `sync_state.user_id` differs from the signed-in user the cycle returns `needsDecision` and event `sync:needsDecision`; `sync:decide('merge' | 'wipeLocal')` answers (wipeLocal removes synced rows and the outbox first). Signing out sets `enabled = 0` and clears `bulk_pushed` and the cursors, so the next sign-in uploads the whole local set again (edits made while signed out are not queued).
- **Status** (`sync:status`, event `sync:status`): `{ state: 'off'|'synced'|'syncing'|'offline'|'error', pending, lastSyncedAt, error: { code, message } | null, diary: 'off', email, needsDecision }`. IPC: `sync:status`, `sync:now`, `sync:decide`, `sync:signOut({ wipe, force? })` (wipe first tries to push waiting changes and refuses with `unsynced` if it cannot; it also signs out of the account). Events: `sync:applied` (table names; `['*']` after a wipe), `sync:needsDecision` (`{ email }`). Preload `electronAPI.sync.*`; platform `sync.status/now/decide/signOut`, `onSyncStatus`, `onSyncApplied`, `onSyncNeedsDecision` (web = off).
- **Scheduling:** about 2 s after a local write (`main.js` db-query nudge on insert/update/delete/replace), every 60 s when a window is visible and online, 5 min otherwise, `net.isOnline()` polled every 15 s (back online = sync soon), `sync:now`. One cycle at a time. Back-off after errors 5 s, 10 s, 20 s ... capped at 5 min.
- **Renderer:** `hooks/useSyncBridge.js` (mounted in `Layout`) reloads Tasks, Goals, Habits and Rewards on `sync:applied`, remounts the open page (so mount-time loaders reload), and asks the first-sync question with `useConfirm` ("Keep both and sync" or the alternative "Remove this PC's data first"). The status icon and the Settings UI are Step 4b.
- **Skipped until 4a-2:** `diary_entries`, `diary_vault` (needs encryption) and `reward_ledger`, `reward_badges`, `reward_meta` (cross-device ledger rules). They are neither pushed nor pulled; their outbox entries stay queued and are not counted in `pending`. To enable one in 4a-2: remove it from `SKIP` in `sync/tables.cjs`; the next cycle uploads the whole table once and pulls it. Settings sync (`user_settings`, `pushSettings`) exists in `cloud.cjs` but is not wired.
- **Known limits:** deletes sent together share one time per group (the delete's own time); a row deleted while signed out is not removed from the cloud. The cloud still has the old 2-argument `sync_delete(tbl, keys)` overload (unused; dropping it was declined, harmless).
- **Check:** `node scripts/check-sync-engine.mjs` (two device databases, fake cloud).
