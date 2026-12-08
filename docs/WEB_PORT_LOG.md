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

**Ported up to and including "2026-12-05 · DASH-1 follow-up · Today page spacing scale" (desktop commit 849c949), on 2026-12-06.** Everything listed below is in the web app (`D:\unknown\shuuchuu---webapp`). New entries go above this point; port them from here.

Web app layout, for the porting session: `src/platform/index.js` is the web build of the platform API; `src/platform/web/` holds the browser database (`database.js`, same schema and triggers as `database.cjs`), `auth.js` and the sync engine (`sync/*.js`, ESM ports of `sync/*.cjs`). A change to `database.cjs`, `auth.cjs` or `sync/*.cjs` must be repeated there by hand. Mobile layout rules live in web-only files; desktop CSS is copied over unchanged.

## Entries

<!-- New entries go here, newest first. Template:

### YYYY-MM-DD · ID · short title
- **What:** one or two lines on the user-visible change.
- **Files:** path, path, ...
- **Portable:** the parts that copy straight over (React, CSS, pure utils, data).
- **Desktop-only:** the parts behind Electron, with what to do on the web.
- **Web notes:** anything else the porting session must know (schema change, new setting key, migration).
-->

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
