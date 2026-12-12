# Design Brief: Dashboard ("Today")

**Plan item:** DASH-1. Foundation: F-5.
**Approved:** 2026-12-01. Decisions: the Focus Score is removed (it was opaque and counted every finished task as "today"); the quick-action buttons and the year heatmap are removed (the sidebar and the Profile year ribbon already cover them); an evening "Close your day" ritual is added; phase-two slots (AI day plan, team activity) are shown as Soon.
**Constraints:** offline-first; Goals plans, Tasks does (D-7): a goal step becomes a task before it is done today; no new reward paths (ANTI-2).

## Job of the page

Answer **"What should I do right now?"** within five seconds of opening the app, then get out of the way. The page changes with the time of day: **plan** in the morning, **do** during the day, **close** in the evening.

## Psychology principles

| Principle | Where it shows up |
|---|---|
| **Decision fatigue.** One clear next action beats a menu. | The Now card shows one suggestion with one button; "Something else" steps through the rest. |
| **Implementation intentions / time awareness.** | The day strip shows events, planned tasks, what you already focused, and the free blocks left. Click a free block to focus in it. |
| **Small wins, short lists.** | What matters today: tick off from the Dashboard, a meter of done/total, pick from suggestions when empty. |
| **Never miss twice.** | Habits due today with the tiny version; one amber line when the last one was missed. |
| **Honest progress, no streak guilt.** | Focus ring vs. your daily goal, plus "showed up X of Y days this week" (focus, a task or a habit counts). |
| **Goal-gradient.** | Each active goal shows its next step and "Do it today" (sends the step to Tasks and today's focus). Quiet goals get a soft nudge. |
| **Zeigarnik closure.** Unfinished loops keep nagging. | Close your day: see what you did, move the rest to tomorrow, optional evening review in the Diary. |
| **Just-in-time support.** | Wellness check-in (same data as Wellness) with one suggested practice. |

## Layout

1. **Now card (hero, the one bold element).** Greeting, date, your why (from Profile). The light follows the time of day (dawn, daylight, dusk) and a sun (moon in the evening) moves along your working hours. Rules, first match first: running focus session, event on now or within 30 min, Close your day (evening), Pick today's three (no plan yet), top focus tasks, habits due now, all clear.
2. **Day strip** (inside the Now card, can be hidden): working hours stretched to fit the day's items; events (event color), planned tasks, focus sessions (green bar), free 30+ minute blocks (dashed), now line; chips for all-day events and tasks due today.
3. **Cards** (two columns, reorderable and hideable with **Customize**): What matters today, Habits due today, Focus progress, Goal next steps, Wellness, Quick capture + recent notes.
4. **Soon:** Plan my day with AI (M1), Team activity (phase two).

## Data

- No new tables. Reads tasks + `task_completions`, habits (+ logs), goals + open steps, `events`, `pomodoro_sessions`, notes, `wellness_checkin` (localStorage, shared with Wellness).
- Settings: `dashboardWidgets` gains `dayStrip`; new `dashboardOrder` (card ids). Editable in place (Customize) and in Settings > Sections.
- "Move to tomorrow" sets `focus_date` to tomorrow, so the tasks are in tomorrow's focus list. Day closed state: `localStorage.dashboard_day_closed`.
- Logic is pure in `src/utils/dashboardInsights.js`; UI in `src/components/dashboard/` (prefix `db-`).

## DASH-2 (2026-12-12): calmer Today page

- Cards and the Now card: 18 px card padding and 22 by 28 px Now card padding (`--db-pad*` in dashboard.css), soft shadow (`--db-shadow`).
- Your why wraps in full (no ellipsis).
- Now card: a type tag on every suggestion (Task, Habit, Event, Focus session...); the stepper is "Next suggestion n of m".
- Day timeline: focus sessions are a shaded band behind events, tasks and free blocks.
- DASH-3 layout: two independent columns (about 67 / 33, right min 340 px). Left: the Now card with the timeline, then Quick capture and Focus progress. Right: What matters today, Habits, Goals, Wellness. Wide page (max 1560 px); under 900 px the order is Now, right cards, left cards. Reordering happens inside each column.
- Less to read at once: every card folds to a one-line summary (`settings.dashboardCollapsed`; Goals and Wellness start folded, Quick capture stays open because it is used often). Customize offers layouts Essentials, Balanced, Everything on top of move and hide.
