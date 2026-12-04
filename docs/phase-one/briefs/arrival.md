# Design Brief: Arrival (the opening moment)

**Replaces:** the three startup popups in `Layout.jsx` (ProfilePopup "Who am I?", DailyBriefingModal, FocusRulesModal) and the forced "Take a deep breath…" pause between them.
**Also delivers:** RIT-1 (morning top three) and RIT-2 (evening review) as part of the same moment.
**Status:** Approved 2026-12-04 (once a day; recommended options).

## What is wrong today

| Problem | Why it hurts |
|---|---|
| Three modals in a row on **every launch** | Modal fatigue: people learn to click through without reading. The identity line stops working. |
| 1.5 s forced wait between each | It feels like the app is slow, not calm. It is a delay the user didn't choose. |
| The same content at 9 am, 3 pm and 10 pm | The moment ignores context, so it feels like noise. |
| Five focus rules every time | A wall of advice is read once, then ignored (habituation). |
| A briefing that lists tasks | It duplicates the Dashboard and starts the day with a list instead of a choice. |
| Blocks the app | It gets in the way of someone who opened the app to do one quick thing. |

## The idea: one calm, context-aware Arrival, at most once a day

Arrival is a **single full-window moment** that makes it easy to step from "life" into "work". It takes about **10 to 20 seconds**, has one primary button, and can be skipped at any point with Esc or "Skip".

It is a threshold ritual, not a checklist. It answers three questions: *Who am I being today? What matters today? What do I do first?*

### When it shows
- The **first time the window is shown on a new day** (not on every launch; a background start at Windows login doesn't count).
- **Never** during a running focus session, during quiet hours, or in the capture or mini-timer windows.
- Later opens on the same day get no popup. If you were away 2+ hours, a small, non-blocking "Welcome back" chip appears in the header, with one tap back into your current focus task.
- Dev mode keeps skipping it, but a Settings button "Preview Arrival" lets you test it any time.

### What it shows (adapts to time and situation; first match wins)

| Situation | Arrival becomes | Psychology |
|---|---|---|
| Back after 3+ days | **Fresh start.** "Welcome back. Today is a clean page." No numbers about the gap. One button: "Pick one thing for today". | Fresh-start effect; no guilt |
| Morning (before your work end) and no plan for today | **Plan.** Identity line, then **Pick today's three** (RIT-1). Tasks from Today's Focus candidates, tap up to 3. | Implementation intentions; decision limit (3) |
| Morning, plan already made | **Begin.** Identity line, today's three shown, button "Start with <first task>" opens Focus with it. | Reduced friction to the first action |
| Evening (after your work end) | **Close.** "How did today go?" Done list, move the rest to tomorrow, one line "What went well?" saved to the Diary (RIT-2). | Zeigarnik closure; savoring |

### The three beats (each only if it has something to say)
1. **Breath (2–4 s, optional).** One slow breath circle syncing to the light. Any key skips. Off in Settings → off. It is no longer a forced wait between popups; it opens the moment instead.
2. **Identity line.** "You're becoming someone who …", taken from Profile (`bio` / identity). If it's empty, a soft link: "Write a line about who you're becoming". Identity-based habits (Atomic Habits).
3. **The action card** from the table above, plus **one small rule for today**: one focus tip a day, rotating from a pool of about 20 (seeded by date). This replaces the five-rule wall: spaced, short and fresh.

### Look and feel
- Full-window soft backdrop with the Dashboard's time-of-day light (dawn, daylight, dusk), large calm type and generous space. One card, not stacked modals.
- Motion is gentle fades only, and respects `prefers-reduced-motion`.
- Keyboard: Enter is the primary action, Esc skips, and 1 / 2 / 3 picks tasks.
- Copy is warm and short. Never "You have 14 overdue tasks".

## Settings (General → "When the app opens")
- **Arrival:** Every day (default) / Weekdays only / Off.
- Toggles: Breath beat (on), Identity line (on), Evening close (on).
- "Preview Arrival" button.
- The old three switches (`startup.whoAmI`, `briefing`, `focusRules`) are migrated: if all three were off, Arrival = Off.

## Code
- `src/components/arrival/`: `Arrival.jsx`, `ArrivalBeats.jsx`, `arrival.css` (`ar-` prefix).
- `src/utils/arrivalRules.js` (pure): which mode, should it show today, tip of the day.
- `Layout.jsx`: replace the startup flow with `<Arrival />`. Remove the old three components once nothing imports them.
- Reuse: `dashboardInsights.dayPhase`, the Today's Focus pick logic (`taskInsights`, `FocusPicker`), "Close your day" logic (move to tomorrow), `quietHours`, Diary entry creation for the evening line.
- Last-shown day stored in `localStorage.arrival_last_day`.

## Success signals
- Skip rate under 40% after week two (today's popups are probably near 100% click-through without reading).
- More days with a Today's Focus plan made before 11 am.
- Median time in Arrival is under 25 s.
