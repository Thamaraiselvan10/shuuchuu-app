# Design Brief: Tasks

**Plan items:** TASK-1, TASK-2, TASK-3 (and RIT-4). Foundation: F-5.
**Approved:** 2026-11-30

## Job of the page

Help the user decide **what to do today**, do it, and **see their progress**, without feeling buried under the whole backlog.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Fresh start effect.** A clean slate motivates. | Today's Focus starts empty every day. |
| **Choice overload / limited work in progress.** Fewer choices finish more. | Shopping-cart picker; gentle nudge above 5 tasks. |
| **Commitment.** Picking tasks deliberately raises follow-through. | Tasks enter Today's Focus only when the user ticks them. |
| **Planning fallacy.** People underestimate time. | Every new task asks "How long will this take?"; a time-budget nudge compares the list with the hours left today. |
| **Goal-gradient effect.** Motivation rises near the finish. | Progress bar and "2 more to finish". |
| **Progress principle.** Visible small wins sustain motivation. | "Done today" list; "Done today" stat. |
| **Self-comparison, not absolute totals.** Big denominators demotivate. | "This week vs this time last week" instead of "Done 3/40". |
| **Consistency without fragile streaks.** Broken streaks cause give-up. | "Active days" dots for the week instead of a streak counter. |
| **Avoid the ostrich effect.** Red alarm counts cause avoidance. | Overdue becomes "Needs a new date" in a calm amber, with one-tap reschedule. |
| **Loss aversion without guilt.** | Carry-over prompt: unfinished tasks are offered back, never forced back. |

## Page layout

1. **Header:** title, today's date, primary "New task" button.
2. **Today's Focus (main panel):**
   - Progress bar with "N of M done" and a goal-gradient line ("2 more to finish").
   - Carry-over prompt (once per day, only if something was left unfinished): "Add them to today?" with Add and Not now. Not now clears the old focus flag; tasks stay in their lists.
   - Smart nudges (max 2 visible, each dismissible for the day), based on priority, due time and estimated time:
     - Start now / start by (due today, estimate known).
     - Time budget (estimated total vs hours left before 10 PM).
     - Was due (overdue task in the list): offer a new date.
     - Energy first (morning, high priority not started).
     - Full day (more than 5 tasks, few estimates).
   - Task rows: complete, title, category, estimate, due time, ▶ Focus (opens Focus Time and marks the task In progress), remove.
   - "Add from your lists" opens the picker.
   - "Done today" collapsible list of wins.
3. **Your progress (side panel):** Done today; This week vs this time last week; Active days (Mon to Sun); Focus time today vs daily goal; Needs a new date (or "All deadlines on track").
4. **Categories:** cards with icon, open count, in-progress and needs-a-date chips, and "done this week" bar. Click opens the existing kanban window. A dashed "New category" card ends the grid.

## Removed

- Quick Actions widget (every action existed elsewhere).
- Create Event modal (Calendar has event creation).
- Category Overview and pin feature (cards show per-category progress).
- Notes desktop icon (it was broken and Notes is in the sidebar).
- Old stats: Tasks Done X/Y, To Do, In Progress.
- Floating + button (replaced by the header button).
- Ready-made categories (General, Work, Personal, Study, Goal, Events). Users create their own. Existing installs drop the old defaults that hold no tasks (one time).

## Categories are the user's own

- **Ownership (IKEA effect):** lists the user names themselves match their mental model and get used more.
- First run shows "Make this space yours" with one button. Adding a task with no categories asks for a category first, then continues straight to the task form.

## New task form

- Title first, large, the only thing that must be typed. Details are behind "Add details".
- One-tap choices: category chips (with "+ New" inline), Low / Medium / High switch, due quick picks (No date, Today 6 PM, Tomorrow 5 PM, Next week, Pick…) with an editable date and a plain-language preview.
- "How long will this take?" is always asked; "Not sure" is allowed.
- "Add to Today's Focus" switch: "Only if you plan to do it today."
- Ctrl + Enter saves. The form scrolls on short screens; Cancel and Create stay visible.

## Category window (Board / Cards / List)

- **Board:** To do, In progress, Done columns with drag and drop. Each column shows its count and total estimated time. Done shows the auto-delete hint.
- **Cards:** a grid of cards with status, description, chips, priority and a done button.
- **List:** a compact table (task, status, priority, duration, due). Clicking a column header sorts by it; clicking again reverses.
- **Sort:** Smart order (priority, then due), Due date (soonest first), Priority (highest first), Duration (quickest first), with a reverse toggle. Tasks with no date or no estimate always stay last.
- **Filter:** status (Cards and List; default Open), priority, due (overdue, today, next 7 days, no date), plus search.
- One click changes status (status pill cycles) or priority (priority chip cycles). Footer shows how much estimated work is left.
- View, sort and filters are remembered per category.

## Copy tone

Calm, warm, short. Never shame. Suggest, never block. Example: "That's a full day. People finish more when they pick fewer."

## Data needed

- `tasks.focus_date` (YYYY-MM-DD): a task is in Today's Focus only when this equals today.
- `task_completions` table: one row per completion, kept even when the task is auto-deleted. Also feeds Momentum (MOM-1) and Weekly Recap (RECAP-1) later.
- `tasks.estimated_minutes` (existing column) is now asked for on every new task.

## TASK-13 (2026-12-12): three places, no category cards (replaces TASK-12)

- Quick add on top, then one tab bar with counts: **Inbox** (add now, plan later), **Today**, **Planned later**. Only Today has a small "done today" progress card on its right (on top under 980 px); Inbox and Planned later use the full width.
- **Inbox:** open tasks with no day (no due date, no planned time, not in Today). Capture first, plan later. Each row has **Plan** (Today, Tomorrow, Next week, Pick a date, Remove the date) and a pin (do it today).
- **Today:** the same plain list design as the other two (no card): picked tasks, nudges, carry-over, done today, plus "Also due today" for tasks due today that are not picked yet.
- **Planned later:** open tasks with a day ahead, grouped by day (Tomorrow, then each date). "Needs a new date" (past days) comes first, kindly.
- **Categories** are optional tags: a chip on each row and a filter row (Inbox and Planned later). No cards, no category groups. The chip row's "..." opens the board, adds a task or deletes the category. Rules in `utils/taskPlan.js`.
- Ticking a row is small and reversible: toast with Undo. Planning a task also has Undo.

## TASK-14 (2026-12-12): inline task composer

- One way to add a task: an "Add task" row at the top of the list opens a small card in place (task name, then buttons for Date, Priority, Time, Category, then Cancel and Add). The header "New task" button, the category "Add task" and the Today picker open the same card. No pop-up, no separate quick-add bar.
- Enter adds and keeps the card open for the next task; Esc closes it. Typed dates and "for 1h" fill the buttons. Date Today puts it in Today's tasks; no date waits in the Inbox; any later date shows in Planned later. The card opens with the date that fits the tab (Today, Tomorrow on Planned later, none in Inbox).
- Time ("Not sure" by default) keeps the planning-fallacy question of D-18 visible without blocking.

## TASK-15 (2026-12-12): task details popup

- Clicking a task row (title area, Enter or Space) opens a popup. Everything saves as you go; no Save button. Fields: name, description, deadline (DateTimePicker), duration, priority, reminder, subtasks.
- Reminder: a desktop notification at the deadline, 10 minutes, 1 hour or 1 day before. It needs a deadline (clearing the date clears the reminder). Fires while Shuuchuu runs, honours quiet hours, shows a missed one once unless the deadline passed over an hour ago.
- Subtasks: one level only, drawn as a branch (trunk and elbows). Tick, click to rename, move up/down, remove (Undo toast). Rows show "done/total". They sync like goal_steps; the cloud needs `2026-12-12_task_details.sql`.
- Delete task is in the popup footer (Undo toast, same as the row menu).
