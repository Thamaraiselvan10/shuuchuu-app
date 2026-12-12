# Design Brief: Focus Time

**Plan items:** FOCUS-1, FOCUS-2, FOCUS-3, WELL-3 (Focus part). Decisions D-20, D-21.
**Approved:** 2026-11-30

## Job of the page

Help the user start a focused block on **one specific task**, stay in it, and leave with a clear next step.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Implementation intention.** "I will work on X now" beats "I will focus". | The session is tied to a task; its title and description sit beside the timer. |
| **Planning fallacy.** | The duration starts from the task's estimate; the task card shows focused time against the estimate. |
| **Visible, tangible time.** An hourglass makes time feel physical, not abstract. | Sand drains from the top bulb; the ring empties; the bottom pile grows. |
| **Zeigarnik effect.** Unfinished thoughts nag. | The parking lot captures stray thoughts in one tap, so they leave your head. |
| **Closure.** | At the end: "Did you finish it?" with Done / Another session. |
| **Recovery.** | After 45+ minutes, a 2-minute eye-rest break is offered. |

## Screen

- **Header:** title, a short quote, and the session type switch (Focus, Short break, Long break; colors blue, green, purple).
- **Stage:** the hourglass dial on the left; clock, status, presets and buttons on the right (stacked on narrow screens).
  - Setup: drag the ring (or use arrow keys) to set 5 to 120 minutes; the lit arc shows the length. The top bulb is always full of sand, whatever the length. Presets: 15, 25, 45, 60, 90 (breaks: 5, 10, 15, 20, 30), plus "Estimate" when a task is linked.
  - Running: the ring drains, sand falls in a thin stream, the bottom fills; it is full exactly when the session ends. Pause, End (saves the minutes so far), Pin mini timer.
  - Completed: all sand at the bottom, the ring glows. Take a 5-minute break, or another session.
- **Side panel:** Task card; completion card (task check-in, eye rest); parking lot; Today (focused vs daily goal, sessions, day streak); focus music.
- **Mini timer:** the same dial, the task title and the clock.

## Behavior notes

- On the Focus page, finishing a session shows the completion card instead of the global popup, and the alarm rings once. On other pages the popup and looping alarm work as before. Closing the popup no longer resets the timer, so the completion card is still there when you open Focus Time.
- Stopping early records the minutes focused, marked as interrupted.
- Parked thoughts: during the session, add and remove. After it, turn each into a task (in the linked task's category, or "Inbox") or save all to Notes.

## Copy tone

Calm and direct. "Stray thought? Park it here and keep going." Never guilt for stopping early.

## FOCUS-12 (2026-12-13): centred stage

- The Screen section above describes the first layout. Now: header (small title, then the tabs Focus, Pomodoro, Breaks), then one centred column with the dial as the only bold element: task line, dial, clock, status, presets (Focus) / cycle dots (Pomodoro) / break list (Breaks), Start, one quiet sentence. A dock under it holds Today (focused vs goal, sessions, streak), Music and Parking lot, each a button that opens a small panel. While a session runs, stray thoughts are typed in a single line under the controls.
- Pomodoro: 25 min focus, 5 min break, a 15 min break after round 4, each phase starts by itself 5 seconds after the last. Breaks: choose Short break 5, Stretch 10, Long break 15, Walk 20 or Meal 30.
