# Brief: Focus companion lines (FOCUS-5) and habit suggestions (HABIT-7)

**Status:** Approved by the user 2026-12-05 ("make it perfect with our app vision, update the phrases and the recommended habits"). Use the next free IDs if these are taken.

**Built 2026-12-05 as FOCUS-5 and HABIT-7.** Lines in `src/data/focusLines.js` (8 moments plus a short set for the mini timer), rules in `src/utils/focusLines.js` (moment from timer state, picks seeded by the session start time, new line at most every 5 minutes, never repeats the previous one), `src/components/focus/FocusLine.jsx` (200 ms out and in, holds under the pointer, instant under reduced motion). The mini timer shows the line under the task name; the main window publishes `focusLines`, `sessionStart` and `lastParkedAt` in the timer snapshot. Setting `focusLines` (default on, syncs: not in the device-only list). Nudges rotate habit, focus task, goal, one per interval, silent in quiet hours. `Quote.jsx` removed (nothing else used it). Chips: `identitySuggestions()` in `habitLibrary.js`; library is 19 starters.

## Part 1: Focus companion lines (replaces the typed quotes)

**Today:**
- `src/components/Quote.jsx` types a random famous-style quote letter by letter under "Focus Time" ("The successful warrior is the average man, with laser-like focus.").
- `MiniTimer.jsx` shows hype lines ("You've got this!").
- `NotificationService.js` sends emoji-heavy nudges ("is calling! 🌟 Show it who's boss."), up to three in a row, 5 s apart.

**Why change:**
- A typing animation pulls the eye during focus, the opposite of what the page is for.
- Hype and borrowed quotes don't fit a calm app.
- Words during focus should **protect attention**, not compete for it.

### Principles
- **Quiet, kind, specific.** Short lines, at most about 70 characters, in sentence case. No emoji, no exclamation marks, no quotes from famous people, no "warrior" or "crush it" talk.
- **Situational, not random.** The line fits the moment: before starting, the first minutes, deep in the session, the last few minutes, after a thought is parked, on a break. Where it helps, it uses the linked task's name.
- **Barely moving.** No typewriter. A line changes at most every 5 minutes while running, with a 400 ms crossfade (instant under reduced motion). It never changes while the pointer is over it.
- **Easy to turn off.** Settings → Focus: "Show focus lines" (on by default). When off, nothing shows.

### Where it shows
- **Focus page:** replace `<Quote category="focus" />` with a new `<FocusLine />` under the title, styled like the current `.fx-quote` (muted, 13–14 px). Remove `Quote.jsx` if nothing else uses it (grep first).
- **Mini timer:** a short variant from the same pool (`short: true`, at most about 30 characters).

### Content: `src/data/focusLines.js`
Moments, each with 6–10 lines. These are starting lines; write the rest in the same voice.

| Moment | Examples |
|---|---|
| `setup` (nothing running) | "Pick one thing. Give it your full attention." · "Twenty-five calm minutes can move a lot." · "Close what you don't need. Keep what you do." |
| `start` (first 3 min) | "Settling in. The first minutes are the hardest." · "Just the next small step of *{task}*." · "Breathe out. You're here now." |
| `middle` | "Stay with it. Nothing else needs you right now." · "If a thought pulls at you, park it and come back." · "Slow is fine. Steady is the point." |
| `deep` (25+ min into a long session) | "You're in it. Let it carry you." · "This is the good part. Keep going gently." |
| `end` (last 3 min) | "Almost there. Finish the sentence, not the book." · "A few minutes left. Land it softly." |
| `parked` (right after a thought is parked) | "Parked. It'll be there after the session." · "Good catch. Back to *{task}*." |
| `paused` | "Paused. Come back when you're ready." |
| `break` | "Look away from the screen. Let your eyes rest." · "Stand up, stretch, drink some water." · "Rest is part of the work." |
| `short` (mini timer) | "One thing at a time" · "Stay with it" · "Almost there" · "Rest your eyes" |

Pick lines deterministically per session and moment (seeded by the session id), so a line doesn't jump on re-render, and never repeat the line just shown.

### Gentle nudges (notifications)
Rewrite `HABIT_MESSAGES`, `GOAL_MESSAGES` and `FOCUS_TASK_MESSAGES` in `NotificationService.js` in the same voice. Titles become "Habits", "Goals" and "Today's focus" (no emoji).
- Habits: "2 habits left today. The tiny version counts." Use real counts where available.
- Focus tasks: "*Write outline* is still on today's list. Ten minutes on it?"
- Goals: "A quick look at *Learn Spanish* keeps it close."

Send **at most one nudge per interval** (rotate habit → focus task → goal), not three in a row. Keep the existing quiet rules: no nudges during focus, wind-down or quiet hours.

## Part 2: Habit suggestions (HABIT-7)

`src/data/habitLibrary.js` feeds the identity chips ("I'm becoming someone who…") and the starter habits.

### Identity chips
- **Refreshed list, about 18, grouped:**
  - **Body:** moves every day · sleeps well · eats real food · drinks enough water
  - **Mind:** stays calm under pressure · reads every day · takes time to reflect
  - **Work and learning:** does deep work · learns something new · finishes what they start · plans their day
  - **Home and money:** keeps a tidy space · is good with money
  - **People:** stays in touch with people · is kind to themselves · shows up for family
  - **Creative:** makes something every day · writes regularly
- **Context first:** show the 6–8 chips that match the habit being built first (by keyword and category; for example "Read" puts "reads every day" first), then "More ideas" expands the rest. That's quieter than ten chips at once.
- **Chip look:** keep the style shown in the builder now (pill chips). The selected chip gets the accent outline.

### Starter habits (`LIBRARY`)
Refresh to about 18, each with a real two-minute version and a sensible cue. Keep the existing fields (`emoji`, `color`, `title`, `tiny`, `full`, `identity`, `cue`, `time`). Add:
- Plan tomorrow
- No phone for the first 30 minutes
- Gratitude (one line)
- Deep work block
- Eat a vegetable
- Get morning light
- Learn a skill
- Call family
- Take a mindful break

Update older entries to the new identity phrases, so chips and library match. Keep `REPLACEMENTS` (breaking bad habits) and add a few ideas: doom-scrolling at night, skipping meals, overworking without breaks.

## Done when
- No typing animation and no hype or emoji text during focus. Lines fit the moment, change gently, and can be turned off.
- Nudges are calm, one at a time, and keep the quiet rules.
- The builder shows matching identity chips first, plus "More ideas". The library is refreshed.
- `npx vite build` passes, and smoke flows 4 (Focus), 6 (Habits) and 13 (Settings) pass. One screenshot pass.
