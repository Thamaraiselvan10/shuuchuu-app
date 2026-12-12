# Shuuchuu Phase One Plan

**Working copy of:** `Shuuchuu Phase One Plan.pdf` (the original PDF is kept for reference only).
**Edit this file, not the PDF.**
**Status as of:** 2026-11-30
**Companion files:** [TODO.md](TODO.md) (build checklist), [../../CLAUDE.md](../../CLAUDE.md) (project guide for code work)

---

## 0. How to Read This Document

Items with `F-` IDs (`F-1` to `F-5`) are **engineering foundations** that support the plan. They are defined in [TODO.md](TODO.md), not here.

Every item has a **stable ID** (for example `TASK-2` or `MOM-1`). Use the IDs in commits, PR titles, code comments and [TODO.md](TODO.md), so each piece of work can be traced back to this plan.

**Status legend**

| Status | Meaning |
|---|---|
| `Done` | Shipped in phase zero and working. |
| `Partial` | Some code exists and should be extended or redesigned, not rewritten from scratch. |
| `Not started` | No code found in the repo yet. |
| `Deferred` | Waits on a question parked in Section 10. Do not decide it yet. |
| `Designed` | A written design or contract exists (a brief), but no code yet. |

The "Starting point" notes come from a file-level check of the repo on 2026-11-30. They say which files exist, not whether the feature works. Confirm behavior when you start an item.

---

## 1. Product Vision

Shuuchuu is an all-in-one productivity app for everyone. The initial launch is a general toolkit with essential utilities and no persona-specific sections.

Later phases add an **extension system**. Users can install persona add-ons (for example a gym extension) that bring that group's tools into the existing app.

The full roadmap has **seven phases**.

- Phase zero, the minimal MVP, is **done**.
- This document prepares **phase one**.

---

## 2. Phase Zero: What Exists Today

Shuuchuu is a **Windows desktop app** built with **React and Electron**.

- Offline-first.
- No account needed.
- Free.

**Current sections:** tasks, focus time, goals, habits, calendar, notes, diary, wellness.

**Existing behavior from the plan:**
- Tasks: to-do list with a kanban card view.
- Dashboard: customizable widgets.
- Habit tracker: streaks.
- Focus mode: 25-minute floating timer.

**Current routes** (from `src/App.jsx`): `/` dashboard, `/tasks`, `/goals`, `/goals/:id`, `/calendar`, `/diary`, `/focus`, `/habits`, `/notes`, `/wellness`, `/settings`, `/profile`.

---

## 3. Platform Strategy

1. Build **desktop first**, then convert to mobile. Web is also supported.
2. **Android** will use **Capacitor**.
3. Electron-specific code (for example local file storage) **will not work on Android**.
4. **Keep that code in a separate layer now**, so the Android swap later is a small change.

> Current state: services call `window.electronAPI` directly (`taskService.js`, `goalService.js`, `habitService.js`, `noteService.js`). This layer does not exist yet. See `F-1` in [TODO.md](TODO.md).

---

## 4. Locked Decisions

These decisions come from the plan. Change one only by editing this table and noting the reason.

| # | Decision | Reason / source |
|---|---|---|
| D-1 | Desktop first, mobile later (Capacitor). | Section 3. |
| D-2 | Offline-first. An account is optional; it adds sync across devices and, if the person wants it, Grove (friends). **No other feature ever needs an account or the network.** | Phase zero; changed 2026-12-05 (`briefs/cloud-sync.md`); amended 2026-12-11 (`briefs/friends.md`). |
| D-3 | AI runs **locally on Ollama first**, with no online deployment yet. | Section 5, `AI-1`. |
| D-4 | AI must be able to **act** in the app through tool calls, not just chat. | `AI-2`. |
| D-5 | AI endpoint address is **configurable in settings** from the start. | `REL-3`. |
| D-6 | The **API key never lives in the desktop app**. All AI calls go through a small backend the team owns. | `REL-1`. |
| D-7 | **Goals plans, Tasks does.** Goals and Tasks stay separate. | Section 6, Goals. |
| D-8 | Today's Focus is picked by the user from a list, not auto-filled. | Section 6, Tasks. |
| D-9 | Intention setting in Focus Time is **skipped**. Selecting a task already shows its description beside the timer. | Section 6, Focus Time. |
| D-10 | Users can **never create or track a bad habit**. The AI guides them to a replacement good habit. | Section 6, Habits. |
| D-11 | Coins are **capped per day**. Game economy is balanced around that cap. | Section 7, Anti-Cheating. |
| D-12 | Google Calendar sync is **deferred** (OAuth setup and offline-first design). | Section 6, Calendar. |
| D-13 | First public release happens **after phase two**, not phase seven. | Section 11. |
| D-14 | Releasing without AI and calling it "coming soon" was **considered and rejected**. | Section 11. |
| D-15 | Keep the core app **free**. Charging for AI features, extra games and stickers is the leading idea. | Section 11, Market Reality. |
| D-16 | Today's Focus is **per day** (`tasks.focus_date`). Unfinished tasks are offered back through a carry-over prompt, never moved back automatically. | Tasks brief, 2026-11-30. |
| D-17 | Task completions are logged in **`task_completions`**, separate from tasks, so progress history survives auto-delete. Momentum and Weekly Recap reuse it. | Tasks brief, 2026-11-30. |
| D-18 | Every new task **asks for an estimated time** ("Not sure" is allowed). Nudges use it for time-budget and start-by advice. | Tasks brief, 2026-11-30. |
| D-19 | **No default task categories.** Users create their own, and a category is **optional** (changed 2026-12-12, TASK-12/13; before, a task needed one). Categories are small tags and filters, not cards. The Tasks page has three places: **Inbox** (add now, plan later: tasks with no day), **Today**, **Planned later** (tasks with a day ahead, grouped by day). | Tasks brief, 2026-11-30; changed 2026-12-12. |
| D-20 | **Focus Time redesigned** (replaces "the existing timer stays unchanged"): hourglass dial, 5 to 120 minutes, linked task beside the timer. Approved by the user. | Focus brief, 2026-11-30. |
| D-21 | Every focus session is **recorded** in `pomodoro_sessions` (finished or stopped early). Breaks are not recorded and no longer count as focus time. | Focus brief, 2026-11-30. |
| D-22 | The **Alarms section is removed** (page, `alarmService.cjs`, IPC, shortcut, AI tools). Existing databases keep their old `alarms` table untouched; new installs don't create it. | User decision, 2026-12-01. |
| D-23 | **Accent themes are original, mood-based palettes** (Neon Rain, Desert Spice, ...), never named after or built from an existing film, series or anime (trademark and copyright risk). Themes are data in `src/data/themes.js`, so future full theme packs (backgrounds, fonts, sounds) and user-made themes only add fields. | User plan, 2026-12-01. |
| D-24 | **Games are 3D low-poly with a fixed angled camera** (Three.js / React Three Fiber, bundled offline). Grid placement, light rotate and zoom, render only on change (idle = no GPU use), paused during focus. CC0 model packs (Kenney, Quaternius) or one consistent commissioned set. GAME-1 and GAME-2 share one engine. Resolves Q-3. | User decision, 2026-12-01. |
| D-25 | **Reward engine rules.** Every coin passes the daily cap (60). Badges and levels give XP only, never coins. Coins count from the day the engine started; badges count all history. Rewards are reconciled from real activity tables (idempotent ledger), never granted directly by UI code or the AI. Numbers live in `ECONOMY.md`. | Momentum brief, 2026-12-01. |
| D-26 | **Garden thirst and free seeds.** Plants look thirsty after 5 hours without water; growth runs only within 24 hours of the last watering; plants never die and never go back a stage. Free seeds come only from the starter pouch, a daily gift on show-up days, and sunshine (a growth boost, one drop per focus session of 10+ minutes, hold up to 6). No gathering from blooms, level-up or quest seeds. Sunshine and seeds never pay coins, so the daily cap is untouched. Land patches cost 150 / 250 / 400 / 600 / 850. | Garden brief Section 9, 2026-12-04. |
| D-27 | **All features are free in phase one**, including the AI features. The team carries the hosted AI costs. Resolves Q-4 and `REL-4`. D-15 (charging for AI, games and stickers) is parked: it is only revisited after phase one, if ever. | User decision, 2026-12-04. |
| D-28 | **Arrival shows at most once a day.** It replaces the three startup popups (Who am I, daily briefing, focus rules). It opens on the first time the window is actually shown on a new day (a background start at sign-in does not count), never during a focus session, quiet hours, or in the capture and mini-timer windows. Later opens that day get only a small "Welcome back" chip after 2+ hours away. | Arrival brief, 2026-12-04. |
| D-29 | **Logo is the name only, custom monoline lettering; the first h grows a leaf.** No separate symbol. The leaf takes the accent colour, the letters take the text colour. The app icon is that h on a blue tile. Do not redraw the letterforms; the approved paths are in `briefs/header-brand.md`. | 2026-12-04 |
| D-30 | **Grove is opt-in and private by default.** New followers need approval (`approve_followers = true`). People are found only by grove code, shared goals or habits, and your own grove lists: **no global search by name**. Nothing personal is shared unless the person shares that item. Diary, notes, tasks, calendar, wellness and coin balance are never shared. No leaderboards, no rankings, no friend streaks that can break. **No coins, XP or quests for social actions** (D-25, rule 5). | User decision, 2026-12-11 (`briefs/friends.md`). |
| D-31 | **Shared goals live in the shared cloud tables; shared habits are personal habits linked to a shared agreement.** A shared goal's rows (goal, milestones, steps, logbook) are marked `shared_id` locally and **never enter personal sync (SYNC-1)**. A habit buddy's habit stays a personal, synced habit; only check-in days (done, more, rest) are published. | 2026-12-11 (`briefs/friends.md`). |
| D-32 | **No shared task lists** (D-7). Shared work is a goal step assigned to you, sent to your own Tasks with "-> Tasks". | User decision, 2026-12-11 (`briefs/friends.md`). |
| D-33 | **Shuuchuu Ember is the default accent.** The Ember Forge colours (#E0572F / #F08A5D) are renamed "Shuuchuu Ember" (vibe: The warm, glowing signature), listed first and set as `DEFAULT_ACCENT`. The id stays `ember-forge` so saved choices keep working. Shuuchuu Blue stays as "The calm, focused original". Hard-coded blue accents in Button, Card, Input, notes capture, garden and Tasks now read `--primary-color` / `--primary-rgb`. App icon unchanged (still the h on a blue tile, D-29). | User decision, 2026-12-12; matches the marketing site. |

---

## 5. Phase One Goals

### AI-1: AI Integration (Local First)

**Goal:** Add an AI assistant using an open-source model. Run it locally first.

- Ollama is already installed with **Llama 3.2**.
- Consider switching to **Llama 3.1** for better tool calling. Test both.
- Later, the model moves to a server and is reached over an API.

**Status:** `Not started`. No Ollama or LLM code in `src/`, `main.js` or `preload.js`.

**Dependencies:** `F-1` (Electron layer), `F-2` (tool registry), `F-4` (configurable endpoint).

### AI-2: Tools for Every Section

The AI should be able to do **everything in the app by calling tools and acting**, not just chatting.

Tool groups to define: tasks, focus, goals, habits, calendar, notes, diary, wellness.

**Status:** `Not started`.

### VA-1: Voice Assistant

A built-in voice assistant that works like a typical assistant. The user talks and the AI acts.

Examples:
- "Mark my water habit done."
- "Add a meeting to the calendar tomorrow at 3."

Parts: speech input, intent handling (through the AI tools in `AI-2`), action confirmation before anything changes.

**Status:** `Not started`.

### TA-1: Intelligent Task Assistant

The main phase one feature for the Tasks section.

**Flow:**

1. **Describe.** The user describes a task in plain words. Example: "prepare a presentation for today's training session".
2. **Clarify.** The AI asks **three or four** questions: the topic, the timeline, the key focus, and what the user expects from the task.
3. **Schedule.** The AI builds a schedule that fits the user's timeline.
4. **Subtasks.** The AI creates a full subtask list. Example: research the topic, outline the content, design slides.
5. **How-to.** Every subtask has a detailed description of how to do it, following professional procedure. Users who do not know the right process can still finish well.

**Design note:** Keep clarifying questions to three or four, so the flow feels quick and not like a form.

**Architecture:** Already designed. It needs to be fitted into the app, not redesigned.

**Status:** `Not started`.

---

## 6. Psychology-Based Redesign and Section Plan

Phase one redesigns **every section** with new designs and ideas. Each section is built around human psychology, so it does its job the way people actually think and behave.

Each section below has a **design brief** to write before building (see `F-5` in [TODO.md](TODO.md)).

### TASK: Tasks

Tasks stays a **simple to-do list with a kanban view**. AI-generated subtasks from Goals land here.

| ID | Item | Status | Starting point |
|---|---|---|---|
| TASK-1 | **Today's Focus as a shopping cart.** It starts empty. Clicking add opens a popup listing tasks from all folders with checkboxes. Ticked tasks go into Today's Focus. Users pick only what they will do today. | `Done` | `src/components/tasks/FocusPicker.jsx`, `TodayFocusPanel.jsx`. Per-day via `tasks.focus_date`. Carry-over prompt for unfinished tasks. |
| TASK-2 | **Gentle limit nudge** when the list passes five or six tasks. | `Done` | Soft limit 5 in the picker. Smart nudges by priority, due time and estimate: `buildNudges()` in `src/utils/taskInsights.js`. |
| TASK-3 | **Done list** alongside the to-do list (progress visibility). | `Done` | "Done today" reads the `task_completions` log, which survives auto-delete. Also closes `RIT-4`. |
| TASK-4 | Receive AI-generated subtasks from Goals (`GOAL-2`). | `Partial` (manual sends arrive) | Kanban exists (`TasksContext.jsx`, `TaskWindow.jsx`). |
| TASK-5 | **Kanban drag.** The dragged card follows the cursor and drops in the column under it. | `Done` | `desktop-polish.md`. `TaskWindow.jsx`. |
| TASK-6 | **Attention cue** on the "N tasks need a new date" button (glow, badge, "Not now"). | `Done` | `attention_snooze` in `app_meta`. |
| TASK-7 | **Minimized task windows dock** (floating pill, hover preview). | `Done` | `TaskDock.jsx`, `tk-dock-`. |
| TASK-8 | **Task windows stay grabbable** (clamp under the header, reset per launch). | `Done` | `clampPosition` in `Tasks.jsx`. |
| TASK-9 | **Quick capture on Tasks** (one-line field, parser, Shift+Enter to today). | `Done` | `QuickCapture.jsx`. |
| TASK-10 | **Date-and-time picker** replacing the native input. | `Done` | `DateTimePicker.jsx`, `dtp-`. |
| TASK-11 | **Category chooser.** Wrapping grid (about three rows, vertical scroll), filter above 8 categories, arrow-key radiogroup, replaces the sideways chip scroll in New task and the note task panel. | `Done` | `tasks/CategoryChooser.jsx`, `tk-cat-`. |
| FOCUS-9 | **Built-in focus soundscapes.** A default focus sound (Soft rain) plus Brown noise, Warm drone and Lo-fi pad, generated in WebAudio and offline; user MP3s stay as extra choices; music volume. Part 1 is the engine, part 2 the picker UI. | `Done` | `services/sound.js` (player), `services/soundscapes.js`, `data/soundscapes.js`, `utils/focusMusic.js`. |
| FOCUS-10 | **Lo-fi focus beats.** Eight procedural lo-fi tracks (Rhodes or felt keys, bass, drums, vinyl, rain or crickets) generated in WebAudio from a seeded bar planner; they never repeat the same way and work offline. Grouped picker: Lo-fi beats, Ambient, Yours. No audio files ship. Part 1 is the pure planner and catalog, part 2 the engine and loudness, part 3 the picker, smoke and docs. | `Done` | `utils/lofiPlan.js`, `data/lofiTracks.js`, `services/lofiEngine.js`, `services/soundscapes.js`, `data/soundscapes.js`, `utils/focusMusic.js`. Brief: `briefs/lofi-music.md`. |
| UI-6 | **One themed scrollbar** for the whole app, plus goal journey strip edge fades, arrows and centring on the current milestone. | `Done` | `index.css`, `goals/JourneyPath.jsx`, `goals.css` |
| UI-5 | **App sounds** (one kit made in code, per-category settings, notification sound). Includes FOCUS-7, the new timer-end sound. | `Done` | `services/sound.js`, `data/soundKit.js`. Brief: `briefs/delight-round.md`. |
| FOCUS-6 | **Focus line as a card under the dial**, with new warmer lines. | `Done` | `FocusLine.jsx` (`card`), `data/focusLines.js`. |
| PROF-1 | **12 code-drawn animated mascot avatars**, one `Avatar` component everywhere. | `Done` | `components/Avatar.jsx`, `components/profile/mascots/`. |
| UI-4 | **Icons and calendar polish** (line icons for categories and habits, calendar UX upgrade). | `Done` | `desktop-polish.md`. `CategoryIcon.jsx`, `SproutIcon.jsx`, `data/categoryIcons.js`, `components/calendar/`. |
| DASH-1b | **Today: same frame at every hour** (fluid padding, fixed Now card). | `Done` | `dashboard.css` (`.db-now` grid). |
| SYNC-2 | **Sync everything personal** (profile, theme, categories, focus). | `Done` | `services/syncedStore.js`, `state:*` rows in `app_meta`. |

### GOAL: Goals

Goals is where the **intelligent AI planner** lives.

- The user describes a big goal and answers a few questions.
- The AI returns a **schedule plus subtasks with how-to guides**.
- The AI tracks progress and sends subtasks to Tasks.
- Goals plans. Tasks does. (Decision D-7)

| ID | Item | Status | Starting point |
|---|---|---|---|
| GOAL-1 | AI planner: describe goal, answer questions, get schedule and subtasks. | `Not started` (planner). | Redesigned pages exist (GOAL-3). "Plan with AI" buttons are in place (disabled) in the new-goal flow and empty state. Output should create milestones and steps. |
| GOAL-2 | AI sends subtasks to Tasks and tracks progress. | `Partial` | Manual "→ Tasks" per step and done-sync work (`GoalDetails.jsx`, `goal_steps.task_id`). AI sending waits for GOAL-1. |
| GOAL-5 | Goal covers: 12 code-drawn landscapes as the background of the goal header card, a slim crop on goal cards, a default per goal, "Upload your own image" (resized in the renderer, 200 KB cap), focal point, remove. | `Done` (cloud columns pending the owner's SQL) | `GoalCover.jsx`, `CoverPicker.jsx`, `goals.cover` / `goals.cover_pos`; SQL in `docs/phase-one/migrations/2026-12-10_goal_covers.sql`. |
| GOAL-4 | Goals date and estimate controls: shared DateTimePicker for goal, milestone and step dates; step estimate is a chip with the shared ActionMenu. | `Done` | `src/components/goals/EstimateChip.jsx`; no native date input or select left in `components/goals`. |
| GOAL-3 | **Goals & Projects redesign.** Milestones with steps, journey path, Active / Someday / Achieved, timeline, pace, logbook. UI is team-ready (members, assignees) for phase two. | `Done` | Brief: `briefs/goals.md`. `src/components/goals/`, `src/utils/goalInsights.js`, tables `goal_steps`, `goal_activity`. |

### FOCUS: Focus Time

The existing timer **stays unchanged**. Add **one feature only**.

| ID | Item | Status | Starting point |
|---|---|---|---|
| FOCUS-1 | **Distraction parking lot.** A quick-capture box in the session for stray thoughts. Placed under the timer for one-tap use. | `Done` | Side panel during a session; after it, each thought can become a task, or all go to Notes. |
| FOCUS-2 | **Task beside the timer** (the reason intention setting was skipped, D-9). Pick a task; duration starts from its estimate; title and description show during the session; "Did you finish it?" at the end. | `Done` | `FocusTaskPicker.jsx`; ▶ Focus on the Tasks page links the task. |
| FOCUS-3 | **Hourglass redesign** (D-20). | `Done` | `src/components/focus/FocusDial.jsx`, `focus.css`; mini timer uses the same dial. |
| FOCUS-4 | **Session end redesign.** One calm card after a focus session or a break (centred overlay, inline on /focus, compact in the mini timer): ring closes, facts, task check-in, parked thoughts, a reward line read from the ledger, and one obvious next step (a break, or the eye rest after 45+ min). One soft WebAudio chime; no looping alarm. | `Done` | Brief: `briefs/session-end.md`. `SessionEnd.jsx`, `utils/chime.js`, `focusMath.js` helpers. |

Intention setting is skipped (D-9).

### HABIT: Habits

New users first see **skippable intro slides** on habit psychology, based on *Atomic Habits*:

- What a habit is.
- How habits form.
- Good versus bad habits.
- Replacing a bad habit with a good one, instead of deleting it.

Creating a habit goes **beyond a name and daily check-in**.

| ID | Item | Status | Starting point |
|---|---|---|---|
| HABIT-1 | Skippable intro slides on habit psychology. | `Done` | `src/components/habits/HabitIntro.jsx`. |
| HABIT-2 | **AI habit builder.** Asks about the goal, why it matters, and when and where the habit will happen. | `Partial` | Manual guided builder done (`HabitBuilder.jsx`). AI version not started. |
| HABIT-3 | **Bad habits are never created or tracked** (D-10). If the user describes one, the AI guides them to a replacement good habit. | `Partial` | Offline "Break a bad habit" path: urge = cue, only the replacement is saved (`cue_type = 'urge'`). AI guidance later. |
| HABIT-4 | Suggestions to include: **habit stacking**, a **two-minute starter version**, **cue setup**, and **identity framing**. | `Done` | In the builder; library in `src/data/habitLibrary.js`. |
| HABIT-5 | **Habits redesign.** Forgiving streaks (never miss twice), habit strength, rest days, pause, heatmap, insights, weekly review, goal links. | `Done` | Brief: `briefs/habits.md`. Rules in `src/utils/habitInsights.js`. |
| FOCUS-5 | **Focus companion lines.** Situational, quiet lines replace the typed quotes on Focus and the hype in the mini timer (setup, start, middle, deep, end, parked, paused, break); calm one-at-a-time nudges without emoji. Setting: Show focus lines. | `Done` | Brief: `briefs/focus-words.md`. `data/focusLines.js`, `utils/focusLines.js`, `FocusLine.jsx`; `Quote.jsx` removed. |
| HABIT-7 | **Habit suggestions refresh.** 18 grouped identity chips, matching ones first with "More ideas"; 19 starter habits; new bad-habit replacements. Saved habits keep their own text. | `Done` | Brief: `briefs/focus-words.md`. `data/habitLibrary.js` (`identitySuggestions`), `HabitBuilder.jsx`. |
| HABIT-8 | **Calmer habit check-in.** One 48 px check ring with a strength arc replaces the two pills; quiet "Did more" chip; identity line when done; muted missed-yesterday line; rest-day moon. Habit colour only on the ring, reduced chroma. | `Done` | Brief: `briefs/habits.md` (row section). No data model change. |
| HABIT-9 | **Clear "Check in" button.** Habit rows get a bigger "Check in" button (Done, hover shows Undo) next to a smaller "Did more"; the ring still works but is aria-hidden; "Not today" rows get a small Check in. | `Done` | Brief: `briefs/habits.md`. No data model change. |
| HABIT-6 | **Habit idea cards.** "How habits work" is four code-illustrated cards on the Habits page (Calm toolkit look) with a reader; replaces the emoji slides of HABIT-1. | `Done` | Brief: `briefs/celebrations.md`. `HabitIdeas.jsx`, `HabitIdeaArt.jsx`, `data/habitIdeas.js`. |

### CAL: Calendar

Calendar is **interconnected with Goals and Tasks**.

| ID | Item | Status | Starting point |
|---|---|---|---|
| CAL-1 | Tasks the AI schedules for a goal (for example over five days) appear as **task blocks** on those days. | `Partial` | Planned task blocks and goal-step scheduling exist (CAL-3); the AI placing them waits for GOAL-1. |
| CAL-2 | Idea (not committed): AI smart scheduling of free slots. | `Partial` | Offline "Find a time" (next free slot in working hours, skips rest) in `calendarInsights.findSlot`. AI version still an idea. |
| CAL-3 | **Calendar redesign.** All time in one place, time blocking, load vs free time, rest, weekly planning, quick add, events. | `Done` | Brief: `briefs/calendar.md`. `src/components/calendar/`, `src/utils/calendarInsights.js`, tables `events`, `rest_blocks`. |

Google Calendar sync is deferred (D-12). Revisit after phase one.

### NOTE: Notes

Redesign as a **minimal interface** that feels familiar, like Google Docs or Word. Add a **drawing space** for painting or writing with the cursor.

| ID | Item | Status | Starting point |
|---|---|---|---|
| NOTE-1 | Docs-style editor (minimal, familiar). | `Done` | TipTap (`src/components/notes/NoteEditor.jsx`). Brief: `briefs/notes.md`. |
| NOTE-2 | Drawing space (paint or write with the cursor). | `Done` | `SketchPad.jsx`, `SketchNode.jsx`. |
| NOTE-3 | Link notes to tasks and goals. | `Done` | `note_links`; goal page, Calendar "Take notes", `[[` links + backlinks. |
| NOTE-4 | **Quick capture** based on the second-brain idea. Capture takes **under two seconds**. | `Done` | Capture bar → Inbox. |
| NOTE-5 | **Global hotkey** opens a tiny capture box from anywhere, even when minimized. | `Done` | `main.js` (globalShortcut, capture window), `CaptureBox.jsx`. Default Ctrl+Shift+Space. |
| NOTE-6 | Voice capture. | `Not started` | Depends on `VA-1`. |
| NOTE-7 | **One unsorted inbox** with no folder decisions. Plus AI sorting that tags captures and suggests links. | `Partial` | Inbox + manual sorting (`SortInbox.jsx`). AI sorting depends on `AI-2`. |
| NOTE-8 | **Labels** like Google Keep. Each label acts as a folder view. | `Done` | `labels`, `note_labels`; colors, pins, board view, Archive, Trash. |
| NOTE-9 | **Long links wrap inside note cards.** | `Done` | `Preview` in `Notes.jsx`. |
| NOTE-10 | **Note colour picker fix.** | `Done` | `NoteColorPicker.jsx`. |
| NOTE-11 | **Notes and tasks, linked** (Tasks panel, create task from a note, note count on tasks). | `Done` | Reuses `note_links`. `NoteTasksPanel.jsx`, `TaskNoteBadge.jsx`. |
| NOTE-12 | **Export a note to PDF** (shared PDF engine). | `Done` | `pdf.cjs`, `utils/notePdf.js`. |
| NOTE-13 | **Spellcheck setting.** Red underlines in Notes and Diary are off by default; one Settings switch turns them on, live. | `Done` | `writing.spellcheck`, `utils/spellcheck.js`. |
| NOTE-14 | **Notes list polish.** No sideways scroll (long titles and links), truncated titles with tooltip, aligned rows (title, pin, date, preview, tags), one colour bar on rows and cards, calmer search and quick-capture fields. | `Done` | `Notes.jsx` (NoteRow), `notes.css`; smoke f08 checks the overflow. |

### DIARY: Diary

| ID | Item | Status | Starting point |
|---|---|---|---|
| DIARY-1 | **Privacy lock.** | `Done` | PIN + encryption + recovery code (`src/services/diaryVault.js`, `LockScreen.jsx`). Brief: `briefs/diary.md`. |
| DIARY-2 | **Voice entries.** | `Not started` | — |
| DIARY-3 | **Photo stickers.** Users turn their photos into stickers for entries. | `Done` | `src/components/diary/Stickers.jsx`, table `stickers`. |
| DIARY-4 | **Built-in sticker shop**, bought with coins (`MOM-3`). Offer a few **free starter stickers**. | `Partial` | Starter pack done; shop waits for coins (M7). |
| DIARY-5 | **Diary redesign.** Formats, mood + emotions + tags, insights, On this day, support card, export. | `Done` | Brief: `briefs/diary.md`. `src/utils/diaryInsights.js`, `diaryExport.js`. |
| DIARY-6 | **More stickers** (48 drawn, 6 groups, tabs and search). | `Done` | `data/stickerArt*.js`, `Stickers.jsx`. |
| DIARY-7 | **Diary as a real journal (PDF).** | `Done` | `utils/diaryPdf.js`, shared engine `pdf.cjs`. |
| DIARY-8 | **Blank entries: data-loss guard and sync recovery.** A locked or unopenable entry is read-only and never saved over or deleted; stale key after a vault change locks the diary; vault syncs before entries. | `Done` | `diaryService.assertOpenable`, `diaryVault.unlockedFor`, `sync/pull.cjs`. Release note: entries that were edited while they showed blank (before this fix) cannot be recovered without a backup. |
| DIARY-9 | **Diary PIN offers between PCs.** A PC in a vault conflict publishes its PIN vault as a sealed offer (app_meta `diary_vault_offer:<device>`, passphrase envelope, rule 9); the other PC adopts it by entering that PIN (re-locks its entries, local-wins override so its vault replaces the older cloud one). Fixes "Can't open this entry on this PC" with only Sync now. Decision: the second PC adopts the main PC's PIN. | `Done` | `sync/diary.cjs`, `sync/index.cjs`, `src/pages/Diary.jsx`, `scripts/check-sync-engine.mjs` (5c). Needs the new build on BOTH PCs. |

### WELL: Wellness

| ID | Item | Status | Starting point |
|---|---|---|---|
| WELL-1 | **Articles** based on books the user has read. Five to six minute reads. Each has a **read button** so the AI assistant reads it aloud. | `Partial` | Wellness page and articles data exist (`Wellness.jsx`, `src/data/articles.js`). Read-aloud does not exist. |
| WELL-2 | **Bookmark / read-later** option for articles. | `Not started` | — |
| WELL-3 | **Eye rest engine.** Prompts a **two to three minute rest** after long focus sessions. | `Partial` | Focus Time suggests a 2-minute rest after sessions of 45+ minutes (`focusMath.js`). Wellness-side reminders still to do. |
| WELL-4 | **Wind-down mode**, like the iPhone's. **Off by default**, enabled in Settings. | `Not started` | — |
| WELL-5 | **Evening routine remembers its progress.** Per-day state, saved top 3 with Edit (no duplicates), review and breathing ticks, "Day closed" summary, Back to evening routine from the Diary, "You picked these last night" in Arrival. | `Done` | `EveningRoutine.jsx`, `services/eveningRoutine.js`, `utils/eveningRoutine.js`. Finishing calls `dayRitual.markDayClosed` (no coins). |
| WELL-6 | **Natural read-aloud voice.** Pre-rendered Kokoro narration for the 20 articles (per-block highlight), tuned system voice as fallback, Settings row "Read-aloud voice". | `Done` | `ArticleReader.jsx`, `services/narration.js`, `data/narration.js`, `public/narration/`, `scripts/render-narration.mjs`. Resolves Q-5 for read-aloud. |

### ALARM: Alarms (removed)

**Removed from the app** (D-22). The Alarms page, background service and IPC are gone. Time-based reminders belong to Calendar and Notifications (`NOTIF-1`).

---

## 7. New Sections

### MOM: Momentum (new section)

A progress dashboard that shows logs and a reward timeline.

| ID | Item | Status | Notes |
|---|---|---|---|
| MOM-1 | Progress dashboard with logs and a **reward timeline** that shows the points needed for each reward. | `Done` | `src/pages/Momentum.jsx`, `src/components/momentum/`. Brief: `briefs/momentum.md`. |
| MOM-2 | **Achievement badges**, styled like collectible cards. Unlocked automatically by completing tasks, focus sessions and habits. | `Done` | 23 badges in 4 rarities (`utils/rewardRules.js`). XP only (D-25). |
| MOM-3 | **Coins.** Earned from the actions in `MOM-2`. Spent in the in-app games (`GAME-1`, `GAME-2`) and the sticker shop (`DIARY-4`). | `Done` | Engine: `services/rewardService.js`. Spendable now on streak freezes; games and sticker shop show prices as Soon. |
| MOM-4 | Balance the economy around the daily coin cap (`ANTI-2`). Small items affordable every day or two. Bigger items (for example a fence or farmhouse) take a week or more. | `Done` | Numbers in `ECONOMY.md`. Re-check once real usage data exists. |
| MOM-5 | **Activity log by date.** Entries grouped per day with totals. | `Done` | `ActivityLog` in `MomentumParts.jsx`. |

| MOM-6 | **More daily quests and weekly missions.** About 20 daily, 9 weekly. | `Done` | `utils/rewardRules.js`, `utils/rewardStats.js`. Same rewards and cap. |
| MOM-7 | **More achievement cards.** 55 badges in 9 groups with code-drawn emblems, filters and next-up row. | `Done` | XP only (D-25). |
| MOM-8 | **Streak card comes alive.** Slow flame flicker, glow that grows with the streak, 7-day ember row, one-time ignite. Calm, static under reduced motion. The "since last time" reveal (streak count-up, XP ring fill, badge crates; setting `momentum.reveals`) reuses this ID. | `Done` | `StreakCard` in `MomentumParts.jsx` (`ignite` prop), `Reveal.jsx`, `utils/revealRules.js`, `momentum.css`. |
| MOM-9 | **Tighter top cards.** Level, Coins and Streak cards sit in one three-column row with footers (today's XP, next badge, next shop item), so no card has empty space. Responsive: Level card full row at 1180 px or less, one column at 700 px or less. Display only, no reward change. | Done 2026-12-10 |
| GAME-3 | **Camera you can move** in the garden and room: rotate 360 degrees, pan, zoom, camera pill. | `Done` | `components/game/scene/CameraRig.jsx`, `CameraPill.jsx`. |
| GAME-4 | **Garden and room remember the camera.** Zoom and camera position are saved per game (device-only) and restored on return and after a restart; Reset goes home. | `Done` | `CameraRig` `persistKey`, localStorage `game_camera_<garden|room>`, validated and clamped. |
| GAME-5 | **Pressed-flower album (garden).** "Press this flower" on a bloom keeps the plant, adds a page to an album (synced, cap 300), one press per plant. No coins, no seeds, no Room bouquet. | `Replaced` | Replaced by GAME-6 (no album). Legacy: syncedStore `garden_album` is read only to migrate pages into the basket. |
| GAME-6 | **Pick a flower into a basket, vase in the room.** "I don't want the album. I just need to pick the flower in the garden and save it somewhere." Pick tool and Basket tab; the plant regrows to Leafy and blooms again after 35% of its grow time; the pick becomes a vase (`vase:<species>[:rare]` in `room_items`) placed on the floor of the Cozy room, can be put away, no basket cap. Old album pages migrate. No coins, no seeds. | `Done` | `utils/gardenPick.js`, `gardenService.pick/basket/migrateAlbum`, `roomItem()`, `Furniture.jsx` Vase, `CozyRoom` `?place=`. |

**Also built** (2026-12-01): daily and weekly quests, surprise bonus coins ("lucky find"), XP levels with titles. All coins pass the daily cap.

### STREAK: Streak Freeze

A streak freeze protects a streak when life gets in the way. Breaking a streak can create a give-up mindset.

| ID | Item | Status |
|---|---|---|
| STREAK-1 | Streak freeze protects a streak. | `Done` (show-up streak; start with 1, earn 1 per 7 days, buy for 45, hold 2) |
| STREAK-2 | When a streak does break: a **gentle welcome-back message** and a **small restart bonus**. | `Done` (after 3+ days away: message, 8 coins, Welcome Back badge) |

### ANTI: Anti-Cheating Rules

Coins must not be farmed.

| ID | Rule | Status |
|---|---|---|
| ANTI-1 | **Minimum effort rules.** Example: a minimum focus time before coins are earned. | `Done` (focus under 10 min earns nothing) |
| ANTI-2 | **Daily caps.** Coins earned per day are limited, so grinding tiny tasks cannot flood the economy. | `Done` (60 coins a day, every source) |
| ANTI-3 | **Task quality checks.** | `Done` (very short titles and tasks added and finished within 3 minutes earn 1 coin; one payout per task ever) |
| ANTI-4 | **Diminishing returns** on repeated trivial actions. | `Done` (tasks 7-12 half, 13+ XP only; focus sessions after 6 half; undo/redo pays once) |
| ANTI-5 | **Server-side or tamper-safe reward records.** Phase one can use tamper-resistant local records. True server-side records come with the backend (`REL-1`). | `Partial` (local ledger is append-only and SHA-256 hash-chained: edits are detected, not prevented; server-side with `REL-1`) |

### GAME: In-App Games

Both games are **relaxing and creative**, and are bought with coins.

| ID | Game | Details | Status |
|---|---|---|---|
| GAME-1 | **Cozy room builder** | Buy furniture, paintings and plants to decorate a room, then grow it into a house. **3D low-poly with a fixed angled camera** (D-24). | `Partial`: first version done 2026-12-01 (`/momentum/room`): 13 code-made furniture pieces, buy with coins, place/move/rotate/store on a grid, wall paintings, time-of-day light, second room upgrade, paused during focus. Next: CC0 model pack, more items, house growth beyond two rooms. |
| GAME-2 | **Virtual garden** | Starts with a small field. Buy flowers of many types, fences, a farmhouse, **workers that auto-plant**, and tools like **automatic watering**. It is **decorative gardening, not crop farming**. Plants are alive and prompt the user to water them after about **five hours away**. Plants **droop gently but never die**, to avoid guilt. | `Partial`: G0 and G1 built 2026-12-04 (`/momentum/garden`). Games hub (\"Your places\" on Momentum, shared `components/game/` shell with the room moved onto it) and the Cozy garden: grassy island, 4x4 plot, 8 species (growth, thirst, bloom), starter pouch, daily seed gift, sunshine from focus, seed shop, 2 land patches, Almanac, focus pause. Next: G2 (rare colours, decor, remaining patches, Breathe, ambient sound, rain) and G3 (fence, automatic watering, farmhouse, helper). See the brief. |

### RECAP: Weekly Recap (new section)

A separate weekly overview of hours focused, tasks done and accomplishments.

| ID | Item | Status |
|---|---|---|
| RECAP-1 | Weekly overview: hours focused, tasks done, accomplishments. | `Not started` |
| RECAP-2 | After each task, the app **optionally** prompts for a short reflection on challenges faced. The reflection has a **skip button** and a **voice-note option**. It **never blocks finishing a task**. | `Not started` |
| RECAP-3 | The AI turns the notes into a **motivating weekly story** of what the user faced and overcame. | `Not started` |

### ASST: Personal Assistant (new section)

A virtual friend the user can chat and talk with. Powered by the **local model** and instructed to behave like a friend.

**Name:** `Deferred`. Floated: **Kai, Buddy, Tomo** (see Section 10).

| ID | Feature | Status |
|---|---|---|
| ASST-1 | **Selectable personality:** calm, cheerful or tough-love. | `Not started` |
| ASST-2 | **Context awareness** of tasks, streaks and mood. | `Not started` |
| ASST-3 | **Gentle proactive check-ins:** a morning plan and an evening wind-down. | `Not started` |
| ASST-4 | **Daily mood check-in** that feeds the weekly recap (`RECAP-3`). | `Not started` |
| ASST-5 | **Memory** of what the user shared. | `Not started` |
| ASST-6 | **Honest boundaries.** It encourages real-life connections and suggests professional help if needed. | `Not started` |

---

## 8. Notifications, Daily Rituals and Psychology Additions

### NOTIF: Notifications

A **Duolingo-style** system. It detects timing across every section, such as a task due in an hour, habit times and calendar items. It reminds the user at the right moment.

The virtual friend (`ASST`) writes the friendly, personal messages.

| ID | Item | Status | Starting point |
|---|---|---|---|
| NOTIF-1 | Timing detection across every section. | `Partial` | `src/services/NotificationService.js` exists, but it only sends generic motivational messages for habits, goals and focus. It does not detect due times. |
| NOTIF-2 | **Daily cap on nudges** and **quiet hours**. | `Not started` | — |
| NOTIF-3 | Friendly, personal messages written by the virtual friend. | `Not started` | Depends on `ASST`. |

### RIT: Daily Rituals and Psychology Additions

| ID | Item | Status |
|---|---|---|
| RIT-1 | **Daily planning ritual:** a short morning prompt to pick the **top three priorities**. | `Done` (via ARR-1: the Plan and Begin Arrival, `briefs/arrival.md`) |
| RIT-2 | **Evening review:** a two-minute look at what went well. | `Done` (via ARR-1: the Close Arrival saves one line to the Diary, `briefs/arrival.md`) |
| RIT-3 | **Energy-aware scheduling:** users mark when they focus best, and the AI schedules hard work then. | `Not started` |
| RIT-4 | **Progress visibility:** a done list alongside the to-do list. Same work as `TASK-3`. | `Done` (via TASK-3) |
| ARR-1 | **Arrival redesign (the opening moment).** Replaces the three startup popups (D-28). Once a day: optional breath, identity line from Profile, then one action card that adapts (Fresh start after 3+ days away, Plan, Begin, or Close in the evening) plus one tip a day from a pool of 20. Settings: Every day / Weekdays only / Off, Breath, Identity line, Evening close, Preview. "Welcome back" chip after 2+ hours away. Delivers `RIT-1` and `RIT-2`. | `Done` (not click-tested; see report) |

---

## 9. Settings and Platform Features

| ID | Item | Status | Starting point |
|---|---|---|---|
| SET-1 | **Backup and export already exist.** All content exports as JSON and can be imported into another install. Keep as is. | `Done` (per plan; confirm in code) | `Settings.jsx`. |
| SET-2 | **Keyboard shortcuts already exist** in Settings. Add customization so users choose which keys trigger which shortcut. | `Partial` | `src/hooks/useKeyboardShortcuts.js`. |
| SET-3 | **Global search** across tasks, notes, diary and habits. | `Not started` | — |
| SET-4 | **Onboarding tour** for new users. **The LAST item of phase one**: build it just before the phase-one release, after every other item, so it describes the finished app. Must coordinate with Arrival (`ARR-1`): on day one the tour runs first and Arrival waits until the next day. Built as Welcome + 7-stop Quick tour: brief `docs/phase-one/briefs/beta-release.md` (Step 1). | `Done` | — |
| SET-5 | **Settings redesign.** Search, 8 groups by intent, changed-from-default marks, reset with Undo, editable shortcuts (completes SET-2), accent themes, working backup and restore (completes SET-1), quiet hours, start with Windows, optional startup popups. | `Done` | Brief: `briefs/profile-settings.md`. `src/components/settings/`, `src/pages/Settings.jsx`. |
| REL-0 | **Friends beta build.** Step 1 Welcome + Tour (`Done`), step 2 smoke tests and fixes (`Done`), step 3 slim down and build the NSIS installer (`Done`: installer 178.0 MB to 69.5 MB, installed app tested). Brief: `briefs/beta-release.md`; results in `BETA_TEST_REPORT.md`. | `Done` | Version `0.9.0-beta.1`. Installer is not code-signed (SmartScreen step is in `dist/INSTALL.txt`). |
| SET-6 | **Profile redesign.** Identity card, year ribbon, lifetime totals, what works for you, your why, phase-two slots (Soon). | `Done` | `src/components/profile/`, `src/pages/Profile.jsx`, `profileService.js`. |
| SET-7 | **Theme packs** (full looks inspired by moods from film, series and anime: backgrounds, fonts, sounds). | `Not started` | Accent themes done; see D-23. |
| SET-8 | **Header menus redesign.** Bell with calm badge (no glow), notification panel grouped into Coming up / Messages with per-item dismiss; profile pill with "Set up profile" state, shortcuts and an appearance switch. | `Done` | `src/layouts/HeaderMenus.jsx`, `headerMenus.css`. |
| SET-9 | **Settings saved signal.** Per-row "Saved" tick; changed dot removed; per-row reset. | `Done` | `Settings.jsx`, `controls.jsx`. |
| NAV-1 | **Sidebar redesign.** Replaces the auto-hide sidebar: an always-visible 64 px rail that widens on hover intent (overlay) or stays open when pinned; grouped Today / Do / Grow / Reflect / Recharge / Your tools; one soft "needs you now" dot per item (counts are opt-in; hidden in quiet hours and during focus); a live time-of-day Today icon; the live Focus progress ring (the one bold element) with other items dimmed during a session; identity footer (garden sprout, level, coins) plus Profile and Settings; Settings > General > Sidebar style (Rail / Always expanded / Auto-hide) and Show counts; Ctrl+B pin, Ctrl+1 to 9 jump, arrow keys; drawer under 720 px. | `Done` (not click-tested; see report) | Brief: `briefs/sidebar.md`. `src/layouts/Sidebar.jsx`, `sidebar.css`, `navItems.js`, `useNavSignals.js`, `src/utils/navSignals.js`. |
| BRAND-1 | **Wordmark and app icons.** The logo is the name only: custom monoline lettering, the first "h" grows a leaf in the accent colour (D-29). Sidebar rail shows the growing h, expanded shows the wordmark. App icon is the h on a Shuuchuu Blue tile (taskbar, tray, installer, favicon). Fonts bundled with `@fontsource` (offline). Monoton removed. | `Done` | Brief: `briefs/header-brand.md`. `src/components/brand/Wordmark.jsx`, `scripts/make-icons.mjs` (`npm run icons`), `assets/`, `public/favicon.svg`. |
| NAV-2 | **Slim header and command palette.** 56 px transparent context bar (hairline after scrolling): page title or trail (Goals / name), a "Search or jump to…" field (Ctrl+K) opening a palette with Go to, Do (new task, start focus, quick capture, new diary entry, open settings) and Settings rows by keyword. Coin and timer pills only when the sidebar is hidden. Bell with a soft dot, 28 px avatar menu. Navigation and actions only; SET-3 extends the search later. | `Done` | Brief: `briefs/header-brand.md`. `src/layouts/Header.jsx`, `CommandPalette.jsx`, `header.css`. |
| UI-1 | **Dialogs, confirmations and undo.** Forgiveness over permission: small, reversible deletes happen at once with an Undo toast (6 s, bottom-centre, hover pauses); costly ones (goal, habit, diary entry, category with tasks, delete a note forever, restore from a backup, wipe-everything actions) use one `ConfirmDialog` via `useConfirm()` with a gentler alternative first (Move to Someday, Archive instead, Move tasks to, Keep in Trash, Make a backup first). Repeating calendar events ask "This event / This and following / All events". The 15-category limit is an inline note, not a modal. Modal v2 for every dialog (sizes, focus trap, focus return, stacked Esc, bottom sheet under 640 px). New `--danger` token. | `Done` | Brief: `briefs/dialogs.md`. `components/Modal.jsx`, `ConfirmDialog.jsx`, `context/ConfirmContext.jsx`, `utils/undo.js`, `services/restoreService.js`, `context/toast.css`. Parked-thought undo in Focus Time is left for later. |
| UI-2 | **Action menus.** One shared `ActionMenu` for every "..." button and right-click menu: lucide line icons, sentence-case labels, one danger item after a divider, inline Priority row, keyboard (arrows, Home/End, type-ahead, Esc returns focus), edge-aware placement, portal to the body. Replaces the Tasks context menu and `goals/Menu.jsx` styling (now a wrapper). Task menu: Start focus, Add to Today's Focus / Remove from today, Mark complete / Mark not done, Move to tomorrow, Reschedule…, Priority, Delete task (Undo). Category menu: Open, Add task, Delete category. | `Done` | Brief: `briefs/menus.md`. `components/ActionMenu.jsx`, `actionMenu.css`. Left out until supported: Edit… (no task edit mode yet), Rename… and Change icon… (no category editing). Calendar `ItemPopover` keeps its action buttons (primary call-to-action row, not a menu). |
| UI-3 | **Quiet celebrations.** Replaces the full-screen coin popup (and its LeetCode GIF). Small wins (all habits done, goal step, category cleared) are a toast; goal achieved and habit milestone are one small moment card (ring closes, leaf unfurls, "Keep going"). Never stacks on Arrival, Welcome/Tour or Session End. | `Done` | Brief: `briefs/celebrations.md`. `context/CelebrationContext.jsx`, `components/celebrate/celebrate.css`. |
| EXT-1 | **Extensions page, Coming soon.** `/extensions`, sidebar item with a "Soon" pill (hideable in Settings > Sections). 8 extensions on 3 shelves (Body, Mind, Life), each with a promise, "plugs into" chips, example features and a mock preview. A private "I'd use this" toggle and a suggestion box, saved locally in `app_meta` (in backups). No install buttons, no network. | `Done` | Brief: `briefs/extensions.md`. `src/pages/Extensions.jsx`, `src/components/extensions/`, `src/data/extensions.js`, `services/appMetaService.js`. |
| SYNC-1 | **Cloud sync (optional).** Supabase project `jmplqgwojpnszvpslshd`; one cloud table per local table with Row Level Security, soft deletes, outbox in `database.cjs`, sync engine in the main process, header sync indicator. Diary uploaded as ciphertext only. 5 steps: 1 cloud setup (`Done` 2026-12-05), 2 local changes (`Done` 2026-12-05), 3 login UI, 4 sync engine + indicator + tests, 5 installer. | `Done` (Steps 1 to 4, 2026-12-05; no installer yet, Step 5 waits for the user) | Brief: `briefs/cloud-sync.md`. Setup guide: `SUPABASE_SETUP.md`. `src/config/cloud.js`. |
| AUTH-1 | **Optional account.** Email + password with 6-digit email codes (Brevo SMTP), forgot password, sign out choice. Session kept in the main process (`safeStorage`). | `Done` (Step 3, 2026-12-05) | Brief: `briefs/cloud-sync.md` Section 9. Auth only; no data sync yet (SYNC-1 Step 4). |
| EXT-2 | **Extension manifest contract** (design only): id, routes, `ext_<id>_*` tables in backups, AI tools, rewards through the engine under the cap, permissions, settings rows. The working extension system stays in later phases. | `Designed` (brief only, no code) | `briefs/extensions.md`. |
| DASH-1 | **Dashboard redesign ("Today").** Time-of-day Now card with one next action, day strip with free blocks, today's three, habits due today, honest focus progress (Focus Score removed), goal next steps, wellness check-in, quick capture, Close your day ritual, Customize (reorder/hide). | `Done` | Brief: `briefs/dashboard.md`. `src/components/dashboard/`, `src/utils/dashboardInsights.js`. |

---

## 10. Deferred Questions

Parked on 2026-11-30. **Do not decide these yet.** Items that depend on them stay `Deferred` until the user reopens them. Work that does not depend on them continues.

| # | Question | Blocks | Notes |
|---|---|---|---|
| Q-1 | **Assistant name:** Kai, Buddy or Tomo? | `ASST` | Undecided. |
| Q-2 | **Llama 3.1 or 3.2** as the default model? | `AI-1` | Plan says test both for tool calling. Decide after the test. |
| Q-3 | ~~**Cozy room: 2D or 3D?**~~ | `GAME-1` | **Resolved 2026-12-01: 3D low-poly**, see D-24. |
| Q-4 | ~~**Which AI features are free, and which sit behind the subscription?**~~ | `REL-4` | **Resolved 2026-12-04: everything is free in phase one**, see D-27. |
| Q-5 | **Is the AI assistant's voice output required in phase one?** Read-aloud (`WELL-1`) and voice capture (`NOTE-6`) need text-to-speech and speech-to-text. | `VA-1`, `WELL-1`, `NOTE-6` | Plan implies yes; confirm the speech engine. **Decided (WELL-6):** read-aloud uses offline pre-rendered Kokoro narration for the fixed articles plus a tuned system-voice fallback; no AI/network voice. Voice capture (`NOTE-6`) still open. |

---

## 11. Launch and AI Hosting Plan

### Launch Timing

- The **first public release happens after phase two**, not phase seven. Real users can then shape the later phases.
- The AI model must be **hosted on a small server before that release**, so users have working AI features from day one.
- The target is **global users**.
- Original pricing idea: a monthly subscription of **50 rupees**. Superseded for phase one: everything is free (D-27).

### AI Hosting Steps

| Step | ID | Action |
|---|---|---|
| 1 | — | Build and test on **local Ollama**, which is free. |
| 2 | `REL-2` | Before public release, switch to a managed inference API such as **Groq** with **Llama 3.1 8B**. Roughly **$0.05 per million input tokens** and **$0.08 per million output tokens**. No server management. Hosted AI costs are carried by the team (D-27), so per-user rate limits may be needed later. |
| 3 | `REL-3` | Keep the **AI endpoint address configurable** in Settings from the start (D-5). |
| 4 | `REL-1` | Route AI calls through a **small backend server the team owns**. Never embed the API key in the desktop app (D-6). Users could extract it and run up the bill. Because all features are free (D-27), the team carries the hosting cost, so per-user rate limits may be needed later. |
| 5 | `REL-5` | Later, once usage is steady, consider **RunPod** (GPUs at about **60 rupees per hour**). Prefer **serverless billing**: an always-on GPU costs roughly **43,000 rupees a month** even with zero users. |
| 6 | `REL-4` | ~~Decide which AI features are free and which sit behind the subscription~~ Resolved: all free in phase one (D-27, Q-4). |

### Market Reality

- Free-to-paid conversion for productivity apps averages **2 to 5%**. The best apps reach **8 to 12%**.
- Revenue will be small at first. The goal is **learning from 20 to 50 real users** early, then adjusting.
- Consider charging **only** for AI features, extra games and stickers, and keeping the core free (D-15). Parked until after phase one (D-27).

---

## 12. Later Phases (Out of Scope for Phase One)

- Extension and plugin infrastructure.
- Persona extensions such as **gym, student and doctor**.
- Android app through **Capacitor**.
- Server deployment of the AI model.
- The working extension system (`EXT-2` is only a written contract for now).
- Google Calendar sync (D-12).

**Rule:** if a request is not in Sections 5 to 9, it belongs to a later phase. Add it to the backlog instead of phase one.

---

## 13. Source Note

This file was created from `Shuuchuu Phase One Plan.pdf` (8 pages). All content from the PDF is kept. The ID scheme, status column, locked-decisions table, open questions and "Starting point" notes were added to make the plan easier to build from. If the PDF and this file ever disagree, this file is the working source, and the change should be recorded in Section 4 or 10.

---

## 14. Phase two: Grove (SOC)

**Grove** is the opt-in, private-by-default friends feature: grove code, grow with, leaves (preset kudos), habit buddies and shared goals. It needs an account; nothing else does (D-2). It runs in the main process (`social/`), polls (no Realtime) and never pays coins (D-30). Brief: `docs/phase-one/briefs/friends.md`. User answers to the open questions recorded 2026-12-11: build now; name Grove; ask first by default; find by grove code only (plus search inside your own lists); sidebar footer next to Profile; shared task lists dropped.

| ID | Item | Status | Starting point |
|---|---|---|---|
| SOC-1 | **Cloud schema for Grove:** tables, RLS, RPCs, indexes. | `Done` (applied and verified by the owner, 2026-12-11) | `docs/phase-one/migrations/2026-12-11_grove.sql`, `scripts/check-social-cloud.mjs`. |
| SOC-2 | **Social engine in the main process** (`social/`): IPC `social:*`, platform `social`, local cache and queue, polling, offline states, fake backend for tests. | `Done` (skeleton: status, my card, inbox, offline queue, snapshot cache; lists and shared items follow in SOC-4+) | `social/`, `scripts/check-social-engine.mjs`. |
| SOC-3 | **Your Grove card and grove code:** display name, mascot, about line, code (copy, rotate), privacy settings. | `Done` | Profile "With friends" section, Settings > Grove, `GroveContext`, `social:setEnabled` (Use Grove). Blocked people row comes with SOC-4; Delete my Grove data action with SOC-11. |
| SOC-4 | **Grove page:** add by code, grow with, requests, stop growing with, remove, block, person card, offline and empty states. | `Done` | `pages/Grove.jsx` (/grove, /grove/:userId), `components/grove/AddByCode.jsx`, `GroveParts` (PersonRow, PersonCard, BlockedList), engine handlers grove, person, findByCode, growWith, stopGrowingWith, respond, removeFollower, block, unblock (online only; lists and cards cached for offline reading). Settings > Grove > Blocked people. |
| SOC-5 | **Grove in the bell and sidebar:** requests, invites, leaves, joins in "From your grove"; soft sidebar dot; optional native notice. | `Done` | Sidebar footer item Grove with the soft dot (requests and invites; hidden in quiet hours and focus; Ctrl+1..9 unchanged), bell section "From your grove" (Let them / Not now, dismiss), native notice when "Tell me on this PC" is on, command palette entries and searchable Grove settings. Leaves and invites show in the bell as they arrive (SOC-7, SOC-10 fill them). |
| SOC-6 | **What friends see:** a progress snapshot built on the PC from opted-in fields only. | `Done` | `utils/groveSnapshot.js` (pure; a key that is off is never built), `services/groveService.js`, `components/grove/GrovePublisher.jsx` (after each Momentum sync and when the checklist changes, debounced 3 s; the engine uploads at most every 10 min, at once when the set of shared keys changes), `SnapshotView` in `GroveParts` (person card shows exactly the shared fields). Whitelist in `social/rules.cjs` re-checks. `scripts/check-grove-rules.mjs`. |
| SOC-7 | **Leaves:** one-tap kudos with four preset words, daily limit, can be turned off. | `Done` | `components/grove/LeafButton.jsx` (LeafPicker dialog + LeafButton), "Send a leaf" in the PersonRow menu and on PersonCard, `GroveContext.sendLeaf`. One per thing (a plain leaf targets the current day, so one a day per friend); second press shows Sent; offline it is queued and sent on reconnect; "Leaves from my grove: off" drops delivery quietly (sender still sees Sent). Received leaves show in the bell and are marked seen when dismissed. No coins, no ledger rows (D-30). Daily limit of 40 is in the cloud function. |
| SOC-8 | **Habit buddies:** invite to a habit, join with your own cue, partner check-ins, together days, leave. | `Done` | `habits.shared_habit_id` (synced); `components/grove/PartnerPanel.jsx` (replaces the Soon panel on `HabitDetails.jsx`), `InviteSheet.jsx` (mutual friends only, cap 4), `useBuddies.js`; partner faces on `Habits.jsx` rows; `HabitBuilder` prefill from an invite or "Link one of my habits"; bell Accept opens `/habits?invite=<id>`. Engine: `social/engine.cjs` (`diffCheckins` publish of done/more/rest for the last 21 days, `shared_pull` into `social_cache`, togetherDays high-water mark). Partner check-ins are cache only, never `habit_logs` or coins. Smoke `f20-habit-buddies.mjs`. |
| SOC-9 | **Shared-goal local layer:** `shared_id` and `done_by` columns, personal-sync exclusion, `shared_outbox` triggers, reward and profile filters. | `Done` | `database.cjs`: `shared_id` on goals, goal_phases, goal_steps, goal_activity and `done_by` on goal_steps; personal sync triggers skip shared rows (updated_at still bumps); social triggers write `shared_outbox` only while Grove is signed in; `allRows` filter; helpers `applyShared`, `shareGoalLocal`, `keepSharedCopy`, `dropShared`, `getSharedOutbox`, `clearSharedOutbox`, `sharedPending`, `requeueShared`. Invariant "shared rows never reach the personal cloud" enforced in trigger filter, `allRows`, `sync/coerce.cjs` strip, `sync/pull.cjs` guard (and `sync/push.cjs`). `rewardService` and `profileService` count only `done_by IS NULL`. Engine wiring and UI are SOC-10. |
| SOC-10 | **Shared goals:** share a goal, invite, members, assignees, logbook actors, steps assigned to me, leave or stop sharing. | `Done` | Engine (WP-8a): push/pull of the goal tables, reconcile, `social:shareGoal/leave/endShare/endedChoice/sharedGoals`. UI (WP-8b): "With friends" in the wizard, People panel (roles, invite, remove, Leave, Stop sharing), `InviteSheet` goal mode (cap 8), assignee picker and "Assigned to you", done-by names, Shared chip/badge, ended banner, goal invites in the bell, removed/owner toasts (`hooks/useSocialBridge.js`), sign-out warning. Rows of a shared goal get `shared_id` in `goalService`; new steps start unassigned. Smoke: `shared-goals`. |
| SOC-11 | **Grove exits:** sign-out cleanup, pause Grove, delete my Grove data. | `Done` | Settings > Grove "Delete my Grove data" (`GroveContext.deleteWithConfirm`, typed confirm, alternative "Pause Grove instead"), `social:forgetMe` / `social:pause` (engine `forgetMe`, `pause`), account switch drops the old account's Grove data (`engine.dropOther`, `adopt`). Checks: `scripts/check-social-engine.mjs`, smoke `shared-goals` (f21) and `offline` (f15). |
| SOC-12 | **Shared task lists.** | `Dropped` (D-32, D-7) | Recorded so it is not re-proposed. |
