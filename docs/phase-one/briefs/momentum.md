# Design Brief: Momentum and the Reward Engine

**Plan items:** MOM-1..4, ANTI-1..5, STREAK-1/2. Also built: quests, XP levels with titles, lucky finds (the plan's "ideas under consideration"). Decisions: D-24 (games are 3D low-poly), D-25 (engine rules).
**Approved:** 2026-12-01 ("go with your recommendations").
**Constraints:** offline-first; coin cap on every path (CLAUDE.md rule 5); rewards come from real activity only; can be switched off entirely (Settings > Sections > Momentum rewards).

## Job of the section

Make progress **visible and a little delightful**, without turning work into a slot machine. People should feel "I'm becoming someone who shows up", not "I must grind coins".

## Psychology principles

| Principle | Where it shows up |
|---|---|
| **Progress principle.** Seeing progress sustains motivation. | Level emblem with XP ring; activity log of every reward and why. |
| **Endowed progress + collection.** | Badge cards show partial progress bars; collected count "7 of 23". |
| **Goal-gradient.** Effort rises near a goal. | Reward timeline: a gold line fills toward the next item, "about 3 days" at your pace. |
| **Variable reward, kept small.** | Lucky finds: ~1 in 12 good tasks, 3 coins. Never the main source. |
| **Loss aversion without guilt.** | Streak freezes cover missed days automatically; no red, no "you lost". |
| **Fresh start effect.** | Welcome back: kind message, small restart bonus, a badge for coming back. |
| **Overjustification guard.** Rewards shouldn't replace the real reason. | Daily cap shown openly; after the cap, work still counts (XP, badges); rewards can be turned off. |
| **Trust through transparency.** | "How rewards work" lists every number; ledger integrity check is visible. |

## Engine (services/rewardService.js)

- `sync()` reads `task_completions`, `pomodoro_sessions`, `habit_logs` and writes missing rewards to `reward_ledger` (unique `(source, source_id)`). Runs after activity changes (RewardsContext, debounced) and every 5 minutes. The first run after launch is quiet (no toasts).
- Order: earnings in time order (so cap and diminishing returns apply in sequence) → undo/redo → freezes and welcome back → badges.
- Ledger rows are hash-chained (ANTI-5). `verify()` recomputes the chain.
- Quests are computed from today's/this week's stats and claimed by the user (`claimQuest`). Purchases go through `buy()` (only streak freezes are live).
- New tables: `reward_ledger`, `reward_badges`, `reward_meta` (also in backups).

## Page layout (/momentum)

1. Hero: **Level card** (hex emblem + XP ring, title, XP to next title) · **Coins** (balance, today vs cap) · **Show-up streak** (freezes as ice cubes, buy one).
   MOM-9: the three cards are one flat row (1.35fr / 1fr / 1.15fr) with footer chips: Level ("Today +N XP", "Next badge: name n/m"), Coins ("Saving for: item · ~N days"). At 1180 px or less the Level card takes the full row; at 700 px or less one column.
2. Welcome-back banner (only on the day it applies).
3. **Today's quests** (3) + **This week** (1), claim buttons · **Activity log** grouped by day, integrity badge.
4. **Reward timeline** across Momentum, Diary stickers, Cozy room and Garden; non-live items marked Soon.
5. **Your collection**: collectible badge cards (common slate, rare blue, epic violet, legendary gold with foil), filter All / Collected / To unlock, detail sheet.
6. **How rewards work** (folded).

Elsewhere: coin + level pill in the header, Momentum in the sidebar (with a dot count of new badges), Profile achievements shelf shows collected cards, Dashboard "Close your day" counts toward the Clean Close badge.

## Places: Room note (GAME-6)

Flowers picked in the garden arrive in the Cozy room as vases ("From your garden" in Your things). They cost and earn nothing, so they never touch the coin economy; the Room never prices or sells them.
