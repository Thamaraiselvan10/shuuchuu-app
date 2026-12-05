# Design Brief: Session End (FOCUS-4)

**Replaces:**
- the global completion modal in `Layout.jsx` (🏆 "Session Completed! You made it!", random quote, "Awesome!", looping alarm)
- the inline `fx-done` card on the Focus page
- the 🏆 "Well done!" view in `MiniTimer.jsx`

**Status:** Approved 2026-12-04 (centered card; quiet reward line; no reflection chips yet). Built 2026-12-04 as FOCUS-4 (FOCUS-3 was already the hourglass redesign).

## Job

The end of a session is the moment people remember most (the **peak-end rule**). It should:
1. make the work feel real and counted;
2. close the loop on the task;
3. hand over **one obvious next step**, which is usually rest.

It must feel like an exhale, not a slot-machine win.

## Psychology

| Principle | How it shows up |
|---|---|
| **Peak-end rule** | One calm, warm ending moment: the ring closes, and a soft chime plays once. |
| **Progress principle** | Facts, not hype: "25 minutes of focus. 1h 10m today, 2nd session." The daily goal bar fills. |
| **Closure (Zeigarnik)** | "Did you finish *task*?" Mark done or keep going. Parked thoughts surface: "You parked 2 thoughts: review". |
| **Rest is part of the work** | The primary action after focus is the break, not another session. After 45+ minutes it offers the 2-minute eye rest instead. |
| **Visible reward, honest numbers** | If Momentum is on, show "+5 coins, +25 XP" and "A drop of sunshine for your garden", **read from the ledger** for this session. Never invented, and never shown when nothing was paid (e.g. under 10 min, or the cap reached: "Daily coin limit reached, XP still counts"). |
| **No guilt** | An early stop says "12 minutes is still focus" and earns no "failed" language. |

## The moment

1. **Sound:** a soft two-note chime (E5 then A5, sine, gentle attack and decay, about 1.2 s) **made with WebAudio** in `src/utils/chime.js`, so no audio file is bundled and nothing is fetched. It plays **once**. Volume follows Settings (`soundEnabled`, `soundVolume`). There is no looping alarm. The remote mixkit and Google URLs were removed.
2. **Motion (the one bold thing):** the session ring closes into a full circle and settles. It is 600 ms and runs once, with a fade only under reduced motion.
3. **Card:**

```
┌────────────────────────────────────────────┐
│   ◯ (closed ring)                           │
│   25 minutes of focus                       │
│   2nd session today, 1h 10m so far          │
│   ▓▓▓▓▓▓▓▓░░░░  daily goal 58%              │
│                                             │
│   Did you finish "Write chapter outline"?   │
│   [ Yes, it's done ]  [ Not yet ]           │
│                                             │
│   You parked 2 thoughts.  Review            │
│   +5 coins, +25 XP, 1 drop of sunshine      │
│                                             │
│   [ Take a 5-min break ]  Another session   │
│                           Done for now      │
└────────────────────────────────────────────┘
```

Rows appear only when they have something to say (no task → no check-in; nothing parked → no row; rewards off → no reward line).

### Break ended

A different, smaller card: "Break's over." and "Ready when you are." The primary action is "Start focusing (25 min)", with "Five more minutes" and "Done for now". No reward line.

### Where it appears
- **On the Focus page:** inline, in place of the old `fx-done` card (same component, `variant="inline"`).
- **Anywhere else:** a centred card over a soft blurred backdrop (`variant="overlay"`). Enter runs the primary action; Esc means "Done for now". If you don't respond for 10 minutes, it folds into the header as a small "Session done" chip, so a returning user isn't met by a stale modal.
- **Mini timer:** a compact version: "25 min done", with "Take a break" and "Open app".
- **System notification** (when the window isn't focused): "25 minutes of focus done" / "Time for a short break?" (no trophy emoji). For a break: "Break's over" / "Ready when you are".
- It never stacks on top of Arrival. If Arrival is open, Session End waits.

## Code
- `src/components/focus/SessionEnd.jsx` (`variant: 'overlay' | 'inline' | 'mini'`), styles in `focus.css` (`fx-end-` prefix).
- Pure helpers in `src/utils/focusMath.js`: the summary line, the ordinal ("2nd session"), the primary action choice (break, or eye rest after 45+ minutes), and the reward line.
- The reward line reads `rewardService` for the ledger rows whose source_id is this session's id, after `rewards.refresh()`. The sunshine line uses `gardenService`'s rule (10+ minutes).
- `Layout.jsx`: remove the inline modal, `completionQuotes` and the remote `<audio>` sources. Render `<SessionEnd variant="overlay">` when not on /focus.
- `Timer.jsx`: replace the `fx-done` section with `<SessionEnd variant="inline">`, keeping `finishTask`, `startAnother` and `startEyeRest` behaviour.
- `MiniTimer.jsx`: use `variant="mini"`.

## Built notes
- The End button now ends on this card for sessions of 1+ minutes (`stopTimer({ summary: true })`); it is silent (no chime or notification). Other stops go straight back to setup.
- The card finds this session's ledger row by the session id kept in `lastSession.sessionId`; `rewardService.forFocusSession` is read-only.
- "Not yet" in the task check-in only acknowledges; "Another session" is the one that starts a new session.
- The mini timer window plays no chime of its own (the main window plays it once). It sends `break` or `focus` back to the main window.
- Arrival tells Session End it is open through `src/hooks/useArrivalOpen.js`.
