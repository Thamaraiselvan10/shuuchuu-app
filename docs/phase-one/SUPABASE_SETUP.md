# Supabase setup for Shuuchuu cloud sync (SYNC-1, AUTH-1)

Project: **shuuchuu**, ref `jmplqgwojpnszvpslshd`, region ap-south-1 (Mumbai). Dashboard: https://supabase.com/dashboard/project/jmplqgwojpnszvpslshd

The tables and security rules are already created. The steps below are the ones only you can do in the dashboard. Menu names can shift slightly between dashboard updates; if one is missing, use the search box at the top of the dashboard.

Never touch the old project `atoudatskiysjenvmtvg`.

## A. Email templates (show a 6-digit code, not a link)

> **Do section B (Brevo SMTP) first.** Supabase only unlocks template editing once custom SMTP is set up ("Set up custom SMTP to edit templates").

Go to **Authentication → Emails → Templates** (older dashboards: Authentication → Email Templates).

How the app uses them:
- Create account (`signUp`) sends the **Confirm signup** template. The app then verifies the code.
- Forgot password sends the **Reset password** template. The app verifies the code, then sets a new password.
- **Magic link** is used only if we later add "sign in with a code". Setting it now is harmless and keeps things consistent.

Open each template, replace the **Subject** and **Message body**, then Save.

### Confirm signup

Subject: `Your Shuuchuu code`

```html
<div style="font-family: Georgia, 'Times New Roman', serif; max-width: 420px; margin: 0 auto; padding: 24px; color: #2b2b2b;">
  <h2 style="font-weight: normal;">Welcome to Shuuchuu</h2>
  <p>Here is your code to finish creating your account:</p>
  <p style="font-size: 32px; letter-spacing: 8px; margin: 20px 0;"><strong>{{ .Token }}</strong></p>
  <p>Type it into the app. It works for one hour.</p>
  <p style="color: #777; font-size: 13px;">If you did not ask for this, you can ignore this email. Nothing will happen.</p>
</div>
```

### Reset password

Subject: `Reset your Shuuchuu password`

```html
<div style="font-family: Georgia, 'Times New Roman', serif; max-width: 420px; margin: 0 auto; padding: 24px; color: #2b2b2b;">
  <h2 style="font-weight: normal;">Let's get you back in</h2>
  <p>Use this code to choose a new password:</p>
  <p style="font-size: 32px; letter-spacing: 8px; margin: 20px 0;"><strong>{{ .Token }}</strong></p>
  <p>Type it into the app. It works for one hour.</p>
  <p style="color: #777; font-size: 13px;">If you did not ask for this, you can ignore this email. Your password stays the same.</p>
</div>
```

### Magic link (optional, for a future "email me a code" sign-in)

Subject: `Your Shuuchuu sign-in code`

```html
<div style="font-family: Georgia, 'Times New Roman', serif; max-width: 420px; margin: 0 auto; padding: 24px; color: #2b2b2b;">
  <h2 style="font-weight: normal;">Sign in to Shuuchuu</h2>
  <p>Your sign-in code:</p>
  <p style="font-size: 32px; letter-spacing: 8px; margin: 20px 0;"><strong>{{ .Token }}</strong></p>
  <p>Type it into the app. It works for one hour.</p>
  <p style="color: #777; font-size: 13px;">If this was not you, ignore this email.</p>
</div>
```

Leave the other templates (Invite, Change email, Reauthentication) as they are for now.

## B. Brevo email sender (so codes reach your friends)

Supabase's built-in sender only delivers to your own team's addresses and only a few per hour, so a real sender is needed.

1. Make a free account at https://www.brevo.com (free plan: 300 emails a day).
2. Brevo: **Senders, Domains & Dedicated IPs → Senders → Add a sender**. Use an address you own (for example your Gmail). Brevo emails it a link; open it to verify. Mail is sent from this address.
3. Brevo: your name (top right) → **SMTP & API → SMTP** tab. Note the **Login** (an address like `abc123@smtp-brevo.com`) and click **Generate a new SMTP key**. Copy the key now; it is shown once. This is the SMTP password, not your Brevo account password.
4. Supabase: **Authentication → Emails → SMTP Settings** (older: Project Settings → Authentication → SMTP Settings). Switch on **Enable custom SMTP** and fill in:
   - Sender email: the verified sender from step 2
   - Sender name: `Shuuchuu`
   - Host: `smtp-relay.brevo.com`
   - Port number: `587`
   - Minimum interval between emails to the same user: `60` seconds
   - Username: the Brevo SMTP login from step 3
   - Password: the SMTP key from step 3
   Click **Save**.
5. Raise the email limit: **Authentication → Rate Limits**. Supabase starts a new custom SMTP setup at 30 emails an hour. Set **Rate limit for sending emails** to about `100` per hour (Brevo's own cap is 300 a day). Save.
6. Test: create an account in the app (once the login screen exists, Step 3) or use **Authentication → Users → Add user → Send invitation** and check the email arrives, ideally not in spam.

Keep the Brevo SMTP key out of the repo and out of chat.

## C. Auth settings to confirm

1. **Authentication → Sign In / Providers → Email** (the "Email" provider row):
   - Enable Email provider: **ON**
   - **Confirm email: ON**
   - **Minimum password length: 8** (if it is not in this panel, look under Authentication → Sign In / Providers → Password settings, or Attack Protection)
   - **Email OTP Expiration: 3600** seconds (one hour; the maximum Supabase allows is 86400)
   - Email OTP length: 6
   Save.
2. **Authentication → URL Configuration**: Site URL can stay as the default. The app uses codes, not links, so redirect URLs do not matter.
3. Leave other providers (Google, GitHub, ...) off.

## D. If the project pauses

A free project pauses after 7 days with no activity. While paused, the app keeps working offline and sync waits.

To restore: sign in at https://supabase.com/dashboard, open the **shuuchuu** project, and click **Restore project**. It takes a few minutes. Your data and settings are kept (a paused project can be restored for a long time, but export anything you care about if it stays paused for months). The app's sync indicator will show "Can't reach the cloud" until it is back, then recover by itself.

Tip: any sync from the app counts as activity, so regular use keeps it awake.

## Table mapping

31 cloud tables in schema `public`. Every table also has `user_id uuid` (default `auth.uid()`, references `auth.users`, cascade delete), `synced_at timestamptz` (server time on every insert or update; used for "changes since" pulls), `deleted_at text` (ISO string; soft delete) and `updated_at text`. Row Level Security is on for all of them: authenticated users can select, insert, update and delete only rows where `user_id = auth.uid()`. The anon role has no access.

Timestamp rule: `updated_at` is the **ISO text the device writes** (used for last-write-wins, same format as local). `synced_at` is the **server clock** (used only to ask "what changed since I last pulled"). Tables that have no local `updated_at` yet get one in Step 2.

Primary key is always `(user_id, <local key>)`, so ids only need to be unique per user.

| Local table | Cloud table | Natural key (after `user_id`) | Notes |
|---|---|---|---|
| tasks | tasks | id | |
| task_completions | task_completions | id | |
| pomodoro_sessions | pomodoro_sessions | id | |
| goals | goals | id | |
| goal_phases | goal_phases | id | |
| goal_steps | goal_steps | id | |
| goal_activity | goal_activity | id | |
| events | events | id | |
| rest_blocks | rest_blocks | id | |
| habits | habits | id | |
| habit_logs | habit_logs | id | |
| notes | notes | id | |
| labels | labels | id | |
| note_labels | note_labels | note_id, label_id | link table; removal = soft delete |
| note_links | note_links | id | |
| stickers | stickers | id | |
| diary_entries | diary_entries | id | ciphertext only in the cloud |
| diary_vault | diary_vault | id | wrapped keys only, never the passphrase |
| wellness_log | wellness_log | id | |
| article_state | article_state | article_id | |
| reward_ledger | reward_ledger | id | extra `device_id`; hash chain per device |
| reward_badges | reward_badges | badge_id | |
| reward_meta | reward_meta | key | |
| app_meta | app_meta | key | |
| room_items | room_items | id | |
| garden_plants | garden_plants | id | |
| garden_items | garden_items | id | |
| garden_seeds | garden_seeds | species | |
| garden_land | garden_land | patch_id | |
| garden_gifts | garden_gifts | key | |
| (localStorage `app-settings`) | user_settings | (one row per user) | `data jsonb`; device-only settings are left out |

Types: TEXT stays `text` (ids, dates as ISO strings, JSON stored as text). INTEGER becomes `bigint` (0/1 flags stay numbers so values round-trip unchanged). REAL becomes `double precision`. No foreign keys between synced tables (rows can arrive in any order); the app enforces relations.

### Local-only (not synced)

| Table | Why |
|---|---|
| app_migrations | Records which one-time data migrations ran on this PC's database file. Per device by nature. |
| subtasks | Legacy table: not in backups, and the app no longer reads or writes it (only a delete-capture reference). Revisit if subtasks come back. |
| sync_outbox (added in Step 2) | The queue of pending changes for this device. |
| Device settings | Window size, mini-timer position and hotkeys stay in local storage. |

### Watch-outs for later steps

- `diary_vault` holds a PIN-wrapped key. A short PIN can be brute-forced offline if someone gets that row. Resolved (Option A, brief Section 13): the row is uploaded only sealed inside the diary-passphrase envelope, so the cloud never holds the bare PIN-wrapped key.
- `app_meta` may hold per-device values; Step 2 should list which keys are synced.
- `reward_ledger` has no unique constraint on (source, source_id) or seq in the cloud, on purpose: two devices must be able to upload, and the reward engine dedupes and enforces the daily coin cap after a pull (rule 5).
- Local NOT NULL columns are kept in the cloud (for example `title`). Deleted rows must stay as soft-deleted full rows, not bare tombstones.

### Step 2 update

The mapping above is unchanged. Local `updated_at` now exists on every synced table; `reward_ledger` also has a local `device_id`. App_meta keys `onboarding` and `local_*` stay on the device. Details: `briefs/cloud-sync.md` Section 8.

### Step 3 update

No new dashboard setting is needed for accounts. What the app relies on: **Confirm email ON**, the **Confirm signup** and **Reset password** templates showing `{{ .Token }}`, 6-digit codes valid for one hour, minimum password length 8, and the 60-second "minimum interval between emails" (the app shows a 60-second wait before "Resend code"). Supabase does not say whether an address has an account when asked to send a reset code (no email arrives for unknown addresses); the app's wording reflects that.

### Sync functions (Step 4a-1)

The engine talks to Postgres only through these functions in schema `public` (all `search_path = ''`, they use `auth.uid()`, so Row Level Security still decides whose rows):

| Function | What it does |
|---|---|
| `sync_tables()` | The list of the 30 synced table names (the engine and the functions share it). |
| `sync_pull(since jsonb, lim integer)` | For each table named in `since` (`{ "tasks": "<synced_at cursor or null>" }`) returns up to `lim` (max 1000) of the caller's rows with `synced_at` after the cursor, oldest first. Also `user_settings` if asked. |
| `sync_push(tbl text, rows jsonb)` | Upserts full rows for the caller; an existing row is replaced only if the new `updated_at` is newer (last write wins). |
| `sync_delete(tbl text, keys jsonb, at text)` | Soft delete: sets `deleted_at` and `updated_at` to `at` for the given natural keys, only where the cloud row is older than `at`. An old 2-argument overload `sync_delete(tbl, keys)` is still there and unused. |
| `sync_push_settings(d jsonb, at text)` | One settings row per user, newer `updated_at` wins. Not wired yet. |

Security advisor was re-run after this step: no findings.

### Step 4a-2 update

No new dashboard setting or migration. Notes:
- The diary's key parameters (public salt, iteration count, encrypted check value) are stored in `app_meta` under the key `diary_sync_params`. They are not secret and sync like any other row. The diary passphrase and the derived key never reach the cloud; `diary_entries` rows hold only `id`, `updated_at`, `encrypted = 1` and one `enc:v1:...` envelope in `cipher`. `diary_vault` holds one row whose `wrapped_pin` is an `enc:v1:` envelope; `salt_pin`, `salt_rec` and `wrapped_rec` are `''` (they are NOT NULL) and every other column is null. The cloud table needs no new column. Check that the RLS delete policy covers `diary_vault` (Reset cloud diary deletes that row).
- "Forgot diary passphrase" hard-deletes the user's `diary_entries` rows and the `diary_sync_params` row with the user's own session (the RLS delete policy allows it); a soft delete would remove the diary from the user's other devices.
- `reward_ledger` has no unique constraint in the cloud on purpose; the app enforces paid-once and the cross-device cap with `dup` and `cap` rows.
- `user_settings` is now used (`sync_push_settings`, and `sync_pull` with a `user_settings` cursor).
- The old 2-argument `sync_delete(tbl, keys)` overload is still there (dropping it was declined; harmless, unused).
- Real-cloud test: `scripts/check-sync-cloud.mjs` needs two throwaway confirmed users (insert into `auth.users` and `auth.identities` with SQL, email `sync-test-<id>@shuuchuu.test`, never `signUp`) and deletes nothing itself. Afterwards delete the users (`delete from auth.users where email like 'sync-test-%@shuuchuu.test'`; their rows go with them).

## Fix 2026-12-05: sync_pull row alias

Migration `fix_sync_pull_row_alias`: `sync_pull` used the row alias `x`, which collided with the `x` column of `garden_plants`, `garden_items` and `room_items`, so those tables came back as bare numbers and every pull failed locally ("tried to bind a value of an unknown type (undefined)"). The alias is now `sync_row__`. Rule for future SQL functions: never alias a row with a name a table column could have. The app also skips malformed cloud rows (`sync/pull.cjs`).

## Goal covers (GOAL-5, 2026-12-10): one SQL step for you

The goals table gets two optional columns, `cover` (text) and `cover_pos` (bigint), for the cover banner of each goal. **Not applied yet.** The SQL is in `docs/phase-one/migrations/2026-12-10_goal_covers.sql`.

1. Open the SQL editor of the **shuuchuu** project (ref `jmplqgwojpnszvpslshd`, not the old one), paste the whole file and press Run.
2. Check 1 in the file should list two rows. Check 2 prints the `sync_push` function; if it lists the goals columns one by one (it should not), tell the developer.
3. Restart the app once. Covers set before this step upload the next time that goal changes.

Until then nothing breaks: if the cloud refuses a push because of these columns, `sync/cloud.cjs` retries without them (covers stay on that PC) and remembers that until the app restarts. Pulls from the cloud without the columns never wipe a local cover (`applyRemote` only writes the columns it receives). Covers travel inside the `goals` row, so they are in backups and in sync once the columns exist. Pictures are kept at 200 KB or less.

## Grove (SOC-1, 2026-12-11): one SQL step for you, and a test

Grove (friends, habit buddies, shared goals; brief `docs/phase-one/briefs/friends.md`) needs 13 new tables and about 25 functions. **Not applied yet.** The SQL is in `docs/phase-one/migrations/2026-12-11_grove.sql`. It is safe to run twice. Run it only in the **shuuchuu** project (ref `jmplqgwojpnszvpslshd`), never in the old one.

**Tables (all with RLS on, anon has no access, clients cannot write across users directly):**
- People: `social_profiles` (name, avatar, about, privacy flags), `social_codes` (the grove code), `social_follows` (pending or accepted), `social_blocks`, `social_snapshots` (what a friend may see), `social_leaves` (kudos), `social_rate` (rate limits, functions only).
- Shared things: `shared_items` (a goal or a habit), `shared_members`, `shared_goal_phases`, `shared_goal_steps`, `shared_goal_activity`, `shared_habit_checkins`.
- One personal column: `habits.shared_habit_id` (text). It syncs with the habit like any column; `sync/cloud.cjs` (`NEW_COLUMNS`) retries a push without it if the cloud does not have it yet.

**Functions (security definer, `set search_path = ''`, only for signed-in users):** `social_ensure_me`, `social_rotate_code`, `social_find_by_code`, `social_request_follow`, `social_respond_follow`, `social_block`, `social_send_leaf`, `social_grove`, `social_person`, `social_inbox`, `social_forget_me`, `shared_create`, `shared_invite`, `shared_respond`, `shared_leave`, `shared_remove_member`, `shared_end`, `shared_pull`, `shared_push`, `shared_delete`. Helpers used inside policies are callable; internal helpers (`social_card`, `social_rate_ok`, `social_new_code`, `social_blocked`, `social_mutual`, `shared_stamp`) are not.

**Owner steps:**
1. Open the SQL editor of the shuuchuu project, paste the whole file and press Run. Run it a second time to confirm it does not error.
2. Read the checks at the end: 13 tables all with `rowsecurity = true`; policies only for `authenticated`; one row for `shared_habit_id`; no table privileges for `anon`; and the `sync_push` text must not name the habits columns one by one (if it does, tell the developer: the function must learn `shared_habit_id`).
3. Run the Supabase security advisor (Advisors, Security). It must show nothing new.
4. Test with three throwaway users (the same way as the sync test: insert into `auth.users` and `auth.identities` with SQL, emails `grove-test-<id>@shuuchuu.test`, confirmed, never `signUp`). Then:
   `GROVE_TEST_EMAIL1=... GROVE_TEST_PASSWORD1=... (and 2, 3) node scripts/check-social-cloud.mjs`
   It proves, as real users A, B and C: A cannot read B's snapshot until B accepts; `find_by_code` hides blocked and non-findable people; C (not a member) reads nothing of A's shared goal; B cannot push into an item after being removed; last write wins; the leaf limit works; anon reads nothing. Use fresh users each run (the leaf limit is per day). The script removes their Grove data at the end; then run `delete from auth.users where email like 'grove-test-%@shuuchuu.test';`.
5. Fixes made to the draft in the brief while writing the file: the check query column is `schemaname` (not `schema_name`); avatar `initials:` accepts upper case; `social_rotate_code` fails clearly when there is no code row; `shared_create` does not count the item being retried against the 30-item limit; `shared_pull` with `p_item` also reads the item row from the start; table privileges for `authenticated` are cut to what the policies allow; policies use `(select auth.uid())`.

Until this is applied nothing in the app changes (no Grove code exists in the app yet).
