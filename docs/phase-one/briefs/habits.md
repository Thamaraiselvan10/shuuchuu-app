# Design Brief: Habits

**Plan items:** HABIT-1, HABIT-2 (entry point only, AI later), HABIT-3 (offline guided path; AI later), HABIT-4. Decision D-10. Foundation: F-5.
**Approved:** 2026-12-01. Cue-time reminders wait for NOTIF-1.

## Job of the page

Help the user **start small, show up on the right days, and keep going after a slip**, until the habit runs on its own.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Identity-based habits.** People keep habits that match who they think they are. | Builder starts with "I'm becoming someone who…"; the identity line sits on each habit. |
| **Two-minute rule.** A tiny start is hard to skip; showing up forms the habit. | Every habit has a tiny version; a tick counts the tiny version. "Did more" is optional. |
| **Implementation intention.** "When and where" roughly doubles follow-through. | Cue sentence: "After I pour my coffee, I will read 1 page at my desk." Shown on every Today row. |
| **Habit stacking.** An existing routine is the most reliable cue. | Anchor picker: your other habits plus common routines. |
| **Make it satisfying.** An immediate reward closes the loop. | One-tap check with animation and a soft sound; "3 of 5 today" ring. |
| **Abstinence violation effect.** One slip makes people quit ("I've ruined it"). | "Never miss twice": one miss keeps the streak; next day shows a calm "Don't miss twice". |
| **Automaticity takes ~66 days** (Lally, 2009). | Habit strength meter grows toward 66 days and dips gently on misses. |
| **Fresh start effect.** | After a break: "Welcome back. Fresh start." Mondays and the 1st offer a clean slate. |
| **Replace, don't remove** (D-10). | "Break a bad habit" turns the urge into a cue for a good replacement; only the good habit is tracked. |
| **Friction review.** Repeated misses mean the habit is too big or badly cued. | Weekly review suggests shrinking to the tiny version or changing the cue. |

## Screens

### Habits home (`/habits`)
- Header: title, "How habits work" link (reopens slides), "New habit".
- Today ring ("3 of 5 today"), and a fresh-start / weekly-review card when relevant.
- **Today** grouped by Morning / Afternoon / Evening / Anytime. Row (HABIT-8): a clear "Check in" button (HABIT-9; becomes a tinted "Done", hover shows "Undo") and a 48 px check ring (tap = the same, aria-hidden; outer arc = habit strength in the habit colour at reduced chroma; a drawn check when done), title, a wrapping "Tiny: ... · After I <cue>" line (when done: "+1 vote · someone who <identity>"), muted streak (week dots for weekly habits), a small quiet "Did more" chip next to the button, and the menu (rest day, clear, pause). Missed yesterday: dashed ring and a muted "Missed last time. Today's tiny version keeps it going." Rest day: moon in the ring. Habits not due today collapse into "Not today" with "Next: Thu" and a small "Check in" button.
- **Paused** and **Archived** lists at the bottom (collapsed).
- First visit: intro slides (skippable).

### Habit builder (modal)
1. **Start:** Build a good habit · Break a bad habit · Pick from library · Build with AI (Soon).
2. **Identity** (chips + free text).
3. **Habit:** name, tiny version, optional full version, emoji, color.
4. **Cue:** after an existing habit / routine, or at a time, plus where.
5. **Schedule:** every day · chosen weekdays · N times a week; time of day; optional linked goal.
6. **Review:** the full sentence.
- Break-a-bad-habit replaces steps 2–3 with: the urge, what usually triggers it, what you'll do instead (suggestions). The urge becomes the cue; the bad habit itself is never saved.

### Habit detail (`/habits/:id`)
- Hero: identity line, cue sentence, strength meter, current / best streak, total days.
- Year heatmap (done, did more, skipped, missed on scheduled days).
- Insights: completion rate on scheduled days (last 30), hardest weekday, best time.
- Actions: edit, pause / resume, archive, delete. Linked goal.
- Accountability partner slot (Soon, phase two).

### Goals link
- A goal's side panel lists its supporting habits with today's state.

## Rules
- Streak counts **scheduled days** only. Skips (rest days) neither break nor extend it. One missed scheduled day is forgiven; two in a row end the streak.
- Weekly habits (N times a week): the streak is in **weeks** that met the target; the current week never breaks it.
- Strength: +1/66 per done scheduled day (more for "did more"), −1/33 per missed scheduled day, clamped 0–100%.
- Milestones at 7, 21, 30, 66, 100 (streak) trigger a celebration. **No coins** are added (ANTI-2).
- Pausing keeps history; paused days are not misses.

## Removed
- Four stat tiles, random quote, fixed categories, undo dialog (now an undo toast).

## Data
- `habits` + `emoji, color, identity, tiny_version, full_version, cue_type (after|time), cue, place, schedule_type (daily|weekdays|weekly), schedule_days, weekly_target, time_of_day, goal_id, status (active|paused|archived), is_replacement, paused_at, updated_at`.
- `habit_logs` + `kind (done|more|skip)`, `day (yyyy-MM-dd)`.

## Copy tone
Warm, short, never shaming. "Missed yesterday. Don't miss twice." "Tiny counts."
