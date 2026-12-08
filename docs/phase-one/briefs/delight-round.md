# Brief: delight round (2026-12-08)

**Status:** approved by the user on 2026-12-08, including four style decisions:
- Sounds: warm and playful.
- Avatars: code-drawn animated mascots.
- Diary PDF: a real journal page.
- Focus line: a card under the dial.

Plan by Opus, build by Sonnet, one agent at a time. After each item:
- Add an entry to `docs/WEB_PORT_LOG.md` (newest first, using the template).
- Update TODO.md and PLAN.md.
- Follow `handoff_frontend.md` (voice, tokens, motion, accessibility).

| ID | Item | Agent |
|---|---|---|
| TASK-9 | Quick capture on the Tasks page | A |
| TASK-10 | A real date-and-time picker for due dates (replaces the native input) | A |
| NOTE-9 | Note cards: long links wrap inside the card | A |
| NOTE-10 | Note colour picker fix | A |
| NOTE-11 | Link a note to tasks; create a task from a note | A |
| NOTE-12 | Export a note to PDF | B |
| DIARY-6 | More stickers | B |
| DIARY-7 | Diary PDF export as a real journal | B |
| UI-5 | App sounds (one sound kit, settings, notification sound) | C |
| FOCUS-6 | Focus line as a card under the dial, with new lines | C |
| FOCUS-7 | New timer-end sound (part of UI-5) | C |
| PROF-1 | 12 code-drawn animated mascot avatars | C |
| GAME-3 | Garden and room camera: rotate freely, move, reset | D |
| MOM-6 | More daily quests and weekly missions | D |
| MOM-7 | More achievement (badge) cards | D |

---

## Agent A: Tasks and Notes

### TASK-9: Quick capture on Tasks
- **Where:** a one-line capture field at the top of the Tasks page, above Today's focus, in the same style as the Notes "Quick capture to Inbox… press Enter" (dashed outline, inbox icon).
- **Typing:** type and press Enter to add a task. Reuse the quick-add parser in `utils/calendarInsights.js` for "tomorrow 10am", "fri" and "for 1h".
- **Category:** a small category chip at the right end (last used, or a picker). With no categories, the first capture asks for one (D-19: a task needs a category).
- **Estimate:** leave it "Not sure" (D-18 allows it).
- **Focus:** Shift+Enter also adds the task to Today's focus.
- **After adding:** an Undo toast, and the field stays focused.

### TASK-10: Date-and-time picker
**Today:** due date and time use a plain native `<input type="datetime-local">`, in the new-task modal, the editor and Reschedule. Replace every one with one shared component, `src/components/DateTimePicker.jsx` (+ `dateTimePicker.css`, `dtp-` prefix).
- **Shortcuts** on top: Today, Tomorrow, This weekend, Next week, No date.
- **Month grid:** week start from Settings, today ringed, the selected day filled with the accent, past days muted. Arrow keys move, PageUp and PageDown change the month.
- **Time row:** "No time" plus 30-minute chips around now, and a typed time field that accepts "9", "930", "9:30 pm" and "21:30". Honour 12h or 24h from Settings.
- **Summary:** a line at the bottom, "Due Tue, Dec 9 · 10:00 am", with Clear and Done.
- **Popover:** anchored and edge-aware; a bottom sheet under 640 px. Esc closes it.
- Keep the stored format exactly as it is today.

### NOTE-9: Links inside note cards
Long URLs overflow the card in the grid view (`Notes.jsx`, the card preview). Fix:
- `overflow-wrap: anywhere` on the preview text.
- Show URLs shortened: the domain plus "…", with the full URL in the `title`.
- Check the list view and the editor too.

### NOTE-10: Colour picker
The colour popover (`.nt-colors`, `Notes.jsx` around line 706) shows two empty circles in a wide box. Find the cause (likely the swatches don't get the `--gl-c` fill, or the flex layout breaks) and fix it.
- **Popover:** nine round swatches in one row (none, amber, coral, rose, violet, blue, teal, green, slate). Each has a tooltip with its name, an accent ring when selected, and arrow-key navigation. It closes on pick, not on mouse leave.
- **Card:** the chosen colour shows as a soft tint on the card and a coloured left edge, in both themes.

### NOTE-11: Notes and tasks, linked
- **Toolbar:** a "Tasks" button in the note toolbar opens a small panel.
  - It lists the linked tasks with their done state.
  - "Link a task" searches open tasks.
  - "Create a task from this note" takes the title from the note title (or the selected text), lets the person pick a category (create one inline if none exist), a due date (TASK-10 picker) and an estimate, then links the new task.
- **Task side:** a task with linked notes shows a small note icon with a count. Clicking it opens the note.
- **Storage:** a link table `note_task_links (note_id, task_id, created_at, updated_at)`.
  - Add it to `database.cjs`, the sync tables and the cloud schema, following the pattern of an existing link table.
  - It needs a Supabase migration: write the SQL in `docs/phase-one/SUPABASE_SETUP.md`, and do NOT apply it yourself. Opus applies it.
  - Or reuse an existing link mechanism if notes and tasks already have one. Check first.
- Deleting either side removes the link, not the other item.

## Agent B: PDF export and diary

**PDF engine (shared):**
- Add `platform.exportPdf({ html, suggestedName })`. The main process renders the HTML in a hidden `BrowserWindow` (offline, no network, with fonts bundled through `file://`), calls `webContents.printToPDF` (A4, background graphics on), and shows a save dialog. Add an IPC channel in `main.js` and `preload.js`.
- No new runtime dependency.
- Web note for the porting log: the web version uses `window.print()` with a print stylesheet.

### NOTE-12: Note to PDF
- "Export as PDF" goes in the note's "..." menu and toolbar.
- **Content:** the title, date, labels, the rendered body (headings, lists, checklists, code, quotes, links shown with their URL, images) and sketches (as SVG or PNG).
- **Look:** clean, Plus Jakarta Sans, a 20 mm margin, page numbers.

### DIARY-6: More stickers
`src/data/diaryData.js` and `components/diary/Stickers.jsx`: grow the set to about 48 stickers in 6 groups: moods, weather, food, activities, nature, little doodles.
- Drawn as inline SVG in the same style as the existing stickers.
- No emoji images, no downloaded art.
- Group tabs and search in the picker.

### DIARY-7: Diary as a real journal (PDF)
- **Entry points:** "Export" in the Diary page: the current entry, a date range, or everything.
- **Locked diary:** works only while unlocked. Locked entries are never exported, and nothing leaves the device except the file the person saves.
- **Cover:** the title "My diary", the person's name, the date range, and a soft drawn illustration.
- **Each page:**
  - Cream paper (`#fbf6ec`) with faint ruled lines and a red margin line.
  - A handwritten-style date header. Use a bundled OFL script font, and add the font file under `public/fonts` with its licence.
  - The mood shown as its drawn icon.
  - The entry text set on the lines.
  - The entry's stickers placed where they sit in the entry, slightly rotated like real stickers.
  - Page numbers at the bottom corner.
- **Layout:** one entry per page; long entries flow onto more pages.
- **Optional:** a "Print-friendly" toggle (white paper, no texture).

## Agent C: Sounds, Focus line, Avatars

### UI-5 and FOCUS-7: App sounds (warm and playful)
`src/services/sound.js`, made in code with WebAudio. No downloaded files. Extend the existing `utils/chime.js` or replace it.

**Character:** soft marimba and kalimba plucks (a sine with a fast decay, a little harmonic, a short reverb from a convolver made in code), warm and friendly, never harsh. Each sound is under 1.2 s except the timer end.

| Event | Sound |
|---|---|
| Timer start | Two rising plucks |
| Pause / resume | One soft tick / one soft lift |
| Timer end (FOCUS-7) | A catchy 3-note "ta-da" arpeggio plus a sparkle (about 1.8 s). It must be pleasant to hear many times a day. Break end: a softer two-note call |
| Habit check-in | A bright pluck |
| All habits done today | A short four-note run |
| Task complete | A pop |
| All of today's focus done | A small fanfare (three plucks plus a chord) |
| Goal step / goal achieved | A pluck / the moment-card chord |
| Quest claimed or coin | A short shimmer |
| Undo | A reverse blip |
| Notification (Habits, Today's focus, Goals) | A gentle two-tone chime |
| Error | A low soft thud (rarely) |

**Rules:**
- A central `play(name)`. Respect `soundEnabled` and `soundVolume`, both already settings.
- New setting rows under Settings → Sound: a per-category toggle (Focus, Wins, Notifications, Interface clicks; Interface clicks off by default) and a "Play a sample" button for each.
- **Silence:** no sounds in quiet hours, and none during a focus session except focus sounds.
- **Rate limit:** at most one sound per 150 ms, and never stack the same sound.
- Wire every event above at its existing call site. Celebrations go through `CelebrationContext`, and notifications through `NotificationService`.

### FOCUS-6: Focus line card
- **Move:** `FocusLine` moves from the top of the Focus page (near the header search) to a soft glass card centred under the hourglass dial: about 420 px wide, a radius of 14, a hairline border, a small lucide icon for the moment (Sprout for start, Waves for middle, Mountain for deep, Flag for end, ParkingCircle for parked, Pause for paused, Coffee for break), and the line in 14 px.
- **Behaviour (unchanged):** the same rules (`utils/focusLines.js`): a new line at most every 5 minutes, held while hovered, a 200 ms crossfade, static under reduced motion. The setting toggle still applies.
- **Lines:** rewrite `src/data/focusLines.js` in a warmer, more personal voice, still calm.
  - 10 or more per moment; use `{task}` where it helps.
  - Under 70 characters each.
  - No emoji, no exclamation marks, no famous quotes.
  - Examples: "One small step on *{task}*. That's the whole job." and "Your future self will thank you for these minutes."
- **Mini timer:** the short set gets refreshed too.

### PROF-1: 12 animated mascots
- **Where:** `src/components/profile/mascots/` holds one React SVG component per mascot. Each has a gentle loop of 2 to 4 s, in CSS, with transform and opacity only.
- **Set:** a blinking cat, a swaying sprout, a sleepy moon, a coffee cup with steam, a bouncing blob, a fox with a twitching ear, an owl that blinks, a bobbing whale, a flickering candle, a ticking hourglass, a cloud with rain, and a hopping bunny.
- **Style:** flat with soft shading, 2 to 4 colours, with the main colour following the accent (`currentColor` or `--primary-color`). Monoline details that match the brand.
- **Reduced motion:** static.
- **Picker:** add them to the avatar picker in `ProfileSheet.jsx` beside the existing GIF mascots, which still work.
- **Storage:** save the avatar as `"mascot:cat"`. Every place that shows the avatar (header, sidebar, profile, Arrival) renders through one `Avatar` component that understands image URLs, the old GIF ids and `mascot:*`. The value syncs through `syncedStore` like the profile.

## Agent D: Games and Momentum

### GAME-3: Camera you can move
**Today** (`components/game/scene/CameraRig.jsx`):
- The rotation is limited to ±0.65 rad (about ±37°).
- Pan is off.
- In the garden the controls are disabled while the water tool is active.

**Fix:**
- **Rotate:** freely through 360° by left-dragging empty ground (or the right button), with the polar limits kept.
- **Move:** pan with the right button, Shift+drag or a two-finger drag. Clamp the target to the island or room bounds so it never gets lost.
- **Zoom:** the wheel or a pinch, within the limits.
- **On-screen controls**, bottom right, as a small `gm-` pill: rotate left 90°, rotate right 90°, reset view, zoom in and out. Q and E rotate, R resets, + and − zoom.
- **Tools:** tool clicks (plant, water, place) still work. A drag beyond 4 px is a camera move, not a tool action, and the water tool no longer disables the camera.
- Keep render-on-demand: invalidate on change, so an idle game uses no GPU.
- **Same rig in the Cozy room.** Add a first-time coach mark: "Drag to turn, right-drag to move."

### MOM-6: More quests and missions
- **Daily quest pool:** grow it in `utils/rewardRules.js` to about 20 quests, with 3 shown per day, chosen deterministically by date and never the same set two days in a row.
  - Examples: focus for 50 minutes, two sessions of 25+ minutes, finish a high-priority task, check in every habit, plan tomorrow (Close your day), write a diary entry, capture three notes, do a Calm practice, move a goal step to done, schedule a task on the calendar, start a session before 10 am, take a real break after a session.
- **Weekly missions:** a pool of about 8, 1 or 2 per week. Examples: 5 active days, 10 focus hours, a perfect habit day 3 times, finish 3 goal steps.
- **Rewards:** each quest's stat must come from real activity tables (D-25), with no new reward path outside `rewardService`.
  - Daily quests keep 6 coins and 20 XP; weekly missions keep 20 coins and 80 XP.
  - Everything still passes the 60/day cap (rule 5). Update `ECONOMY.md`.
- **UI:** the Momentum quest cards get an icon per quest and a progress bar. Claimable ones get a soft accent glow (not the amber attention cue).

### MOM-7: More achievement cards
- **Badges:** grow the list (currently about 26) to about 50, in groups: Focus, Tasks, Habits, Goals, Notes and Diary, Wellness, Consistency, Explorer (tried each section), Seasonal (December, first week).
- **Card:** each badge card has a code-drawn emblem (SVG, in the badge-card style that exists), a name, a one-line "how", and a progress bar while locked. XP only, never coins (D-25).
- **Collection view:** filter by group, sort by nearly done, and a "next up" row with the three closest badges.
- Badges count all history (D-25). Make sure computing them stays fast (one pass over the stats).

---

## Rules for every agent
- **Read first:** `CLAUDE.md`, `handoff_frontend.md` and this brief.
- **Never:**
  - Touch `--win32-x64/`.
  - Commit.
  - Kill a process you didn't start.
  - Call `window.electronAPI` directly outside `src/platform/index.js`.
  - Pay coins outside `rewardService`, or skip the caps.
  - Send diary text anywhere except the file the person saves.
- **Edits:** at most about 200 lines per Write or Edit call. Prefer Edit.
- **Supabase:** do not run cloud migrations. Write the SQL into the docs and report it.
- **Test data:** use a temp data folder only (`SHUUCHUU_USER_DATA` + `SHUUCHUU_TEST=1`), never `%APPDATA%\focus-bro`.
- **Dev-server trap:** "504 Outdated Optimize Dep" means the dev server you started is stale. Stop it and rerun; it isn't a code bug.
- **Done when:**
  - `npx vite build` passes.
  - The relevant smoke flows pass (`npm run test:smoke -- <numbers>`). Update a flow only for UI you changed on purpose.
  - One screenshot pass of the changed screens in a scratchpad folder, which you look at.
  - A WEB_PORT_LOG entry per item.
