# Plan: Grove (friends, shared goals, habit buddies), SOC-1 to SOC-12

**Save as:** `docs/phase-one/briefs/friends.md`
**Status:** Approved (2026-12-11). Section 11 answered: build now; name Grove; ask first by default; grove code only (plus search inside your own lists); sidebar footer next to Profile; shared task lists dropped.
**Plan items:** SOC-1 to SOC-12 (new). This plan fills the phase-two slots that GOAL-3, HABIT-5, SET-6 and DASH-1 already put in the app.
**Decisions it relies on or changes:** D-2 (amend), D-7, D-13, D-23, D-25, rules 1, 5, 8 and 9. New decisions: D-30 to D-32.
**Constraints:** offline-first; Grove needs an account, nothing else does; all cloud work runs in the main process; no coins for social actions; private by default.

---

## 0. What I checked in the repo, and the conflicts it shows

- **Phase two is already promised.** `briefs/goals.md` ("Phase two hooks": `goal_members`, assignees, actors, "Steps assigned to me in a shared goal show up in my Tasks"), `briefs/habits.md` (accountability partner slot), `briefs/profile-settings.md` (friend code, shared goals, achievements shelf), `briefs/dashboard.md` (Team activity). The disabled "Soon" UI already in the code:
  - `src/components/goals/GoalWizard.jsx:167` (With friends)
  - `src/components/goals/GoalSidePanel.jsx:101` (Invite friends)
  - `src/pages/HabitDetails.jsx:208-211` (Accountability partner)
  - `src/components/profile/ProfileParts.jsx:204-236` (`SoonSlots`: Friend code `SHU-····-····`, Shared goals, Achievements shelf)
  - `src/components/dashboard/DashboardParts.jsx:485` (Team activity)
- **The "team slots" in `components/goals/people.jsx`** are a seam with no network code. `useMe()` returns `{ id: null, ... }`, and `useGoalMembers(goal)` always returns `[me]`. `memberById`, `Avatar` and `AvatarStack` already take lists. `goal_steps.assignee_id` and `goal_activity.actor_id` are NULL for "me" (`database.cjs:444-470`). Phase two only has to swap `useGoalMembers` for real members. The People panel, assignee chip (`MilestonePanel.jsx:101`) and logbook actors then work.
- **PLAN.md Section 10:** Q-1 to Q-5 say nothing about social features. Q-1 lists "Tomo" as a possible assistant name, so do not use "Tomo" for this feature.
- **Locked decisions that touch this plan:**
  - **D-2:** "An account is optional and only adds sync across devices." Grove adds a second thing an account unlocks, so D-2 must be amended (Section 3).
  - **D-7:** "Goals plans, Tasks does." This is why I recommend no shared task lists (Section 5).
  - **D-25 / rule 5:** all coins come from the engine, under the cap. No social reward path.
  - **D-23 (spirit):** avoid anime-tied names such as "Nakama".
  - **D-13:** the first public release comes after phase two, so this is release work.
  - **PLAN Section 12 rule:** a request not in Sections 5 to 9 is "a later phase". This needs a plan section (Section 3).
- **Cloud plumbing to reuse:**
  - `auth.cjs` `getSyncSession()` returns `{ client, userId, email }` but **returns null for the fake backend** (`backend.isFake`). So Grove needs a small new accessor, `getSocialSession()`, to run against a fake cloud in tests.
  - `sync/cloud.cjs` is an injectable transport (`create(getClient)` with an `rpc()` wrapper).
  - `sync/errors.cjs` `mapCloudError` gives `offline | auth | unreachable | other`.
  - `sync/scheduler.cjs` (`createScheduler({ run, isOnline, isVisible })`, fixed 60 s / 5 min).
  - `sync/testFake.cjs` drives the sync UI with a scripted status.
  - Realtime is impossible today: Electron 29 runs Node 20, which has no WebSocket, and `auth.cjs` stubs the transport. So Grove polls.
- **Personal sync facts that shape the data model:**
  - Triggers in `database.cjs` `setupSyncTracking` record every write to the 30 `SYNC_TABLES`, with an existing per-row filter precedent (app_meta `LOCAL_APP_META_KEYS`).
  - `allRows()` already filters local rows.
  - `sync/coerce.cjs` `rowToCloud` is where columns are shaped.
  - `cloud.cjs` `NEW_COLUMNS` shows how a new cloud column is rolled out.
  - `main.js:335` blocks renderer SQL on `sync_outbox|sync_state`.
- **Rewards read shared-able data.** `rewardService.computeStats` reads `SELECT done_at FROM goal_steps WHERE done = 1` (feeds the `step1` / `w-steps3` quests, which pay coins), and `profileService.js:25` reads the same rows. A step a partner ticks must never count for me (Section 7.3).
- **Bell:** `layouts/HeaderMenus.jsx` `NotificationMenu({ tasks, messages, ... })`. The messages are in-memory state in `Layout.jsx:104`. The panel has "Coming up" and "Messages" sections.
- **Sidebar:** `layouts/navItems.js`. The order gives Ctrl+1 to 9: Today, Tasks, Focus, Calendar, Goals, Habits, Notes, Diary, Wellness. Momentum and Extensions already have no number. `FOOTER_ITEMS` holds profile, settings and momentum (the identity row).
- **Brief format:** follows `briefs/sidebar.md`, `garden.md` and `cloud-sync.md`.

---

## 1. Summary

**Grove** is an opt-in, private-by-default way to grow alongside a few friends. You add someone with their **grove code** (`SHU-7K3M-QX9P`); if they approve, you **grow with** them. You see a calm card they chose to share: name, mascot, the days they showed up this week, and a badge shelf. You can send a **leaf** (one-tap kudos with a preset word).

Two kinds of shared things:
- **Habit buddies.** Each person keeps their own habit, with their own cue and place. Only check-in days are shared, plus a "together days" count that never resets.
- **Shared goals.** One goal with milestones, steps, assignees and a logbook, edited by up to 8 people. Steps assigned to you can be sent to your own Tasks.

**No shared task lists. No leaderboards. No coins for social actions. Nothing personal leaves the PC unless you share that one item.** Diary, notes, tasks, calendar, wellness and coin balance are never shown.

Everything runs in a new main-process module, `social/`, beside `sync/`. It uses the same signed-in supabase client, polls (no Realtime), keeps a local cache and a queue, and shows "You're offline" states. It never blocks any other feature.

---

## 2. Reference apps

| App | What it does socially | Borrow | Avoid |
|---|---|---|---|
| **Strava** | Follow (approval for private accounts), one-tap kudos, per-activity privacy, clubs, segment leaderboards | Approve-followers mode; **one-tap kudos** (our leaf); visibility chosen per item; small groups | Public by default; leaderboards and King of the Mountain; comparing stats |
| **Duolingo** | Follow, friend codes and profile links, friend streaks, friend quests, leagues, "nudge" | **Friend code** to add people; follow model; the *cooperative* friend-quest idea (later, no coins) | Leagues; friend streaks that break (loss aversion); guilt pushes and nudges |
| **Habitica** | Parties, quests where your missed tasks hurt the whole party, challenges with gem prizes, guild chat | Small "party" framing for a shared goal; a cap on group size | Collective punishment; prizes for challenges (would break the coin cap); open chat that needs moderation |
| **Forest** | "Plant together": one session for several people; if one leaves, every tree dies | A calm "focus together" idea (later, after Realtime) | Punishing everyone for one person; the same rule as our garden: plants never die (D-26) |
| **Finch** | Friends by code, "good vibes" with no stats shown, private by default | **Preset kind words** instead of free text; no stat comparison; friend code | — (closest in spirit) |
| **Todoist** | Shared projects, assignees, comments, activity log | **Assignee + activity log** on shared goals (our team slots) | Shared task lists in v1 (Section 5) |
| **Focusmate** | Scheduled 1:1 video co-working with strangers | The insight that being seen helps people start | Video, strangers, scheduling |
| **HabitShare / Streaks** | HabitShare: pick which habits each friend sees. Streaks: solo | **Share per habit with chosen friends**; partners see check-ins only | Showing every habit by default |
| **Apple Fitness sharing** | Share rings; hide activity; optional competitions | "Hide my activity" and pause sharing at any time | Competitions |

**Rules that follow from this:** cooperative, never competitive; small groups; preset words only (no chat in v1); visibility set per item and off by default for anything personal; no streak that can break with a friend; no prizes.

---

## 3. Naming

"Shuuchuu" means concentration. The app's motifs are the garden, sprouts and the leaf that grows from the "h" (D-29). Celebrations already use "leaf unfurls".

| # | Place | Follow (verb) | People you follow | People who follow you | Code | Kudos | Notes |
|---|---|---|---|---|---|---|---|
| **1 (recommended)** | **Grove** | **Grow with** | **You grow with** | **Growing with you** | **Grove code** | **Send a leaf** | A grove is trees growing side by side, each on its own roots: no ranking. Fits garden, sprout and leaf. "Aiko wants to grow with you." |
| 2 | Companions | Walk with | Walking with | Walking with you | Path code | Wave | Ties to the goal JourneyPath; less tied to the brand leaf. |
| 3 | Circle | Add to circle | In your circle | Circles you're in | Circle code | Cheer | Familiar, but generic (Google+ echo). |
| 4 | Kindred | Keep company | Keeping company | Keeping you company | Kindred code | Warm word | Warm, but abstract and long. |
| 5 | En (縁, bond) | Tie a thread | Threads | Tied to you | En code | Leaf | Meaningful Japanese, but unfamiliar to global users and a cultural cliché risk. |

**Recommendation: option 1.**
- Use **"Grove code"**, not "Seed code": seeds are a garden currency (D-26), and "seed code" could read as free seeds.
- **Copy rule: themed nouns, plain verbs for anything safety-related.** Use "Stop growing with Aiko", "Remove from your grove", "Block", "Leave goal". Never cute words for privacy or exit actions.
- Shared items get plain names: **Shared goal**, **Habit buddy** (the existing HabitDetails copy says "Accountability partner"; keep that as the panel subtitle).
- Avoid: Tomo (Q-1), Nakama (anime association, D-23), Squad, League, Rank.

---

## 4. Proposed decisions and plan changes (add to PLAN.md Section 4)

| ID | Decision |
|---|---|
| **D-2 (amended)** | Offline-first. An account is optional; it adds sync across devices and, if the person wants it, Grove (friends). **No other feature ever needs an account or the network.** |
| **D-30** | **Grove is opt-in and private by default.** New followers need approval (`approve_followers = true`). People are found only by grove code, shared goals or habits, and your own grove lists: **no global search by name**. Nothing personal is shared unless the person shares that item. Diary, notes, tasks, calendar, wellness and coin balance are never shared. No leaderboards, no rankings, no friend streaks that can break. **No coins, XP or quests for social actions** (D-25, rule 5). |
| **D-31** | **Shared goals live in the shared cloud tables; shared habits are personal habits linked to a shared agreement.** A shared goal's rows (goal, milestones, steps, logbook) are marked `shared_id` locally and **never enter personal sync (SYNC-1)**. A habit buddy's habit stays a personal, synced habit; only check-in days (done, more, rest) are published. |
| **D-32** | **No shared task lists** (D-7). Shared work is a goal step assigned to you, sent to your own Tasks with "→ Tasks". |

**PLAN.md changes:**
- Add a new **Section 14 "Phase two: Grove (SOC)"** with the SOC table below. Do not file it under Section 12, because D-13 makes phase two release work.
- Remove the "phase two" wording from GOAL-3 and HABIT-5 once SOC-8 and SOC-10 are done.

**New stable IDs (PLAN.md Section 14 and a new TODO.md milestone "M-SOC: Grove"):**

| ID | One line |
|---|---|
| SOC-1 | Cloud schema for Grove: tables, RLS, RPCs, indexes (`docs/phase-one/migrations/2026-12-11_grove.sql`). |
| SOC-2 | Social engine in the main process (`social/`): IPC `social:*`, platform `social`, local cache and queue, polling, offline states, fake backend for tests. |
| SOC-3 | Your Grove card and grove code: display name, mascot, about line, code (copy, rotate), privacy settings (approve, findable, leaves, pause Grove). |
| SOC-4 | Grove page: add by code, grow with (follow), requests, stop growing with, remove, block, person card, offline and empty states. |
| SOC-5 | Grove in the bell and sidebar: requests, invites, leaves, joins in "From your grove"; soft sidebar dot; optional native notice. |
| SOC-6 | What friends see: a progress snapshot built on the PC from opted-in fields only. |
| SOC-7 | Leaves: one-tap kudos with four preset words, one per thing, daily limit, can be turned off. |
| SOC-8 | Habit buddies: invite to a habit, join with your own cue, partner check-ins, together days, leave. |
| SOC-9 | Shared-goal local layer: `shared_id` and `done_by` columns, personal-sync exclusion, `shared_outbox` triggers, reward and profile filters. |
| SOC-10 | Shared goals: share a goal, invite, members, assignees, logbook actors, steps assigned to me, leave or stop sharing ("keep a copy"). |
| SOC-11 | Grove exits: sign-out cleanup, pause Grove, delete my Grove data. |
| SOC-12 | Shared task lists: **Dropped** (D-32). Recorded so it is not re-proposed. |

(Optional later IDs, not in this plan: SOC-13 Focus together, after an Electron upgrade enables Realtime; SOC-14 a cooperative weekly "grove quest", no coins.)

---

## 5. Shared tasks category: recommendation **Drop (record as SOC-12, Dropped)**

1. **D-7 already answers it.** Shared work belongs in a shared goal, as steps with assignees. "→ Tasks" (GOAL-2) puts my assigned step into my own Tasks, and the step ticks itself when the task is done. That covers about 90% of "shared to-dos" with no new concept.
2. **Tasks are the heart of the personal economy.** Today's Focus, task completions, focus sessions and coin rewards all read `tasks` and `task_completions`. Shared task rows would need a second ownership model in every one of those paths, plus anti-abuse work (a friend creating tasks that pay you).
3. **Privacy.** Task titles are the most personal free text after the diary. A shared list invites leaks into the wrong list.
4. **Product.** Todoist-style collaboration is a different product. A calm focus app gains more from accountability (being seen) than from co-editing lists.
5. **Revisit only if** real users of shared goals ask for a "shared checklist". It would then be a goal milestone shown as a checklist, not a Tasks category.

---

## 6. Placement and UX

### 6.1 Where it lives (decision)

| Option | Verdict |
|---|---|
| New item in the sidebar "Grow" group | **Not v1.** It pushes Notes, Diary and Wellness off their Ctrl+7/8/9 shortcuts for everyone, including signed-out people, who are the majority. It also makes an optional social feature look like a core section, which is louder than the calm-tech rule. |
| **Sidebar footer item "Grove" (next to Profile)** | **Recommended.** Social identity sits with Profile. Shortcuts are unchanged, and it is visible but quiet. It carries the one soft dot ("needs you now": a request or invite). Hidden when Settings > Sections > Grove is off. |
| Profile page | Home of **your Grove card** (what others see, grove code). Replaces `SoonSlots`. Not the place to browse friends. |
| Momentum | **No.** Mixing friends with coins and levels invites comparison (D-30). |
| Header | Only the **bell** ("From your grove" section). No new header button. |

**Entry points:**
- Sidebar footer "Grove" (`/grove`)
- Profile "With friends" section
- Bell rows
- Command palette ("Open Grove", "Add a friend by grove code", "Show my grove code")
- Goal wizard "With friends"
- Goal side panel "Invite friends"
- Habit detail "Invite a friend"
- Settings > Grove

### 6.2 Screens

**`/grove` (pages/Grove.jsx, components/grove/, `gv-` prefix):**
- **Header card:** your mascot and name, grove code `SHU-7K3M-QX9P` with Copy, and "Add a friend" (opens AddByCode).
- **Tabs:** You grow with (n) · Growing with you (n) · Requests (n, only if any).
  - Each person row: avatar, name, about line, this week's show-up dots (if shared), shared items in common, and a "…" ActionMenu: View, Send a leaf, Stop growing with / Remove from your grove, Block.
- **Shared with you:** a list of shared goals and habit buddies, with links to `/goals/:id` and `/habits/:id`.

**`/grove/:userId` (person card):**
- Name, mascot, about line, "Growing since Mar 2026".
- Only the fields they opted in: show-up week dots, badge shelf (5), focus this week, level, identity chips.
- Shared items in common.
- Buttons: "Send a leaf", "Grow with" / "Requested" / "Growing with".

**AddByCode modal:**
- One input that accepts `SHU-7K3M-QX9P`, `7K3MQX9P` or lowercase; normalizes O→0 and I/L→1.
- Result card: name + mascot only, then [Grow with].
- States: not found ("No one has that code. Codes change when people rotate them; ask for a fresh one."), rate limited, offline.

**InviteSheet** (shared goal or habit): lists people you grow with *both ways* (mutual) with a checkbox, and shows the member cap.

**Settings > Grove** (new group in `components/settings/settingsRows.jsx`):

| Row | Default |
|---|---|
| Use Grove | on |
| Ask before people can grow with you | on |
| Let people find me by my grove code | on |
| What friends can see (checklist) | see 7.5 |
| Leaves from my grove | on |
| Tell me on this PC (native notice for requests and invites) | **off** |
| Blocked people | list, Unblock |
| Rotate my grove code | confirm |
| Delete my Grove data | danger, `useConfirm` with `typeToConfirm`, gentler alternative "Pause Grove instead" |

### 6.3 States and copy (calm, plain, never urgent)

- **Signed out:** "Grove is for growing alongside a few friends. It needs a free account so we can connect you. Everything else in Shuuchuu works without one." [Create account] [Sign in] (`openAccount`)
- **Signed in, no Grove card yet:** "Choose how friends see you." Name and mascot are prefilled from Profile (`useProfile`); uploaded photo is off by default. [Start my grove]
- **Empty grove:** "Your grove is quiet. Share your grove code with a friend, or add theirs."
- **Offline:** "You're offline. Your grove will refresh when you're back. Everything else works as usual." Cached lists show, with "Last updated 2 h ago". Online-only buttons are disabled with a tooltip.
- **Error / cloud paused:** reuse the `sync/errors.cjs` messages ("Can't reach the cloud right now. Your data is safe on this PC.").
- **Request:** "Aiko wants to grow with you." [Let them] [Not now]
- **Accepted:** "You're growing with Ben now."
- **Invite:** "Aiko invited you to grow a goal together: Run a 10k." [View]
- **Leaf:** "Aiko sent you a leaf: Keep going · Morning walk."
- **Partner missed a day:** never announced. A blocked person learns nothing.
- **Leaving:** "Leave Run a 10k?" [Leave and keep a copy] / alternative [Leave and remove it from this PC] (rule 8).

### 6.4 Bell (SOC-5)

- Add a third section, **"From your grove"**, to `NotificationMenu` with a new prop `grove: { items, onRespond, onOpen, onDismiss }`.
- Requests have inline Let them / Not now. Invites open the item. Leaves can be dismissed (sets `seen_at`).
- They count toward the dot. No bell shake during a focus session or in quiet hours.
- Native notices go through `platform.sendNativeNotification` (already honours quiet hours) and only when the Settings row is on.

---

## 7. Data model

### 7.1 Ownership in one table

| Thing | Source of truth | Local copy | In personal sync (SYNC-1)? |
|---|---|---|---|
| My Grove card, code, follows, blocks | Cloud (`social_*`) | `social_cache` (local-only) | No |
| Friends' cards and snapshots, inbox | Cloud | `social_cache` | No |
| Shared goal + its milestones, steps, logbook | Cloud `shared_*` | Rows in `goals`, `goal_phases`, `goal_steps`, `goal_activity` with `shared_id` set | **No** (excluded by trigger, `allRows`, a pull guard and a column strip) |
| My habit linked to a habit buddy | My local `habits` row | Same row | **Yes** (`habits.shared_habit_id` syncs) |
| My check-ins for that habit | My `habit_logs` (rewards as today) | Same | Yes (as today). Published to `shared_habit_checkins` as day + kind only |
| Partners' check-ins | Cloud `shared_habit_checkins` | `social_cache` `checkins:<itemId>` | No. **Never written to `habit_logs`**, so never rewarded |

**Same-id rule.** A shared goal's `shared_items.id` equals the local `goals.id` on every member's PC. Milestone and step ids are the local ids.
- **Sharing an existing goal gives it fresh ids** (Section 8.4). The old personal rows are then deleted the normal way, so the personal cloud never has to hold a shared row.
- **Invariant: shared rows never exist in the personal cloud.**

### 7.2 Local SQLite (database.cjs, in `migrate()` and `setupSyncTracking()`)

```sql
-- SOC-9
ALTER TABLE goals         ADD COLUMN shared_id TEXT;   -- = goals.id when shared, NULL = personal
ALTER TABLE goal_phases   ADD COLUMN shared_id TEXT;   -- = goal id
ALTER TABLE goal_steps    ADD COLUMN shared_id TEXT;   -- = goal id
ALTER TABLE goal_steps    ADD COLUMN done_by TEXT;     -- NULL = me; else a Grove user id
ALTER TABLE goal_activity ADD COLUMN shared_id TEXT;   -- = goal id
CREATE INDEX IF NOT EXISTS idx_goals_shared ON goals(shared_id);
CREATE INDEX IF NOT EXISTS idx_goal_steps_shared ON goal_steps(shared_id);
-- SOC-8 (personal, synced)
ALTER TABLE habits ADD COLUMN shared_habit_id TEXT;    -- links my habit to shared_items.id (kind habit)

-- SOC-2 (local-only; never in SYNC_TABLES or BACKUP_TABLES)
CREATE TABLE IF NOT EXISTS shared_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, op TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_shared_outbox_key ON shared_outbox(tbl, pk);
CREATE TABLE IF NOT EXISTS social_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS social_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, payload TEXT NOT NULL, at TEXT NOT NULL,
  tries INTEGER DEFAULT 0, last_error TEXT);
```

**Social state** goes in `sync_state` keys, which are already blocked for the renderer: `social_user_id`, `social_cursors` (JSON per cloud table), `social_inbox_since`, `social_pushed_checkins` (JSON).

**Trigger changes in `setupSyncTracking`.** Follow the app_meta filter precedent:
- **Personal outbox triggers** on `goals`, `goal_phases`, `goal_steps`, `goal_activity` gain `AND NEW.shared_id IS NULL` (`OLD.shared_id` for delete).
- **New social triggers** on the same four tables: AFTER INSERT/UPDATE/DELETE, `WHEN NEW.shared_id IS NOT NULL` (OLD for delete), `AND applying <> '1' AND social_user_id <> ''`. They do `INSERT INTO shared_outbox (tbl, pk, op, at)`.
- The `updated_at` bump triggers stay as they are; shared rows need them for last-write-wins.
- Social apply sets `sync_state.applying = '1'` exactly like `applyRemote`, so neither outbox echoes and `updated_at` is kept.

**Other main-process changes:**
- `allRows(tbl)`: for the four goal tables, add `WHERE shared_id IS NULL`.
- `sync/coerce.cjs` `rowToCloud`: strip the local-only columns `{ goals: ['shared_id'], goal_phases: ['shared_id'], goal_steps: ['shared_id','done_by'], goal_activity: ['shared_id'] }`. Personal rows always have NULL there, so nothing is lost and no personal cloud migration is needed for them.
- `sync/pull.cjs`: defense guard. Skip a remote row or tombstone whose local row has `shared_id` set.
- `sync/cloud.cjs` `NEW_COLUMNS`: add `habits: ['shared_habit_id']`. Until the owner runs the migration, the link stays on the PC.
- **New helpers in `database.cjs`** (main process only): `getSharedOutbox(limit)`, `clearSharedOutbox(ids)`, `sharedPending()`, `applyShared(tbl, rows, deletes)` (keeps local-only `task_id`; maps ids), `shareGoalLocal(oldId, newIds)` (one transaction, Section 8.4), `keepSharedCopy(itemId)`, `dropShared(itemId)`, `socialCacheGet/Set/Clear`, `socialQueuePush/Take/Done`.
- `main.js:335` guard regex: extend to `\b(sync_(outbox|state)|shared_outbox|social_(cache|queue))\b`.
- **Backups:** shared rows are inside `BACKUP_TABLES` tables, so a backup carries them. On restore, the engine's reconcile drops rows of items you are no longer an active member of. Pushes of older rows lose to last-write-wins.

### 7.3 Reward and profile filters (rule 5)

- `rewardService.computeStats`: `SELECT done_at FROM goal_steps WHERE done = 1 AND done_by IS NULL`. The open-steps count stays as it is; it only gates whether a quest is offered.
- `profileService.js:25`: same filter.
- Partners' check-ins never touch `habit_logs`.
- Goal achieved on a shared goal counts toward XP-only badges for each member. That is acceptable: badges pay no coins (D-25).
- Run `node scripts/check-reward-rules.mjs` after the change.

### 7.4 Cloud mapping (social/apply.cjs)

- **Pull:** cloud user id equal to me becomes `NULL` in `assignee_id`, `done_by` and `actor_id`, keeping the "NULL = me" meaning the UI already uses. Timestamps are normalized with `new Date(x).toISOString()`, so the string compare in last-write-wins holds. `goal_steps.task_id` is **member-local**: never sent, and kept on apply.
- **Push:** `NULL` becomes my user id. `done` and `is_completed` are sent as 0/1 integers.
- **Goals row ↔ `shared_items`:** `title` plus `data` = `{ description, why, emoji, color, start_date, deadline, status, achieved_at, cover }`. `cover` is kept only if it is `preset:<id>`; uploaded covers stay on the PC. The share confirm says "Why we're doing this" is shared.

### 7.5 What friends can see

| Field (snapshot key) | Default | Who sees it |
|---|---|---|
| Display name, mascot or initials (`social_profiles`) | always | Accepted followers, people you follow or asked, co-members, the person you asked |
| Uploaded photo as avatar (≤ 60 KB webp, 128 px) | **off** | same |
| About line (≤ 140) | on, if written | same |
| `showUpWeek` (7 booleans) | **on** | Accepted followers only |
| `shelf` (≤ 5 badge ids you pick, else the latest 5) | **on** | Accepted followers |
| `focusWeekMinutes` | off | Accepted followers |
| `level` | off | Accepted followers |
| `identity` (≤ 3 chips from habits) | off | Accepted followers |
| `habitsWeek` (check-in count) | off | Accepted followers |
| `since` (month you started Grove) | on | Accepted followers |
| Diary, notes, tasks, calendar, wellness, mood, coins, garden, personal goals and habits | **never** | — |

- The snapshot is built in the renderer by `utils/groveSnapshot.js` (pure) from the existing `rewardService` and `profileInsights` stats.
- **Privacy is by omission, not by hiding:** keys that are off are never uploaded.
- The main process re-checks against a whitelist in `social/rules.cjs`.
- It publishes at most every 10 minutes, and only when the data changed.

---

## 8. Cloud: SQL migration `docs/phase-one/migrations/2026-12-11_grove.sql`

Header and rules are the same as `2026-12-10_goal_covers.sql`: not applied by the app; the owner runs it in project `jmplqgwojpnszvpslshd` only; safe to run twice. Every function uses `set search_path = ''` and `auth.uid()`. Row aliases never use a name a column could have (SUPABASE_SETUP "Fix 2026-12-05"). **Treat the text below as a reviewed draft.** WP-1 runs the check queries and the Supabase security advisor (`get_advisors`) before anything ships.

```sql
-- SOC-1: Grove (friends, habit buddies, shared goals). NOT applied yet. Run once in the Supabase SQL editor of
-- project jmplqgwojpnszvpslshd. Never on atoudatskiysjenvmtvg. Safe to run twice.
-- Needs pgcrypto in schema "extensions" (Supabase default). Pre-check: select extensions.gen_random_bytes(1);

-- 0. Personal sync: the link from my habit to a shared habit travels with my own habits row.
alter table public.habits add column if not exists shared_habit_id text;

-- 1. People ------------------------------------------------------------------------------------------
create table if not exists public.social_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar text check (avatar is null
    or avatar ~ '^(mascot:[a-z0-9-]{1,24}|initials:[a-z]{1,12})$'
    or (avatar like 'data:image/webp;base64,%' and octet_length(avatar) <= 60000)),
  about text check (about is null or char_length(about) <= 140),
  approve_followers boolean not null default true,
  findable boolean not null default true,
  leaves_from text not null default 'grove' check (leaves_from in ('grove', 'off')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),   -- Crockford base32, shown as SHU-XXXX-XXXX
  rotated_at timestamptz not null default now()
);

create table if not exists public.social_follows (
  follower uuid not null references auth.users(id) on delete cascade,
  followee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists social_follows_followee on public.social_follows (followee, status);

create table if not exists public.social_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists social_blocks_blocked on public.social_blocks (blocked);

create table if not exists public.social_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 8000),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_leaves (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('checkin', 'step', 'milestone', 'goal', 'streak', 'profile')),
  target_id text not null check (char_length(target_id) <= 80),
  word text not null check (word in ('nice', 'keep_going', 'proud', 'with_you')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (from_user, to_user, target_kind, target_id),
  check (from_user <> to_user)
);
create index if not exists social_leaves_to on public.social_leaves (to_user, created_at desc);

create table if not exists public.social_rate (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists social_rate_lookup on public.social_rate (user_id, action, at);

-- 2. Shared goals and habit buddies ---------------------------------------------------------------------
create table if not exists public.shared_items (
  id text primary key check (char_length(id) between 8 and 64),
  kind text not null check (kind in ('goal', 'habit')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,                       -- owner stopped sharing / last member left
  synced_at timestamptz not null default now()
);

create table if not exists public.shared_members (
  item_id text not null references public.shared_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'invited' check (status in ('invited', 'active', 'declined', 'left', 'removed')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index if not exists shared_members_user on public.shared_members (user_id, status);
create index if not exists shared_members_sync on public.shared_members (item_id, synced_at);

create table if not exists public.shared_goal_phases (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  title text not null check (char_length(title) <= 200),
  description text check (description is null or char_length(description) <= 2000),
  start_date text, deadline text, status text check (status is null or char_length(status) <= 20),
  order_index bigint, is_completed smallint not null default 0 check (is_completed in (0, 1)),
  completion_comment text check (completion_comment is null or char_length(completion_comment) <= 500),
  created_at text,
  updated_at timestamptz not null, updated_by uuid, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_phases_sync on public.shared_goal_phases (item_id, synced_at);

create table if not exists public.shared_goal_steps (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  phase_id text,
  title text not null check (char_length(title) <= 200),
  done smallint not null default 0 check (done in (0, 1)),
  done_at text, done_by uuid,
  estimate_minutes bigint, due_at text, assignee_id uuid, order_index bigint,
  created_at text,
  updated_at timestamptz not null, updated_by uuid, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_steps_sync on public.shared_goal_steps (item_id, synced_at);

create table if not exists public.shared_goal_activity (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  actor_id uuid not null,
  type text not null check (char_length(type) <= 40),
  payload jsonb not null default '{}'::jsonb check (octet_length(payload::text) <= 2000),
  created_at text,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_activity_sync on public.shared_goal_activity (item_id, synced_at);

create table if not exists public.shared_habit_checkins (
  item_id text not null references public.shared_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('done', 'more', 'rest')),
  updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (item_id, user_id, day)
);
create index if not exists shared_habit_checkins_sync on public.shared_habit_checkins (item_id, synced_at);

-- synced_at is stamped by the server (pull cursors read it)
create or replace function public.shared_stamp() returns trigger language plpgsql set search_path = '' as $$
begin new.synced_at := now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['shared_items','shared_members','shared_goal_phases','shared_goal_steps',
                           'shared_goal_activity','shared_habit_checkins'] loop
    execute format('drop trigger if exists shared_stamp on public.%I', t);
    execute format('create trigger shared_stamp before insert or update on public.%I for each row execute function public.shared_stamp()', t);
  end loop;
end $$;

-- 3. Helpers (security definer so RLS policies can use them without recursion) ---------------------------
create or replace function public.social_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_blocks sb
                 where (sb.blocker = a and sb.blocked = b) or (sb.blocker = b and sb.blocked = a)) $$;

create or replace function public.social_mutual(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_follows f1 where f1.follower = a and f1.followee = b and f1.status = 'accepted')
     and exists (select 1 from public.social_follows f2 where f2.follower = b and f2.followee = a and f2.status = 'accepted') $$;

create or replace function public.shared_status_of(p_item text, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select sm.status from public.shared_members sm where sm.item_id = p_item and sm.user_id = p_user $$;

create or replace function public.shared_is_member(p_item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.shared_status_of(p_item, auth.uid()) = 'active', false) $$;

create or replace function public.social_can_see_card(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_target = auth.uid() or (
    not public.social_blocked(auth.uid(), p_target) and (
      exists (select 1 from public.social_follows sf
              where (sf.follower = auth.uid() and sf.followee = p_target)
                 or (sf.follower = p_target and sf.followee = auth.uid()))
      or exists (select 1 from public.shared_members mine
                 join public.shared_members theirs on theirs.item_id = mine.item_id
                 where mine.user_id = auth.uid() and theirs.user_id = p_target
                   and mine.status in ('active', 'invited') and theirs.status in ('active', 'invited')))) $$;

create or replace function public.social_can_see_snapshot(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_target = auth.uid() or (
    not public.social_blocked(auth.uid(), p_target)
    and exists (select 1 from public.social_follows sf
                where sf.follower = auth.uid() and sf.followee = p_target and sf.status = 'accepted')) $$;

-- Internal: a person's card with no checks. Only called from other definer functions (not granted).
create or replace function public.social_card(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('userId', sp.user_id, 'name', sp.display_name, 'avatar', sp.avatar, 'about', sp.about)
  from public.social_profiles sp where sp.user_id = p_user $$;

create or replace function public.social_rate_ok(p_action text, p_max integer, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  delete from public.social_rate sr where sr.user_id = me and sr.at < now() - interval '2 days';
  if (select count(*) from public.social_rate sr where sr.user_id = me and sr.action = p_action and sr.at > now() - p_window) >= p_max then
    return false;
  end if;
  insert into public.social_rate (user_id, action) values (me, p_action);
  return true;
end $$;

create or replace function public.social_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; b bytea := extensions.gen_random_bytes(8); c text := ''; i int;
begin
  for i in 0..7 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;   -- 256 % 32 = 0: uniform
  return c;
end $$;

-- 4. Row Level Security ---------------------------------------------------------------------------------
alter table public.social_profiles enable row level security;
alter table public.social_codes enable row level security;
alter table public.social_follows enable row level security;
alter table public.social_blocks enable row level security;
alter table public.social_snapshots enable row level security;
alter table public.social_leaves enable row level security;
alter table public.social_rate enable row level security;            -- no policies: functions only
alter table public.shared_items enable row level security;
alter table public.shared_members enable row level security;
alter table public.shared_goal_phases enable row level security;
alter table public.shared_goal_steps enable row level security;
alter table public.shared_goal_activity enable row level security;
alter table public.shared_habit_checkins enable row level security;

drop policy if exists profiles_read on public.social_profiles;
create policy profiles_read on public.social_profiles for select to authenticated using (public.social_can_see_card(user_id));
drop policy if exists profiles_insert on public.social_profiles;
create policy profiles_insert on public.social_profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists profiles_update on public.social_profiles;
create policy profiles_update on public.social_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists profiles_delete on public.social_profiles;
create policy profiles_delete on public.social_profiles for delete to authenticated using (user_id = auth.uid());

drop policy if exists codes_read on public.social_codes;
create policy codes_read on public.social_codes for select to authenticated using (user_id = auth.uid());

drop policy if exists follows_read on public.social_follows;
create policy follows_read on public.social_follows for select to authenticated using (auth.uid() in (follower, followee));
drop policy if exists follows_delete on public.social_follows;      -- stop growing with / remove from your grove
create policy follows_delete on public.social_follows for delete to authenticated using (auth.uid() in (follower, followee));

drop policy if exists blocks_read on public.social_blocks;          -- the blocked person never sees the row
create policy blocks_read on public.social_blocks for select to authenticated using (blocker = auth.uid());
drop policy if exists blocks_delete on public.social_blocks;        -- unblock
create policy blocks_delete on public.social_blocks for delete to authenticated using (blocker = auth.uid());

drop policy if exists snapshots_read on public.social_snapshots;
create policy snapshots_read on public.social_snapshots for select to authenticated using (public.social_can_see_snapshot(user_id));
drop policy if exists snapshots_insert on public.social_snapshots;
create policy snapshots_insert on public.social_snapshots for insert to authenticated with check (user_id = auth.uid());
drop policy if exists snapshots_update on public.social_snapshots;
create policy snapshots_update on public.social_snapshots for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists snapshots_delete on public.social_snapshots;
create policy snapshots_delete on public.social_snapshots for delete to authenticated using (user_id = auth.uid());

drop policy if exists leaves_read on public.social_leaves;
create policy leaves_read on public.social_leaves for select to authenticated using (auth.uid() in (from_user, to_user));
drop policy if exists leaves_seen on public.social_leaves;
create policy leaves_seen on public.social_leaves for update to authenticated using (to_user = auth.uid()) with check (to_user = auth.uid());
drop policy if exists leaves_delete on public.social_leaves;
create policy leaves_delete on public.social_leaves for delete to authenticated using (auth.uid() in (from_user, to_user));
revoke update on public.social_leaves from authenticated;
grant update (seen_at) on public.social_leaves to authenticated;     -- only "seen" can change

drop policy if exists items_read on public.shared_items;
create policy items_read on public.shared_items for select to authenticated
  using (public.shared_status_of(id, auth.uid()) in ('active', 'invited'));
drop policy if exists members_read on public.shared_members;
create policy members_read on public.shared_members for select to authenticated
  using (user_id = auth.uid() or public.shared_is_member(item_id));
drop policy if exists phases_read on public.shared_goal_phases;
create policy phases_read on public.shared_goal_phases for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists steps_read on public.shared_goal_steps;
create policy steps_read on public.shared_goal_steps for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists activity_read on public.shared_goal_activity;
create policy activity_read on public.shared_goal_activity for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists checkins_read on public.shared_habit_checkins;
create policy checkins_read on public.shared_habit_checkins for select to authenticated using (public.shared_is_member(item_id));
-- All writes to follows, blocks, codes, leaves (insert), shared_* go through the functions below.

revoke all on public.social_profiles, public.social_codes, public.social_follows, public.social_blocks,
  public.social_snapshots, public.social_leaves, public.social_rate, public.shared_items, public.shared_members,
  public.shared_goal_phases, public.shared_goal_steps, public.shared_goal_activity, public.shared_habit_checkins from anon;

-- 5. Functions (RPC) ------------------------------------------------------------------------------------
create or replace function public.social_ensure_me(p_name text, p_avatar text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text; tries int := 0;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  insert into public.social_profiles (user_id, display_name, avatar)
    values (me, left(coalesce(nullif(btrim(p_name), ''), 'Friend'), 40), p_avatar)
    on conflict (user_id) do nothing;
  loop
    select sc.code into c from public.social_codes sc where sc.user_id = me;
    exit when c is not null;
    tries := tries + 1;
    if tries > 6 then raise exception 'code_failed'; end if;
    begin
      insert into public.social_codes (user_id, code) values (me, public.social_new_code());
    exception when unique_violation then null;   -- code clash or a parallel call: loop again
    end;
  end loop;
  return jsonb_build_object('code', c);
end $$;

create or replace function public.social_rotate_code() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text; tries int := 0;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not public.social_rate_ok('rotate', 5, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  loop
    tries := tries + 1;
    if tries > 6 then raise exception 'code_failed'; end if;
    begin
      c := public.social_new_code();
      update public.social_codes sc set code = c, rotated_at = now() where sc.user_id = me;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('code', c);
end $$;

create or replace function public.social_find_by_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')); target uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if length(c) = 11 and left(c, 3) = 'SHU' then c := substr(c, 4); end if;
  c := translate(c, 'OIL', '011');
  if length(c) <> 8 then return null; end if;
  if not public.social_rate_ok('find', 20, interval '1 hour') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select sc.user_id into target from public.social_codes sc
    join public.social_profiles sp on sp.user_id = sc.user_id
    where sc.code = c and sp.findable;
  if target is null or target = me or public.social_blocked(me, target) then return null; end if;
  return public.social_card(target) - 'about' || jsonb_build_object('relation',
    coalesce((select sf.status from public.social_follows sf where sf.follower = me and sf.followee = target), 'none'));
end $$;

create or replace function public.social_request_follow(p_target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); approve boolean; st text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_target is null or p_target = me then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.social_profiles sp where sp.user_id = me) then raise exception 'needs_profile' using errcode = 'P0001'; end if;
  select sp.approve_followers into approve from public.social_profiles sp where sp.user_id = p_target;
  if approve is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if public.social_blocked(me, p_target) then return 'pending'; end if;          -- never reveal a block
  if not public.social_rate_ok('follow', 50, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  if (select count(*) from public.social_follows sf where sf.follower = me) >= 500 then raise exception 'limit' using errcode = 'P0001'; end if;
  st := case when approve then 'pending' else 'accepted' end;
  insert into public.social_follows (follower, followee, status, accepted_at)
    values (me, p_target, st, case when st = 'accepted' then now() end)
    on conflict (follower, followee) do nothing;
  return (select sf.status from public.social_follows sf where sf.follower = me and sf.followee = p_target);
end $$;

create or replace function public.social_respond_follow(p_follower uuid, p_accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_accept then
    update public.social_follows sf set status = 'accepted', accepted_at = now()
      where sf.follower = p_follower and sf.followee = me and sf.status = 'pending';
  else
    delete from public.social_follows sf where sf.follower = p_follower and sf.followee = me and sf.status = 'pending';
  end if;
  return found;
end $$;

create or replace function public.social_block(p_target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_target is null or p_target = me then return false; end if;
  insert into public.social_blocks (blocker, blocked) values (me, p_target) on conflict do nothing;
  delete from public.social_follows sf where (sf.follower = me and sf.followee = p_target) or (sf.follower = p_target and sf.followee = me);
  delete from public.social_leaves sl where (sl.from_user = me and sl.to_user = p_target) or (sl.from_user = p_target and sl.to_user = me);
  update public.shared_members sm set status = 'declined', updated_at = now()
    where sm.status = 'invited' and ((sm.user_id = me and sm.invited_by = p_target) or (sm.user_id = p_target and sm.invited_by = me));
  return true;   -- shared items both are active in are kept; the app offers "Leave it too?"
end $$;

create or replace function public.social_send_leaf(p_to uuid, p_kind text, p_target text, p_word text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_to is null or p_to = me or public.social_blocked(me, p_to) then return false; end if;
  if not (exists (select 1 from public.social_follows sf where sf.status = 'accepted'
                    and ((sf.follower = me and sf.followee = p_to) or (sf.follower = p_to and sf.followee = me)))
          or exists (select 1 from public.shared_members mine join public.shared_members theirs on theirs.item_id = mine.item_id
                     where mine.user_id = me and theirs.user_id = p_to and mine.status = 'active' and theirs.status = 'active')) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if (select sp.leaves_from from public.social_profiles sp where sp.user_id = p_to) is distinct from 'grove' then return false; end if;
  if not public.social_rate_ok('leaf', 40, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into public.social_leaves (from_user, to_user, target_kind, target_id, word)
    values (me, p_to, p_kind, p_target, p_word) on conflict do nothing;
  return found;
end $$;

create or replace function public.social_grove() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'following', coalesce((select jsonb_agg(public.social_card(sf.followee) || jsonb_build_object('status', sf.status,
        'snapshot', case when sf.status = 'accepted' then (select ss.data from public.social_snapshots ss where ss.user_id = sf.followee) end)
        order by sf.created_at desc)
      from public.social_follows sf where sf.follower = me and not public.social_blocked(me, sf.followee)), '[]'::jsonb),
    'followers', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('since', sf.accepted_at) order by sf.accepted_at desc)
      from public.social_follows sf where sf.followee = me and sf.status = 'accepted' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('at', sf.created_at) order by sf.created_at desc)
      from public.social_follows sf where sf.followee = me and sf.status = 'pending' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(public.social_card(sb.blocked)) from public.social_blocks sb where sb.blocker = me), '[]'::jsonb));
end $$;

create or replace function public.social_person(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not public.social_can_see_card(p_user) then return null; end if;
  return public.social_card(p_user) || jsonb_build_object(
    'iFollow', (select sf.status from public.social_follows sf where sf.follower = me and sf.followee = p_user),
    'followsMe', exists (select 1 from public.social_follows sf where sf.follower = p_user and sf.followee = me and sf.status = 'accepted'),
    'snapshot', case when public.social_can_see_snapshot(p_user) then (select ss.data from public.social_snapshots ss where ss.user_id = p_user) end,
    'shared', coalesce((select jsonb_agg(jsonb_build_object('id', si.id, 'kind', si.kind, 'title', si.title))
       from public.shared_items si
       join public.shared_members mine on mine.item_id = si.id and mine.user_id = me and mine.status = 'active'
       join public.shared_members theirs on theirs.item_id = si.id and theirs.user_id = p_user and theirs.status = 'active'
       where si.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function public.social_inbox(p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); since timestamptz := coalesce(p_since, now() - interval '30 days');
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'requests', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('at', sf.created_at))
       from public.social_follows sf where sf.followee = me and sf.status = 'pending' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'accepted', coalesce((select jsonb_agg(public.social_card(sf.followee) || jsonb_build_object('at', sf.accepted_at))
       from public.social_follows sf where sf.follower = me and sf.status = 'accepted' and sf.accepted_at > since), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('itemId', si.id, 'kind', si.kind, 'title', si.title, 'data', si.data,
         'from', public.social_card(sm.invited_by), 'at', sm.updated_at))
       from public.shared_members sm join public.shared_items si on si.id = sm.item_id
       where sm.user_id = me and sm.status = 'invited' and si.deleted_at is null), '[]'::jsonb),
    'joined', coalesce((select jsonb_agg(public.social_card(sm.user_id) || jsonb_build_object('itemId', sm.item_id, 'at', sm.joined_at))
       from public.shared_members sm join public.shared_members mine on mine.item_id = sm.item_id and mine.user_id = me and mine.role = 'owner' and mine.status = 'active'
       where sm.user_id <> me and sm.status = 'active' and sm.joined_at > since), '[]'::jsonb),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', sl.id, 'from', public.social_card(sl.from_user), 'kind', sl.target_kind,
         'targetId', sl.target_id, 'word', sl.word, 'at', sl.created_at) order by sl.created_at desc)
       from (select * from public.social_leaves l2 where l2.to_user = me and l2.seen_at is null
             and not public.social_blocked(me, l2.from_user) order by l2.created_at desc limit 50) sl), '[]'::jsonb));
end $$;

create or replace function public.shared_create(p_id text, p_kind text, p_title text, p_data jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if (select count(*) from public.shared_items si where si.owner_id = me and si.deleted_at is null) >= 30 then
    raise exception 'limit' using errcode = 'P0001'; end if;
  insert into public.shared_items (id, kind, owner_id, title, data) values (p_id, p_kind, me, p_title, coalesce(p_data, '{}'::jsonb))
    on conflict (id) do nothing;
  if (select si.owner_id from public.shared_items si where si.id = p_id) is distinct from me then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;                   -- id taken by someone else
  insert into public.shared_members (item_id, user_id, role, status, joined_at) values (p_id, me, 'owner', 'active', now())
    on conflict (item_id, user_id) do nothing;                                    -- idempotent: safe to retry after offline
  return true;
end $$;

create or replace function public.shared_invite(p_item text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); k text; cap int;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.shared_members sm where sm.item_id = p_item and sm.user_id = me and sm.role = 'owner' and sm.status = 'active') then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if p_user = me or public.social_blocked(me, p_user) or not public.social_mutual(me, p_user) then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  select si.kind into k from public.shared_items si where si.id = p_item and si.deleted_at is null;
  cap := case k when 'goal' then 8 when 'habit' then 4 else 0 end;
  if (select count(*) from public.shared_members sm where sm.item_id = p_item and sm.status in ('active', 'invited')) >= cap then
    raise exception 'limit' using errcode = 'P0001'; end if;
  insert into public.shared_members as sm (item_id, user_id, role, status, invited_by) values (p_item, p_user, 'member', 'invited', me)
    on conflict (item_id, user_id) do update set status = 'invited', invited_by = me, updated_at = now()
    where sm.status in ('declined', 'left', 'removed');
  return (select sm2.status from public.shared_members sm2 where sm2.item_id = p_item and sm2.user_id = p_user);
end $$;

create or replace function public.shared_respond(p_item text, p_accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_members sm set status = case when p_accept then 'active' else 'declined' end,
         joined_at = case when p_accept then now() end, updated_at = now()
    where sm.item_id = p_item and sm.user_id = me and sm.status = 'invited';
  return found;
end $$;

create or replace function public.shared_leave(p_item text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); my_role text; nxt uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_members sm set status = 'left', updated_at = now()
    where sm.item_id = p_item and sm.user_id = me and sm.status = 'active' returning sm.role into my_role;
  if my_role is null then return false; end if;
  if my_role = 'owner' then
    select sm.user_id into nxt from public.shared_members sm where sm.item_id = p_item and sm.status = 'active' order by sm.joined_at limit 1;
    if nxt is null then
      update public.shared_items si set deleted_at = now(), updated_at = now() where si.id = p_item;
    else
      update public.shared_members sm set role = 'owner', updated_at = now() where sm.item_id = p_item and sm.user_id = nxt;
      update public.shared_members sm set role = 'member' where sm.item_id = p_item and sm.user_id = me;
      update public.shared_items si set owner_id = nxt, updated_at = now() where si.id = p_item;
    end if;
  end if;
  return true;
end $$;

create or replace function public.shared_remove_member(p_item text, p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_user = me or not exists (select 1 from public.shared_members sm where sm.item_id = p_item and sm.user_id = me and sm.role = 'owner' and sm.status = 'active') then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.shared_members sm set status = 'removed', updated_at = now()
    where sm.item_id = p_item and sm.user_id = p_user and sm.status in ('active', 'invited');
  return found;
end $$;

create or replace function public.shared_end(p_item text) returns boolean      -- owner stops sharing; members keep a copy if they want
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_items si set deleted_at = now(), updated_at = now()
    where si.id = p_item and si.owner_id = me and si.deleted_at is null;
  return found;
end $$;

-- Pull: everything changed after the per-table cursors, for items I am in. p_item set = the whole item (first join).
create or replace function public.shared_pull(p_since jsonb, p_lim integer default 500, p_item text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); lim int := least(greatest(coalesce(p_lim, 500), 1), 1000);
  cur_items timestamptz := coalesce((p_since->>'items')::timestamptz, '-infinity');
  cur_members timestamptz := coalesce((p_since->>'members')::timestamptz, '-infinity');
  cur_phases timestamptz := coalesce((p_since->>'goal_phases')::timestamptz, '-infinity');
  cur_steps timestamptz := coalesce((p_since->>'goal_steps')::timestamptz, '-infinity');
  cur_activity timestamptz := coalesce((p_since->>'goal_activity')::timestamptz, '-infinity');
  cur_checkins timestamptz := coalesce((p_since->>'habit_checkins')::timestamptz, '-infinity');
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_item is not null then
    if not public.shared_is_member(p_item) then return '{}'::jsonb; end if;
    cur_phases := '-infinity'; cur_steps := '-infinity'; cur_activity := '-infinity'; cur_checkins := '-infinity';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select si.* from public.shared_items si
        where (p_item is null or si.id = p_item) and si.synced_at > cur_items
          and public.shared_status_of(si.id, me) in ('active', 'invited')
        order by si.synced_at limit lim) row__), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(to_jsonb(row__) || jsonb_build_object('card', public.social_card(row__.user_id)) order by row__.synced_at) from (
        select sm.* from public.shared_members sm
        where (p_item is null or sm.item_id = p_item) and (p_item is not null or sm.synced_at > cur_members)
          and (sm.user_id = me or public.shared_is_member(sm.item_id))
        order by sm.synced_at limit lim) row__), '[]'::jsonb),
    'goal_phases', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select gp.* from public.shared_goal_phases gp where (p_item is null or gp.item_id = p_item)
          and gp.synced_at > cur_phases and public.shared_is_member(gp.item_id) order by gp.synced_at limit lim) row__), '[]'::jsonb),
    'goal_steps', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select gs.* from public.shared_goal_steps gs where (p_item is null or gs.item_id = p_item)
          and gs.synced_at > cur_steps and public.shared_is_member(gs.item_id) order by gs.synced_at limit lim) row__), '[]'::jsonb),
    'goal_activity', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select ga.* from public.shared_goal_activity ga where (p_item is null or ga.item_id = p_item)
          and ga.synced_at > cur_activity and public.shared_is_member(ga.item_id) order by ga.synced_at limit lim) row__), '[]'::jsonb),
    'habit_checkins', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select hc.* from public.shared_habit_checkins hc where (p_item is null or hc.item_id = p_item)
          and hc.synced_at > cur_checkins and public.shared_is_member(hc.item_id) order by hc.synced_at limit lim) row__), '[]'::jsonb));
end $$;

-- Push: last write wins per row by updated_at; an item's rows only by its active members.
create or replace function public.shared_push(p_tbl text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r jsonb; n integer := 0; k integer; who uuid; asg uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'bad_rows' using errcode = '22023'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if not public.shared_is_member(r->>'item_id') then continue; end if;
    k := 0;
    if p_tbl = 'items' then
      update public.shared_items si set title = r->>'title', data = coalesce(r->'data', si.data), updated_at = (r->>'updated_at')::timestamptz
        where si.id = r->>'item_id' and si.deleted_at is null and si.updated_at < (r->>'updated_at')::timestamptz;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_phases' then
      insert into public.shared_goal_phases as gp (id, item_id, title, description, start_date, deadline, status, order_index,
          is_completed, completion_comment, created_at, updated_at, updated_by, deleted_at)
        values (r->>'id', r->>'item_id', r->>'title', r->>'description', r->>'start_date', r->>'deadline', r->>'status',
          (r->>'order_index')::bigint, coalesce((r->>'is_completed')::smallint, 0), r->>'completion_comment', r->>'created_at',
          (r->>'updated_at')::timestamptz, me, null)
        on conflict (id) do update set title = excluded.title, description = excluded.description, start_date = excluded.start_date,
          deadline = excluded.deadline, status = excluded.status, order_index = excluded.order_index, is_completed = excluded.is_completed,
          completion_comment = excluded.completion_comment, updated_at = excluded.updated_at, updated_by = me, deleted_at = null
        where gp.item_id = excluded.item_id and gp.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_steps' then
      who := nullif(r->>'done_by', '')::uuid;
      if who is not null and public.shared_status_of(r->>'item_id', who) is distinct from 'active' then who := null; end if;
      asg := nullif(r->>'assignee_id', '')::uuid;
      if asg is not null and public.shared_status_of(r->>'item_id', asg) is distinct from 'active' then asg := null; end if;
      insert into public.shared_goal_steps as gs (id, item_id, phase_id, title, done, done_at, done_by, estimate_minutes, due_at,
          assignee_id, order_index, created_at, updated_at, updated_by, deleted_at)
        values (r->>'id', r->>'item_id', r->>'phase_id', r->>'title', coalesce((r->>'done')::smallint, 0), r->>'done_at',
          case when coalesce((r->>'done')::smallint, 0) = 1 then coalesce(who, me) end,
          (r->>'estimate_minutes')::bigint, r->>'due_at', asg, (r->>'order_index')::bigint, r->>'created_at',
          (r->>'updated_at')::timestamptz, me, null)
        on conflict (id) do update set phase_id = excluded.phase_id, title = excluded.title, done = excluded.done, done_at = excluded.done_at,
          done_by = excluded.done_by, estimate_minutes = excluded.estimate_minutes, due_at = excluded.due_at, assignee_id = excluded.assignee_id,
          order_index = excluded.order_index, updated_at = excluded.updated_at, updated_by = me, deleted_at = null
        where gs.item_id = excluded.item_id and gs.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_activity' then
      insert into public.shared_goal_activity (id, item_id, actor_id, type, payload, created_at)
        values (r->>'id', r->>'item_id', me, left(r->>'type', 40), coalesce(r->'payload', '{}'::jsonb), r->>'created_at')
        on conflict (id) do nothing;                                               -- append-only; actor is always the caller
      get diagnostics k = row_count;
    elsif p_tbl = 'habit_checkins' then
      insert into public.shared_habit_checkins as hc (item_id, user_id, day, kind, updated_at, deleted_at)
        values (r->>'item_id', me, (r->>'day')::date, r->>'kind', (r->>'updated_at')::timestamptz, (r->>'deleted_at')::timestamptz)
        on conflict (item_id, user_id, day) do update set kind = excluded.kind, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where hc.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    else
      raise exception 'bad_table' using errcode = '22023';
    end if;
    n := n + k;
  end loop;
  return n;
end $$;

create or replace function public.shared_delete(p_tbl text, p_ids jsonb, p_at text) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer := 0; at_ts timestamptz := p_at::timestamptz;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_tbl = 'goal_phases' then
    update public.shared_goal_phases gp set deleted_at = at_ts, updated_at = at_ts, updated_by = me
      where gp.id in (select jsonb_array_elements_text(p_ids)) and public.shared_is_member(gp.item_id) and gp.updated_at < at_ts;
  elsif p_tbl = 'goal_steps' then
    update public.shared_goal_steps gs set deleted_at = at_ts, updated_at = at_ts, updated_by = me
      where gs.id in (select jsonb_array_elements_text(p_ids)) and public.shared_is_member(gs.item_id) and gs.updated_at < at_ts;
  else
    raise exception 'bad_table' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Delete my Grove data". Owned items are handed over or ended; steps and logbook lines I wrote stay with the team.
create or replace function public.social_forget_me() returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); it text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  for it in select sm.item_id from public.shared_members sm where sm.user_id = me and sm.status = 'active' loop
    perform public.shared_leave(it);
  end loop;
  delete from public.shared_members sm where sm.user_id = me and sm.status <> 'left';
  delete from public.shared_habit_checkins hc where hc.user_id = me;
  delete from public.social_leaves sl where sl.from_user = me or sl.to_user = me;
  delete from public.social_follows sf where sf.follower = me or sf.followee = me;
  delete from public.social_blocks sb where sb.blocker = me;
  delete from public.social_snapshots ss where ss.user_id = me;
  delete from public.social_codes sc where sc.user_id = me;
  delete from public.social_rate sr where sr.user_id = me;
  delete from public.social_profiles sp where sp.user_id = me;
  return true;
end $$;

-- 6. Grants: functions only for signed-in users. Internal helpers are not callable by clients.
do $$ declare f text; begin
  foreach f in array array[
    'social_ensure_me(text, text)', 'social_rotate_code()', 'social_find_by_code(text)', 'social_request_follow(uuid)',
    'social_respond_follow(uuid, boolean)', 'social_block(uuid)', 'social_send_leaf(uuid, text, text, text)', 'social_grove()',
    'social_person(uuid)', 'social_inbox(timestamptz)', 'shared_create(text, text, text, jsonb)', 'shared_invite(text, uuid)',
    'shared_respond(text, boolean)', 'shared_leave(text)', 'shared_remove_member(text, uuid)', 'shared_end(text)',
    'shared_pull(jsonb, integer, text)', 'shared_push(text, jsonb)', 'shared_delete(text, jsonb, text)', 'social_forget_me()',
    -- used inside RLS policies, so callable:
    'social_can_see_card(uuid)', 'social_can_see_snapshot(uuid)', 'shared_is_member(text)', 'shared_status_of(text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['social_card(uuid)', 'social_rate_ok(text, integer, interval)', 'social_new_code()',
                           'social_blocked(uuid, uuid)', 'social_mutual(uuid, uuid)', 'shared_stamp()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- 7. Checks (expect: every table has rowsecurity = true; no policy for anon; 13 tables)
select tablename, rowsecurity from pg_tables where schema_name = 'public' and (tablename like 'social_%' or tablename like 'shared_%');
select tablename, policyname, roles, cmd from pg_policies where schemaname = 'public' and (tablename like 'social_%' or tablename like 'shared_%') order by 1, 2;
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'habits' and column_name = 'shared_habit_id';
```

> Fix in WP-1: the first check query uses `schema_name`; `pg_tables` calls the column `schemaname`.

> WP-1 must test whether `shared_status_of` inside the `shared_members` read policy recurses. It is security definer, so it should not, but test as a real user. It must also confirm that `jsonb_populate`-free casts accept the app's ISO strings.

---

## 9. Architecture

### 9.1 Files

**New (main process, CommonJS):**
- `social/index.cjs`: `register({ db, auth, electron, cloud })`. IPC handlers, status, events, scheduler, sign-out hook, test control `test-fake-social`.
- `social/cloud.cjs`: transport contract over the signed-in client (`rpc()` plus a few `.from()` calls for profile, snapshot, unfollow, unblock and seen). Injectable, same shape as `sync/cloud.cjs`.
- `social/engine.cjs`: one cycle:
  1. flush `social_queue`
  2. push `shared_outbox` (upserts and soft deletes)
  3. publish my habit-buddy check-ins (diff of the last 21 days from `habit_logs` against `social_pushed_checkins`)
  4. `shared_pull` with cursors kept 2 s behind; a full `shared_pull(p_item)` for any new active membership
  5. apply, then reconcile (drop local rows of items I am no longer active in, unless "keep a copy" was chosen)
  6. inbox (`social_inbox(since)`)
  7. grove lists every 5th cycle or on demand
  8. snapshot publish if changed
- `social/apply.cjs`: cloud ↔ local row mapping (Section 7.4).
- `social/rules.cjs`: code normalize/format (`SHU-XXXX-XXXX`), snapshot whitelist, limits, leaf words.
- `social/testFake.cjs`: in-memory multi-user world with the same contract as `cloud.cjs` (Section 9.5).
- Reuse `sync/errors.cjs` and `sync/scheduler.cjs`. Add an optional `intervals` parameter to `createScheduler`; defaults unchanged. Grove uses about 90 s visible and 10 min idle.

**Changed (main process):**
- `auth.cjs`: add `getSocialSession()` → `{ userId, email, client | null, fake: boolean }` (works with the fake backend; `getSyncSession` unchanged).
- `main.js`: register `social/index.cjs` after sync, in try/catch ("Grove could not start (the app works without it)"). Extend the db-query guard. Nudge social after writes.
- `preload.js`: `electronAPI.social.*`. Do not touch the two-`invoke` quirk.
- `database.cjs`: Section 7.2.
- `sync/coerce.cjs`, `sync/pull.cjs`, `sync/cloud.cjs`: Section 7.2.
- `package.json` `build.files`: add `"social/**/*.cjs"`.

**New (renderer):**
- `src/context/GroveContext.jsx`: status, inbox, counts, `openGrove()`; mounted inside `AccountProvider` in `App.jsx`.
- `src/hooks/useSocialBridge.js`: on `social:applied`, reload Goals and Habits (like `useSyncBridge`).
- `src/pages/Grove.jsx` (lazy; routes `grove` and `grove/:userId`).
- `src/components/grove/`: `GroveParts.jsx` (PersonRow, PersonCard, CodeCard, SnapshotView), `AddByCode.jsx`, `InviteSheet.jsx`, `LeafButton.jsx`, `PartnerPanel.jsx`, `MembersPanel.jsx`, `grove.css` (`gv-` prefix).
- `src/utils/groveRules.js` (pure: format code, together days, partner dots, leaf words, display fallbacks).
- `src/utils/groveSnapshot.js` (pure: builds the snapshot from stats and visibility).
- `src/services/groveService.js` (publishes the snapshot, debounced; maps inbox to bell rows).

**Changed (renderer):**
- `src/platform/index.js` (`social`, `socialAvailable`, `onSocialStatus`, `onSocialChanged`, `onSocialApplied`)
- `src/layouts/navItems.js` (`FOOTER_ITEMS.grove`, icon `Trees`)
- `src/layouts/Sidebar.jsx` (footer link plus dot)
- `src/layouts/useNavSignals.js` and `src/utils/navSignals.js` (grove dot rule)
- `src/layouts/HeaderMenus.jsx` and `Layout.jsx` (bell section)
- `src/layouts/CommandPalette.jsx`
- `src/App.jsx` (routes, provider)
- `src/components/profile/ProfileParts.jsx` (replace `SoonSlots` and the privacy line at :234) and `src/pages/Profile.jsx`
- `src/components/settings/settingsRows.jsx` and `src/context/SettingsContext.jsx` (`grove: { enabled: true, visibility: {...}, nativeNotify: false }`; check `utils/settingsSync.js`: `grove.nativeNotify` is device-only)
- `src/components/goals/people.jsx` (`useGoalMembers` reads members), `GoalSidePanel.jsx`, `GoalWizard.jsx`, `MilestonePanel.jsx` (assignee picker), `pages/GoalDetails.jsx`, `pages/Goals.jsx` (shared badge), `src/services/goalService.js`, `src/context/GoalsContext.jsx`
- `src/pages/HabitDetails.jsx`, `src/pages/Habits.jsx` (partner dots on rows), `src/components/habits/HabitBuilder.jsx` (prefill from an invite), `src/services/habitService.js` (`shared_habit_id` in FIELDS)
- `src/services/rewardService.js`, `src/services/profileService.js` (`done_by` filter)
- `src/context/AccountContext.jsx` (sign-out mentions unsent shared changes)

### 9.2 IPC channels (all `ipcMain.handle`; results `{ ok: true, ... } | { ok: false, error: { code, message } }`)

**Error codes:** `offline`, `auth`, `not_signed_in`, `needs_profile`, `not_found`, `not_allowed`, `rate_limited`, `limit`, `unavailable`, `unknown`.

| Channel | Payload → result |
|---|---|
| `social:status` | → status |
| `social:refresh` | → status (runs a cycle now) |
| `social:getMe` / `social:saveMe` | → `{ me }` / `{ displayName, avatar, about, approveFollowers, findable, leavesFrom }` |
| `social:startGrove` | `{ displayName, avatar }` → `{ me }` (`social_ensure_me`) |
| `social:rotateCode` | → `{ code }` |
| `social:findByCode` | `{ code }` → `{ person | null }` |
| `social:growWith` / `social:stopGrowingWith` | `{ userId }` → `{ status }` |
| `social:respond` | `{ userId, accept }` |
| `social:removeFollower` | `{ userId }` |
| `social:block` / `social:unblock` | `{ userId }` |
| `social:grove` | → `{ following, followers, requests, blocked, cachedAt }` |
| `social:person` | `{ userId }` → `{ person, cachedAt }` |
| `social:inbox` / `social:markSeen` | → `{ items }` / `{ leafIds }` |
| `social:sendLeaf` | `{ to, kind, targetId, word }` (queued when offline) |
| `social:publishSnapshot` | `{ data }` (cached; uploaded when online) |
| `social:shareGoal` | `{ goalId }` → `{ goalId: newId }` |
| `social:shareHabit` | `{ habitId }` → `{ itemId }` |
| `social:invite` | `{ itemId, userIds[] }` → `{ results }` |
| `social:respondInvite` | `{ itemId, accept, habitId? }` (`habitId` = link an existing habit) |
| `social:leave` | `{ itemId, keepCopy }` |
| `social:removeMember` / `social:endShare` | `{ itemId, userId }` / `{ itemId }` |
| `social:members` / `social:checkins` | `{ itemId }` → cached lists |
| `social:forgetMe` | → `{ ok }` |
| Events | `social:status`, `social:changed` (`{ parts: ['inbox'|'grove'|'members'|'checkins'] }`), `social:applied` (table names) |
| Test only | `test-fake-social` (Section 9.5) |

**Status:** `{ state: 'off'|'signedOut'|'needsProfile'|'ready'|'offline'|'error', me: { userId, displayName, avatar, code } | null, counts: { requests, invites, leaves }, pendingShared, lastRefreshedAt, error }`.

### 9.3 Platform API (`src/platform/index.js`, the only file touching `window.electronAPI`)

```js
export const socialAvailable = () => typeof bridge()?.social?.status === 'function';
export const social = {
  status, refresh, getMe, saveMe, startGrove, rotateCode, findByCode, growWith, stopGrowingWith, respond,
  removeFollower, block, unblock, grove, person, inbox, markSeen, sendLeaf, publishSnapshot,
  shareGoal, shareHabit, invite, respondInvite, leave, removeMember, endShare, members, checkins, forgetMe,
};
export const onSocialStatus = (cb) => ...; export const onSocialChanged = (cb) => ...; export const onSocialApplied = (cb) => ...;
```

- Each call wraps the bridge like `authCall`. The web fallback is `{ ok: false, error: { code: 'unavailable', message: 'Grove works in the desktop app.' } }`; status `{ state: 'off' }`.
- Add a `docs/WEB_PORT_LOG.md` note: the web app needs an ESM port of `social/`, as it has for `sync/`.

### 9.4 Offline behaviour

| Action | Offline |
|---|---|
| Open Grove, person cards, members, partner dots | Cached (`social_cache`), "Last updated …" |
| Edit, tick or assign steps of a shared goal | Works; queued in `shared_outbox` |
| Habit check-in on a buddy habit | Works (personal); published later |
| Send a leaf | Queued in `social_queue` ("Sends when you're back online") |
| Add by code, grow with, respond, invite, accept invite, leave, remove, block, rotate, delete data | Disabled with "You're offline" (these need a server answer or are costly) |
| Snapshot | Cached; uploaded later |

### 9.5 Fake backend for tests (`SHUUCHUU_TEST=1` + `SHUUCHUU_FAKE_AUTH=1` + `SHUUCHUU_FAKE_SOCIAL=1`)

- Unlike sync's scripted status, **the real social engine runs** against `social/testFake.cjs`, an in-memory world that implements the `social/cloud.cjs` contract and the same rules: RLS-equivalent visibility checks, mutual rule, caps, rate limits, last-write-wins.
- **Seeded people:**
  - **Aiko** (`SHU-AIKO-2345`-style valid code, open: auto-accepts)
  - **Ben** (approve on)
  - **Chen** (to be blocked)
  - **Dee** (not findable)
- **Control** `electronAPI.invoke('test-fake-social', cmd)`:
  - `{ reset }`
  - `{ offline: bool }`
  - `{ actAs: 'ben', do: 'accept'|'follow'|'invite'|'leaf'|'checkin'|'tickStep'|'leave'|'endShare', args }`
  - `{ calls: true }` (returns the transport calls)
  - `{ codeOf: 'aiko' }`
- Requires the fake auth user. Make `getSocialSession()` return the fake user id.

---

## 10. Work packages (sequential; each is one developer agent, testable on its own)

**Every package:**
- updates PLAN.md and TODO.md status
- adds one entry at the top of `docs/WEB_PORT_LOG.md` (desktop-only parts: `social/*.cjs`, `database.cjs`, preload, IPC)
- uses `SOC-n` in comments and commits
- ends with `npx vite build` run from **PowerShell** plus the named checks
- passes the existing flows it touches: `npm run test:smoke -- account sync goals habits profile-nav offline`

### WP-0 Docs and decisions (no code)
- **Files:**
  - `docs/phase-one/PLAN.md` (D-2 amended, D-30 to D-32, new Section 14 SOC table)
  - `docs/phase-one/TODO.md` (milestone "M-SOC: Grove" with SOC-1 to SOC-12, SOC-12 marked Dropped)
  - this brief
  - `CLAUDE.md` (layout lines for `social/` and `components/grove/` with the `gv-` prefix; a rule-9 sentence: "Grove runs in `social/` in the main process; no social coins (D-30)")
- **Accept:** the user approved the Section 11 answers; the IDs exist in both files.

### WP-1 SOC-1 Cloud schema
- **Files:** `docs/phase-one/migrations/2026-12-11_grove.sql` (Section 8, with the check-query fix), `docs/phase-one/SUPABASE_SETUP.md` (a "Grove (SOC-1)" section: tables, functions, owner step), `sync/cloud.cjs` (`NEW_COLUMNS.habits = ['shared_habit_id']`).
- **Accept:**
  - The SQL runs twice without error on the project (owner, or an agent with explicit permission via the Supabase MCP on `jmplqgwojpnszvpslshd` only).
  - `get_advisors` (security) shows no new findings.
  - A new script `scripts/check-social-cloud.mjs` (throwaway users made like `check-sync-cloud.mjs`, emails `grove-test-%@shuuchuu.test`, removed after) proves, as real users A, B, C:
    - A cannot read B's snapshot until B accepts.
    - `find_by_code` hides blocked and non-findable people.
    - C (not a member) reads nothing of A's shared goal.
    - B cannot push into an item after being removed.
    - Last-write-wins holds.
    - The leaf limit works.
    - anon reads nothing.
- **Verify:** `node scripts/check-social-cloud.mjs` (owner-run; prints the user cleanup SQL).

### WP-2 SOC-2 Social engine skeleton
- **Files:**
  - `social/index.cjs`, `cloud.cjs`, `engine.cjs` (profile, inbox and queue only for now), `rules.cjs`, `testFake.cjs`
  - `auth.cjs` (`getSocialSession`)
  - `sync/scheduler.cjs` (optional `intervals`)
  - `main.js` (register, guard, nudge)
  - `preload.js`, `src/platform/index.js`
  - `database.cjs` (`social_cache`, `social_queue` and helpers only)
  - `package.json` `build.files`
- **Accept:**
  - Signed out → `state: 'signedOut'`, no network.
  - Fake signed in → `needsProfile`.
  - Fake offline → `offline`, and the queue holds.
  - Sign-out clears `social_cache` and `social_queue`.
  - Renderer SQL on the new tables is refused.
  - The app starts normally if `social/` throws.
- **Verify:**
  - `node scripts/check-social-engine.mjs`: new; temp DB plus the fake cloud; covers states, queue, cache, sign-out clear.
  - `npm run test:smoke -- account sync offline`: unchanged flows still pass; offline makes no social requests.

### WP-3 SOC-3 Grove card, code, privacy settings
- **Files:**
  - `src/context/GroveContext.jsx`, `src/App.jsx`
  - `src/components/grove/GroveParts.jsx` (CodeCard, MyCard), `grove.css`
  - `src/components/profile/ProfileParts.jsx` and `src/pages/Profile.jsx`:
    - `SoonSlots` becomes the "With friends" section: signed-out CTA, start-grove form, code card with Copy and Rotate (`useConfirm`), link to Grove.
    - The Achievements shelf tile stays.
    - New privacy line: "Only people you let grow with you see your Grove card. Your diary, notes and tasks are never shared."
  - `src/components/settings/settingsRows.jsx`, `src/context/SettingsContext.jsx` (Grove group, Section 6.2, except Blocked people, which lands in WP-4)
  - `src/utils/groveRules.js`
- **Accept:**
  - Start grove from Profile; the code shows as `SHU-XXXX-XXXX`; Copy works.
  - Rotate asks first and shows a new code.
  - Settings toggles round-trip through `social:saveMe`.
  - "Use Grove" off hides everything Grove-related and stops polling.
- **Verify:**
  - `node scripts/check-grove-rules.mjs` (new: code format and normalize, O/I/L mapping)
  - `npm run test:smoke -- grove` (new `tests/smoke/flows/f19-grove.mjs`, part 1; register in `tests/smoke/flows.mjs`; `extraEnv: { SHUUCHUU_FAKE_AUTH: '1', SHUUCHUU_FAKE_SOCIAL: '1' }`)

### WP-4 SOC-4 + SOC-5 Grove page, grow with, requests, bell, sidebar
- **Files:**
  - `src/pages/Grove.jsx`
  - `src/components/grove/AddByCode.jsx`, `GroveParts.jsx` (PersonRow, PersonCard)
  - `src/layouts/navItems.js`, `Sidebar.jsx`, `useNavSignals.js`, `src/utils/navSignals.js`
  - `src/layouts/HeaderMenus.jsx`, `Layout.jsx`, `CommandPalette.jsx`
  - `social/engine.cjs` (grove, person, follow, respond, block)
  - Settings "Blocked people" row
- **Accept:**
  - Add Aiko by code → growing at once.
  - Add Ben → "Requested". The fake Ben accepts → bell shows "You're growing with Ben now."
  - The fake Ben requests → the bell row's Let them / Not now works.
  - Stop growing with → Undo toast (small, reversible: re-request).
  - Remove follower and Block → `useConfirm`.
  - A blocked person disappears and cannot find you.
  - Not-findable Dee is not found.
  - Rate limit message shows after 20 finds.
  - Offline: cached lists with "Last updated", action buttons disabled.
  - Sidebar footer item and dot (hidden in quiet hours and focus).
  - Ctrl+1..9 unchanged.
- **Verify:** `npm run test:smoke -- grove profile-nav offline`.

### WP-5 SOC-6 + SOC-7 Snapshot and leaves
- **Files:**
  - `src/utils/groveSnapshot.js`, `src/services/groveService.js` (publish after `RewardsContext` sync, debounced)
  - `src/components/grove/LeafButton.jsx`, `GroveParts.jsx` (SnapshotView)
  - `social/engine.cjs`, `social/rules.cjs` (whitelist)
  - Settings visibility checklist
- **Accept:**
  - Only opted-in keys are uploaded: the fake world's call log shows no `focusWeekMinutes` by default.
  - Person card shows exactly those.
  - Leaf send: one per target (second press shows "Sent"); queued offline and sent on reconnect.
  - Received leaves appear in the bell and mark as seen.
  - "Leaves from my grove: off" stops delivery quietly.
  - **No ledger row is written for any social action:** check `reward_ledger` before and after in the flow.
- **Verify:**
  - `node scripts/check-grove-rules.mjs` (snapshot whitelist cases)
  - `npm run test:smoke -- grove momentum`

### WP-6 SOC-8 Habit buddies
- **Files:**
  - `database.cjs` (`habits.shared_habit_id`), `src/services/habitService.js`, `src/context/HabitsContext.jsx`
  - `src/pages/HabitDetails.jsx` (PartnerPanel replaces the Soon panel)
  - `src/pages/Habits.jsx` (small partner avatars and today state on rows)
  - `src/components/habits/HabitBuilder.jsx` (accept-invite prefill: title, tiny version, schedule; the person sets their own cue, place and identity; or "Link one of my habits")
  - `src/components/grove/InviteSheet.jsx`, `PartnerPanel.jsx`
  - `social/engine.cjs` (check-in publish diff, partner pull into cache), `src/utils/groveRules.js` (`togetherDays`, partner dots)
- **Accept:**
  - Invite only lists mutual friends; cap 4.
  - Accepting creates a personal habit linked by `shared_habit_id`.
  - My check-ins publish (done / more / rest only; clearing removes the day).
  - Partner dots show the last 14 days.
  - "Together days" never decreases.
  - Partner check-ins never create `habit_logs` rows or coins.
  - Leave: `useConfirm`; my habit stays as a personal habit.
  - A partner leaving shows quietly in the panel.
- **Verify:**
  - `node scripts/check-social-engine.mjs` (check-in diff cases)
  - `node scripts/check-reward-rules.mjs`
  - `npm run test:smoke -- habit-buddies habits` (new `f20-habit-buddies.mjs`)

### WP-7 SOC-9 Shared-goal local layer (no UI)
- **Files:**
  - `database.cjs` (columns, personal trigger filter, social triggers, `shared_outbox`, `allRows` filter, helpers `applyShared` / `shareGoalLocal` / `keepSharedCopy` / `dropShared`)
  - `sync/coerce.cjs` (strip local-only columns), `sync/pull.cjs` (guard)
  - `src/services/rewardService.js`, `src/services/profileService.js` (`done_by IS NULL`)
- **Accept:**
  - A row with `shared_id` never reaches `sync_outbox`, `allRows`, or a personal push.
  - Shared rows reach `shared_outbox` only while signed into Grove.
  - Clearing `shared_id` ("keep a copy" uses new ids) creates personal outbox upserts.
  - Social apply does not echo into either outbox and keeps `updated_at`.
  - Partner-done steps do not count in stats.
  - Existing databases migrate cleanly.
- **Verify:**
  - `node scripts/check-sync-tracking.mjs` (extend with shared cases)
  - `node scripts/check-sync-engine.mjs`
  - `node scripts/check-social-engine.mjs` (two "members" with separate DBs against the fake cloud: edit offline on both, reconnect, last-write-wins, delete versus edit)
  - `node scripts/check-reward-rules.mjs`
  - `npm run test:smoke -- goals sync persist`

### WP-8 SOC-10 Shared goals UI
- **Files:**
  - `src/components/goals/GoalWizard.jsx` ("With friends" enabled when Grove is ready; after create, opens InviteSheet)
  - `GoalSidePanel.jsx` (MembersPanel: roles, invite, remove, leave)
  - `people.jsx` (`useGoalMembers` from `social.members` cache; unknown ids show "Someone who left")
  - `MilestonePanel.jsx` (assignee picker from members; "Assigned to you" filter)
  - `pages/GoalDetails.jsx` (Shared chip, logbook actor names, "Stop sharing" for the owner)
  - `pages/Goals.jsx` (shared badge on cards)
  - `src/services/goalService.js`, `src/context/GoalsContext.jsx`
  - `social/engine.cjs` (`shareGoal`, push/pull of goal tables, full item pull on join, reconcile)
  - `src/hooks/useSocialBridge.js`
  - `src/context/AccountContext.jsx` (sign-out: "N shared changes are not sent yet"; shared copies are removed from this PC on sign-out and come back at sign-in)
- **Share flow (main process, one call):**
  1. Check online and Grove ready.
  2. New ids for goal, milestones and steps.
  3. `shared_create(newId, ...)` first, so a failure leaves the PC untouched.
  4. One local transaction: insert copies with `shared_id = newId`, which the social triggers queue; delete the old personal rows, which the personal triggers queue as deletes; `UPDATE habits SET goal_id = newId WHERE goal_id = old`; `UPDATE note_links SET target_id = newId WHERE target_type = 'goal' AND target_id = old`.
  5. Return `newId`; the renderer navigates with `replace`.
  - Confirm copy: "Share Run a 10k? Milestones, steps, 'Why we're doing this' and the logbook are visible to the people you invite. Your notes, tasks and uploaded cover stay on this PC."
- **Accept:**
  - Owner shares; Ben joins (fake); Ben's tick appears locally with `done_by` = Ben and pays nothing.
  - My assigned step → Tasks → done → step done with `done_by` NULL (pays as usual).
  - Leave: [Leave and keep a copy] (new ids, personal) or [Leave and remove from this PC].
  - Owner leaves → ownership passes on.
  - Owner "Stop sharing" → members see "Aiko stopped sharing this goal. Keep a copy?"
  - Removed member: the goal leaves their PC with a toast.
  - Cap 8.
  - Offline edits sync later.
- **Verify:**
  - `npm run test:smoke -- shared-goals goals tasks` (new `f21-shared-goals.mjs`)
  - `node scripts/check-social-engine.mjs`
  - `node scripts/check-sync-tracking.mjs`

### WP-9 SOC-11 Exits and polish
- **Files:**
  - Settings "Delete my Grove data" (`social_forget_me`, typed confirm, alternative "Pause Grove instead" = `findable` off, snapshot deleted, polling stopped)
  - `social/index.cjs` (sign-in as another account: drop the previous account's cache and shared rows first)
  - `DashboardParts.jsx` (keep "Team activity" as Soon, or swap in a small "From your grove" card if the user wants it; not required)
  - `tests/smoke/flows/f15-offline.mjs` (Grove pages under `--offline`)
  - `BETA_TEST_REPORT.md` notes
- **Accept:**
  - After deletion the person cannot be found, the lists are empty, and owned items are handed over or ended.
  - Signing in as a different account on the same PC shows none of the first account's Grove data.
- **Verify:**
  - Full `npm run test:smoke`
  - `npm run test:smoke -- --offline`
  - `npx vite build` (PowerShell)
  - `npm run test:smoke -- --dist`

---

## 11. Open product questions (answer before WP-1)

1. **When to build.**
   - (a) Now, as the first phase-two block (its prerequisites, AUTH-1 and SYNC-1, are done; D-13 needs phase two before the public release).
   - (b) After the M1 to M3 AI items.
   - **Recommended: (a)**, with D-2 amended as in Section 4.
2. **Follow model.**
   - (a) Ask first by default (private), with an option to let people grow with you without asking.
   - (b) Open by default.
   - (c) Mutual friends only (no one-way follow).
   - **Recommended: (a).** It keeps the promise already shown in the app ("only with people you invite"), and invites to shared items still need mutual.
3. **Finding people.**
   - (a) Grove code only, plus people from shared items.
   - (b) Also search by exact display name among friends of friends.
   - (c) Global name search.
   - **Recommended: (a).** It is privacy-first, with no enumeration and no moderation load. Search inside your own lists is included.
4. **Where it lives.**
   - (a) Sidebar footer "Grove" next to Profile; shortcuts unchanged.
   - (b) A "Grow" group item after Habits (Ctrl+7; Notes, Diary and Wellness shift and Wellness loses Ctrl+9).
   - **Recommended: (a).**

**User answers (2026-12-11):** 1 = (a) build now (the user asked for it to be implemented); naming = **Grove** (option 1 in Section 3); 2 = (a) ask first by default; 3 = (a) grove code only, plus search inside your own lists; 4 = (a) sidebar footer next to Profile. Shared task lists: Dropped as recommended (SOC-12), user may revisit.

(Already decided in this plan: no social coins; no shared task lists; photo avatars opt-in; group caps of 8 for goals and 4 for habits; preset leaf words only.)

---

## 12. Risks

- **Two sync systems on one set of tables (goal tables).** Mitigations:
  - Invariant "shared rows never exist in the personal cloud", enforced in four places: trigger filter, `allRows`, coerce strip, pull guard.
  - Fresh ids on share.
  - `check-sync-tracking` and `check-social-engine` cases.
  - Edge: a goal edited on a second PC before the share reached it can come back as a personal copy (same last-write-wins edge as SYNC-1). This is documented, not fixed.
- **RLS mistakes leak data.** Mitigations:
  - All cross-user writes go through definer functions with explicit checks.
  - Reads use tested helpers.
  - The `check-social-cloud.mjs` A/B/C matrix and Supabase advisors.
  - anon is revoked everywhere.
- **Free Supabase project pauses after 7 idle days** (cloud-sync brief Section 1). Grove then shows "can't reach"; nothing else is affected.
- **Polling cost:** about 2 RPCs every 90 s per open app. This is fine on the free tier for a beta. Realtime needs an Electron upgrade (Node 22).
- **Abuse:** names and about lines are only seen by approved people and co-members. Block is silent. Find, follow, leaf and rotate are rate-limited. There is no "Report" in v1 (out of scope); revisit before the public release.
- **Rewards:** the `done_by` filter must be in place (WP-7) **before** shared goals ship (WP-8). Otherwise a partner's ticks would pay quest coins.
- **Web port:** `social/` needs an ESM port like `sync/`. Every package logs it in `WEB_PORT_LOG.md`.
- **Copy drift:** the old "phase two" and "stays on this computer" lines in Profile, the Goal wizard and HabitDetails must change in the same package that makes them real.

## 13. Out of scope

- Shared task lists (SOC-12, Dropped)
- Chat or free-text messages
- Comments on steps
- Leaderboards, rankings, leagues, friend streaks that break
- Coins, XP or quests for social actions
- Global name search
- Public profiles and links
- Invite links or email invites for people without the app
- Contact import
- Focus together and live presence (needs Realtime, a later SOC item)
- Shared calendar or events
- Shared notes and diary (never)
- Push notifications to phones
- Moderation and reporting tools
- Uploaded cover images on shared goals
- Assigning steps to non-members
- Groups beyond 8

---

### Critical Files for Implementation
- `e:\Developer\Full stack projects\shuuchuu - ultimate\unkown\database.cjs` (triggers in `setupSyncTracking`, `allRows`, new tables and helpers)
- `e:\Developer\Full stack projects\shuuchuu - ultimate\unkown\auth.cjs` (add `getSocialSession`; fake user ids) and `sync\cloud.cjs` / `sync\coerce.cjs` / `sync\pull.cjs` (transport pattern, column strip, guard)
- `e:\Developer\Full stack projects\shuuchuu - ultimate\unkown\src\platform\index.js` (and `preload.js`, `main.js`) for the `social` API
- `e:\Developer\Full stack projects\shuuchuu - ultimate\unkown\src\components\goals\people.jsx` (the existing team seam), with `GoalSidePanel.jsx`, `GoalWizard.jsx`, `MilestonePanel.jsx`, `src\pages\HabitDetails.jsx`
- `e:\Developer\Full stack projects\shuuchuu - ultimate\unkown\src\services\rewardService.js` (`done_by` filter, rule 5) and `src\layouts\HeaderMenus.jsx` / `navItems.js` (bell and placement)