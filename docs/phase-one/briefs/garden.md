# Design Brief: Momentum Games Hub and the Cozy Garden

**Plan items:** GAME-2 (virtual garden), GAME-1 (room, shell refactor only), MOM-3 (coins spent here). Decisions it relies on: D-24 (3D low-poly, fixed angled camera, one shared engine), D-25 (reward engine rules), CLAUDE.md rule 5 (coin caps).
**Status:** Approved 2026-12-04. Decisions are in Section 9. First build: G0 + G1 (with sunshine pulled into G1).
**Constraints:** offline-first; works with rewards switched off (shows the "turned off" card); paused during focus; render on demand (no GPU use while idle); coins only move through `rewardService.buy`.

---

## 1. Job of the feature

The garden is a **place to breathe between pieces of work**. The productive part of the app earns the coins. The garden is where you spend them slowly, see something alive respond to you, and feel calmer when you leave than when you arrived.

The garden should hook people the way a real garden does: **anticipation and care**, not compulsion. There are no timers that punish, nothing dies, nothing is sold for a limited time, and nothing random is sold for coins.

## 2. Psychology: what pulls people back, and what keeps it healthy

| Principle | How the garden uses it |
|---|---|
| **Endowed progress.** People who start partway finish more often. | First visit: a starter pouch (3 sunflower and 2 daisy seeds) and one sprout already in the ground. The plot is never empty. |
| **Anticipation (dopamine comes from expectation).** | Every plant shows its next stage: "Blooms tomorrow afternoon". There is always something small coming, which gives a calm reason to return. |
| **IKEA effect.** We value what we built. | Free placement, paths and decorations. No "correct" layout. |
| **Goal gradient.** | A "Land for sale" signpost next to the plot shows a filling bar toward the next patch: "about 4 days at your pace". |
| **Collection and completion.** | A **Flower almanac**: one hand-drawn page per species with a calm fact. "7 of 16 found". |
| **Variable reward, kept small and free.** | About 1 bloom in 10 comes out in a rare colour. This is cosmetic, never sold, and never a loot box. The daily seed gift is a surprise species. |
| **Effort linked to reward (the bridge to work).** | **Sunshine:** each real focus session of 10+ minutes gives one sunshine drop. Tap it onto a plant to speed it up. It never pays coins, so it never touches the cap. |
| **Loss aversion without guilt.** | Plants droop gently when thirsty but **never die**. Coming back after a week shows them perking up when watered, with "They missed you", never "You neglected them". |
| **Attention Restoration Theory and biophilia.** Nature scenes measurably lower stress. | Soft wind sway, butterflies near blooms, light that follows the real time of day, optional ambient sound, and a **Breathe** mode. |
| **Overjustification guard.** | The garden pauses during focus. After about 15 minutes of play a soft line appears: "Your garden's happy. Ready to get back to your day?" It is dismissible and never blocks you. |

**Ethics: lines we will not cross.** No limited-time offers, no paid randomness, no streaks inside the garden, no push notifications by default, no red badges, and nothing lost by being away. Quiet hours (`utils/quietHours.js`) silence every garden prompt.

## 3. Part A: the Momentum games hub (UI/UX)

Today Momentum has one `RoomCard` low on the page. It becomes a proper **"Your places"** section.

**Placement:** directly under the hero (level, coins, streak), above Quests. Spending is the payoff of the hero, so it sits next to it.

**Two place cards side by side** (they stack on narrow windows):
- **A painted preview** of each place: a small static snapshot of the user's own room or garden, saved when they leave the game, with an illustrated fallback before the first visit.
- **A living status line:** Garden: "2 flowers would love water · Lavender blooms tonight". Room: "8 things placed · Bookshelf is 40 coins away".
- **A next-goal chip** with a progress bar (goal gradient), for example "Next: Wooden fence, about 3 days".
- **A soft dot** (not red, no number) when the garden has something waiting. The same dot can appear on the Momentum sidebar item, and it is quiet during focus and quiet hours.
- One primary button: "Visit your garden" or "Open your room".

**A shared game shell** (`components/game/GameShell.jsx`, refactored out of `CozyRoom.jsx`) gives both games the same frame:
- Header: back to Momentum, title and status, wallet, sound toggle, Breathe button.
- Stage (3D canvas) with the focus-pause card.
- Contextual floating toolbar (same keyboard grammar: R rotate, Enter place, Esc cancel, Del put away).
- Side panel with tabs. Room: Things / Shop. Garden: Seeds / Decor / Shop / Almanac.
- Shared first-visit coach marks (3 steps, skippable, shown once).

**Shared 3D bits** (`components/game/scene/`): camera rig (fixed angle, light orbit and zoom), time-of-day lighting, render-on-demand loop, grid pointer and ghost, and soft placement "pop" tweens. `RoomScene` moves onto these with no behaviour change.

**Reward timeline:** garden items switch from "Soon" to live and can be bought from the timeline, which already supports this.

## 4. Part B: the Cozy Garden game

### 4.1 The world
- A small **grassy island** with a fixed angled camera (D-24), warm low-poly style matching the room.
- **Starting plot:** 4 × 4 tilled soil tiles inside a larger lawn. The surrounding land is visible but soft and faded, with wooden "For sale" signposts on the next patches.
- The light follows real local time: morning haze, golden afternoon, dusk lanterns, and night with fireflies. Weather is calm and decorative only (light rain on some days, which also waters the plants: a small surprise gift).

### 4.2 Core loop (about 2 to 5 minutes)
1. **Arrive.** The camera eases in, plants sway, and anything that bloomed while you were away gets a little sparkle.
2. **Water.** Pick up the watering can and sweep it over plants (drag across many). Thirsty plants perk up with a small animation and sound. This is the most satisfying 10 seconds of the game.
3. **Use sunshine** (if you focused today). Tap a sunshine drop onto a plant and it visibly grows a step.
4. **Plant** a seed from the pouch onto an empty soil tile.
5. **Admire.** Rearrange, or (from G2) open Breathe.
6. **Leave.** The preview snapshot is saved for the Momentum card.

### 4.3 Plants and growth
- **Stages:** seed → sprout → leafy → bud → **bloom**. Once a plant blooms it **stays in bloom as decoration** (decorative gardening, not crops). It can be moved to another tile.
- **Growth runs on real time** while the plant is watered. Each species has a total grow time:

| Tier | Example species | Grow time | Seed price |
|---|---|---|---|
| Starter (free) | Sunflower, Daisy | 1 day | 0 (gift) / 30 |
| Common | Tulip, Marigold, Cosmos, Poppy | 1–2 days | 20–35 |
| Uncommon | Lavender patch, Hydrangea, Foxglove, Peony | 2–3 days | 60–90 |
| Rare | Cherry blossom sapling, Moonflower (blooms only at night), Lotus (needs the pond) | 4–6 days | 140–220 |

  This makes 14 to 16 species in total for the almanac. The existing catalog prices (Sunflower 30, Lavender 80) stay as they are.
- **Thirst (per PLAN):** after about **5 hours** since watering, the plant shows a gentle thirsty look (leaves tilt, and a tiny droplet icon appears). This is the visible prompt. **Growth keeps going for 24 hours after a watering, then pauses.** Water once a day and everything grows at full speed. A plant never dies and never goes back a stage. (See Q-G1.)
- **Sunshine boost:** each qualifying focus session (ANTI-1: 10+ minutes) creates one sunshine drop, read from `pomodoro_sessions` and claimed once per session id. One drop gives +3 hours of growth to one plant. You can hold at most 6. This is not a coin path, so the cap rule is untouched.
- **Rare colour:** decided by a hash of the plant id when it blooms (deterministic, about 10%), the same style as lucky finds.

### 4.4 Free seeds (no coins involved)
| Source | What | Limit |
|---|---|---|
| Starter pouch | 3 sunflower, 2 daisy, plus 1 planted sprout | Once |
| **Daily seed gift** | 1 common seed (surprise species). Ready on the first garden visit of any day on which you **showed up** (same rule as the show-up streak). | 1 a day, does not stack, missing a day loses nothing |
| Sunshine (not a seed) | 1 drop per focus session of 10+ min, speeds up one plant (4.3) | Hold max 6 |

Not included (user decision 2026-12-04): gathering seeds from blooms, level-up seeds, weekly-quest parcels.

Each gift is stored with a unique key (`starter`, `gift:2026-12-04`, `sun:<sessionId>`), so it is idempotent like the ledger.

### 4.5 Land expansion
- The plot grows by **patches** of 4 × 4 tiles, attached to the sides that have signposts. The player chooses which side, so layout is a creative choice.
- Prices rise with each patch: **150 → 250 → 400 → 600 → 850** coins (5 patches, from 16 to 96 tiles). At about 35 coins a day, the first patch takes about 4 days and the last about 3.5 weeks.
- Buying plays a short reveal: the signpost lifts, grass turns to soil, and butterflies drift over the new ground. The gain should feel visible.

### 4.6 Decorations and upgrades
From the existing catalog: **Wooden fence 300, Automatic watering 450, Farmhouse 1,200**. New:

| Item | Price | Notes |
|---|---|---|
| Stone path tile (pack of 4) | 25 | Walkable decor, tile layer |
| Wooden bench | 90 | Sit spot; Breathe mode uses it as the camera target |
| Lanterns | 70 | Glow at dusk |
| Bird bath | 110 | Birds visit |
| Small pond | 260 | Needed for lotus; frogs at night |
| Wind chimes | 80 | Adds a soft chime layer to ambient sound |
| Garden helper (hedgehog) | 650 | Phase G3: plants seeds from the pouch onto empty tiles you have marked ("workers that auto-plant", per PLAN) |

Automatic watering keeps every plant on its patch watered, so it never droops. That is a comfort item, not a power item.

### 4.7 Relax features
- **Breathe mode:** hides the UI, the camera slowly orbits to the bench, and a 1-minute breathing guide syncs with the wind sway (in 4, hold 4, out 6). It ends softly and does not lock you in. It links to Wellness, and later can count toward a Wellness practice.
- **Ambient sound:** wind, birds by day, crickets at night, and water if there is a pond. It is generated with WebAudio or uses tiny bundled CC0 loops, so it works offline. **Off by default** (see Q-G3), with a volume setting in Settings.
- **Haptic-feeling micro-animations:** squash and stretch on planting, droplet splash, and a bloom "unfurl". Everything respects `prefers-reduced-motion`.

## 5. Data (database.cjs, all in BACKUP_TABLES)

```sql
garden_plants (id PK, species TEXT, x INT, z INT, planted_at TEXT, watered_at TEXT,
               growth_ms INT, last_tick TEXT, bloomed_at TEXT, variant TEXT, gathered INT DEFAULT 0)
garden_items  (id PK, item_id TEXT, placed INT, x INT, z INT, rot INT, created_at, updated_at)   -- decor, like room_items
garden_seeds  (species TEXT PK, count INT)
garden_land   (patch_id TEXT PK, bought_at TEXT)
garden_gifts  (key TEXT PK, kind TEXT, payload TEXT, created_at TEXT)                           -- idempotent free seeds and sunshine
```

## 6. Code layout

| File | Role |
|---|---|
| `src/data/gardenItems.js` | Species, decor and land patches with prices (mirrors ECONOMY.md) |
| `src/utils/gardenGrowth.js` | Pure functions: tick growth, stage, thirst, sunshine, rare variant, ETA text |
| `src/utils/gardenGrid.js` | Pure functions: tiles from owned patches, canPlant/canPlace, patch adjacency |
| `src/services/gardenService.js` | DB access: plants, seeds, decor, land, gifts. Buying still goes through `rewardService.buy` (new `garden: true` flag → `gardenService.addOwned`) |
| `src/components/game/` | GameShell and shared scene parts (camera, lights, render-on-demand, grid ghost) |
| `src/components/garden/` | GardenScene, Plants (code-made low-poly, stage morphs), Decor, Almanac, garden.css (`gd-` prefix) |
| `src/pages/CozyGarden.jsx` | Lazy route `/momentum/garden` |
| `src/components/momentum/MomentumParts.jsx` | `PlacesSection` replaces `RoomCard` |
| `docs/phase-one/ECONOMY.md` + `rewardRules.js` | New prices (change both together) |

**Rules that still apply:** rule 1 (DB only through `platform`), rule 5 (no coin grants; garden gives seeds and sunshine only), and AI rule 4 (if the AI ever plants or buys, it does so through a registered tool with confirmation; not in this scope).

## 7. Build phases

| Phase | Scope | Size |
|---|---|---|
| **G0: Hub and shell** | GameShell plus shared scene refactor (room unchanged in behaviour), "Your places" section with snapshots, status lines and next-goal chips | S–M |
| **G1: Garden core** | Island, 4×4 plot, 8 species, seed pouch and shop, starter pouch, daily gift, sunshine from focus, plant/water/grow/thirst/bloom, 2 land patches, focus pause, time-of-day light, Almanac v1 | L |
| **G2: Delight and relax** | Rare colours, decor set, remaining land patches, Breathe mode, ambient sound, rain days, all 16 species | M–L |
| **G3: Comfort upgrades** | Automatic watering, fence, farmhouse, garden helper (auto-plant), seasonal palette | M |

Each phase ends with: lint clean, `npm run electron:dev` smoke test, PLAN.md and TODO.md updated.

## 8. Success signals (to check after launch)
- Median garden session is 2 to 6 minutes (long sessions are a warning sign, not a goal).
- Median time to the first land purchase is about 4 to 6 days.
- Players open the garden after a focus session more often than instead of one.
- No increase in the share of days with zero tasks among players who use the garden.

## 9. Decisions (user, 2026-12-04)
- **Q-G1 Thirst:** droop look at 5 h; growth pauses only after 24 h without water; never dies, never regresses.
- **Q-G2 Free seeds:** starter pouch + daily gift (show-up days only) + sunshine from focus. No bloom gathering, level-up or quest seeds.
- **Q-G3 Ambient sound:** off by default (built in G2).
- **Q-G4 Sunshine:** yes, built in G1.
- **Q-G5 Land:** 4×4 patches at 150 / 250 / 400 / 600 / 850 (G1 builds the first two; data covers all five).
- **Build scope:** G0 + G1 first.
- **Pick a flower into a basket, vase in the room (GAME-6, user 2026-12-10, replaces the GAME-5 album):** "I don't want the album. I just need to pick the flower in the garden and save it somewhere, aligned to our app vision." The Pick tool (key 4) picks a bloom: the plant steps back to Leafy and blooms again after 35% of its grow time (`utils/gardenPick.js`, `garden_plants.gathered` counts picks). The flower goes into the Basket tab as a vase (`room_items` row, `vase:<species>[:rare]`, unplaced), and "Put in a vase in your room" opens the Cozy room with `?place=`; vases are floor items, can be put away, no cap. Rare colour about 1 in 10 (hash of plant id + pick number). Q-G2 is respected: no coins and no seeds come from picking. The 6 pressed flowers of the old album migrate into the basket (`press:<plantId>` ids, idempotent); `garden_album` stays in syncedStore as a legacy read-only key.
