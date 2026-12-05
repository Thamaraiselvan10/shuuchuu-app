# Brief: desktop polish round (2026-12-05)

**Status:** approved by the user 2026-12-05, including four decisions (see each item). Plan by Opus, build by Sonnet, one agent at a time.
After each item, add an entry to `docs/WEB_PORT_LOG.md` (newest first, using the template there) and tick or add the item in TODO.md and PLAN.md.

| ID | Item | Agent |
|---|---|---|
| TASK-5 | Kanban drag: card follows the cursor, drops in the right column | A |
| SET-9 | Settings: clear "Saved" signal, no misleading dot | A |
| TASK-6 | Attention cue for tasks that need a date | A |
| TASK-7 | Minimized task windows: floating pill dock | A |
| MOM-5 | Activity log: every entry under its date | A |
| SYNC-2 | Sync everything personal (profile, theme, categories, focus) | B |
| UI-4 | Icons (tasks, new task, new category, habit sprout) and calendar polish | C |
| DASH-1 | Today page: fluid padding, same frame at every hour | C |

---

## TASK-5: Kanban drag (agent A)

**Bug:** dragging a card from To do to In progress in a category window (`src/components/TaskWindow.jsx`, around line 580):
- The floating card sits away from the cursor.
- It snaps to Done.

**Causes:**
1. `<DragOverlay>` is rendered inside `.tw`, which has a CSS `transform` (the `tw-open` animation and window positioning). A `position: fixed` overlay inside a transformed ancestor is placed relative to that ancestor, not the viewport, so it is offset from the cursor.
2. `collisionDetection={closestCorners}` measures from card corners. With wide columns it often picks the last column.

**Fix:**
- Render the DragOverlay through `createPortal(..., document.body)`.
- Use a collision function that tries `pointerWithin` first and falls back to `rectIntersection`. Drop on the column under the pointer.
- Make the whole column a droppable area, including the empty space below its cards.
- Highlight the target column while hovering (accent outline, soft tint).
- Keep the `PointerSensor` activation distance (about 4 px) so clicks still open the card.
- Check it with the window maximized, moved, and on a scrolled page.

## SET-9: Settings saved signal (agent A)

**Decision:** auto-save stays (no Save button).
- Remove the nav dot and the always-visible "Reset" link that appear whenever a value differs from its default (`changed` in `src/components/settings/settingsRows.jsx`).
- After any change, show a small inline "Saved" tick with a check icon next to the row for about 1.5 s (fade in and out; instant under reduced motion). Put one shared helper in `controls.jsx`.
- "Reset to default" moves into a small "..." on the row, shown on hover and focus, and only when `changed` is true.
- Keep the shortcut row's per-key reset as it is.
- The section nav shows no dot for changed values.

## TASK-6: Attention cue for tasks that need a date (agent A)

**Decision (revised by the user):** a soft pulse plus a floating badge, on **one control only**.
- **Where:** the "N tasks need a new date" button (`.tk-needdate`) in the "Your progress" panel, `src/components/tasks/ProgressPanel.jsx`. Not on task cards, the Today focus panel or the calendar side panel.
- **Look:**
  - The button gets a slow amber glow that breathes over 3 s (`box-shadow`, amber).
  - A small round calendar badge floats above its top-right corner and bobs 2 px. Clicking it does the same as the button (`onReschedule`).
- **When it stops:**
  - The button (and cue) only exist while at least one task needs a new date.
  - "Not now" (right-click the badge) quiets the motion and hides the badge until tomorrow; a static amber edge stays. Stored in `app_meta` key `attention_snooze` (synced).
- Under `prefers-reduced-motion`: no breathing or bobbing, only a static amber ring and the badge.

## TASK-7: Minimized task windows dock (agent A)

**Decision:** a floating pill dock. It replaces `.minimized-dock` in `src/pages/Tasks.jsx` (around line 758).
- **Look:**
  - A centred glass pill near the bottom: blurred background, 1 px border, soft shadow, 8 px gap, safe from the sidebar.
  - Each chip shows the category icon (see UI-4), the name (ellipsis at 14 characters) and the count of open tasks.
- **Hover:** a small preview card rises above the chip, showing up to the top 3 open tasks.
- **Click:** restores the window with a short scale-up from the chip position (200 ms; none under reduced motion).
- **Other:**
  - A close "×" appears on chip hover.
  - Keyboard: the dock is a toolbar, using arrow keys and Enter.
  - It does not cover the Ctrl+K palette or toasts.
- CSS goes in `src/components/tasks/tasks.css` with the `tk-dock-` prefix.

## MOM-5: Activity log by date (agent A)

`ActivityLog` in `src/components/momentum/MomentumParts.jsx` groups only **consecutive** rows with the same `day`. The ledger order (by device chain and sync) can interleave days, so a date shows up several times and entries scatter.

**Fix:**
- Group with a map by `day`, sort days newest first, and sort rows inside a day by `created_at` (then `id`) newest first.
- Each day header gets the day's total coins and XP on the right (for example "+24 coins · +60 XP").
- The day header stays sticky while scrolling inside the card.
- "Show older" pages by days (7 more days), not by rows.
- Keep `dayLabel` (Today, Yesterday, weekday and date).

## SYNC-2: Sync everything personal (agent B)

**Decision:** everything personal syncs; only PC-specific bits stay local.

**Today:** these live only in renderer `localStorage`, so they never sync:

| localStorage key | Owner |
|---|---|
| `user-profile` (name, about you, why, values, avatar, and so on) | `src/context/ProfileContext.jsx` |
| `shuuchuu_user` | `src/context/AuthContext.jsx` |
| `theme`, `accent`, `accent_custom` | `src/context/ThemeContext.jsx` |
| `task_categories_v2` | `src/context/TasksContext.jsx`, `src/components/goals/useSendStepToTasks.js` |
| `focus_daily_goal`, `focus_duration`, `focus_history` | `src/context/TimerContext.jsx` |
| `calendar_*` view prefs, if they are user choices (check `src/pages/Calendar.jsx`) | Calendar |

**Build:**
- **Store:** a new `src/services/syncedStore.js`:
  - It mirrors a small allow-list of keys into `app_meta` rows named `state:<key>`. `app_meta` already syncs per row, last write wins by `updated_at`.
  - API: `get(key, fallback)` reads localStorage synchronously, for fast startup. `set(key, value)` writes localStorage and upserts `app_meta` through `platform` (no direct `window.electronAPI`).
  - `subscribe(key, cb)`.
  - On startup, pull every `state:*` row once and fill localStorage if the row is newer. Keep a local `updated_at` per key in localStorage, under `syncedStore:at`.
  - On `sync:applied` with `app_meta` (or `*`), re-read the `state:*` rows, update localStorage and notify subscribers.
- **Contexts:** move the contexts above onto `syncedStore`, so a change from another device updates the open UI without a restart.
- **Stay local:**
  - The running timer state: `focus_isActive`, `focus_mode`, `focus_endTime`, `focus_timeLeft`, `focus_session_start`, `focus_session_type`.
  - Window and dock layout: `desktop_minimized_windows`, TaskWindow prefs.
  - `shortcuts`, music paths, `aiEndpoint`, and `sidebar.pinned`. These are already handled by `settingsSync.js`.
- **Settings:** work hours, focus lengths and themes inside `app-settings` already sync through `sync/settings.cjs`. Check this end to end. If any of them actually lives outside `app-settings` (for example the theme in ThemeContext), move it to `syncedStore`.
- **Diary:** not touched; rule 9 still applies.
- **Coins:** not touched; rule 5 still applies.
- **Avatar:** if the profile avatar is a data URL over 300 KB, downscale it to 256 px JPEG before storing.
- **Migration:**
  - On first run, copy existing localStorage values into `state:*` rows. A first sync then uploads them.
  - When both devices already have a value, last write wins by the local change time. A missing local time counts as old, so the cloud wins over a never-edited default.
- **Check:** extend `scripts/check-sync-engine.mjs` (or add `scripts/check-synced-store.mjs`) and the smoke flow f18.

## UI-4: Icons and calendar polish (agent C)

### Icons
**Today:** emoji everywhere (category icons, the new-category picker, the task modal, habits '🌱'). The look should be calm, consistent line icons.
- **Category icons:**
  - A curated set of about 36 lucide icons in a new `src/data/categoryIcons.js` (work, study, home, health, money, people, creative, travel, code, errands, and so on).
  - Each one is shown in a rounded tile tinted with the category colour.
  - Store the icon as `"lucide:BookOpen"`. Old emoji values still render (back-compatible) and can be changed in the picker.
- **Shared component:** a `CategoryIcon` component used by CategoryCard, TaskWindow, the dock (TASK-7), NewTaskModal, FocusPicker and the calendar.
- **New category and new task modals:** pickers get an icon grid with search, plus a colour row. The selected item gets an accent ring. Use consistent 16/20 px lucide icons for the fields (date, priority, estimate, notes).
- **Habit sprout:**
  - Replace '🌱' in Calendar, GoalSidePanel and HabitRow's default with a code-drawn SVG `SproutIcon` (two leaves on a stem, monoline, `currentColor`, 1.75 stroke, same family as BRAND-1).
  - Its fill grows with completion: an outline at 0, one leaf filled when partly done, both filled when all done.
  - User-chosen habit emoji still show where the user picked one.

### Calendar (from the user's screenshots)
- **Grammar:** "1 habits" becomes "1 habit". Use a `plural()` helper everywhere in the calendar.
- **Month cells:**
  - The habit chip uses SproutIcon plus "1/2" progress.
  - "Due:" chips get a task icon and a quiet red-brown tint, and their titles are truncated cleanly.
  - The unexplained rows of small orange rings at the bottom of each cell: find what they are (likely the habit dots). Either give them a tooltip and a legend in the footer, or merge them into the habit chip. Don't show the same thing twice.
- **Week and day views:**
  - Events shorter than 30 minutes render as unreadable thin bars ("sycn erro"). Give them a minimum height of 22 px, a single-line title and the time on hover.
  - Overlapping events ("demo rasl" over "mobile Responsive") must lay out side by side. Use the overlap columns in `utils/calendarInsights.js` and make sure the widths are applied.
  - The all-day strip shows due tasks and habits as tidy chips.
  - Smaller headers: the day load bar ("1h/12h") gets a label tooltip.
- **General:**
  - Today's column is softly tinted. Weekend columns are slightly dimmer.
  - Event cards show the time on the second line when the height allows.
  - Keep the `cl-` CSS prefix and dark and light themes.
  - Don't change data or behaviour beyond what is listed here.

### Calendar: a real UX upgrade, not only fixes
The user asked twice for a better calendar. Beyond the fixes above:
- **Header:** one clean toolbar: Today, back and forward, the date range title, a Day/Week/Month/Agenda segmented control, and a quick-add field with an Event/Task toggle. Use consistent heights (32 px) and lucide icons.
- **Now line:** a clear accent line with a dot on today's column in day and week views. On open, scroll to about 1 h before now.
- **Event cards:**
  - Colour-coded left edge, soft fill, the title in 600 weight, and the time in muted text.
  - Hover lifts the card slightly. A focus ring for the keyboard.
  - Resize and move cursors are obvious.
- **Empty slots:** hovering an empty slot shows a faint "+ 9:00" ghost. A click starts quick-add at that time.
- **Month view:**
  - A clearer today cell (accent number badge).
  - Days outside the month are dimmed.
  - A "+N more" popover lists the hidden items.
  - The holiday and new-week/new-month labels are smaller and quieter.
- **Side panel:**
  - Collapsible sections with counts ("To plan · 3", "Needs a new date · 1").
  - Drag handles that are visible on hover.
- **Spacing and type:** an 8 px rhythm and a consistent radius (10 px for cards, 6 px for chips). It must work in light and dark themes, and at 1100 to 1920 px width.

## DASH-1: Today page, same frame at every hour (agent C)

**Problem:** the page has almost no side padding (`.db-page` uses `padding: 6px 4px 40px`). The Now card has no fixed height, so its size changes with the moment of the day (morning plan, focus, "Close your day" with the why line, detail text and buttons). The layout jumps over the day.

**Fix (approved by the user):**
1. **Fluid gutters:**
   - `padding-inline: clamp(16px, 4vw, 48px)` and top padding `clamp(12px, 2.5vh, 28px)`.
   - Content centred with a max width of about 1200 px.
   - Do this in `src/components/dashboard/dashboard.css` only, unless the shell padding is shared (check `Layout.jsx` and the CSS first; don't double the padding).
2. **Fixed Now card:** a three-row grid:
   - Header: greeting, date and the sun path.
   - Middle: a fixed min-height that fits the largest moment (measure it, about 200 px). Vertically centred, the detail text clamped to 2 lines, the title one fixed size.
   - Bottom: the day strip, pinned to the bottom.
   - The card height must be identical for every moment. Check every moment the Now card can show (see `utils/dashboardInsights.js`).
3. **Why line:** a single line with an ellipsis; the full text shows in a `title` tooltip.
4. **Grid below:** a fixed 1:1 two-column grid with gap `clamp(14px, 1.6vw, 20px)`, one column under about 900 px. The "Customize" bar has a fixed height.

**Done when:** screenshots of the Now card at three moments (morning, during the day, Close your day) at 1280 px and 1920 px width show the same card height and the same padding.

---

## Rules for every agent
- Read `CLAUDE.md` first. Never touch `--win32-x64/`. No commits.
- No direct `window.electronAPI` outside `src/platform/index.js`. Coins only through `rewardService`. Diary only ever as ciphertext.
- **Writes of at most 200 lines per Write or Edit call** (long writes stalled before). Prefer Edit.
- **Done when:**
  - `npx vite build` passes (run it from PowerShell).
  - The relevant smoke flows pass (`npm run test:smoke -- <n> <name>`).
  - `node scripts/check-sync-engine.mjs` passes (agent B).
  - One screenshot pass of the changed screens with a temp data folder (`SHUUCHUU_USER_DATA` + `SHUUCHUU_TEST=1`). Never use the real `%APPDATA%\focus-bro`.
- Add a `docs/WEB_PORT_LOG.md` entry per item, and update TODO.md and PLAN.md.

## Follow-up for agent C (from agent A's report)
- **TASK-5 snag:** pressing on a kanban card's priority chip never starts a drag, because the chip stops pointerdown.
  - Fix: the press must start a drag after 4 px of movement and still open the chip's menu on a plain click.
  - File: `src/components/TaskWindow.jsx`.
- **TASK-7 dock:** chips still show emoji category icons. Swap in `CategoryIcon` (UI-4).
