# Design Brief: Goals & Projects

**Plan items:** GOAL-1 (AI planner, entry point only), GOAL-2 (send steps to Tasks), D-7. Foundation: F-5.
**Approved:** 2026-12-01. Section name: **Goals & Projects** (sidebar and header). Built as GOAL-3.
**Looking ahead:** Team goals (projects shared with friends, members, assigned steps) arrive in **phase two** with the synced database. This redesign builds the UI so that phase two only fills in data. It adds no network calls (offline-first).

## Job of the page

Help the user carry a **long-term goal or project** (weeks to a year) to the finish. Break it into milestones and small steps, always know the **next step**, and see real progress. Later, do the same **together with friends**.

Goals plans. Tasks does (D-7). A step becomes real work when the user sends it to Tasks.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Purpose ("why").** Goals tied to a reason survive the boring middle. | Every goal has a one-line "Why this matters", shown on the card and the detail hero. |
| **Implementation intention / next action.** Big goals stall when the next move is fuzzy. | Each card and the detail page show one **Next step**. |
| **Goal-gradient + small-area.** Early on, count what's done; past halfway, count what's left. | Segmented milestone track. Copy switches from "2 milestones done" to "1 milestone to go". |
| **Progress principle.** Small wins sustain motivation. | Logbook of completed steps and milestone notes; "This week" momentum line. |
| **Limited work in progress.** Too many active goals means none move. | Goals live in **Active / Someday / Achieved**. Gentle nudge above 3 active. |
| **Avoid the ostrich effect.** Red overdue counts cause avoidance. | Late goals say "Needs a new date" in calm amber with one-tap reschedule. No red "Overdue" tile. |
| **Stall detection, without guilt.** | "Quiet for 12 days. Pick one small step?" on goals with no activity. |
| **Pace, not just percent.** | "At this pace: about Mar 12" vs the target date. |
| **Social accountability** (phase two). Shared goals raise follow-through. | Member avatars, assignees, team logbook. Shown as "just you" for now. |

## Model

```
Goal (project)
 ├─ why, emoji + color, target date, status (active | someday | achieved)
 ├─ Milestones (today's "phases"), in order
 │    └─ Steps: small actions; done, estimate, due, assignee, linked task
 ├─ Members  (phase two; today always just "You")
 └─ Logbook  (steps done, milestone notes, edits; later per member)
```

## Screens

### 1. Goals home (`/goals`)

- **Header:** title, "New goal" button.
- **Momentum strip** (replaces the 4 stat tiles): "This week: 5 steps done across 2 goals", plus up to 3 **Next steps** chips across active goals, each with ✓ and "→ Tasks".
- **Tabs:** Active · Someday · Achieved (counts on each). Category filter stays as small chips.
- **View switch:** Cards | Timeline.
  - **Cards:** a cover band in the goal's color with its emoji; title; "why" line; **segmented milestone track** (one segment per milestone, current one pulsing); "Next step: ..."; time horizon ("3 months left" / amber "Needs a new date"); **avatar stack** (just you for now); last activity ("Moved 2 days ago").
  - **Timeline:** one lane per goal on a months axis, from start to target date, milestones as diamonds, a "today" line. This is where long-term goals really show.
- **Achieved** is a trophy shelf: cards with completion date and total time span.
- **Empty state:** "What do you want to finish this year?" with "New goal" and "Plan with AI (soon)".

### 2. Goal detail (`/goals/:id`)

- **Hero:** cover color + emoji, title, "Why this matters" (inline edit), target date and pace, members (avatar stack), menu (edit, move to Someday, mark achieved, delete).
- **Journey path:** a horizontal track of milestones with "You are here" on the current one. Clicking a milestone opens it below.
- **Milestone panel:** title, dates, description, and its **step checklist**:
  - Step row: checkbox, title, **assignee avatar** (you; a picker in phase two), estimate, due, "→ Tasks" (creates a task; then shows "In Tasks" with its status), drag to reorder.
  - Quick add at the bottom ("Add a step, press Enter").
  - When the last step is done: "Finish milestone?" asks for the reflection note (kept from today's design), then a celebration.
- **Side panel:**
  - Progress: milestones done, steps done, pace forecast against the target date.
  - People: you (phase two: members, roles, "Invite").
  - Logbook: newest first. "You finished 'Draft chapter 1' · 2d ago". Milestone notes appear here as quotes.

### 3. New goal (guided, 3 short steps)

1. **What:** title, emoji and color pick.
2. **Why and when:** "Why does this matter?" (optional), horizon quick picks (1 month, 3 months, 6 months, 1 year, Pick a date).
3. **First milestones:** add 1 to 5 titles quickly (optional), or "Plan with AI" (GOAL-1, disabled until the planner exists).
- A **Solo / With friends** switch sits on step 1. "With friends" is visible but disabled until phase two.

## Removed

- 4 stat tiles (Total, In progress, Completed, red Overdue).
- Priority badge on goal cards (priority belongs to tasks; a goal is either active or not).
- Random quote above the header.
- Hidden timeline-view code in GoalDetails (unused).
- "Phase Deadline" auto-task into a "Goal" category (replaced by sending real steps to Tasks).

## Copy tone

Calm, encouraging, never shaming. "Quiet for 12 days. One small step is enough." "1 milestone to go."

## Data needed (local, phase one)

- `goals`: add `why`, `emoji`, `color`, `start_date`, `achieved_at`. Reuse `status` for `active | someday | achieved`.
- `goal_phases`: stays (shown as "Milestones").
- New `goal_steps`: `id, goal_id, phase_id, title, done, done_at, estimate_minutes, due_at, assignee_id (null = me), task_id, order_index, created_at`.
- New `goal_activity`: `id, goal_id, actor_id (null = me), type, payload, created_at`.

## Phase two hooks (not built now)

- `goal_members (goal_id, user_id, role: owner | editor | viewer)`; `assignee_id` and `actor_id` start pointing at real users.
- UI already has the slots: avatar stack, assignee chip, People panel, Solo / With friends switch, logbook actors.
- Steps assigned to me in a shared goal show up in my Tasks.
