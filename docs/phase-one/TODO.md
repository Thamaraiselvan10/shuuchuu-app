# Phase One Build Checklist
# Phase One Build Checklist

**Source of requirements:** [PLAN.md](PLAN.md). Every item here has an ID from that plan.
**Status as of:** 2026-12-04

**How to use this file**

- Work top to bottom. Milestones are ordered by dependency, not by section.
- Tick a box only when the item works **offline** and meets the definition of done below.
- When you finish an item, also update its status in [PLAN.md](PLAN.md).
- Reference IDs in commit messages and PR titles, for example `feat(TASK-1): today's focus picker`.

**Definition of done (every item)**

- [ ] Works offline (phase one is offline-first; see `F-3`).
- [ ] Electron-specific calls go through the platform layer (see `F-1`), not directly from pages or services.
- [ ] Any new AI tool is registered in the tool list (see `F-2`).
- [ ] Design brief written for the section, if the item is a section redesign (see `F-5`).
- [ ] Status updated in [PLAN.md](PLAN.md).

---

## M0: Foundations

Do these first. Several later items depend on them.

- [~] **F-1 Separate the Electron layer.** Services done (`src/platform/index.js`). App, Layout, Timer, TimerContext and MiniTimer now use it too. Still calling `window.electronAPI` directly: Settings (Alarms was removed, D-22). Finish before M1. Android later swaps the implementation only.
- [x] **F-4 Configurable AI endpoint.** Add an endpoint setting in `Settings.jsx`, stored in the existing settings context. Default points at local Ollama. (Decision D-5.)
- [x] **F-2 Tool registry (skeleton, `src/ai/tools.js`).** Create one file that lists the AI tools per section: tasks, focus, goals, habits, calendar, notes, diary, wellness. Start with names and parameter shapes only. Fill them in during M1.
- [~] **F-5 Design briefs.** Tasks, Focus, Goals, Habits, Calendar, Notes, Diary, Wellness, Profile & Settings done (`briefs/*.md`). Write one short brief per section in `docs/phase-one/briefs/` (one file per section). Each brief covers the psychology principle, the target behavior and the copy tone. Write the brief before the section's milestone starts.
- [ ] **F-3 Offline test pass.** Write a checklist in `docs/phase-one/OFFLINE_TESTS.md`: disconnect the network, then run each section's main flow. Repeat before each milestone is closed.

---

## M1: AI Core

- [ ] **AI-1 Connect to Ollama.** Call the local Ollama API through the endpoint from `F-4`. Handle "Ollama not running" gracefully (show a message, do not crash).
- [ ] **Q-2 Model choice.** Test Llama 3.2 against Llama 3.1 for tool calling using the same 10 prompts. Record results in `docs/phase-one/MODEL_TEST.md`. Choosing the default is `Deferred` (Q-2).
- [ ] **AI-2 Tools for every section.** Implement the tools registered in `F-2`. Each tool reads or changes one kind of data through the platform layer (`F-1`).
- [ ] **Action confirmation pattern.** Any AI action that changes data shows a confirmation first. Build one reusable component. Voice (`VA-1`) and chat both use it.

---

## M2: Voice Assistant

- [ ] **VA-1 Voice assistant.** Speech input, intent handling through the `AI-2` tools, and the confirmation step from M1. Speech engine choice is `Deferred` (Q-5).

---

## M3: Task Assistant and Goals Planner

- [ ] **TA-1 Task assistant flow.** Describe, then three or four clarifying questions, then schedule, then subtasks, then how-to descriptions. The architecture is already designed. Fit it into the app; do not redesign it.
- [ ] **GOAL-1 AI goal planner.** Lives in Goals (`Goals.jsx`, `GoalDetails.jsx`). The user describes a goal, answers questions, and gets a schedule plus subtasks with how-to guides.
- [~] **GOAL-2 Send subtasks to Tasks.** The AI sends subtasks to Tasks and tracks progress. Goals plans; Tasks does (D-7). Manual part done 2026-12-01: each goal step has "→ Tasks" (task lands in a list named after the goal), and a step ticks itself when its task is done. AI part waits for GOAL-1.
- [~] **TASK-4 Receive subtasks.** Subtasks from Goals appear in the kanban board (`TasksContext.jsx`, `TaskWindow.jsx`). Steps sent by hand already arrive (in the goal's list); AI-sent ones wait for GOAL-2.
- [x] **GOAL-5 Goal covers.** Done 2026-12-10. The cover is the background of the goal header card (theme-made scrim, "Cover" button), plus a slim crop on goal cards. 12 built-in code-drawn scenes, a default picked from the goal id, upload (renderer resize, 200 KB cap), focal point, remove. New columns `goals.cover`, `goals.cover_pos`. **Owner step:** run `docs/phase-one/migrations/2026-12-10_goal_covers.sql` in Supabase to sync covers; until then they stay on the PC and sync is unaffected.
- [x] **GOAL-4 Goals date and estimate controls.** Done 2026-12-10. Goal target date, milestone dates and step due dates use `DateTimePicker` (mode date); the step estimate is `goals/EstimateChip` (ActionMenu). No native date inputs or selects remain in `components/goals`.
- [x] **GOAL-3 Goals & Projects redesign (F-5 brief).** Done 2026-12-01. Brief: `briefs/goals.md`. Active / Someday / Achieved, momentum strip, cards + timeline, guided new-goal flow, journey path with milestones and steps, pace forecast, logbook. Team slots (avatars, assignee, People, "With friends") shown as "just you" until phase two.
- [~] **CAL-1 Calendar blocks.** Tasks the AI schedules for a goal appear as task blocks on their days (`Calendar.jsx`). Groundwork done 2026-12-01: tasks have `planned_start`/`planned_minutes` and show as blocks; goal steps dragged onto the grid become planned tasks. The AI part waits for GOAL-1.
- [x] **CAL-3 Calendar redesign (F-5 brief).** Done 2026-12-01. Brief: `briefs/calendar.md`. Day/Week time grid, Month, Agenda; layers (events, tasks, goals, habits, focus, holidays); drag to plan/move/resize; To plan panel with offline Find a time (CAL-2 basic); day load vs working hours; planned vs actual focus; rest blocks; weekly big-rocks planner; plain-words quick add; real `events` table (old Event/Meeting tasks moved once).

---

## M4: Tasks and Focus

- [x] **TASK-1 Today's Focus shopping cart.** Starts empty. Add opens a popup listing tasks from all folders with checkboxes. Ticked tasks go into Today's Focus (D-8). Done 2026-11-30: per-day `focus_date`, all-categories picker, carry-over prompt. Brief: `briefs/tasks.md`.
- [x] **TASK-2 Limit nudge.** A gentle nudge when the task list passes five or six tasks. Done 2026-11-30: soft limit 5 in the picker, plus smart nudges by priority, due time and estimate (`src/utils/taskInsights.js`).
- [x] **TASK-3 Done list.** A done list next to the to-do list. Also closes `RIT-4`. Done 2026-11-30: "Done today" from the new `task_completions` log, which survives auto-delete.
- [x] **Tasks page redesign (F-5 brief).** Removed Quick Actions, Create Event, Category Overview and pin, the Notes icon and the old stats. Added the progress panel, category cards and the estimate prompt on every new task.
- [x] **FOCUS-1 Distraction parking lot.** A one-tap quick-capture box in Focus Time. Done 2026-11-30.
- [x] **FOCUS-2 Task beside the timer.** Task picker, estimate-based duration, "Did you finish it?". Done 2026-11-30.
- [x] **FOCUS-3 Hourglass redesign + session records** (D-20, D-21). Done 2026-11-30. Brief: `briefs/focus.md`.
- [x] **FOCUS-4 Session end redesign.** Calm end card (overlay, inline, mini), WebAudio chime, honest ledger reward line, folds into a header chip after 10 idle minutes. Done 2026-12-04. Brief: `briefs/session-end.md`.
- [x] **TASK-5 Kanban drag.** Done 2026-12-05. Brief: `briefs/desktop-polish.md`. Overlay portaled to `document.body`, `pointerWithin` then `rectIntersection`, whole column droppable, target column highlighted.
- [x] **TASK-6 Attention cue.** Done 2026-12-05. Amber breathing glow and a bobbing calendar badge on the "N tasks need a new date" button only; "Not now" in `app_meta` `attention_snooze`.
- [x] **TASK-7 Minimized windows dock.** Done 2026-12-05. Floating pill dock (`TaskDock.jsx`, `tk-dock-`): hover preview, restore animation, toolbar keys.
- [x] **SYNC-2 Sync everything personal.** Done 2026-12-05. `services/syncedStore.js` over `app_meta` `state:*` rows: profile, theme, categories, focus goal/length/history, parking lot, some calendar/habit/wellness choices. Check: `node scripts/check-synced-store.mjs`.
- [x] **TASK-8 Task windows stay grabbable.** Done 2026-12-05. Clamped below the header, positions per launch (sessionStorage), repaired on resize, z-index above the header.
- [x] **TASK-9 Quick capture on Tasks.** Done 2026-12-08. Brief: `briefs/delight-round.md`. `QuickCapture.jsx`: Enter adds, Shift+Enter adds to Today's focus, quick-add parser, category chip, Undo.
- [x] **TASK-10 Date-and-time picker.** Done 2026-12-08. `components/DateTimePicker.jsx` replaces the native input in New task and Reschedule; stored format unchanged.
- [x] **TASK-11 Category chooser.** Done 2026-12-10. `components/tasks/CategoryChooser.jsx` replaces the one-line scrolling chips in New task and Create a task from a note.
- [x] **UI-4 Icons and calendar polish.** Done 2026-12-05. Brief: `briefs/desktop-polish.md`. `CategoryIcon` + `data/categoryIcons.js` (`"lucide:Name"`, old emoji still render), icon grid with search and colour row, `SproutIcon`; calendar: one toolbar, now line, cascade/side-by-side overlaps, 22 px minimum blocks, "+N more", month legend, collapsible side panel.
- [x] **DASH-1 follow-up: same frame at every hour.** Done 2026-12-05. Fluid gutters, fixed-height Now card (header / body / strip rows), one-line why and title, 1:1 grid. Now card is 416 px at every moment.
- [x] **TASK-5/TASK-7 follow-ups.** Done 2026-12-05. Priority chip press now starts a drag after 4 px (plain click still changes priority); dock chips use `CategoryIcon`.

---

## M5: Habits

- [x] **HABIT-1 Intro slides.** Skippable slides on habit psychology: what a habit is, how habits form, good versus bad, replacing rather than deleting. Done 2026-12-01 (`HabitIntro.jsx`; first visit, reopen from "How habits work").
- [~] **HABIT-2 AI habit builder.** Asks about the goal, why it matters, and when and where the habit happens. Manual guided builder done 2026-12-01 (identity, tiny version, cue, schedule, goal link); "Build with AI" button waits for the AI.
- [~] **HABIT-3 Bad-habit guard.** Users cannot create or track a bad habit (D-10). If one is described, the AI guides to a replacement. Offline "Break a bad habit" path done 2026-12-01: the urge becomes the cue, only the replacement is saved. AI conversation later.
- [x] **HABIT-4 Suggestions.** Habit stacking, a two-minute starter version, cue setup, identity framing. Done 2026-12-01 in the builder, plus a 12-habit offline library.
- [x] **HABIT-5 Habits redesign (F-5 brief).** Done 2026-12-01. Brief: `briefs/habits.md`. Today by time of day, never-miss-twice streaks, habit strength (~66 days), rest days, pause/archive, year heatmap, insights, weekly review, fresh starts, goal links, partner slot (Soon). Reminders wait for NOTIF-1.
- [x] **FOCUS-5 Focus companion lines.** Done 2026-12-05. Brief: `briefs/focus-words.md`. `FocusLine` replaces `Quote.jsx` (removed); mini timer uses the short variant; nudges rewritten (one per interval, no emoji); setting Show focus lines (syncs).
- [x] **HABIT-7 Habit suggestions refresh.** Done 2026-12-05. Brief: `briefs/focus-words.md`. Identity chips grouped and context-first with More ideas; starter library and replacements refreshed.
- [x] **HABIT-8 Calmer habit check-in.** Done 2026-12-10. Brief: `briefs/habits.md`. Check ring with strength arc, quiet Did more chip, identity line, calm missed and rest states.
- [x] **HABIT-9 Clear Check in button.** Done 2026-12-10. Brief: `briefs/habits.md`. Row gets a "Check in" button (Done, hover Undo), smaller Did more, ring aria-hidden but still clickable, small Check in on "Not today" rows.
- [x] **HABIT-6 Habit idea cards.** Done 2026-12-04. Brief: `briefs/celebrations.md`. Four idea cards on Habits (collapsible, auto-collapsed at 3+ habits) and a reader; replaces the HABIT-1 slides (`HabitIntro.jsx` removed). Smoke flow 6 updated.

---

## M6: Notes and Diary

Notes:

- [x] **NOTE-1 Docs-style editor.** Minimal and familiar, like Google Docs or Word. Done 2026-12-01: TipTap editor, toolbar, typing shortcuts, "/" menu, templates, autosave, focus mode.
- [x] **NOTE-2 Drawing space.** Paint or write with the cursor. Done 2026-12-01: sketch pad (pen with pressure, highlighter, eraser, undo), as a block in notes or a sketch note.
- [x] **NOTE-3 Links.** Link notes to tasks and goals. Done 2026-12-01: `note_links` (task, goal, event), goal page Notes section, Calendar "Take notes", `[[` note links with "Mentioned in", checklist line → Task.
- [x] **NOTE-4 Quick capture.** Capture in under two seconds. Done 2026-12-01: capture bar → Inbox.
- [x] **NOTE-5 Global hotkey.** Opens a tiny capture box from anywhere, even when minimized. Register in `main.js`. Done 2026-12-01: Ctrl+Shift+Space (changeable in Notes), always-on-top capture window kept hidden between uses.
- [ ] **NOTE-6 Voice capture.** Depends on `VA-1`.
- [~] **NOTE-7 Inbox and AI sorting.** One unsorted inbox. AI tags captures and suggests links. Depends on `AI-2`. Inbox + manual "Sort the inbox" flow done 2026-12-01; AI sorting waits for AI-2.
- [x] **NOTE-8 Labels.** Google Keep style. Each label is a folder view. Done 2026-12-01, plus note colors, pins, List/Board views, Archive, 30-day Trash.
- [x] **NOTE-9 Long links in note cards.** Done 2026-12-08. URLs shown as domain plus an ellipsis, long words wrap.
- [x] **NOTE-10 Note colour picker fix.** Done 2026-12-08. Swatch fill lost to `.nt-pop > button`; nine swatches, tooltips, keyboard, tinted cards.
- [x] **NOTE-11 Notes and tasks, linked.** Done 2026-12-08. Tasks panel in the note toolbar, create a task from a note, note count on tasks. Reuses `note_links` (no new table).
- [x] **NOTE-12 Note to PDF.** Done 2026-12-08. Toolbar "Export as PDF"; shared engine `platform.exportPdf` (`pdf.cjs`).
- [x] **NOTE-13 Spellcheck setting.** Done 2026-12-10. Off by default; Settings > General > "Underline spelling mistakes" (`writing.spellcheck`) toggles live in Notes, Diary and the capture window.
- [x] **NOTE-14 Notes list polish.** Done 2026-12-10. Fixed the sideways scroll (flex button row sized to its max-content; now `min-width: 0` and no x-overflow), truncated titles with tooltip, title/pin/date/preview/tags aligned, one colour bar on rows and cards, calmer search and quick-capture fields. Smoke f08 asserts no overflow.

Diary:

- [x] **DIARY-1 Privacy lock.** Done 2026-12-01: PIN + AES-GCM encryption (WebCrypto), one-time recovery code, auto-lock on idle and on minimize, change PIN, turn off.
- [ ] **DIARY-2 Voice entries.** Depends on `VA-1`.
- [x] **DIARY-3 Photo stickers.** Turn photos into stickers for entries. Done 2026-12-01: photo → circle/rounded/heart/star cut-out with a white border; drag, resize, rotate on the page.
- [~] **DIARY-4 Sticker shop.** Bought with coins (`MOM-3`). Include a few free starter stickers. Build after M7 coins exist. Free starter pack (20) done 2026-12-01; shop button shown as Soon.
- [x] **DIARY-5 Diary redesign (F-5 brief).** Done 2026-12-01. Brief: `briefs/diary.md`. Formats (free, daily prompt, gratitude, evening review, check-in), mood 1–5 + emotion words + tags, "That day in Shuuchuu", Year in Pixels, trend, better-days hints, On this day, days written, gentle support card, export (.md/.html).
- [x] **DIARY-6 More stickers.** Done 2026-12-08. 48 drawn SVG stickers in 6 groups, tabs and search in the tray.
- [x] **DIARY-7 Diary as a real journal (PDF).** Done 2026-12-08. Cover, ruled cream pages, handwritten date, drawn mood, stickers, page numbers, Print-friendly toggle.
- [x] **DIARY-8 Diary blank entries: data-loss guard and sync recovery.** Done 2026-12-10. Locked/broken entries open a read-only panel and are never saved over or deleted (`diaryService.assertOpenable`); a vault replaced by sync locks the diary and asks for the new PIN; orphan locked rows show a Sync now banner; the "PIN from your other device" form is in a banner and on the panel; `diary_vault` is pulled before `diary_entries`. Release note: entries that were edited while they showed blank (before this fix) cannot be recovered without a backup.
- [x] **DIARY-9 Diary PIN offers between PCs.** Done 2026-12-10. A PC in a vault conflict publishes its vault as a sealed offer (`diary_vault_offer:<device>` in app_meta, passphrase envelope); the other PC shows a PIN box (banner and Can't-open panel), adopts it and its vault wins over the older cloud one. Check: `node scripts/check-sync-engine.mjs` (5c). Needs the new build on both PCs.
- [x] **UI-6 One themed scrollbar + journey strip.** Done 2026-12-10. Global `::-webkit-scrollbar` rules and tokens in `index.css`; removed the `scrollbar-width` declarations that made Chromium 121+ ignore them (goals, momentum, notes, tasks). `JourneyPath.jsx` got edge fades, arrows and centring on "You are here".
- [x] **UI-5 App sounds (with FOCUS-7).** Done 2026-12-08. One `services/sound.js` (WebAudio, notes in `data/soundKit.js`), Settings > Sound with per-category toggles and "Play a sample", quiet hours, focus-session silence, 150 ms rate limit. FOCUS-7: new catchy timer-end ta-da plus sparkle.
- [x] **FOCUS-10 Lo-fi focus beats.** Done 2026-12-11. Brief: `briefs/lofi-music.md`. Eight procedural lo-fi tracks (WebAudio, offline, never repeat the same way) plus the 4 ambient sounds; no audio files ship (the three unlicensed `public/music` files were deleted; no CC0 slot, by decision). Pure planner (`utils/lofiPlan.js`), recipes (`data/lofiTracks.js`), engine (`services/lofiEngine.js`), calibrated loudness, grouped picker (Lo-fi beats, Ambient, Yours) on the Focus page and in Settings > Focus & breaks. Checks: `node scripts/check-lofi-plan.mjs`. Smoke 4 and 13 cover it.
- [x] **FOCUS-9 Built-in focus soundscapes.** Done 2026-12-10. Soft rain is the default, plus Brown noise, Warm drone and Lo-fi pad (WebAudio, offline) and the user's MP3s. Focus page music card: track picker, volume slider, live status. Settings > Focus & breaks: Focus sound radio list (Built-in / Yours) and Music volume. Smoke 4 and 13 cover it.
- [x] **FOCUS-8 Session-end card on every page.** Done 2026-12-10. Portalled to body above modals and task windows, Esc/Tab owned by the card, fold timer counts only attended time, folds to the header chip when leaving /focus. Smoke 4 covers it.
- [x] **FOCUS-6 Focus line card.** Done 2026-12-08. Soft glass card under the dial with a moment icon; 11 to 14 new warmer lines per moment; refreshed mini timer set.
- [x] **PROF-1 Animated mascots.** Done 2026-12-08. 12 code-drawn SVG mascots, value `mascot:<id>`, one `Avatar` component for header, sidebar, profile, picker and Settings.

---

## M7: Wellness

- [ ] **WELL-1 Articles with read-aloud.** Five to six minute reads. Read button sends text to the assistant's voice output. Depends on Q-5 (`Deferred`).
- [ ] **WELL-2 Read-later bookmarks.**
- [~] **WELL-3 Eye rest engine.** Prompts a two to three minute rest after long focus sessions. Focus Time part done (2-minute rest after 45+ minute sessions); Wellness reminders still to do.
- [ ] **WELL-4 Wind-down mode.** Off by default. Enabled in Settings.
- [x] **WELL-5 Evening routine remembers its progress.** Per-day state (syncedStore `evening_routine`), saved top 3 with Edit and no duplicate tasks, Back to evening routine from the Diary, deep link opens today's evening entry, "You picked these last night" in Arrival.
- [x] **WELL-6 Natural read-aloud voice.** Kokoro narration pre-rendered offline (`node scripts/render-narration.mjs`), played per block with highlight; tuned system voice as fallback; Settings > Focus > Read-aloud voice. Resolves Q-5 for read-aloud.

---

## M8: Momentum and Game Economy

Order matters here: economy rules first, then games.

- [x] **MOM-1 Progress dashboard.** Done 2026-12-01 (Momentum page, brief `briefs/momentum.md`). Logs and reward timeline showing points needed for each reward.
- [x] **MOM-2 Badges.** Done 2026-12-01 (23 collectible cards, 4 rarities). Collectible-card style. Unlocked by tasks, focus sessions and habits.
- [x] **MOM-3 Coins.** Done 2026-12-01 (reward engine `services/rewardService.js`; plus quests, XP levels, lucky finds). Earned from MOM-2 actions. Spent on games and stickers.
- [x] **ANTI-1 Minimum effort rules.** Example: minimum focus time before coins are earned.
- [x] **ANTI-2 Daily coin cap.** 60 a day.
- [x] **ANTI-3 Task quality checks.**
- [x] **ANTI-4 Diminishing returns** on repeated trivial actions.
- [~] **ANTI-5 Tamper-resistant reward records.** Local hash-chained ledger done (tamper-evident). Local for phase one. Server-side comes with `REL-1`.
- [x] **MOM-4 Economy balance.** Done 2026-12-01: `ECONOMY.md`. Small items affordable every day or two. Bigger items take a week or more. Write the numbers in `docs/phase-one/ECONOMY.md`.
- [x] **MOM-5 Activity log by date.** Done 2026-12-05. Grouped by day (map), newest first, day totals, sticky headers, "Show older" by 7 days.
- [x] **MOM-6 More daily quests and weekly missions.** Done 2026-12-08. 20 daily, 9 weekly (1 or 2 a week), real-activity stats in `utils/rewardStats.js`, claims re-verified.
- [x] **MOM-7 More achievement cards.** Done 2026-12-08. 55 badges in 9 groups, code-drawn emblems, collection filters, sort and next-up row.
- [x] **MOM-8 Streak card comes alive + "since last time" reveal.** Card done 2026-12-10: flame flicker, heat-scaled glow, 7-day ember row, one-time ignite (`ignite` prop on `StreakCard`), reduced motion and hidden tab respected. Reveal done 2026-12-10: `components/momentum/Reveal.jsx` + `utils/revealRules.js`: streak ignite and count-up (first view of the day), XP ring fill with level-up bell, badge crates (max 3, then a grid), skippable, static summary under reduced motion, setting `momentum.reveals` (Settings > Sections > Reveal moments), sounds chestOpen, cardReveal, xpFill, levelUp, streakIgnite. Momentum page only, no coins.
- [x] **MOM-9 Tighter Momentum top cards.** Done 2026-12-10. One flat three-column row; chips for today's XP (display only), next badge and next shop item; explainer moved to a tooltip; breakpoints 1180 / 700 / 520.
- [x] **GAME-3 Camera you can move (garden and room).** Done 2026-12-08. Free rotation, pan, zoom, camera pill and keys, drag is not a click.
- [x] **GAME-4 Remember the camera (garden and room).** Done 2026-12-10. `CameraRig` `persistKey`: view saved to localStorage (`game_camera_garden`, `game_camera_room`), validated and clamped on load, Reset goes home. Smoke 11 covers it.
- [x] **GAME-5 Pressed-flower album (garden).** Done 2026-12-10, replaced by GAME-6 below.
- [x] **GAME-6 Pick a flower into a basket, vase in the room.** Done 2026-12-10. Pick tool (key 4) and Basket tab replace Press and Album: a bloom goes into the basket as a vase, the plant regrows from Leafy (35% of its grow time), the vase is placed on the Cozy room floor (`?place=`, From your garden, put away). Old album pages migrate to the basket. No coins or seeds. Smoke 11 covers it.
- [x] **STREAK-1 Streak freeze.**
- [x] **STREAK-2 Welcome-back message and restart bonus.**
- [~] **GAME-1 Cozy room builder.** First version done 2026-12-01 (`src/pages/CozyRoom.jsx`, `components/room/`). Next: swap in a CC0 model pack, more items, grow beyond two rooms. Format decided: 3D low-poly, fixed angled camera (D-24).
- [~] **GAME-2 Virtual garden.** G0 (games hub, shared shell) and G1 (garden core with sunshine) done 2026-12-04: `src/pages/CozyGarden.jsx`, `components/garden/`, `components/game/`. Next, G2: rare colours, decor set, patches 3 to 5, Breathe mode, ambient sound (off by default), rain days, remaining species. Then G3: fence, automatic watering, farmhouse, garden helper, seasonal palette. Brief: `docs/phase-one/briefs/garden.md`.

---

## M9: Weekly Recap and Personal Assistant

- [ ] **RECAP-1 Weekly overview.** Hours focused, tasks done, accomplishments.
- [ ] **RECAP-2 Optional reflection.** After a task, skippable, with a voice-note option. Never blocks finishing a task.
- [ ] **RECAP-3 Weekly story.** The AI writes a motivating summary of what the user faced and overcame.
- [ ] **ASST-1 Personality.** Calm, cheerful or tough-love.
- [ ] **ASST-2 Context awareness.** Tasks, streaks and mood.
- [ ] **ASST-3 Proactive check-ins.** Morning plan and evening wind-down.
- [ ] **ASST-4 Daily mood check-in.** Feeds RECAP-3.
- [ ] **ASST-5 Memory.** Remembers what the user shared.
- [ ] **ASST-6 Honest boundaries.** Encourages real-life connections. Suggests professional help when needed.

Assistant name is `Deferred` (Q-1).

---

## M10: Notifications and Daily Rituals

- [ ] **NOTIF-1 Timing detection.** Extend `NotificationService.js` from generic messages to real timing: tasks due soon, habit times, calendar items.
- [ ] **NOTIF-2 Caps and quiet hours.** Daily cap on nudges. Quiet hours in Settings.
- [ ] **NOTIF-3 Friendly messages.** Written by the assistant (`ASST`).
- [x] **RIT-1 Morning planning ritual.** Short prompt to pick the top three priorities. Done 2026-12-04 via ARR-1 (the Plan and Begin Arrival).
- [x] **RIT-2 Evening review.** Two minutes on what went well. Done 2026-12-04 via ARR-1 (the Close Arrival: done list, move the rest to tomorrow, one line saved to the Diary).
- [x] **ARR-1 Arrival redesign (F-5 brief).** Done 2026-12-04 (D-28). Brief: `briefs/arrival.md`. Replaces the three startup popups. Once a day, on the first time the window is shown; modes Fresh start / Plan / Begin / Close; breath, identity line, one tip a day (pool of 20). Settings > General > When the app opens (Every day / Weekdays only / Off, toggles, Preview). `src/components/arrival/`, `src/utils/arrivalRules.js`, `src/services/dayRitual.js` (shared with the Dashboard's Close your day). Old `startup.whoAmI/briefing/focusRules` settings migrate (all off = Arrival off). Not click-tested.
- [ ] **RIT-3 Energy-aware scheduling.** Users mark their best focus times. The AI schedules hard work then.
- [ ] **RIT-4 Done list.** Already closed by TASK-3.

---

## M11: Settings and Platform

- [x] **SET-2 Customizable shortcuts.** Users choose which keys trigger which action. Extends `useKeyboardShortcuts.js`. Done 2026-12-01 in Settings > Keyboard (key recorder, conflict warning, reset).
- [x] **SET-1 Backup and restore.** Fixed 2026-12-01: real file backup/restore (tables + profile + settings), safety copy before restore, hostile files ignored.
- [x] **SET-5 Settings redesign (F-5 brief).** Done 2026-12-01. Brief: `briefs/profile-settings.md`. Search, 8 groups, changed marks, reset + Undo, accent themes, quiet hours, start with Windows, optional startup popups.
- [x] **SET-6 Profile redesign.** Done 2026-12-01. Identity card, year ribbon, lifetime totals, what works for you, your why, phase-two slots (Soon).
- [ ] **SET-7 Theme packs.** Full looks inspired by moods from film, series and anime (backgrounds, fonts, sounds). Accent themes are done; see D-23.
- [x] **SET-8 Header menus redesign.** Done 2026-12-01. Notification bell + panel, profile pill + menu.
- [x] **NAV-1 Sidebar redesign.** Done 2026-12-04. Brief: `briefs/sidebar.md`. Slim rail with hover-intent overlay, pin, Always expanded and Auto-hide modes (Settings > General), grouped items, soft signal dots (opt-in counts), live Focus ring, identity footer, Ctrl+B / Ctrl+1 to 9 / arrow keys, drawer under 720 px. `src/layouts/Sidebar.jsx`, `sidebar.css`, `navItems.js`, `useNavSignals.js`, `src/utils/navSignals.js`. Not click-tested.
- [x] **BRAND-1 Wordmark and app icons.** Done 2026-12-04. Brief: `briefs/header-brand.md`. `Wordmark.jsx` (growing h on the rail, wordmark expanded), Monoton removed, fonts bundled with `@fontsource` (offline), `npm run icons` builds `assets/icon.png`, `icon.ico`, `tray.png`, `tray@2x.png`; `public/favicon.svg`; electron-builder `win.icon`. Still to check by hand: the icon in a real installer build.
- [x] **NAV-2 Slim header and command palette.** Done 2026-12-04. Brief: `briefs/header-brand.md`. 56 px transparent header with page title or trail, "Search or jump to…" (Ctrl+K, not inside editors) opening a palette (Go to, Do, Settings rows by keyword; deep links `/tasks?new=1`, `/notes?capture=1`, `/diary?new=free`, `/settings?row=<id>`), coin and timer pills only when the sidebar is hidden, bell with a soft dot, 28 px avatar menu. `src/layouts/Header.jsx`, `CommandPalette.jsx`, `header.css`.
- [x] **SET-9 Settings saved signal.** Done 2026-12-05. Per-row "Saved" tick, no changed dot, per-row "Reset to default" in a hover "...".
- [x] **UI-1 Dialogs, confirmations and undo.** Done 2026-12-04. Brief: `briefs/dialogs.md`. Modal v2 (same API), `ConfirmDialog` + `useConfirm()` (`context/ConfirmContext.jsx`, mounted in `App.jsx`), `deleteWithUndo` (`utils/undo.js`) with row capture and restore (`services/restoreService.js`), restyled toasts (bottom-centre, 6 s line, hover pauses), `--danger` token. Undo for task, empty category, event, rest block, note label, note link, note to Trash, sticker, sketch clear, milestone, step, playlist track, idea, remove from today. Confirm for goal, habit, diary entry, category with tasks (Move tasks to), delete note forever, empty Trash, restore from a backup, repeating events (3 choices). Category limit is an inline note. Left for later: undo for the parked thought in Focus Time.
- [x] **UI-2 Action menus.** Done 2026-12-04. Brief: `briefs/menus.md`. `components/ActionMenu.jsx` + `actionMenu.css` (am- prefix) replace the Tasks context menu and the `.gl-menu` popover; `goals/Menu.jsx` is now a thin wrapper (Goals, Habits, milestones). Tasks: same menu from the "..." button and right-click on category cards and on task cards in board, cards and list views. Left for later: Edit… (needs a task edit mode), Rename… and Change icon… for categories.
- [x] **UI-3 Quiet celebrations.** Done 2026-12-04. Brief: `briefs/celebrations.md`. Toasts for small wins, one moment card for goal achieved and habit milestone; coin GIF and full-screen popup removed. Smoke flows 3 and 5 check the toast and the card.
- [x] **EXT-1 Extensions page, Coming soon.** Done 2026-12-04. Brief: `briefs/extensions.md`. `/extensions`, sidebar item with a "Soon" pill (hide it in Settings > Sections), 8 extensions on 3 shelves, "I'd use this" toggle, suggestion box; choices saved locally in the new `app_meta` table (in backups). `src/pages/Extensions.jsx`, `src/components/extensions/`, `src/data/extensions.js`.
- [~] **EXT-2 Extension manifest contract.** Designed 2026-12-04 (brief only, in `briefs/extensions.md`); no code. The working extension system stays in later phases.
- [x] **DASH-1 Dashboard redesign ("Today").** Done 2026-12-01. Brief: `briefs/dashboard.md`. Now card, day strip, today's three, habits, focus progress, goal next steps, wellness, quick capture, Close your day, Customize.
- [ ] **SET-3 Global search.** Across tasks, notes, diary and habits.
- [x] **SET-4 Onboarding tour. LAST item of phase one.** Done: Welcome + 7-stop Quick tour in `src/components/onboarding/` (brief: `docs/phase-one/briefs/beta-release.md`, Step 1). Replay from Settings, command palette; existing users get a one-time toast. Must coordinate with Arrival (ARR-1): on day one the tour runs first and Arrival waits until the next day.

---

- [x] **REL-0 Friends beta build.** Step 1 Welcome + Tour, step 2 smoke tests and fixes, step 3 slim down and build: done. Installer `dist/Shuuchuu-Setup-0.9.0-beta.1.exe` (69.5 MB, was 178.0 MB) plus `dist/INSTALL.txt`; the installed app passes the smoke suite (`npm run test:smoke -- --exe <path>`). Brief: `briefs/beta-release.md`. Report: `BETA_TEST_REPORT.md` (Step 3 results).
- [x] **SYNC-1 Cloud sync (optional).** Brief: `briefs/cloud-sync.md`. Step 1 cloud setup done 2026-12-05 (Supabase project `jmplqgwojpnszvpslshd`, 31 tables with RLS, `src/config/cloud.js`, `SUPABASE_SETUP.md`). Step 2 local change tracking done 2026-12-05 (`database.cjs` triggers, `sync_outbox`, `sync_state`, `scripts/check-sync-tracking.mjs`). Step 3 accounts (AUTH-1) done 2026-12-05. Step 4 done 2026-12-05: sync engine (4a-1, 4a-2), header sync indicator, Settings Account & sync, diary passphrase, sign-out choices (4b), smoke flow f18. Left: the user tries a real sign-up and reset email; Step 5 installer only after the user confirms (web app first).
- [x] **AUTH-1 Optional account.** Done 2026-12-05: `auth.cjs` (supabase-js, session encrypted with `safeStorage`), Account sheet (sign in, create account, 6-digit code, forgot password), Settings > Account & sync, avatar menu, command palette, Welcome link, smoke flow `f17-account`. Brief Section 9. Still to do by hand: try a real sign-up and a real reset email.

## M-SOC: Grove (phase two)

Brief: `briefs/friends.md`. Decisions: D-2 (amended), D-30 to D-32. Cloud work only after the owner approves it. No coins for social actions.

- [x] **SOC-1 Cloud schema.** `migrations/2026-12-11_grove.sql` applied by the owner on 2026-12-11 and verified (13 tables, RLS on all, 22 policies, 30 functions, anon has nothing); `scripts/check-social-cloud.mjs` passed with 3 throwaway users.
- [x] **SOC-2 Social engine** in the main process (`social/`): skeleton with IPC `social:*`, platform `social`, cache, queue, offline states, fake backend. `node scripts/check-social-engine.mjs`.
- [x] **SOC-3 Grove card and grove code**, privacy settings.
- [x] **SOC-4 Grove page:** add by code, requests, block, person card.
- [x] **SOC-5 Bell and sidebar:** "From your grove", soft dot.
- [x] **SOC-6 Progress snapshot** (opted-in fields only).
- [x] **SOC-7 Leaves** (preset kudos).
- [x] **SOC-8 Habit buddies:** invite mutual friends (cap 4), accept into your own habit (prefilled builder or link one of yours), check-ins publish as done / more / rest, partner dots (14 days), together days (never down), leave keeps my habit. `node scripts/check-social-engine.mjs`, `node tests/smoke/run.mjs habit-buddies`.
- [x] **SOC-9 Shared-goal local layer** (`shared_id`, `done_by`, outbox, reward filters). `node scripts/check-sync-tracking.mjs`, `node scripts/check-social-engine.mjs` (two members, offline edits, last write wins, delete versus edit). Still for SOC-10: push/pull wiring in `social/engine.cjs`, `social/apply.cjs` mapping, fake-world goal tables.
- [x] **SOC-10 Shared goals.** Share from the wizard ("With friends") or a goal's People panel (confirm first), invite sheet (cap 8), members with roles, remove, Leave (keep a copy or remove from this PC), owner Stop sharing, ended banner with Keep a copy, assignee picker and "Assigned to you", done-by names, Shared chip and badge, logbook actor names, goal invites in the bell, removed toast, sign-out "N shared changes are not sent yet". Smoke `shared-goals` (f21); engine in WP-8a.
- [x] **SOC-11 Grove exits:** sign-out cleanup (shared goals leave this PC), Settings > Grove "Delete my Grove data" (typed confirm, gentler "Pause Grove instead": findable off, snapshot emptied, polling stopped; the cloud `social_forget_me` runs, then cache, queue, shared goals and habit links leave this PC), another account on the same PC drops the previous account's Grove data first. Dashboard "Team activity" stays "Soon" (optional card not built). `node scripts/check-social-engine.mjs`, `node tests/smoke/run.mjs shared-goals offline`.
- [x] **SOC-12 Shared task lists: Dropped** (D-32, D-7). Nothing to build.

## Before Public Release (after phase two)

These do not block phase one, but they must be done before the first public release (D-13).

- [ ] **REL-1 Backend server.** A small server the team owns. All AI calls go through it. (D-6) The team carries the hosted AI costs (D-27), so per-user rate limits may be needed later.
- [ ] **REL-2 Managed inference.** Switch to Groq with Llama 3.1 8B before release. Roughly $0.05 per million input tokens and $0.08 per million output tokens. Costs are carried by the team (D-27); consider per-user rate limits.
- [ ] **REL-3 Endpoint setting.** Already built in `F-4`. Confirm it works with the server URL.
- [x] **REL-4 Free versus paid AI features.** Resolved 2026-12-04 (D-27, Q-4): all features are free in phase one. Nothing to build.
- [ ] **REL-5 GPU hosting (later).** RunPod, serverless billing only. Revisit once usage is steady.

---

## After Phase One (not in scope now)

- [ ] Google Calendar sync (D-12).
- [ ] Working extension and plugin system (the Coming soon page, `EXT-1`, is done; the manifest contract, `EXT-2`, is designed only).
- [ ] Persona extensions: gym, student, doctor.
- [ ] Android app through Capacitor.
