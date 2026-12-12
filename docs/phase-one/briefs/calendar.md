# Design Brief: Calendar

**Plan items:** CAL-1 (groundwork: goal steps and planned tasks as blocks), CAL-2 (offline "Find a time"; AI later). D-12 (Google sync deferred). Foundation: F-5.
**Approved:** 2026-12-01. Decisions: old "event" tasks move to Events; weeks start Monday; working hours 9:00–18:00 (changeable); Indian holidays on with a toggle; offline Find a time built now.

## Job of the page

Show **all your time in one place** and help you decide **when** you'll do things, honestly sized, with rest protected.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Implementation intention.** "Tuesday 10:00, write report" beats "this week". | Drag tasks and goal steps from *To plan* onto the time grid. |
| **Planning fallacy.** People underestimate time. | Blocks are sized from estimates; day load bar (planned vs free); planned vs actual focus. |
| **Big rocks first.** Important work gets crowded out by urgent small things. | (Removed 2026-12-13, the user did not understand it: the weekly planning wizard.) Weekly planning ritual: pick up to 3 big rocks and place them first. |
| **Cognitive load.** Clutter hides what matters. | Layer toggles; habits collapse into one chip per day. |
| **Ostrich effect.** | Late items say "Needs a new date" in amber, drag to fix. |
| **Recovery / rest.** Planned rest keeps plans believable. | Rest blocks and rest days; Find a time never uses them. |
| **Fresh start effect.** | Subtle markers on Mondays, the 1st and holidays. |
| **Friction.** | Plain-words quick add ("Gym tomorrow 6pm"), keyboard shortcuts. |

## Views
- **Week** (default) and **Day**: time grid (15-minute snap), all-day lane, now line, working hours shaded, load bar under each date. Click or drag on empty space to create; drag blocks to move; drag the bottom edge to resize.
- **Month**: overview cells with holiday, items, habit dots, load bar; click a day to open it.
- **Agenda**: next 14 days as a list.
- **Side panel** (Day/Week): *To plan* (needs a new date, open tasks, open goal steps; each with Find a time), *Next up* (today, nearest goal target countdown).

## What shows (layers)
Events · Tasks (planned blocks and due dates) · Goals (milestones, target dates, steps due) · Habits (scheduled, done) · Focus sessions (actual time) · Holidays.

## Rules
- A task's **due date** is its deadline; **planned_start / planned_minutes** is when you'll do it. Block length: planned_minutes, else estimate, else 30 min.
- Dragging a goal step onto the grid sends it to Tasks (as in Goals) with that planned time (D-7).
- Day load = planned task blocks + timed events inside working hours, against working hours minus rest. Over = amber.
- Find a time: first free 15-minute-aligned gap inside working hours, not in rest or existing blocks, from now on, that fits the length (search 14 days).
- Recurring events: daily, weekdays, weekly, monthly, yearly; "delete this one" adds an exception date.
- Quick add parser (offline): today/tomorrow/tonight, weekdays (next …), "Dec 5" / "5 Dec", times (6pm, 6:30pm, 18:00, noon), "for 45m / 1h", "every day/week/Monday".

## Removed
- Events stored as tasks with fixed categories (moved to `events` once, categories Event and Meeting); the old add-to-day popup.

## Data
- `tasks` + `planned_start`, `planned_minutes`.
- `events (id, title, start_at, end_at, all_day, place, color, repeat, exdates, notes, created_at, updated_at)`.
- `rest_blocks (id, start_at, end_at, all_day, label, created_at)`.
- `app_migrations (id, ran_at)` for one-time moves.
- Settings: `calendar.workStart`, `calendar.workEnd`, `calendar.showHolidays`, `calendar.layers`.

## Later
Shared events and team blocks (phase two), Google Calendar sync (D-12), AI scheduling (CAL-2), reminders (NOTIF-1).

## Update 2026-12-13: all-day, habits, Agenda

- No permanent "all day" row in Day/Week. A slim strip appears only for real all-day events, goal targets and milestones. Due tasks stay in the side panel "To plan" and Month.
- Habits are a sprout + total count badge (Day/Week header, Month cell). Never "x of y done".
- Agenda is a flat list: hairline dividers, today's name in the accent colour, labels Due / Goal / Step / All day, habits one quiet line on today only, habit-only days hidden.
