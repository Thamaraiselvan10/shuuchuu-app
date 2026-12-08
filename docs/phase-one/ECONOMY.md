# Shuuchuu Economy (MOM-4)

The single source for reward numbers. The code copy is `ECONOMY` and `CATALOG` in `src/utils/rewardRules.js`. **Change both together.**

## Principles

1. **Every coin passes the daily cap** (ANTI-2, CLAUDE.md rule 5). No source is exempt.
2. **Badges and levels give XP, never coins.** XP has no cap; it is not a currency.
3. **Coins come only from real activity** in the database (`task_completions`, `pomodoro_sessions`, `habit_logs`), reconciled into an idempotent ledger. UI code and the AI never grant coins directly (D-25).
4. **One payout per thing.** One ledger row per task, session or habit-day. Undo takes it back and redo restores it, as often as you toggle: the coins always match whether it is done now, and the net never exceeds one payout.
5. **Coins count from the day the engine started.** Badges count all history (a welcome head start in XP).

## Earning

| Source | Coins | XP | Rules |
|---|---|---|---|
| Finished task | 4 | 10 | +2 coins (+5 XP) if from Today's Focus; +2 coins if high priority. |
| Task 7 to 12 of the day | half | half | ANTI-4. |
| Task 13+ of the day | 0 | 2 | ANTI-4. |
| Quick or junk task | 1 | 2 | ANTI-3: title under 3 characters or no letters, or added and finished within 3 minutes. |
| Focus session | 1 per 5 min, max 12 | = minutes, max 60 | ANTI-1: under 10 minutes earns nothing. +2 coins for an uninterrupted 25+ minute session. Sessions after the 6th of a day pay half. |
| Habit check-in | 3 (did more: 4) | 8 (10) | Once per habit per day. Skips earn nothing. |
| Daily quest (3 a day) | 6 each | 20 | Claimed by the user. 3 of the 20 below, one per theme, seeded by the date; yesterday's three are left out. Re-checked against real activity when claimed. |
| Weekly mission (1 or 2 a week) | 20 each | 80 | Resets Monday. From the 9 below, never two of one theme. Two missions can add 40 coins a week, still under the daily cap. |
| Lucky find | 3 | 0 | About 1 in 12 good tasks (first 6 of the day), deterministic per task. |
| Welcome back | 8 | 20 | STREAK-2: first active day after 3+ days away not covered by freezes. |
| Badge (55) | 0 | 30 / 80 / 200 / 500 | Common / rare / epic / legendary. XP only. |
| **Daily cap** | **60** | none | All coin sources together. "Done again" restores don't count twice. |

**Expected pace:** a light day (2 tasks, 1 session, 2 habits) is about 25 coins; a solid day (4 tasks, 2 sessions, 3 habits, 2 quests) reaches the 60 cap. Planning figure: **about 35 coins a day**.

## Quests and missions (MOM-6)

Every stat comes from an existing table (D-25); quests never create a reward path outside `rewardService.claimQuest`, which goes through the cap. Code: `DAILY_POOL`, `WEEKLY_POOL` in `rewardRules.js`; stats in `rewardStats.js`. Diary is counted by entry date only.

**Daily (20), ids never renamed:** tasks3, tasks5, hightask (task_completions.priority 2+), focustask (was_focus), focus25, focus50, session25, sessions2 (two 25+ min sessions), earlyfocus (10+ min session starting before 10 am), habits2, allhabits (every habit due today, habit_logs and habits schedule), wellness1, wellness2, breakafter (a screen-break practice in wellness_log after a session ended), diary1 (diary_entries.entry_date), notes3 (notes.created_at), plan3 (tasks.focus_date), closeday (reward_meta closed_days), calendar1 (events.created_at), step1 (goal_steps.done_at). Quests that need habits or open goal steps are left out when there are none.

**Weekly (9):** w-focus5h, w-focus10h, w-show5, w-tasks15, w-habits12, w-perfect3 (3 days with every due habit checked, 2+ habits), w-steps3, w-calm5, w-diary4.

## Badges (MOM-7)

55 badges, all history, one pass (`computeAll`). Groups: Focus 8, Tasks 8, Habits 6, Goals 6, Notes and Diary 7, Wellness 5, Consistency 7, Explorer 4 (sections tried: tasks, focus, habits, goals, notes, diary, wellness, calendar, garden or room), Seasonal 4 (December days and focus, first 7 days, New Year's Day). Emblems are code-drawn in `components/momentum/badgeArt*.js`. Check: `node scripts/check-reward-rules.mjs`.

## Levels (XP)

| Level | XP | Title |
|---|---|---|
| 1 | 0 | Fresh Start |
| 2 | 150 | Spark |
| 3 | 400 | Steady Hand |
| 4 | 750 | Habit Builder |
| 5 | 1,200 | Deep Diver |
| 6 | 1,800 | Flow Finder |
| 7 | 2,600 | Craftsperson |
| 8 | 3,600 | Lighthouse |
| 9 | 4,800 | North Star |
| 10 | 6,200 | Quiet Master |
| 11+ | +1,600 each | Quiet Master II, III, ... |

At about 150 XP a day, level 5 takes about a week and level 10 about six weeks.

## Spending (reward timeline)

Target from the plan: small items every day or two, big ones a week or more (at ~35 coins a day).

| Item | Price | Where | Days at 35/day | Available |
|---|---|---|---|---|
| Sunflower seeds (pack of 3) | 30 | Garden | 1 | **Now** |
| Potted monstera | 40 | Cozy room | 1-2 | **Now** |
| **Streak freeze** | **45** | Momentum | 1-2 | **Now** (hold max 2) |
| Cozy cats stickers | 60 | Diary | 2 | Soon (DIARY-4) |
| Reading lamp | 70 | Cozy room | 2 | **Now** |
| Lavender seeds (pack of 3) | 80 | Garden | 2-3 | **Now** |
| Night sky stickers | 90 | Diary | 3 | Soon |
| Bookshelf | 150 | Cozy room | 4-5 | **Now** |
| Window seat | 260 | Cozy room | 7-8 | **Now** |
| Wooden fence | 300 | Garden | 8-9 | Soon |
| Automatic watering | 450 | Garden | 13 | Soon |
| A second room | 900 | Cozy room | 26 | **Now** |
| Farmhouse | 1,200 | Garden | 34 | Soon |

### Cozy room (GAME-1), all live

Little cactus 0 (free starter), side table 45, round rug 50, wooden chair 60, sunset painting 90, armchair 120, desk 180, sleeping cat 220, cozy bed 300, plus the items above. Source: `src/data/roomItems.js`. Items can be bought more than once (except the second room). Buying goes through `rewardService.buy` (ledger `spend` row), then the item waits in the room's storage.

### Cozy garden (GAME-2), G1 live

Brief: `briefs/garden.md`. Source: `src/data/gardenItems.js`. Buying goes through `rewardService.buy` (ledger `spend` row), then `gardenService.addOwned` lands it. The garden never pays coins, so the daily cap (60) is untouched.

**Seed packs** (each purchase = 3 seeds): sunflower 30, daisy 25, tulip 25, marigold 20, cosmos 30, poppy 35, lavender 80, hydrangea 90. Grow times (watered hours): sunflower 24, daisy 24, marigold 30, tulip 36, cosmos 40, poppy 48, lavender 60, hydrangea 72.

**Land patches** (4 x 4 tiles, you pick the side): 150, 250, 400, 600, 850. Only the first two are for sale in G1 (about 4 days and 7 days at 35 a day). Patches must be bought in order.

**Care rules** (decision D-26): thirsty look after 5 h without water; growth only runs within 24 h of the last watering; plants never die or go back a stage; blooming plants stay as decoration.

**Free seeds and sunshine** (no coins):

| Source | What | Limit |
|---|---|---|
| Starter pouch | 3 sunflower, 2 daisy seeds and one planted sprout | Once (`starter`) |
| Daily gift | 1 common seed, species set by the date | 1 a day, only on a show-up day (same rule as the streak), key `gift:YYYY-MM-DD` |
| Sunshine | 1 drop per focus session of 10+ minutes, +3 h growth on one plant | Hold up to 6; sessions from the day the garden started, last 7 days; key `sun:<sessionId>` |

Not in the garden: gathering seeds from blooms, level-up seeds, quest parcels. Fence, automatic watering and farmhouse stay "Soon" (G3).

## Streak freezes (STREAK-1)

- The **show-up streak** counts days with a finished task, a focus session of 5+ minutes, or a habit check-in.
- Everyone starts with **1 freeze**. Earn **1 for every 7 days in a row** (only for streaks after the engine started). Buy one for **45 coins**. Hold at most **2**.
- A freeze is used automatically when a gap closes (you come back) and you hold enough freezes for the **whole** gap. If the gap is longer than your freezes, the streak resets and you keep the freezes.

## Integrity (ANTI-5)

`reward_ledger` is append-only. Each row stores `hash = SHA-256(prev_hash | seq | day | source | source_id | coins | xp | created_at)`. The Momentum page re-checks the chain and says "all intact" or "changed outside the app". This is **tamper-evident**, not tamper-proof: a determined user can rewrite the whole chain locally. Real protection needs server-side records (`REL-1`), required before coins can buy anything with real-world value.

## Several devices (SYNC-1 4a-2)

The ledger syncs with the account, and the 60 coins a day cap holds across ALL devices.

- Each device has its own hash chain (rows carry a `device_id`; old rows with none belong to this device). The Momentum check re-verifies every chain separately. The hash text is unchanged.
- A task, session or habit check-in already paid on any device is never paid again (same `source` + `source_id`).
- Offline on two devices, the same thing can be paid twice. After they meet, the later row (ordered by created time, then device, then seq) is cancelled by its own device with a `dup` row.
- Offline on two devices, together they can earn over 60 in a day. After they meet, the rows that went over the cap (same order) are cancelled by their own device with `cap` rows, so the day nets exactly 60 and two devices never cancel the same row. `restore` rows are not counted toward the cap, as before.
- Undo and redo (the `reverse` / `restore` rows) alternate the same way across devices; rows cancelled as duplicates are not counted.
- Not shared: the garden's last-visit clock (`garden_last_visit`). Not paid anywhere but the engine (rule 5). Code: `src/utils/rewardChain.js`, `src/services/rewardService.js`.

## Review

Re-balance after the first 20 to 50 real users (launch plan): check median coins a day, how many people hit the cap, and time-to-first-purchase.
