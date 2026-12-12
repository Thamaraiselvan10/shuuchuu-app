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

**Ported up to and including "2026-12-13 · WELL-9 · More Calm toolkit practices with a spoken guide; goal card redesign" and the later polish listed after it in the 0.9.0-beta.2 build, on 2026-12-13.** Method: three-way merge of every `src/`, `public/` and `scripts/` file changed since desktop commit 4c47df7 (the web app's last sync point) into `shuuchuu - webapp`; the web-only pieces (`capabilities.miniTimer` in Timer.jsx, `src/web/mobile/*`) were kept, and the phone Calendar and Habits screens lost their Plan week and idea-row entries to match. Not re-checked on phones: the new Habits frame, goal cards, Wellness and Momentum layouts. Entries added after this line still need porting.

Web app layout, for the porting session: `src/platform/index.js` is the web build of the platform API; `src/platform/web/` holds the browser database (`database.js`, same schema and triggers as `database.cjs`), `auth.js` and the sync engine (`sync/*.js`, ESM ports of `sync/*.cjs`). A change to `database.cjs`, `auth.cjs` or `sync/*.cjs` must be repeated there by hand. Mobile layout rules live in web-only files; desktop CSS is copied over unchanged. Phone screens in `src/web/mobile/screens/*` mirror desktop pages (`// MIRRORS … @ <web sha>` headers, checked by `npm run check:mobile`; re-port the page, then bump the sha after committing). These shared files carry web edits that must be re-applied after copying from desktop: `src/layouts/Layout.jsx` (WEB-MOBILE markers), `src/components/TaskWindow.jsx` (touch sensors), `src/pages/Notes.jsx`, `src/pages/Timer.jsx`, `src/components/settings/settingsRows.jsx`, `src/services/NotificationService.js` (`capabilities` instead of `isDesktop()`), and `src/context/SettingsContext.jsx` (`// WEB:` user MP3s live in IndexedDB via `src/platform/web/trackStore.js`; settings keep only a reference). `exportPdf` on the web prints from a hidden iframe on desktop browsers and from a new tab on phones.

## Entries

### 2026-12-13 · WELL-10 · Wind-down mode removed

- **Portable:** the wind-down feature is gone: the app-wide warm/dim filter (`data-winddown` on `<html>`), its two notifications and quiet rule (`WellnessEngine.jsx`, `NotificationService.js`), the Settings rows (Wind-down, Bedtime, Start winding down), the Wellness page banner and settings block, and the `wellness.windDown` setting. `dayPhase` no longer takes `windDown` (evening starts at 18:00 or work end). The Evening routine stays, opened from Wellness ("Evening routine now") and the Close-your-day card. Old saved `windDown` values are simply ignored.

### 2026-12-13 · WELL-9 · More Calm toolkit practices with a spoken guide; goal card redesign

- **Portable:** 7 new practices in `data/practices.js` (Slow breathing, Body scan, Tense and release, Mindful minute, Worry sorter, Safe place, Kind words) with cover art in `PracticeArt.jsx`; the suggestion engine uses them. Every practice is now guided by voice: Kokoro af_heart clips (same as Wellness articles and habit stories) rendered by `scripts/render-practice-voice.mjs` into `public/narration/pr-<id>-*.ogg` + `data/practiceNarration.js`: an intro, one line per step or breath phase (short cues on later breath rounds), a closing line. `PracticePlayer.jsx` plays them through `services/narration.js`, with a voice toggle (`localStorage` `wellness_practice_voice`, on by default) and Skip on the intro. Re-run the script after editing a practice.
- **Also:** the Wellness suggestion card is one grid (icon | text | Start). Goal card (`GoalCard.jsx`): slim cover, one progress line (bar and n/N), a plain "Next up" row, quiet footer (time left and people only).

### 2026-12-13 · WELL-8 · Wellness: today's numbers by the title, a suggestion that explains itself

- **Portable:** the four "today" tiles are now small chips at the right of the Wellness title (`.wl-hstats`); the Today card and its note are gone. `data/practices.js` `suggestWithContext(energy, stress, { focusMinutes, breaks, by, hour })` replaces `suggestFor` on the Wellness page (the Dashboard still uses `suggestFor`): it reads the day so far (long focus with no break, late hour, practices already done) and returns `id`, `why`, `because` (a sentence on what it is based on) and two `alts`. The check-in card shows "Why this?" and "Or try" chips that swap the suggestion until the next check-in.
- **Desktop-only:** none.

### 2026-12-13 · HABIT-8 · Tamil for the habit stories (language switch)

- **Portable:** an "English | தமிழ்" switch on the story cover (remembered in `localStorage` key `habits_intro_lang`). Tamil text is `data/habitIdeasTa.js` (title, beats, body, tip), scene labels and button text are translated in `HabitScenes.jsx` / `HabitIdeas.jsx`. Tamil voice: Microsoft neural `ta-IN-PallaviNeural` pre-rendered by `scripts/render-habit-voice-ta.py` (edge-tts + truststore; needs network once, the text is only the fixed story lines) into `public/narration/habits-ta-<idea>-<beat>.ogg` + `data/habitNarrationTa.js`. No Tamil clip: falls back to a Tamil system voice if installed, else a timed chime. Re-run the script after editing Tamil beats.
- **Desktop-only:** none. **Web notes:** Tamil glyphs use the OS font (Nirmala UI); the app bundles only Latin fonts.

### 2026-12-13 · HABIT-7 · "How habits work" as animated Atomic Habits stories with sound

- **Portable:** `data/habitIdeas.js` is now five ideas (compounding, identity votes, the habit loop, four laws, start tiny / never miss twice), each with `beats` (story lines). `components/habits/HabitScenes.jsx` draws one animated SVG scene per idea from the current beat (`hs-` CSS in `habits.css`); `HabitIdeas.jsx` (reader only; the card row and `HabitIdeaArt.jsx` are gone) runs the beat clock. Reduced motion shows the final frame.
- **Audio:** a "Listen" toggle in the cover (off by default, remembered in `localStorage` key `habits_intro_sound`). On: a soft chime per beat (`sound.play('goalStep'|'habitCheck', { sample: true })`, so Settings > Sound master/volume still apply) and the human voice reads each beat: pre-rendered Kokoro clips (same af_heart voice as the Wellness articles) in `public/narration/habits-<idea>-<beat>.ogg`, manifest `data/habitNarration.js`, made by `scripts/render-habit-voice.mjs` (re-run after editing a beat); a beat without a clip falls back to `speechSynthesis`; the story waits for the voice and plays once, with Replay.
- **Desktop-only:** none. **Web notes:** `speechSynthesis` voices vary by browser; the story falls back to a timed chime.

### 2026-12-13 · GOAL-6 · Goal screen: map road, vehicle, progress in the cover card

- **Portable:** `JourneyPath.jsx` is a winding road with pins and a Start flag; a vehicle (car, bike, on foot, plane, rocket) rides it by done milestones + share of steps done in the current one. Vehicle per goal is the synced key `goal_vehicles` (`syncedStore.js`, an app_meta `state:` row, no cloud SQL). Progress (%, bar, milestones, steps, pace) moved from the side panel into the bottom-right of the cover card (`GoalDetails.jsx`, `GoalSidePanel` `hideProgress`). Member avatar shows only on shared goals. Lighter scrim and more saturated cover. `MilestoneModal`: Enter adds a new milestone and keeps the box open. Boxed title and why fields. Goals list status tabs are minimal underline tabs.
- **Desktop-only:** none.

### 2026-12-13 · FOCUS-16 · Meteor shower theme on the Focus page

- **Portable:** `components/focus/FocusMeteors.jsx` (9 CSS-only streaks, mostly idle, hidden for reduced motion) behind the Focus page; rules `.fx-meteor*` at the end of `focus.css`. New setting `focusMeteors` (default on) with a row in Settings > Focus & breaks ("Meteor shower").
- **Desktop-only:** none.

### 2026-12-13 · TASK · "Do it on" in the task details popup

- **Portable:** `components/tasks/TaskDetail.jsx` has a "Do it on" row (DateTimePicker) that sets `planned_start` and `planned_minutes` (estimate, else 30), which puts the task on the Calendar. Clearing it unplans. Changing the duration of a planned task updates `planned_minutes`. No schema change.
- **Desktop-only:** none.

### 2026-12-13 · CAL · No permanent all-day row, habits as totals, flat Agenda

- **Portable:** `TimeGrid.jsx` shows the all-day strip only when a day has a real all-day event, goal target or milestone (`laneItems`); due tasks and habits are no longer in it. Habits show as a sprout + total badge (`.cl-mhabit`) in each Day/Week header and Month cell, never "x of y done" (`pages/Calendar.jsx`, label "N habits to check in"). `AgendaList.jsx` is a flat list with hairline dividers, labels Due / Goal / Step / All day, habits only as one quiet line on today, habit-only days hidden.
- **Desktop-only:** none.

### 2026-12-13 · CAL · Month view: habits as a corner badge

- **Portable:** in `components/calendar/MonthGrid.jsx` the habits item (`kind: 'habits'`) is no longer a row among the day's items; it is a small sprout + done/total pill (`.cl-mhabit`, end of `calendar.css`) in the day's top right corner. Click opens the same habits popover; the "+N more" count no longer includes it.
- **Desktop-only:** none.

### 2026-12-13 · CAL-? · Calendar: "Plan week" removed

- **Portable:** the Plan week button, the "Plan your week" card in the side panel and the 3-step week planner (`WeekPlanner.jsx`, deleted) are gone, with their handlers in `pages/Calendar.jsx` (`openPlanner`, `plannerCandidates`, `placeAll`, `applyPlacements`) and the `calendar_plan_dismissed` key. "Find a time" on each task and dragging from "To plan" onto the grid stay. The Agenda empty text no longer mentions planning the week.
- **Desktop-only:** none.

### 2026-12-13 · UI-8 · One styled tooltip for every `title`

- **Portable:** `src/components/TooltipLayer.jsx` + `tooltip.css` (mounted once in `App.jsx`). It listens on the document and replaces the browser's plain `title` bubble everywhere: after 450 ms hover or on keyboard focus it shows a small card (above the element, below when there is no room, kept inside the window), moves the element's `title` aside meanwhile and puts it back on leave so the DOM and screen readers keep the text. Hides on click, scroll, key press. Skipped on touch. Opt out with `data-native-title`. No change needed in components: any new `title="..."` gets it.
- **Desktop-only:** none.

### 2026-12-13 · FOCUS-15 · Focus page: two columns, tabs above the clock; no 5-minute pill

- **Portable:** the Focus page is the timer on the left (tabs Focus / Pomodoro / Breaks now sit right above the dial) and one column of cards on the right (task, parking lot between sessions, minutes focused, music); the page title is screen-reader only. The "Stay focused! N minutes passed" pill that appeared every 5 minutes during a session is removed (`layouts/Layout.jsx` effect and state, `Header.jsx` props; `components/AppreciationMessage.jsx` is now unused). Quiet-session rule: no mid-session interruptions.
- **Desktop-only:** none.

### 2026-12-13 · FOCUS-14 · Default focus music: shuffled lo-fi beats

- **Portable:** `utils/focusMusic.js` gains `SHUFFLE_ID` (`builtin:shuffle-lofi`, a choice, not a sound), `rollShuffle()` and `shuffledTrack()`; it is now `DEFAULT_TRACK_ID`, listed first under "Lo-fi beats" in every picker. `resolveTrack` turns it into one real beat (never the same twice in a row). `layouts/Layout.jsx` re-rolls whenever the timer is in setup or completed, so each session and each Pomodoro phase plays a different beat. `context/SettingsContext.jsx`: once (`localStorage music_default_shuffle`) an untouched Soft rain moves to the new default; people who picked another track keep it. Smoke f04 expects `builtin:shuffle-lofi` and 9 options in the Lo-fi group.
- **Desktop-only:** none (WebAudio).

### 2026-12-13 · FOCUS-13 · Focus Time fits one screen (three columns)

- **Portable:** `pages/Timer.jsx` layout `fx-layout`: left rail = Task card + Parking lot, centre = tabs' timer (dial, clock, presets / Pomodoro dots / compact break grid, controls, stray-thought line, quiet sentence, session end), right rail = Today (minutes focused, goal, sessions, streak) + Music. Replaces the FOCUS-12 dock (its buttons and panels are gone; everything is always visible). The page is `height: 100%; overflow: hidden`, the dial shrinks with the window height; under 1180 px it stacks (timer first) and scrolls. CSS: FOCUS-13 block at the end of `focus.css`. Smoke flow f04 no longer opens panels.
- **Desktop-only:** none.

### 2026-12-13 · FOCUS-12 · Focus Time: centred stage and dock

- **Portable:** `pages/Timer.jsx` markup and the FOCUS-12 block at the end of `focus.css`. One centred column (max 640 px): tabs, a one-line "Focusing on <task>" (Change / unlink, or a dashed "Choose a task (optional)" pill), task description and estimate bar, the dial with a soft glow (no box), clock, presets / Pomodoro dots / break list, Start, a stray-thought line while running, the quiet companion sentence, the session-end card. Today, music and the parking lot moved from side cards to a dock of three quiet buttons under the stage; each opens its own panel (independent, state `panels`). Nothing was removed. The smoke flow `f04-focus.mjs` opens the music and parking panels first.
- **Desktop-only:** the Pin mini timer button (unchanged).

### 2026-12-13 · FOCUS-11 · Focus Time tabs: Focus, Pomodoro, Breaks

- **Portable:** the three tabs replace Focus / Short break / Long break (`pages/Timer.jsx`: `TABS`, `BREAKS`, `applyTab`). Pomodoro is an automatic cycle (25 min focus, 5 min break, a 15 min break after round 4; each phase starts 5 s after the last ends): state `cycle` ({ on, round }, localStorage `focus_cycle`) and `POMODORO` in `context/TimerContext.jsx`; while it is on the fixed 25 min is not written to the synced `focus_duration`. Breaks tab lists Short break 5, Stretch 10, Long break 15, Walk 20, Meal 30 (15+ min counts as the long-break session type; the session types themselves are unchanged, so Mini timer, Session end and sounds are untouched). The line under the dial is now one quiet centred sentence (no card, no icon). CSS: end of `focus.css` (fx-cycle, fx-breaks).
- **Desktop-only:** none.

### 2026-12-12 · TASK-16 · Sort control, no "Choose today's tasks" popup

- **Portable:** the "Choose today's tasks" popup (FocusPicker) is no longer used on the Tasks page; add to Today with the pin, the Plan menu, or "Add task". A sort button on the tabs row (Due date default, Priority, Newest first, Name) orders every list; choice kept in localStorage `tasks_sort`. `sortTasks` and `SORT_OPTIONS` in `utils/taskPlan.js`, `SortContext` in `TaskLists.jsx`. Also: category filter chips show open-task counts and no longer have a "No category" chip; the task popup has a Category row.
- **Desktop-only:** none.

### 2026-12-12 · TASK-15 · Task details popup, subtasks, reminders (and Tasks/Dashboard polish)

- **Portable:** `src/components/tasks/TaskDetail.jsx` (popup: name, description, deadline, duration, priority, reminder, subtask branch), `src/services/subtaskService.js`, `src/hooks/useSubtaskCount.js`, `src/utils/taskReminders.js`, `src/components/tasks/TaskReminders.jsx` (headless, mounted in App), TaskRow opens the popup and shows "done/total" subtasks; CSS block "TASK-15" in tasks.css. Also today: the done-today summary sits in the Tasks header on all three tabs, "Add task" is the top row of each list, Dashboard capture shows an Undo toast ("Added to Inbox ... Plan it later"), toasts are bottom-left (`context/toast.css`), Today's three is a thin bar with done tasks behind "Show N done".
- **Schema (local and cloud):** `tasks.remind_before` (minutes before `due_at`, NULL = none) and `subtasks` gains `order_index`, `created_at`, `updated_at`; `subtasks` is now in `SYNC_TABLES`, `BACKUP_TABLES` and the integer map of `sync/coerce.cjs`. Cloud SQL: `docs/phase-one/migrations/2026-12-12_task_details.sql` (NOT applied; must run before a build with this change syncs).
- **Desktop-only:** `sendNativeNotification` for the reminder (web: Notification API or in-page toast). Reminders fire only while the app runs.
- **Web notes:** one level of subtasks only; deleting a task deletes its subtasks.

### 2026-12-12 · TASK-14 · Inline task composer (Todoist-style)
- **What:** adding a task opens an inline card in the list (name, Date, Priority, Time, Category, Cancel, Add) instead of the New task pop-up and the top quick-add bar. Enter adds and keeps it open; Esc closes. Undo toast on add. Tasks page also: Today uses the plain list design, only Today has the progress card.
- **Files:** src/components/tasks/{TaskComposer.jsx,tasks.css,TodayFocusPanel.jsx}, src/pages/Tasks.jsx (QuickCapture and NewTaskModal are no longer rendered).
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** copy as is.

### 2026-12-12 · UI-7 · Warnings are soft red
- **What:** new tokens `--warn` / `--warn-soft` (src/index.css, dark and light). Warning styles that used amber (missed habit, quiet goal, late, over-limit, needs a new date, estimate hint, form and settings errors) now use them. Priority "medium" and decorative amber are unchanged.
- **Files:** src/index.css and the warning rules in calendar, dashboard, diary, focus, goals, habits, momentum, notes, profile, settings, tasks and taskWindow CSS.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** copy the two tokens, then the same rule edits.

### 2026-12-12 · TASK-13 · Tasks page: Inbox, Today, Planned later
- **What:** Tasks page has three tabs (Inbox = tasks with no day, Today, Planned later = tasks by day) and optional category filter chips; no category cards or groups. A task may have no category (`taskService.create` no longer defaults to 'General'). D-19 changed in PLAN.md. Plan menu sets the due day; Undo on every change.
- **Files:** src/pages/Tasks.jsx, src/components/tasks/{TaskLists.jsx,TasksNav.jsx,ProgressPanel.jsx,CategoryChooser.jsx,NewTaskModal.jsx,QuickCapture.jsx,tasks.css}, src/utils/taskPlan.js, src/services/taskService.js, src/pages/Dashboard.jsx (capture saves with no category).
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** copy as is. Existing 'General' tasks stay in a General category.
### 2026-12-12 · DASH-3 · Today layout: Now card left, key cards beside it
- **What:** Two independent columns (about 67 / 33). Left: Now card, Quick capture, Focus progress. Right: Today's three, Habits, Goals, Wellness. Page max width 1560 px with small side padding. Default `dashboardOrder` is tasks, habits, goals, dailyArticle, notes, dailyProgress (untouched old defaults are migrated in `normalizeOrder`). Move up/down works inside each column (`SIDE_CARDS` = right column).
- **Files:** src/pages/Dashboard.jsx, src/components/dashboard/dashboard.css, src/utils/dashboardInsights.js, src/context/SettingsContext.jsx.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** copy as is.

### 2026-12-12 · DASH-2 · Today page: calmer cards, labelled suggestions, shaded focus, foldable cards
- **What:** Cards keep roomy padding (18 px; Now card 22 by 28 px) with a softer shadow. "Your why" wraps instead of being cut. Every Now suggestion carries a type tag (Task, Habit, Event, Focus session) and "Something else" is now "Next suggestion". Focus sessions in the day timeline are a shaded band behind the blocks, not a thin line. Cards fold to a one-line summary (new setting `dashboardCollapsed`, Goals and Wellness start folded); Customize gains layout presets Essentials, Balanced, Everything.
- **Files:** src/pages/Dashboard.jsx, src/components/dashboard/{DashboardParts.jsx,dashboard.css}, src/utils/dashboardInsights.js (`PRESETS`, `presetSettings`), src/context/SettingsContext.jsx, src/components/settings/settingsRows.jsx.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** copy as is.

### 2026-12-12 · D-33 · Shuuchuu Ember is the default accent
- **Portable:** `src/data/themes.js` (Ember Forge renamed Shuuchuu Ember, first, `DEFAULT_ACCENT = 'ember-forge'`), `src/index.css` (fallback accent vars + `--primary-rgb` tints), `src/components/Button.css`, `Card.css`, `Input.css`, `notes/notes.css`, `garden/garden.css`, `src/pages/Tasks.jsx` (hard-coded blue -> theme vars).
- **Desktop-only:** none.
- **Web notes:** copy as is; also update any web-only CSS that hard-codes #4988C4 / rgba(73, 136, 196, ...).
### 2026-12-12 · SOC-10/SOC-11 · Review fixes for shared goals
- **What:** Shared edits nudge Grove right after a goal-table write and a sign-out tries one quick push first. Steps assigned to me stay NULL when a goal is shared (new steps on a shared goal default to nobody). "Leave and keep a copy" brings partner-done steps back open (done_by never reaches the personal cloud, so rule 5 would break on other PCs). Partner-done steps are left out of Diary "what you did", Goals momentum and Calendar review; shared goals do not count toward goal badges, quests or profile goals-achieved; "Next steps" and the Dashboard Now card skip steps assigned to a partner. Start with no session drops the last account's shared goals. Leave works when the cache lost the item.
- **Files:** main.js, auth.cjs (`onBeforeSignOut`), database.cjs, social/engine.cjs, social/index.cjs, src/services/{goalService,diaryService,rewardService,profileService}.js, scripts/check-social-engine.mjs, scripts/check-sync-tracking.mjs.
- **Portable:** the service queries (`done_by IS NULL`, `shared_id IS NULL` on goal counts, open-steps filter).
- **Desktop-only:** main.js, auth, engine.
- **Web notes:** same SQL filters; the web has no Grove engine yet.

### 2026-12-11 · SOC-11 · Grove exits and polish
- **What:** Settings > Grove "Delete my Grove data" (was a disabled "Not available yet"). It asks with a typed word ("delete") and offers "Pause Grove instead" (findable off and an emptied snapshot in the cloud when online, then Use Grove off so polling stops). Delete calls the cloud `social_forget_me` (needs the network), then removes everything Grove kept on this PC: cache, queue, shared goals (no copy is kept), and the links on buddy habits (the habits stay). After it the person has no card, cannot be found, the lists are empty and Profile shows the start state. Signing in as a different account than Grove last served drops the first account's cache, queue and shared goals first; the same account again keeps them. Cosmetic: the ended banner uses `--gl-amber-soft`.
- **Files:** social/engine.cjs (`forgetMe`, `pause`, `dropOther`, `otherAccount`, `adopt` also drops shared goals), social/index.cjs (`social:forgetMe`, `social:pause`, account check in `onSession` and at start), social/testFake.cjs (`forgetMe` like the SQL: leaves items with hand-over, deletes check-ins, follows, blocks, leaves, snapshot, code, card), preload.js (`pause`), src/platform/index.js (`social.pause`), src/context/GroveContext.jsx (`deleteWithConfirm`, `pauseGrove`), src/components/settings/settingsRows.jsx, src/components/goals/goals.css, scripts/check-social-engine.mjs, tests/smoke/flows/f21-shared-goals.mjs (leave choices, ended remove, sign-out warning, delete, account switch), tests/smoke/flows/f15-offline.mjs (Grove pages offline).
- **Portable:** the GroveContext and Settings row changes, the smoke additions.
- **Desktop-only:** the engine and IPC.
- **Web notes:** the web `social` engine must make delete order the same: cloud first, then clear cache, queue and shared goals, then unlink buddy habits. Dashboard "Team activity" stays "Soon".

### 2026-12-11 · SOC-10 · Shared goals (UI)
- **What:** A goal can be shared with up to 7 friends you grow with both ways. "With friends" in the new-goal wizard (only when Grove is on and set up) or "Share with friends" in a goal's People panel (asks first, goal gets new ids) opens the invite sheet. People panel shows roles (Owner, Member, Invited), owner can Remove, anyone can Leave (keep a copy or remove from this PC), the owner can Stop sharing. Steps get an assignee picker (nobody, you, partners) and an "Assigned to you" filter; ticked steps show "Done by <name>"; the logbook names the person. Goal cards and the goal header show a Shared badge/chip. The bell lists goal invites (Accept joins and opens the goal, Not now). When the owner stops sharing the goal shows "<Name> stopped sharing this goal. Keep a copy?"; when you are removed a toast says so and the goal leaves this PC. Sign-out warns "N shared changes are not sent yet". A partner's tick never pays coins (`done_by` stays theirs).
- **Files:** src/components/goals/people.jsx (useSharedGoal, useGoalMembers, memberById), GoalWizard.jsx, GoalSidePanel.jsx, MilestonePanel.jsx, GoalCard.jsx, goals.css, src/pages/GoalDetails.jsx, Goals.jsx, src/services/goalService.js (rows of a shared goal get `shared_id`; new steps on a shared goal start with assignee ''), src/context/GoalsContext.jsx (reload on `social:applied`, `dataVersion`, ticks set `done_by` NULL), src/components/grove/InviteSheet.jsx (goal mode), src/context/GroveContext.jsx (acceptGoalInvite), src/context/AccountContext.jsx, src/layouts/HeaderMenus.jsx, Layout.jsx, src/hooks/useSocialBridge.js, src/utils/groveRules.js (GOAL_CAP, goalRoom), src/utils/goalInsights.js, tests/smoke/flows/f21-shared-goals.mjs.
- **Portable:** all of it once the web `social` engine exists (`socialAvailable()` hides every sharing control in a plain browser).
- **Desktop-only:** the engine in `social/` (WP-8a) and its IPC verbs; the web needs the same `shared_id` on every row `goalService` inserts for a shared goal, or the partners never get it.
- **Web notes:** the redirect guard in GoalDetails (`moving` ref) keeps the page from bouncing to the list while a goal changes id (share, leave, stop sharing, keep a copy). Phone layout: the People panel and the assignee `<select>` are plain controls; check them in the mobile goal screen.

### 2026-12-11 · SOC-9 · Shared-goal local layer (no UI)
- **What:** Local-only support for shared goals. Rows of a shared goal sit in `goals`, `goal_phases`, `goal_steps`, `goal_activity` with `shared_id` set (and `goal_steps.done_by`: NULL = me, else a Grove user id). They never reach the personal cloud: the personal outbox triggers skip them (the `updated_at` bump still runs), `allRows` leaves them out, `sync/coerce.cjs` strips `shared_id` and `done_by` both ways, `sync/pull.cjs` never overwrites or deletes a row that has `shared_id`, and `sync/push.cjs` refuses to upload one. New social triggers write the local table `shared_outbox` (only while `sync_state.social_user_id` is set, never while `applying = 1`). Helpers: `applyShared` (last write wins by `updated_at`, silent, keeps `task_id`, never touches personal rows), `shareGoalLocal` (fresh ids, old personal rows deleted the normal way), `keepSharedCopy` (new ids, personal upserts, nothing deleted in the cloud), `dropShared`, `getSharedOutbox`, `clearSharedOutbox`, `sharedPending`, `requeueShared`. `clearSocial` (sign-out) also empties `shared_outbox`. `wipeSynced` keeps shared rows. `rewardService.computeStats` and `profileService` count only `done_by IS NULL` steps, so a partner's ticks pay nothing and do not count (rule 5).
- **Files:** database.cjs, sync/coerce.cjs, sync/pull.cjs, sync/push.cjs, src/services/rewardService.js, src/services/profileService.js, scripts/check-sync-tracking.mjs, scripts/check-social-engine.mjs.
- **Portable:** the two service filters.
- **Desktop-only:** everything in `database.cjs` and `sync/`. The web `database.js` needs the same 5 ALTERs (`shared_id` x4, `done_by`), the two indexes, the `shared_outbox` table, the changed personal triggers (filter `shared_id IS NULL` on the enqueue only), the 12 `social_<table>_ai/au/ad` triggers, the `allRows` filter and the helpers; the web sync ports need the coerce strip, pull guard and push guard.
- **Web notes:** shared rows must also be kept out of the web's personal sync; same invariant.

### 2026-12-11 · SOC-8 · Habit buddies
- **What:** A habit can be grown with up to 3 friends you grow with both ways. Habit detail shows the partner panel (replaces "Accountability partner: Soon"): your last 14 days and each partner's as quiet dots (done, did more, rest day), "days together" (never goes down), Send a leaf, Invite, Leave (asks first; the habit stays yours). Habits rows show small partner faces, with a dot when they checked in today. A bell invite for a habit has Accept (opens the prefilled builder at the Cue step: title, tiny version and schedule come from the friend; cue, place and identity are yours, or "Link one of my habits") and Not now. My check-ins publish as done / more / rest only (last 21 days, diffed; clearing a day removes it). Partner check-ins are cache only: never `habit_logs` rows, never coins.
- **Files:** database.cjs (`habits.shared_habit_id` + helpers getHabitRow, linkedHabits, habitLogsSince, setHabitLink, unlinkHabitsOfItem), social/rules.cjs (diffCheckins, togetherDays, habitShareData, BUDDY_CAP), social/engine.cjs, social/cloud.cjs (shared_* calls), social/index.cjs (social:shareHabit, invite, respondInvite, leave, removeMember, endShare, members, checkins; change parts members, checkins, habits), social/testFake.cjs (shared items, members, check-ins; verbs invite, acceptInvite, checkin, leave, endShare, shared), src/utils/groveRules.js, src/services/habitService.js (`shared_habit_id` field), src/context/HabitsContext.jsx (reloads on the `habits` part; nudges a Grove cycle 1.5 s after a check-in on a linked habit), src/context/GroveContext.jsx (`declineInvite`), src/components/grove/PartnerPanel.jsx, InviteSheet.jsx, useBuddies.js, grove.css, src/components/habits/HabitBuilder.jsx (`invite`, `onLinkExisting`, `onDeclineInvite`; `onSave` may return false to stay open), HabitRow.jsx (`buddies`), src/pages/HabitDetails.jsx, Habits.jsx (`?invite=<itemId>`), src/layouts/Layout.jsx, HeaderMenus.jsx (invite Accept / Not now), scripts/check-social-engine.mjs, scripts/check-grove-rules.mjs, tests/smoke/flows/f20-habit-buddies.mjs, flows.mjs.
- **Portable:** all renderer files; `social/rules.cjs` additions and the engine logic port with the rest of `social/`.
- **Desktop-only:** the new `social:*` IPC handlers; the `habits.shared_habit_id` column must be added to the web `database.js` (same ALTER; `sync/cloud` already strips it until the cloud column exists).
- **Web notes:** deleting a linked habit calls `social.leave` first (best effort). On a second signed-in PC the link syncs with the habit (it is a normal synced column), and that PC publishes the same check-ins.

### 2026-12-11 · SOC-6 + SOC-7 · What friends see, and leaves
- **What:** The progress snapshot is built on the PC from the ticked fields of Settings > Grove > What friends can see (default: week dots, badge shelf, since; off: focus minutes, level, identity, habit check-ins). A key that is off is never built or uploaded; the main process re-checks the whitelist. A headless `GrovePublisher` publishes after each Momentum sync and when the checklist changes (3 s debounce); the engine uploads at most every 10 minutes, but at once when the set of shared keys changes (taking something off reaches friends quickly). The person card (`SnapshotView`) shows exactly the shared fields. Leaves: "Send a leaf" on the person card and in the PersonRow menu opens a dialog with four preset words (Nice one, Keep going, Proud of you, With you). One per thing: a plain leaf targets the current day, so a friend gets at most one a day from you (changed from one a week, 2026-12-11); a second press shows "Sent". Offline it says "Will send when you're online." and goes out on reconnect. Leaves off on the receiver drops delivery quietly. Received leaves show in the bell and are marked seen when dismissed. No coins, no `reward_ledger` rows for any of it.
- **Files:** src/utils/groveSnapshot.js, src/services/groveService.js, src/components/grove/GrovePublisher.jsx, LeafButton.jsx, GroveParts.jsx, grove.css, src/pages/Grove.jsx, src/context/GroveContext.jsx, src/utils/groveRules.js (LEAF_WORDS), src/layouts/HeaderMenus.jsx, src/App.jsx, social/engine.cjs, social/testFake.cjs, scripts/check-grove-rules.mjs, scripts/check-social-engine.mjs, tests/smoke/flows/f19-grove.mjs.
- **Portable:** everything in src/. `groveSnapshot.js` is pure (it does not import rewardRules, so Node can load it).
- **Desktop-only:** the engine change in `social/engine.cjs` (`publishDue` key-change bypass) and the fake world verbs (`leaves`, `snapshotOf`, `setSnapshot`) are portable with the rest of `social/`.
- **Web notes:** the sent-leaf memory is `localStorage` key `grove-leaves-sent` (device-only, not synced). The cloud enforces one leaf per (from, to, kind, target) anyway.

### 2026-12-11 · SOC-4 + SOC-5 · Grove page, grow with, requests, bell, sidebar
- **What:** New page `/grove` (your card and code, tabs You grow with / Growing with you / Requests, search inside your own lists, add by code) and `/grove/:userId` (person card: only what they share). Add by code (SHU-XXXX-XXXX, lowercase, O/I/L mapped) finds a name and face, then Grow with (an open card says yes at once, otherwise "Requested"). Stop growing with shows an Undo toast; Remove from your grove and Block ask first (`useConfirm`); Settings > Grove > Blocked people with Unblock. Sidebar footer item Grove next to Profile with one soft dot (requests and invites only; hidden in quiet hours and during focus; Ctrl+1..9 unchanged; hidden when Use Grove is off). Bell section "From your grove" (Let them / Not now inline, dismiss for news and leaves; no shake during focus or quiet hours; native notice only when "Tell me on this PC" is on). Command palette: Open Grove, Add a friend by grove code, Show my grove code; Grove settings rows are searchable. Offline: cached lists with "Last updated", online-only buttons disabled.
- **Files:** social/engine.cjs, social/index.cjs, social/testFake.cjs, src/pages/Grove.jsx, src/components/grove/AddByCode.jsx, GroveParts.jsx, grove.css, src/context/GroveContext.jsx, src/layouts/Sidebar.jsx, navItems.js, useNavSignals.js, HeaderMenus.jsx, headerMenus.css, Header.jsx, Layout.jsx, CommandPalette.jsx, src/utils/navSignals.js, src/components/settings/settingsRows.jsx, src/platform/index.js (`social.grove(opts)`), src/App.jsx, scripts/check-social-engine.mjs, scripts/check-grove-rules.mjs, tests/smoke/flows/f19-grove.mjs.
- **Portable:** all renderer files above once the web `social` engine exists (`socialAvailable()` hides everything in a plain browser). `groveSignal` in navSignals is pure.
- **Desktop-only:** the new `social:*` IPC handlers (grove, person, findByCode, growWith, stopGrowingWith, respond, removeFollower, block, unblock) in `social/index.cjs`; the engine and fake world logic is portable with the rest of `social/`.
- **Web notes:** the real transport (`social/cloud.cjs`) already uses the RPC names of the SOC-1 SQL; it is not exercised against the real cloud until the owner applies the migration. Native notices use `sendNativeNotification`, so the web build needs its own (or none).

### 2026-12-11 · SOC-3 · Your Grove card, grove code, Grove settings
- **What:** Profile "SoonSlots" became "With friends": signed-out CTA (Create account / Sign in), start-grove form (name and mascot from Profile; photos never shared, otherwise initials), your card, the grove code (SHU-XXXX-XXXX) with Copy and Rotate (asks first), link to /grove (page comes in SOC-4), the privacy line; the Achievements shelf stays. New Settings group Grove: Use Grove, Ask before people can grow with you, Let people find me by my grove code, What friends can see, Leaves from my grove, Tell me on this PC, Rotate my grove code, Delete my Grove data (disabled until SOC-11). Use Grove off hides every Grove part and stops polling (new IPC `social:setEnabled`, kept in `sync_state.grove_enabled`, survives sign-out). Settings `grove: { enabled, nativeNotify, visibility }`; `enabled` and `nativeNotify` are device-only (`settingsSync.js`), `visibility` syncs. The three cloud-side toggles are not settings: they live in the cloud profile and round-trip through `social:saveMe`.
- **Files:** src/context/GroveContext.jsx, src/components/grove/GroveParts.jsx, grove.css, src/utils/groveRules.js, src/components/profile/ProfileParts.jsx, src/pages/Profile.jsx, src/pages/Settings.jsx, src/components/settings/settingsRows.jsx, src/context/SettingsContext.jsx, src/utils/settingsSync.js, src/App.jsx, src/platform/index.js (`social.setEnabled`), social/index.cjs, preload.js, scripts/check-grove-rules.mjs, tests/smoke/flows/f19-grove.mjs.
- **Portable:** all renderer files above (GroveContext, GroveParts, groveRules, Profile and Settings rows) once the web `social` engine exists.
- **Desktop-only:** `social:setEnabled` IPC and `grove_enabled` state in `social/index.cjs`, preload.
- **Web notes:** `socialAvailable()` is false in a plain browser, so the Grove section and Settings group stay hidden until a web engine exists. Clipboard copy uses `navigator.clipboard`.

### 2026-12-11 · SOC-2 · Grove social engine skeleton (main process)
- **What:** `social/` in the main process: status (`off | signedOut | needsProfile | ready | offline | error`), my Grove card and grove code (create, save, rotate), the cached inbox (requests, invites, leaves, accepted/joined events), an offline queue (leaves, "seen" marks), a cached progress snapshot (whitelisted keys, uploaded at most every 10 min). Polls every 90 s visible / 10 min idle; signed out means no network and sign-out clears `social_cache` and `social_queue`. Platform `social` API (all brief channels exist; the ones for SOC-4+ answer `unavailable`), `onSocialStatus/Changed/Applied`. `sync/scheduler.cjs` gained an optional `intervals`. `db-query` refuses `social_cache`, `social_queue`, `shared_outbox` (through `database.cjs` `isPrivateSql`).
- **Files:** social/index.cjs, social/cloud.cjs, social/engine.cjs, social/rules.cjs, social/testFake.cjs, auth.cjs (`getSocialSession`), sync/scheduler.cjs, database.cjs (`social_cache`, `social_queue`, helpers, `isPrivateSql`, `clearSocial`), main.js, preload.js, src/platform/index.js, package.json (`build.files`), scripts/check-social-engine.mjs, CLAUDE.md, docs/phase-one/PLAN.md, docs/phase-one/TODO.md.
- **Portable:** `src/platform/index.js` `social` section (web build: Grove off, or wired to the web engine), `social/rules.cjs` and `social/engine.cjs` logic (pure apart from injected `db` and `cloud`).
- **Desktop-only:** IPC channels `social:*`, `preload.js`, `main.js` registration, `auth.cjs getSocialSession`.
- **Web notes:** the web app needs an ESM port of `social/` like `sync/` (engine, cloud, rules, fake), `social_cache` / `social_queue` in the browser database, and a `getSocialSession` equivalent over supabase-js. The cloud SQL (SOC-1) is still not applied; do not call the real transport until the owner has run it.

### 2026-12-11 · SOC-1 · Grove cloud schema (SQL only, not applied)
- **What:** WP-0 docs (D-2 amended, D-30 to D-32, PLAN Section 14, TODO M-SOC, brief approved) and the Grove cloud schema as a migration file. The SQL is written and reviewed but **not applied** to Supabase and the check script has not been run. `sync/cloud.cjs` `NEW_COLUMNS` also lists `habits.shared_habit_id` (no effect until SOC-8 adds the local column).
- **Files:** docs/phase-one/migrations/2026-12-11_grove.sql, docs/phase-one/SUPABASE_SETUP.md, scripts/check-social-cloud.mjs, sync/cloud.cjs, docs/phase-one/PLAN.md, docs/phase-one/TODO.md, docs/phase-one/briefs/friends.md, CLAUDE.md.
- **Portable:** the SQL and the cloud are shared with the web app (same project). `NEW_COLUMNS` line in the web `sync/cloud.js`.
- **Desktop-only:** none yet (the `social/` engine comes in SOC-2).
- **Web notes:** nothing to port until SOC-2 onward. Do not apply the SQL from the web side; the owner runs it once.

### 2026-12-11 · FOCUS-10 (3/3) · Lo-fi beats: grouped picker, smoke, docs
- **What:** the picker is grouped everywhere. Focus page Track select: optgroups "Lo-fi beats", "Ambient", "Yours" (from `trackGroups`; "(default)" stays on Soft rain). Settings > Focus & breaks "Focus sound": group headings with a Headphones (lo-fi) or Waves (ambient) icon, the tag stays "Built-in". The Focus sound row text and search keywords mention lo-fi beats. In `services/lofiEngine.js` each note's oscillator now drops its link to the shared tape-wobble gain when it ends (no build-up in a long session). Smoke 4 and 13 cover the picker, a lo-fi track playing, pausing and resuming, and a render check (every lo-fi track within 3 dB of Soft rain, peak at most 0.4; skipped over file://).
- **Files:** src/pages/Timer.jsx, src/components/settings/controls.jsx, src/components/settings/settings.css, src/components/settings/settingsRows.jsx, src/services/lofiEngine.js, tests/smoke/flows/f04-focus.mjs, tests/smoke/flows/f13-settings.mjs.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** re-apply the web edits to `Timer.jsx` and `settingsRows.jsx` after copying. Needs entries (1/3) and (2/3). `public/music/` stays empty (README only).

### 2026-12-11 · FOCUS-10 (2/3) · Lo-fi beats: engine, wiring, loudness calibration
- **What:** the 8 lo-fi tracks are now audible. `services/lofiEngine.js` plays the planner's bars with WebAudio (FM Rhodes or felt keys, bass, kick/snare/rim/brush, hats, kalimba/bell/music-box/pluck leads, vinyl, rain, crickets, tape wobble, sidechain duck, slow low-pass LFO, reverb). `services/soundscapes.js` became a kit (shared `vinyl` and `rain`, `renderSecs` offline mode, lo-fi dispatch by exact id); the 4 ambient sounds are unchanged. `BUILTIN_TRACKS` now lists the 8 lo-fi tracks first (`group: 'lofi'`), so the Settings Focus sound list shows 12 "Built-in" tags (smoke f13 updated). New `renderSoundscapeBuffer(id, secs)` in `sound.js`. Each track has a calibrated `trimDb` (RMS = Soft rain - 1.5 dB, measured with `node scripts/measure-soundscapes.mjs`). The picker is still the flat list; grouped headings come in 3/3.
- **Files:** src/services/lofiEngine.js, src/services/soundscapes.js, src/services/sound.js, src/data/soundKit.js (`musicbox`, `pluck` voices), src/data/soundscapes.js, src/data/lofiTracks.js (`trimDb`), scripts/measure-soundscapes.mjs, scripts/check-lofi-plan.mjs, tests/smoke/flows/f13-settings.mjs, CLAUDE.md.
- **Portable:** all of it (WebAudio only; no Electron API).
- **Desktop-only:** `scripts/measure-soundscapes.mjs` drives Electron through `tests/smoke/lib.mjs`; on the web run the same `page.evaluate` body in the browser.
- **Web notes:** `services/lofiEngine.js` must only be imported by `services/soundscapes.js` and never creates an AudioContext (UI-5). Hidden-tab timer throttling is survived by the 2 s lookahead (the 250 ms timer fills 2 s ahead); audible tabs are exempt from Chrome's intensive throttling, so music keeps playing in a background tab. `data/soundscapes.js` imports `./lofiTracks.js` with an explicit `.js` extension (the check scripts run in plain Node). The web smoke count of "Built-in" tags is 12.

### 2026-12-11 · FOCUS-10 (1/3) · Lo-fi beats: pure planner and catalog
- **What:** first part of the procedural lo-fi focus tracks. A pure, seeded planner turns 8 recipes (Morning dew, Moss and tea, Window seat, Paper lanterns, Slow orchard, Night garden, Sunlit desk, Last light) into bars of notes (chords, voicings, bass, drums, lead, swing, 32-bar form). Nothing is audible yet (engine comes in 2/3); the 4 existing sounds gain `group: 'ambient'` and `trackGroups(playlist)` groups the picker (Lo-fi beats, Ambient, Yours). The three files in `public/music` (`focus.mp3` unlicensed, `lofi.mp3` and `piano.mp3` saved HTML error pages) were deleted and `public/music/README.md` says the folder stays empty.
- **Files:** src/data/lofiTracks.js, src/utils/lofiPlan.js, src/data/soundscapes.js, src/utils/focusMusic.js (explicit `.js` import, `trackGroups`), scripts/check-lofi-plan.mjs, public/music/README.md, docs/phase-one/briefs/lofi-music.md.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** delete `public/music/focus.mp3`, `lofi.mp3`, `piano.mp3` in the web app too and add the same README. Keep `OLD_BUNDLED` in `focusMusic.js`. Run `node scripts/check-lofi-plan.mjs`.

### 2026-12-10 · FOCUS-9 (2/2) · Focus sound picker and volume
- **What:** the Focus page music card now shows what plays: a status ("Playing", "Paused", "Starts with your session", "Can't play this file") with a soft pulsing dot, a Track select (Built-in group with "Soft rain (default)", Yours group for uploaded MP3s), a one-line description with a "Default" tag, and a volume slider with percent. Settings > Focus & breaks: "Focus sound" is a radio list of the four built-ins (tagged Built-in, no remove button) and the user's MP3s (Yours, removable with Undo), plus a "Music volume" row (disabled when music is off, reset with the group). Picking stores a reference only ({ id, name, type }).
- **Files:** src/hooks/useMusicState.js, src/pages/Timer.jsx, src/components/focus/focus.css, src/components/settings/controls.jsx, src/components/settings/settingsRows.jsx, src/components/settings/settings.css, tests/smoke/flows/f04-focus.mjs, tests/smoke/flows/f13-settings.mjs.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** UI only; needs the FOCUS-9 (1/2) player from `services/sound.js`. Status comes from `onMusicState`.

### 2026-12-10 · FOCUS-9 (1/2) · Built-in focus soundscapes
- **What:** focus music no longer needs an uploaded file. Four built-in sounds are generated in WebAudio (Soft rain is the default, Brown noise, Warm drone, Lo-fi pad), loop forever with a silent seam (cross-faded noise loops, slow LFOs, timed layers scheduled ahead) and work offline. The user's own MP3s stay as extra choices. The player moved into `services/sound.js` (one AudioContext, a separate music bus with its own compressor, fades: in 1.6 s, pause 0.6 s, stop 1.2 s, swap 0.8 s). The `<audio>` element in Layout is gone; sound.js owns one lazy `Audio` for MP3s (faded with `element.volume`, not routed through WebAudio). `settings.currentTrack` is now a reference `{ id, name, type }` (no base64 src; old values migrate on load, no track becomes Soft rain), new `settings.musicVolume` (default 0.5, syncs), and removing the current MP3 falls back to Soft rain. play()'s idle-suspend timer never suspends while music is playing or paused. The two old bundled files (`/music/lofi.mp3`, `/music/piano.mp3`) are dropped from saved playlists.
- **Files:** src/data/soundscapes.js, src/utils/focusMusic.js, src/services/soundscapes.js, src/services/sound.js, src/context/SettingsContext.jsx, src/utils/settingsSync.js (comment), src/layouts/Layout.jsx.
- **Portable:** all of it (WebAudio only).
- **Desktop-only:** none.
- **Web notes:** needs a user gesture before the first sound in browsers (autoplay policy); start music from the Start button. Keep `currentTrack` as a reference only (device-only, never synced); `musicVolume` syncs. UI for the picker and volume follows in FOCUS-9 (2/2).

### 2026-12-10 · HABIT-9 · Clear "Check in" button
- **What:** people did not know the ring is the check-in control. Each Today habit row now has a bigger "Check in" pill button (36 px, habit colour tint) next to a smaller, quieter "Did more" chip. Done (or Did more) shows a tinted "Done"; hover or keyboard focus swaps it to "Undo" (clears today). Rest day: outline "Check in" (replaces the skip); "Did more" stays hidden as before. Weekly N-times habits use the same button (tooltip "This week: x of y"). The ring still checks in and undoes on click but is now `aria-hidden` with `tabIndex=-1`, so only the button carries the accessible name "Check in <title>" / "Undo <title>". "Not today" mini rows get a small "Check in" button (aria-label "Check in <title> anyway"). Tip copy updated.
- **Files:** src/components/habits/HabitRow.jsx, src/components/habits/habits.css, src/pages/Habits.jsx, tests/smoke/flows/f06-habits.mjs, docs/phase-one/briefs/habits.md.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** CSS and JSX only, uses color-mix. No data change. Labels unchanged (ring hidden from assistive tech, button named).

### 2026-12-10 · UI-6 · One themed scrollbar, journey strip fades/arrows
- **What:** one thin, rounded, themed scrollbar for the whole app (`--scrollbar-thumb`, `--scrollbar-thumb-hover` in index.css; accent on hover/drag). Cause of the plain white bar: Chromium 121+ ignores `::-webkit-scrollbar` on any element that sets `scrollbar-width`/`scrollbar-color`; those overrides are removed (goals, momentum, notes toolbar, tasks). Goal journey strip: edge fades and round arrow buttons only on the sides that can scroll, centres "You are here" on load, centres the selected milestone without scrolling the page vertically.
- **Files:** src/index.css, src/components/goals/JourneyPath.jsx, src/components/goals/goals.css, src/components/momentum/momentum.css, src/components/notes/notes.css, src/components/tasks/tasks.css.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** `@supports not selector(::-webkit-scrollbar)` fallback sets `scrollbar-width: thin` + `scrollbar-color` for Firefox. Uses color-mix. Never set scrollbar-width/scrollbar-color on single elements (except `none`).

### 2026-12-10 · NOTE-14 · Notes list polish
- **What:** the Notes list no longer scrolls sideways. Cause: a `<button>` row (display:flex, column) let its `.nt-row-top` child size to its max-content, so a long unbreakable title made the row wider than the list (and the list scrolled). Fix: row and children `min-width:0; max-width:100%`, `.nt-list`/`.nt-list-body` `min-width:0` and `overflow-x:hidden`, long links in previews wrap (`.nt-url`). Row layout: title first (ellipsis, full title as tooltip), then sketch icon, pin, date; snippet 2 lines; labels in one clipped line. The colour bar is one `::before` on rows and board cards. Search and quick capture share one quiet field style (no dashed border); placeholder "Quick capture to Inbox", an Enter hint appears while typing. Resurface card and banners: min-width 0, title ellipsis, 2-line snippet.
- **Files:** src/pages/Notes.jsx (NoteRow, capture field), src/components/notes/notes.css, tests/smoke/flows/f08-notes.mjs.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** CSS only plus small JSX. Uses color-mix and scrollbar-gutter. No data change.

### 2026-12-10 · HABIT-8 · Calmer habit check-in
- **What:** the Today habit row has one primary action: a 48 px check ring (tap = the tiny version) whose outer arc is habit strength, in the habit colour at reduced chroma. Done: the disc fills and the check draws itself (320 ms), faint tint, and the line becomes "+1 vote · someone who <identity>". Did more: a small up dot on the ring and a quiet "Did more" chip (click again = back to a normal check-in). Missed yesterday: dashed ring and a muted line (no amber). Rest day: moon in the ring plus badge. Line 2 wraps ("Tiny: ... · After I <cue>"). Streak is a muted flame, weekly habits show week dots. "Not today" rows show "Next: Thu". The two big pills, the amber nag and the solid colours are gone.
- **Files:** src/components/habits/HabitRow.jsx (new StrengthRing; StrengthMeter export kept), src/components/habits/habits.css (row, ring, chip, responsive, reduced motion), src/pages/Habits.jsx (tip copy, nextDueLabel).
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** no data-model change. Aria labels (Check in / Undo <title>, aria-pressed) unchanged; the done row keeps the cue sentence in a visually hidden span. Sound unchanged (habitCheck in Habits.jsx; undo is silent). Uses CSS color-mix.

### 2026-12-10 · MOM-9 · Tighter Momentum top cards
- **What:** the three top cards (Level, Coins, Show-up streak) are one flat three-column grid, so none sets the height for another and there is no dead space. Level card: smaller emblem (104 px) and a footer with two chips ("Today +N XP", "Next badge: <name> n/m"). Coins card: footer chip "Saving for: <item> · ~N days"; the daily-limit text is short, the full sentence is in its title. Streak card: the long explainer moved into a tooltip on "Streak freezes"; only the "You missed yesterday" line shows inline. At 1180 px or less the Level card spans the row and the other two sit side by side; at 700 px or less one column; the Level card stays a row until 520 px. `.mo-page` gets `width: 100%` so the page shrinks in small windows.
- **Files:** src/components/momentum/MomentumParts.jsx (LevelCard, CoinsCard, StreakCard), src/components/momentum/momentum.css, src/pages/Momentum.jsx.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** "Today +N XP" is the sum of today's ledger `xp` for display only; it never writes a reward (rule 5). Nothing changed in the reward engine. `.mo-hero-side` is gone.

### 2026-12-10 · GAME-6 follow-up · Game side-panel tabs fit the panel
- **What:** the Seeds | Shop | Almanac | Basket bar (and the Cozy Room's two tabs) no longer overflow: equal-width segments that shrink, labels ellipsize, the icon hides when the panel is narrower than 300 px (container query), the count badge stays. No horizontal scroll.
- **Files:** src/components/game/GameShell.jsx (label in a span, title tooltip), src/components/game/game.css.
- **Portable:** all of it. **Desktop-only:** none.

### 2026-12-10 · GAME-6 · Pick a flower into a basket, vase in the Cozy room (replaces the GAME-5 album)
- **What:** the album is gone. A bloom is picked (toolbar tool "Pick", key 4, or Basket tab > "Ready to pick" > Pick): the plant steps back to Leafy (35% of its grow time banked) and blooms again later; the picked flower goes into the Basket tab as a vase. "Put in a vase in your room" opens `/momentum/room?place=<rowId>` and starts placing it; vases live under "From your garden" in the room's Your things tab and can be put away, floor placement only, no basket cap. Rare colour is about 1 in 10 (hash of plant id + pick number). Pressed flowers from the old album migrate into the basket (ids `press:<plantId>`, idempotent). No coins, no seeds.
- **Files:** src/utils/gardenPick.js (new; replaces gardenAlbum.js), src/utils/gardenGrowth.js (header), src/services/gardenService.js (`pick`, `basket`, `migrateAlbum`), src/data/roomItems.js (`roomItem()` incl. synthetic vase items), src/utils/roomGrid.js, src/pages/CozyRoom.jsx (`?place=`, From your garden), src/components/room/RoomScene.jsx + Furniture.jsx (Vase model), src/components/garden/Plants.jsx (exports Flower, Cyl), src/pages/CozyGarden.jsx, src/components/garden/garden.css, src/components/game/game.css (`gm-section`), tests/smoke/flows/f11-momentum.mjs. Deleted: Album.jsx, PressedFlower.jsx, gardenAlbum.js.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** a vase is a `room_items` row with `item_id` `vase:<species>` or `vase:<species>:rare` (id `pick:<plantId>:<n>`), so it syncs with the room. `garden_plants.gathered` now counts picks. `syncedStore` keeps `garden_album` (and its merger) as a legacy read-only key so both PCs migrate; do not remove it. The vase model uses three's `LatheGeometry`; `Flower` is shared with the garden plants.


<!-- New entries go here, newest first. Template:

### YYYY-MM-DD · ID · short title
- **What:** one or two lines on the user-visible change.
- **Files:** path, path, ...
- **Portable:** the parts that copy straight over (React, CSS, pure utils, data).
- **Desktop-only:** the parts behind Electron, with what to do on the web.
- **Web notes:** anything else the porting session must know (schema change, new setting key, migration).
-->

### 2026-12-10 · DIARY-9 · Diary PIN offers between PCs
- **What:** a PC that cannot upload its diary PIN (the cloud holds another PC's vault) now publishes it as a sealed "offer"; the other PC shows "Your other PC uses a different diary PIN" with a PIN box (banner and Can't-open panel), re-locks its entries with that PIN, and its vault replaces the older cloud one. The Can't-open panel also says to open Shuuchuu once on the PC where the entry was written.
- **Files:** sync/diary.cjs, sync/index.cjs, preload.js, src/platform/index.js, src/pages/Diary.jsx, src/components/diary/VaultModal.jsx (SyncedPinForm hint), src/components/diary/diary.css (.dy-hint), scripts/check-sync-engine.mjs (section 5c).
- **Portable:** Diary.jsx, VaultModal.jsx, diary.css (syncedVault = status.vaultConflict || status.vaultOffer; live via onSyncStatus; adoptSynced passes { adopted: rec.source } to resolveVaultConflict and then sync.now()).
- **Desktop-only:** sync/diary.cjs (offer = app_meta row `diary_vault_offer:<device_id>`, value sealed with the passphrase key; `vaultOffer()`, local-wins override `sync_state.vault_local_wins`, judgeVault result `mine`), sync/index.cjs (status.vaultOffer, getVaultConflict returns { ...vault, source }, resolveVaultConflict(opts)), preload.js. On the web keep the same rules in the browser engine.
- **Web notes:** no schema change and no cloud migration (the offer is an ordinary app_meta row; older builds keep it as sealed text). Rule 9: nothing but the envelope leaves the device.

### 2026-12-10 · GOAL-5 · Goal cover banners
- **What:** every goal has a cover that is the background of the goal header card on the detail page (soft theme-made scrim keeps icon, title, why and chips readable) and a slim crop at the top of each goal card. 12 built-in code-drawn landscapes (Mountain path, Sunrise, First sprout, River valley, Starry night, Paper leaves, Quiet dunes, Pine mist, Still lake, Terraces, Above the clouds, Open sea) that follow light/dark and the accent colour. A goal with no chosen cover gets one picked from its id. "Cover" button on the header opens a picker: presets, "Upload your own image" (resized to at most 1600x900 and compressed to WebP/JPEG of 200 KB or less in the renderer; non-images and anything still too big get a gentle toast), focal-point slider, "Remove cover".
- **Files:** database.cjs (**schema**), sync/coerce.cjs and sync/cloud.cjs (**sync**), docs/phase-one/migrations/2026-12-10_goal_covers.sql + SUPABASE_SETUP.md (cloud), src/data/goalCovers.js, src/utils/coverImage.js, src/components/goals/GoalCover.jsx, CoverPicker.jsx, GoalCard.jsx, goals.css (`gl-cover-art`, `gl-hero-scrim`, `gl-cp-`, `--cv-*` tokens), src/pages/GoalDetails.jsx, scripts/check-sync-engine.mjs, tests/smoke/flows/f05-goals.mjs
- **Portable:** all of the React, CSS and utils (no Electron calls; saved through the existing `goalService.updateGoal`).
- **Desktop-only (repeat in src/platform/web/):** `database.cjs` adds `goals.cover TEXT` and `goals.cover_pos INTEGER` to the goals migration list (backups use SELECT *, so they follow). `sync/coerce.cjs` adds `cover_pos` to the goals BIGINT list. `sync/cloud.cjs` push: if the cloud rejects a goals push naming `cover`/`cover_pos`, retry without those two columns and remember it until restart.
- **Web notes:** the cloud columns need the one-time SQL in `docs/phase-one/migrations/2026-12-10_goal_covers.sql` (not applied by the developer; the owner runs it in the Supabase SQL editor). Until it runs, covers stay on the device and nothing else is affected. Uploaded covers are data URLs (200 KB cap) inside the goals row.

### 2026-12-10 · WELL-6 · Natural read-aloud voice (Wellness articles)
- **What:** "Read aloud" now plays pre-rendered narration (Kokoro voice `af_heart`) for the 20 fixed articles, block by block with the same highlight. Any block without a clip, or with the system voice chosen, uses a tuned Windows voice: voices ranked (natural/neural, local, en-IN/US/GB first), read sentence by sentence, 250 ms paragraph pauses, rate x0.95. New setting Settings > Focus > "Read-aloud voice" (Natural | System). Resolves PLAN Q-5.
- **Files:** src/components/wellness/ArticleReader.jsx, src/services/narration.js (new), src/data/narration.js (generated manifest), public/narration/*.ogg (generated clips), scripts/render-narration.mjs (new, dev-only), src/context/SettingsContext.jsx, src/components/settings/settingsRows.jsx
- **Portable:** all of it (clips are static files, one `<audio>` element, no Electron).
- **Desktop-only:** none.
- **Web notes:** new setting `wellness.voice` ('natural' | 'system', default 'natural'; synced like the rest of `wellness`). Copy `public/narration/` and `src/data/narration.js` as is; the clip URL uses `import.meta.env.BASE_URL`. Re-run `node scripts/render-narration.mjs` (see its header) after editing an article; a clip whose text length no longer matches is ignored and the system voice reads that block.

### 2026-12-10 · GAME-5 · Pressed-flower album (Cozy garden) (replaced by GAME-6)
- **What:** a bloomed flower can be pressed into a keepsake album: toolbar tool "Press" (key 4, click a bloom) or the new Album tab ("Ready to press" list, "Press this flower"). The plant stays in the garden; pressing pays no coins and gives no seeds; one press per plant (`garden_plants.gathered`). Album pages are code-drawn pressed flowers per species (rare colour, about 1 in 10 by plant-id hash, gets a warm shift and sparkle). Soft `goalStep` sound.
- **Files:** src/utils/gardenAlbum.js (new), src/components/garden/Album.jsx + PressedFlower.jsx (new), src/components/garden/garden.css (`gd-album-`, `gd-pressed`), src/services/gardenService.js (`getAlbum`, `press`), src/services/syncedStore.js (`garden_album` key + union merger), src/pages/CozyGarden.jsx, tests/smoke/flows/f11-momentum.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** album lives in syncedStore key `garden_album` (`app_meta` row `state:garden_album`, union by page id on conflict, cap 300). Uses the existing `garden_plants.gathered` column, already synced (coerce.cjs); no schema change. Rare colour is not yet shown on the 3D plants, only in the album.

### 2026-12-10 · MOM-8 · "Since last time" reveal on Momentum
- **What:** opening Momentum can play a calm, skippable queue: the streak lights and counts up (first view of the day), the level ring fills with a "+N XP" chip (level-up holds a bell), and each new badge comes out of a code-drawn crate (lid lifts, glow, the card rises and flips by rarity; max 3 crates, then an "and N more" grid). Click, Esc, Enter or "Skip all" skips; reduced motion gets one static summary. Waits while Arrival, the Welcome/tour or the Session End card is open. Plays on the Momentum page only. Presentational: no coins.
- **Files:** src/components/momentum/Reveal.jsx (new), src/utils/revealRules.js (new), src/pages/Momentum.jsx (plans once on load; replaces the 2.5 s mark-seen when reveals are on), src/components/momentum/momentum.css (`mo-reveal-`, `mo-crate-`), src/data/soundKit.js (chestOpen, cardReveal, xpFill, levelUp, streakIgnite, all category wins), src/services/rewardService.js (`markBadgesSeen(ids?)`), src/context/SettingsContext.jsx (`momentum.reveals`, default true), src/components/settings/settingsRows.jsx (row "Reveal moments"), tests/smoke/lib.mjs + flows/f11-momentum.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** device-only "seen" markers in localStorage `momentum_streak_seen_day` and `momentum_xp_seen` (first ever look sets the XP baseline silently). Badge seen flag still lives in `reward_badges.seen`. Sounds only through services/sound.js. No schema change.

### 2026-12-10 · MOM-8 · The streak card comes alive
- **What:** on Momentum the streak card has a slow flame flicker and a soft amber glow that grows with the streak length, plus a 7-day ember row (shown-up days warm dots, frozen days ice, today ringed and breathing until you show up). A one-time 600 ms ignite plays when today flips to shown up, or when the `ignite` prop goes true (for the later "since last time" reveal). Static under reduced motion, paused while the tab is hidden.
- **Files:** src/components/momentum/MomentumParts.jsx (`StreakCard`: new props `activeDays`, `frozenDays`, `ignite`, `displayStreak`), src/components/momentum/momentum.css, src/pages/Momentum.jsx
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** CSS animation only; uses `useTabVisible` from components/game/GameShell. No schema or setting change.

### 2026-12-10 · GAME-4 · The garden and room remember the camera
- **What:** in the Cozy garden and Cozy room the zoom and camera position are saved, so returning to the page (or restarting the app) shows the same view. Reset view goes home and saves home. A bad or out-of-range save is clamped to the current limits and bounds, or ignored, so it can never hide the scene.
- **Files:** src/components/game/scene/CameraRig.jsx (`persistKey` prop, `fitSavedView`), src/components/garden/GardenScene.jsx, src/components/room/RoomScene.jsx, tests/smoke/flows/f11-momentum.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** stored in localStorage `game_camera_garden` / `game_camera_room` ({v:1,pos,target}), device-only on purpose (the right zoom depends on the screen, so not syncedStore). No schema or setting change.

### 2026-12-10 · NOTE-13 · Spellcheck setting (off by default)
- **What:** red spelling underlines in Notes and Diary are now off by default. One switch, Settings > General > "Underline spelling mistakes" (`writing.spellcheck`), turns them on, and it changes live with no reload. It covers the note and diary editor bodies, note and entry titles, the check-in box, label and task inputs in Notes, and the quick-capture window. No right-click suggestions.
- **Files:** src/utils/spellcheck.js (new: `readSpellcheck`, `useSpellcheck`), src/context/SettingsContext.jsx (default, merge, `shuuchuu:settings` event after each save), src/components/settings/settingsRows.jsx, src/components/notes/NoteEditor.jsx, src/components/notes/CaptureBox.jsx, src/components/notes/SortInbox.jsx, src/pages/Notes.jsx, src/pages/Diary.jsx
- **Portable:** all of it.
- **Desktop-only:** the capture window has no providers, so it reads `app-settings` from localStorage; leave it out on the web.
- **Web notes:** new setting key `writing.spellcheck` (synced with the other settings, not device-only). Browsers draw their own squiggles; the `spellcheck` attribute is what turns them off.

### 2026-12-10 · GOAL-4 · Goals use the app's date and estimate controls
- **What:** Goals no longer use plain browser controls. The goal target date, milestone start and due dates, and a step's due date use the shared date picker (month grid, shortcuts). A step's estimate is a chip that opens the shared "..." menu (15m to 1 day, Custom..., Not sure). Dates are still saved as the same calendar day (goal 12:00, milestone 12:00, step 17:00 local), so existing data reads back unchanged.
- **Files:** src/components/goals/EstimateChip.jsx (new), GoalWizard.jsx, MilestoneModal.jsx, MilestonePanel.jsx, goals.css, src/components/tasks/EstimatePicker.jsx (exports `ESTIMATE_PRESETS`, `formatEstimate`)
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none; no schema or setting change.

### 2026-12-10 · TASK-11 · Category chooser (no sideways scroll)
- **What:** picking a category in New task (and in "Create a task from this note") no longer scrolls sideways. Categories sit in a wrapping grid capped at about three rows with vertical scroll, a "Find a category" filter appears above 8 categories, arrow keys move the choice (radiogroup), "New" is the last cell, and the selected chip is kept in view.
- **Files:** src/components/tasks/CategoryChooser.jsx (new), src/components/tasks/tasks.css (`tk-cat-*`; `.tk-chips-scroll` removed), src/components/tasks/NewTaskModal.jsx, src/components/notes/NoteTasksPanel.jsx
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** one extra 480px rule narrows the grid cells for phones.

### 2026-12-10 · WELL-5 · Evening routine remembers its progress
- **What:** the Wellness evening routine no longer restarts. Progress is kept per day (`evening_routine` via syncedStore): tomorrow's top 3 show as a saved list with Edit (renames the same tasks, no duplicates; removed lines go back to the list), the review and breathing steps tick when done (review is read from today's evening diary entry, breathing from today's 4-7-8 log), and "Finish for tonight" shows a "Day closed. Tomorrow: ..." summary and calls `dayRitual.markDayClosed` (XP and badges only, no coins). Tasks keep the 'Inbox' category. Breathing returns to the routine. The Diary shows "Back to evening routine" when opened from it, and `/diary?new=evening` opens today's existing evening entry instead of creating another. The next morning's Arrival (begin mode) says "You picked these last night".
- **Files:** src/utils/eveningRoutine.js (new), src/services/eveningRoutine.js (new), src/services/syncedStore.js (`evening_routine` added to SYNCED_KEYS), src/components/wellness/EveningRoutine.jsx, src/components/wellness/wellness.css, src/pages/Wellness.jsx, src/pages/Diary.jsx, src/components/diary/diary.css, src/components/arrival/Arrival.jsx, src/components/arrival/ArrivalBeats.jsx, tests/smoke/flows/f10-wellness.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** no schema change. New synced key `evening_routine` (app_meta row `state:evening_routine`); add it to the web SYNCED_KEYS too. Builds on the DIARY-8 changes to Diary.jsx.

### 2026-12-10 · FOCUS-8 · Session-end card shows on every page
- **What:** the session-end card is now portalled to `document.body` and sits above every modal, task window and sheet (z-index 4600), so it is no longer hidden behind them or by the wind-down filter. Esc and Tab go to the card, not an underlying modal. The 10-minute auto-fold only counts while the window is visible and focused. Ending a session on /focus and then leaving the page folds the card to the header chip instead of losing it.
- **Files:** src/components/focus/SessionEnd.jsx, src/components/focus/focus.css, src/components/Modal.jsx (new `pushLayer`/`popLayer` exports), src/layouts/Layout.jsx, tests/smoke/flows/f04-focus.mjs
- **Portable:** all of it.
- **Desktop-only:** none (the focus check uses `document.hasFocus()`, which also works in a browser).
- **Web notes:** no schema or setting change.

### 2026-12-08 · MOM-7 · 55 achievement cards with code-drawn emblems
- **What:** badges grew from 23 to 55 in 9 groups (Focus, Tasks, Habits, Goals, Notes and Diary, Wellness, Consistency, Explorer, Seasonal). Each card has a code-drawn monoline SVG emblem (no emoji), a one-line "how", and a progress bar with "x of y" while locked. Collection view: status tabs, group chips, sort (Nearly done, Rarity) and a "Next up" row of the 3 closest badges. The Profile shelf shows emblems too. XP only. Stats are computed in one pass (`computeAll`, about 130 ms for a very heavy history).
- **Files:** src/utils/rewardRules.js, src/utils/rewardStats.js (new), src/services/rewardService.js, src/components/momentum/BadgeEmblem.jsx, badgeArtA/B/C.js, badgeArtKit.js (new), MomentumParts.jsx, momentum.css, src/components/profile/ProfileParts.jsx, profile.css, scripts/check-reward-rules.mjs, docs/phase-one/ECONOMY.md
- **Portable:** all of it.
- **Desktop-only:** none (the new queries run through `dbQuery`: `habits`, `notes` (created_at, has sketch), `events` (created_at), `wellness_log`, `goal_steps.done_at`, `garden_plants` and `room_items` counts, `diary_entries.entry_date` only).
- **Web notes:** no schema change. Old badge ids and stats are unchanged, so existing unlocked rows stay valid.

### 2026-12-08 · MOM-6 · 20 daily quests and 9 weekly missions
- **What:** the daily pool grew from 8 to 20 quests (3 shown a day, one per theme, picked by the date, yesterday's three left out, never the same set two days running). 1 or 2 weekly missions per week from a pool of 9. Quest cards have an icon, a progress bar, and a soft accent glow when claimable. Rewards unchanged (6 coins and 20 XP daily, 20 and 80 weekly) and every coin still passes the 60 a day cap. `claimQuest` now re-reads the real activity and rejects a quest that is not today's or not met.
- **Files:** src/utils/rewardRules.js, src/utils/rewardStats.js, src/services/rewardService.js, src/pages/Momentum.jsx, src/layouts/useNavSignals.js, src/components/momentum/MomentumParts.jsx, momentum.css
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** `weeklyQuest` still exists (first mission) but callers should use `weeklyQuests`. Existing quest keys are unchanged.

### 2026-12-08 · GAME-3 · Garden and room camera you can move
- **What:** free 360 degree rotation (left-drag), pan (right-drag, Shift+drag, two fingers) clamped to the island or room, wheel and pinch zoom, a camera pill bottom right (turn 90 degrees left and right with a short eased tween, reset, zoom in and out; keys Q, E, R, plus and minus, ignored while typing; R stays "rotate item" in the room while placing). Drags over 4 px are camera moves, never tool clicks. The garden water tool no longer disables the camera, so watering is now a click on a plant (drag-to-water is gone; "Water everything" remains). Toolbar moved bottom left. First-time coach mark "Drag to turn, right-drag to move" after each game's own tour. Still renders on demand (invalidate only on change and during a tween).
- **Files:** src/components/game/scene/CameraRig.jsx, CameraPill.jsx (new), GameCanvas.jsx, src/components/game/GameShell.jsx, game.css, src/components/garden/GardenScene.jsx, src/components/room/RoomScene.jsx, src/pages/CozyGarden.jsx, tests/smoke/flows/f11-momentum.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** on touch, one finger rotates and two fingers pan and pinch. The browser context menu is suppressed on the canvas (right-drag pans).

### 2026-12-08 · PROF-1 · 12 animated mascot avatars
- **What:** 12 original code-drawn SVG mascots (cat, sprout, moon, coffee, blob, fox, owl, whale, candle, hourglass, cloud, bunny) with 2 to 4 s CSS loops (transform and opacity only, static under reduced motion, paused while the window is hidden). Main colour follows the accent. The avatar is stored as `mascot:<id>` in the profile photo field (syncs with the profile); old GIF ids and image URLs still work. One `Avatar` component renders every avatar (header, sidebar, profile, Settings, goal people).
- **Files:** src/components/Avatar.jsx, src/components/profile/mascots/ (12 components, index.js, mascots.css), src/components/profile/ProfileSheet.jsx, ProfileParts.jsx, profile.css, src/layouts/HeaderMenus.jsx, Sidebar.jsx, src/pages/Settings.jsx, src/components/goals/people.jsx
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** no new setting key; the value rides on the existing profile.

### 2026-12-08 · FOCUS-6 · Focus line card under the dial
- **What:** the companion line moved from the page header to a soft glass card (hairline border, radius 14, a lucide icon per moment: Sunrise setup, Sprout start, Waves middle, Mountain deep, Flag end, ParkingCircle parked, Pause, Coffee break) centred under the hourglass. Same rules (5 minutes, hold on hover, 200 ms crossfade, reduced motion, setting toggle). `data/focusLines.js` rewritten: 11 to 14 warmer lines per moment (under 70 characters, no exclamation marks) and a refreshed mini-timer set.
- **Files:** src/components/focus/FocusLine.jsx, focus.css, src/pages/Timer.jsx, src/data/focusLines.js
- **Portable:** all of it.
- **Desktop-only:** the mini timer window (plain line variant).
- **Web notes:** none.

### 2026-12-08 · UI-5 + FOCUS-7 · App sounds and the new timer-end sound
- **What:** one sound kit made with WebAudio (soft kalimba, marimba and bell plucks, a code-made reverb, compressor and master gain; no audio files). Events: timer start, pause, resume, timer end (do-mi-sol then a bell chord and sparkle, about 1.8 s), break end, habit check-in, all habits done, task done, all of today's focus done, goal step, goal achieved and habit milestone, coins, notifications, error thud, Undo, switch click, breathing tones. Settings gets a Sound group: master switch, volume, and per-category switches (Focus and calm, Wins, Notifications, Interface clicks, off by default) with "Play a sample". Silent in quiet hours; during a focus session only Focus sounds play; one sound per 150 ms; no stacking; nothing talks over a timer end. Old `utils/chime.js` and the ad-hoc beeps are gone.
- **Files:** src/services/sound.js, src/data/soundKit.js, src/context/SettingsContext.jsx (`soundCategories`), src/components/settings/settingsRows.jsx, controls.jsx, src/layouts/Layout.jsx, src/context/TimerContext.jsx, TasksContext.jsx, CelebrationContext.jsx, RewardsContext.jsx, ToastContext.jsx, src/pages/Habits.jsx, GoalDetails.jsx, Momentum.jsx, src/services/NotificationService.js, src/utils/undo.js, src/components/wellness/PracticePlayer.jsx, tests/smoke/flows/f13-settings.mjs
- **Portable:** all of it (WebAudio works in browsers; start the context after the first click).
- **Desktop-only:** only the main window plays sounds; the mini timer window only sends commands, so the timer-end sound plays once. The web has no second window.
- **Web notes:** new setting `soundCategories: { focus, wins, notifications, ui }` (syncs). Browsers need a user gesture before audio starts; `play()` already calls `resume()`.

### 2026-12-08 · TASK-10 follow-up · DateTimePicker placement and Calendar form
- **What:** the picker opens below, else above, else right, else left of its trigger (first that fits, never covering the trigger); if none fits it centres over the dialog on a light backdrop. It also has `mode="date"` (stored `yyyy-MM-dd`) and `mode="time"` (stored `HH:mm`), now used for every date and time field in the Calendar item form (event, task block, rest; the All day checkbox stays). Changing the start past the end, or picking an end before the start, moves the end forward by the same length.
- **Files:** src/components/DateTimePicker.jsx, src/components/dateTimePicker.css, src/components/calendar/ItemModal.jsx, tests/smoke/flows/f07-calendar.mjs
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** stored formats are unchanged. Under 640 px it is still a bottom sheet.

### 2026-12-10 · DIARY-8 · Diary blank entries: data-loss guard and sync recovery
- **What:** An entry this PC cannot open (locked with another PIN, or its key has not arrived) now opens a read-only "Can't open this entry on this PC" panel instead of a blank editor, shows a lock and "Locked with another PIN" in the timeline, and is never saved over or deleted by clicking away (it used to look empty and get erased, and the delete synced everywhere). If sync replaces the diary vault while the diary is unlocked, the diary locks and asks for the new PIN ("Your diary PIN changed on another device"). Encrypted entries with no vault yet show a banner with Sync now (and hide Protect). The "Enter the PIN from your other device" form is now in a top banner and on the panel, not only behind the gear. Release note: entries that were edited while they showed blank (before this fix) cannot be recovered without a backup.
- **Files:** src/services/diaryService.js (`assertOpenable`, guarded `save`/`delete`, error code `DIARY_LOCKED_ENTRY`), src/services/diaryVault.js (`vaultPrint`, `unlockedFor`, `useKey(key, record)`), src/pages/Diary.jsx, src/components/diary/LockScreen.jsx, VaultModal.jsx (`SyncedPinForm`), diary.css, **database.cjs** (SYNC_TABLES: `diary_vault` now listed before `diary_entries`), **sync/pull.cjs** (a vault delete is applied after the page's entries), scripts/check-sync-engine.mjs, tests/smoke/flows/f09-diary.mjs
- **Portable:** all of the renderer files above.
- **Desktop-only:** none.
- **Web notes:** **sync/database change, repeat it by hand in `src/platform/web/`:** (1) in the web `database.js` SYNC_TABLES put `diary_vault` before `diary_entries`; (2) in the web `sync/pull.js` apply live `diary_vault` rows first, then the other tables, and apply `diary_vault` rows with `deleted_at` only after the entries of the same page (otherwise a vault delete is skipped while entries are still encrypted). No schema change.

### 2026-12-08 · DIARY-7 · Diary as a real journal (PDF)
- **What:** Diary "Export" gains a Journal (.pdf) format (now the default) with scopes This entry, This month, This year, Everything and a Date range, plus a "Print-friendly" toggle (white paper, no ruled lines). Cover (title, name, date range, drawn illustration), then one entry per page on cream ruled paper with a red margin line, a handwritten date (Caveat), the drawn mood face, title, feelings and tags, the text on the lines, stickers where they sit (rotated, white die-cut edge), page numbers; long entries flow on. Only while unlocked; locked entries are never exported; text goes to the hidden PDF window over IPC and only the saved file is written (no temp file, no network).
- **Files:** src/utils/diaryPdf.js, src/utils/pdfDoc.js, src/utils/pdfPaginate.js, src/utils/pdfFonts.js, src/components/diary/DiaryPanels.jsx, src/pages/Diary.jsx, public/fonts/Caveat-OFL.txt, vite.config.mjs (`?b64` loader), package.json (devDependency `@fontsource-variable/caveat`)
- **Portable:** all builders (they only make an HTML string), the export modal and the Vite `?b64` plugin.
- **Desktop-only:** printing goes through `platform.exportPdf` (see NOTE-12).
- **Web notes:** font licence: Caveat is SIL OFL 1.1 (licence in public/fonts/Caveat-OFL.txt); the font is inlined as a data URL inside a lazy chunk, no separate file is served. On the web `exportPdf` opens `window.print()` on an iframe; the pages are fixed-size A4 `div`s with `break-after: page`, so the same HTML prints as is (page numbers are real text). Locked-diary rule applies on the web too.

### 2026-12-08 · DIARY-6 · More stickers
- **What:** 48 drawn stickers in 6 groups (Moods, Weather, Food, Activities, Nature, Doodles) as inline SVG, original art, no emoji. The tray has a search box and group tabs; the old emoji pack is the "Emoji" tab and photo stickers are "Photos". New placement kind `art` (value = sticker id) beside `emoji` and `photo`; old entries are unchanged.
- **Files:** src/data/stickerArt.js, src/data/stickerArtA.js, src/data/stickerArtB.js, src/data/stickerArtC.js, src/components/diary/Stickers.jsx, src/components/diary/diary.css
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** stickers sync as part of the entry's encrypted `stickers` JSON, no schema change.

### 2026-12-08 · NOTE-12 · Export a note to PDF
- **What:** "Export as PDF" button in the note toolbar. Title, dates, labels, the body (headings, lists, checklists as boxes, code, quotes, links with their URL shown, images and sketches) on A4 with a 20 mm margin and "n / N" page numbers, Plus Jakarta Sans. Shared PDF engine: `platform.exportPdf({ html, suggestedName })` resolves `{ ok, path }` or `{ ok:false, cancelled | error }`.
- **Files:** pdf.cjs, main.js (IPC `export-pdf`), preload.js, package.json (`pdf.cjs` in build.files), src/platform/index.js, src/utils/notePdf.js, src/utils/pdfDoc.js, src/utils/pdfPaginate.js, src/utils/pdfFonts.js, src/pages/Notes.jsx, tests/smoke/lib.mjs (`waitForPdf`), flows f08 and f09
- **Portable:** the HTML builders and the paginator (it runs inside the print document).
- **Desktop-only:** `pdf.cjs`: hidden sandboxed BrowserWindow, all requests except data/file/blob cancelled, HTML written into it over IPC (not a URL, not a file), fonts inlined as data URLs, `printToPDF` (A4, backgrounds), then a save dialog. With `SHUUCHUU_TEST=1` it skips the dialog and writes to `<userData>/pdf-exports/`. Web: `platform.exportPdf` already falls back to `window.print()` on a hidden iframe plus the same print CSS (`@page { size: A4; margin: 0 }`).
- **Web notes:** no "..." menu exists on a note, so the toolbar button is the only entry point. Chromium 122 (Electron 29) has no `@page` margin boxes, which is why pages are laid out by a script instead of CSS page counters.

### 2026-12-08 · NOTE-11 · Notes and tasks, linked
- **What:** a "Tasks" button in the note toolbar opens a panel: linked tasks with done state and an unlink x, "Link a task" (search open tasks), and "Create a task from this note" (title from the selection or note title, category with inline create, due date via the new picker, estimate). A task with linked notes shows a small note icon with a count (board card, card, list row, Today's focus row); one note opens it, several open a short list. Deleting a task removes its links (Undo restores them); deleting a note already did.
- **Files:** src/components/notes/NoteTasksPanel.jsx, src/pages/Notes.jsx, src/components/notes/notes.css, src/components/tasks/TaskNoteBadge.jsx, src/hooks/useTaskNotes.js, src/services/noteService.js (`taskLinks`), src/services/taskService.js (delete and capture also cover note_links), src/components/TaskWindow.jsx, src/components/tasks/TodayFocusPanel.jsx, src/components/tasks/tasks.css
- **Portable:** all of it.
- **Desktop-only:** `useTaskNotes` refreshes on `onNotesChanged` (platform); on the web use the same platform stub.
- **Web notes:** no schema or cloud change. It reuses the existing synced `note_links` table (`target_type = 'task'`), so no Supabase migration is needed.

### 2026-12-08 · NOTE-10 · Note colour picker fix
- **What:** the colour popover showed an empty box with one ring. Cause: `.nt-pop > button` (specificity 0,1,1) beat `.nt-swatch` (0,1,0) and set `background: transparent` plus padding on every swatch. Now nine round swatches in one row (none, amber, coral, rose, violet, blue, teal, green, slate) with name tooltips, an accent ring on the chosen one, arrow-key navigation, and it closes on pick, Esc or a click outside (not on mouse leave). A coloured note card has a soft tint and a coloured left edge in both themes.
- **Files:** src/components/notes/NoteColorPicker.jsx, src/pages/Notes.jsx, src/components/notes/notes.css
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none. Selectors are `.nt-pop > .nt-swatch` on purpose.

### 2026-12-08 · NOTE-9 · Long links inside note cards
- **What:** previews show a URL as its domain plus an ellipsis (full address in the tooltip); preview text, card title and the editor wrap long words (`overflow-wrap: anywhere`); grid cards no longer widen their column.
- **Files:** src/pages/Notes.jsx (`Preview`, `shortUrl`), src/components/notes/notes.css
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-08 · TASK-10 · Date-and-time picker
- **What:** one shared picker replaces the native datetime-local input in the new-task form and Reschedule (and the note Tasks panel): shortcuts (Today, Tomorrow, This weekend, Next week, No date), a month grid (week start and 12/24 h from Settings, today ringed, past days muted, arrows and PageUp/PageDown), "No time" plus half-hour chips, a typed time ("9", "930", "9:30 pm", "21:30"), a summary line with Clear and Done. Popover, bottom sheet under 640 px, Esc closes only the picker.
- **Files:** src/components/DateTimePicker.jsx, src/components/dateTimePicker.css, src/components/tasks/NewTaskModal.jsx, src/components/tasks/RescheduleModal.jsx, src/pages/Tasks.jsx (removed the datetime-local colour-scheme CSS)
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** value and onChange keep the old local string "yyyy-MM-ddTHH:mm" (empty = no date), so `due_at` is stored exactly as before. "No time" is stored as 23:59 (end of that day). Calendar ItemModal, goal steps, habits and settings still use native date/time inputs (not task due dates).

### 2026-12-08 · TASK-9 · Quick capture on Tasks
- **What:** a one-line capture field above Today's focus (dashed, inbox icon, like Notes). Enter adds a task, Shift+Enter adds it to Today's focus. The Calendar quick-add parser reads "tomorrow 10am", "fri", "for 1h" (a day with no time becomes 5 pm; "for 1h" sets the estimate, otherwise "Not sure"). A category chip at the right (last used, kept on this device); with no category the first Enter opens New category and the text stays. Undo toast, the field stays focused.
- **Files:** src/components/tasks/QuickCapture.jsx, src/pages/Tasks.jsx, src/components/tasks/tasks.css
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** last-used category is plain localStorage (`tasks_capture_category`), device-only on purpose.

### 2026-12-05 · DASH-1 follow-up · Today page spacing scale
- **What:** one spacing rhythm on Today:
  - Gap between sections and cards: `--db-gap`, 20 to 28 px.
  - Padding inside a card: `--db-pad` 22 to 30 px top and bottom, `--db-pad-x` 30 to 44 px left and right.
  - Padding inside the Now card: `--db-pad-hero` 26 to 40 px on top, `--db-pad-hero-x` 36 to 56 px left and right.
  - Page side padding: 24 to 80 px (5vw), on top of the shell's 20 px.
  - The "Pick up to 3" box gets 16 px padding.
- **Files:** `src/components/dashboard/dashboard.css`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · UI-4 follow-ups · priority chip drag, dock icons
- **What:** In a kanban card, pressing the priority chip and moving 4 px now drags the card (a plain click still cycles the priority). Dock chips use `CategoryIcon`.
- **Files:** `src/components/TaskWindow.jsx` (`PriorityChip`), `src/components/tasks/TaskDock.jsx`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · DASH-1 · Today: same frame at every hour
- **What:** The Today page has fluid side gutters and a Now card whose height never changes (416 px at 1280 and 1920 wide, for every moment and the longest title and "why" line). Title and "why" are one line with a tooltip, detail is 2 lines. The grid below is 1:1 with a fluid gap. `.db-page` is now `width: 100%` (it used to shrink to its content).
- **Files:** `src/components/dashboard/dashboard.css`, `src/components/dashboard/DashboardParts.jsx` (title attributes only).
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** none.

### 2026-12-05 · UI-4 · Icons and calendar polish
- **What:** Category icons are calm lucide line icons in a tinted tile (`CategoryIcon`), chosen from a 40-icon grid with search plus a colour row in the new category dialog. A category can now carry an optional `hue` next to `icon`. Habits show a code-drawn `SproutIcon` (fills with progress) unless the person picked their own emoji. Calendar: one 32 px toolbar with quick add, accent now line and scroll to an hour before now, overlap-safe event layout (true side-by-side columns with a 44 px minimum card width; when a cluster needs more, the last slot is a "+N" card whose click lists them; cards under 72 px show the title only; now line drawn behind cards), 22 px minimum event height, hover "+ 9:00" ghost, "+N more" popover, quiet due chips, month legend instead of the unexplained dots, "1 habit" grammar, collapsible side panel groups with counts, weekend and today tints.
- **Files:** `src/components/CategoryIcon.jsx`, `categoryIcon.css`, `CategoryIconPicker.jsx`, `SproutIcon.jsx`, `src/data/categoryIcons.js`, `src/pages/Tasks.jsx`, `src/components/tasks/*` (CategoryCard, NewTaskModal, FocusPicker, RescheduleModal, TodayFocusPanel, TaskDock, tasks.css), `src/components/TaskWindow.jsx`, `taskWindow.css`, `src/components/habits/HabitRow.jsx`, `src/components/goals/GoalSidePanel.jsx`, `src/pages/Habits.jsx`, `src/pages/HabitDetails.jsx`, `src/pages/Calendar.jsx`, `src/components/calendar/*` (TimeGrid, MonthGrid, AgendaList, SidePanel, ItemPopover, new ItemGlyph, MorePopover, calendar.css), `src/utils/calendarInsights.js` (`plural`, `layoutDay(items, minMinutes)`).
- **Portable:** all of it (React, CSS, pure utils, data).
- **Desktop-only:** none.
- **Web notes:** the stored icon format is `"lucide:Name"`; old emoji values keep rendering (common defaults map to line icons). Optional `hue` on category objects in `task_categories_v2`. No schema change.

### 2026-12-05 · NAV-1 tweak · Ctrl+1..9 also works from text fields
- **What:** the sidebar jumps (Ctrl+1..9) no longer ignore keys while the cursor is in a text field (for example the Notes capture box). Ctrl+digit never types text.
- **Files:** `src/layouts/Sidebar.jsx`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** in a browser, Ctrl+digit switches browser tabs. On the web, call `preventDefault` (as here) or pick another modifier.

### 2026-12-05 · SYNC-2 · personal state follows the person
- **What:** profile (name, about, why, values, avatar), theme and accents, task categories (and hidden ones), focus daily goal, chosen focus length, focus history, parking lot, a few calendar/habit/wellness choices now sync through `app_meta` rows named `state:<key>`. Open screens update when another device's change arrives. Avatar over 300 KB becomes a 256 px JPEG.
- **Files:** `src/services/syncedStore.js` (new), `src/utils/avatar.js` (new), `src/context/{ProfileContext,ThemeContext,TimerContext,TasksContext}.jsx`, `src/pages/{Tasks,Calendar,Habits,Wellness,Dashboard}.jsx`, `src/components/goals/useSendStepToTasks.js`, `src/components/settings/settingsRows.jsx`, `src/platform/index.js` (restore marks keys as edited now), `scripts/check-synced-store.mjs`.
- **Portable:** all of it. `syncedStore.js` only needs `platform.dbQuery` and `platform.onSyncApplied` (`createSyncedStore({ storage, query, onApplied })` takes them as arguments, which is how the check runs it).
- **Desktop-only:** nothing new. `app_meta` already syncs per row in the main process (`state:*` is not device-only).
- **Web notes:** the localStorage -> app_meta migration is automatic on first start: a key with no change time (`syncedStore:at`) is uploaded as the oldest copy (`1970-01-01` updated_at), so a real edit or any cloud value beats it. A never-edited value loses to the cloud. `focus_history` merges per day (larger minutes). Writing a screen's start value is not an edit (`setRaw(key, raw, defaultRaw)`). Stays local: running timer keys, window/dock layout, task window prefs, per-day UI memory, view layouts, `shuuchuu_user` (stub user with a per-minute counter), shortcuts, music paths, aiEndpoint, sidebar.pinned (these last via `settingsSync.js`). Theme was not in `app-settings`; work hours and focus lengths are (`calendar.workStart/workEnd`, `timer.*`).

### 2026-12-05 · TASK-8 · task windows stay grabbable
- **What:** a category window can no longer be dragged under the app header; positions reset on each launch; an off-screen window is pulled back on mount and when the app window is resized.
- **Files:** `src/pages/Tasks.jsx` (`clampPosition`, positions in sessionStorage), `src/components/TaskWindow.jsx` (z-index 110 + n, above the header), `tests/smoke/flows/f03-tasks.mjs`.
- **Portable:** all of it.
- **Desktop-only:** none.
- **Web notes:** `desktop_window_positions` moved from localStorage to sessionStorage (the old key is removed on start). Layout stays local, never synced.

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
