# CLAUDE.md: Shuuchuu Project Guide

Read this first in any session. It covers what the app is, where things live, and the rules that matter.

## What this is

**Shuuchuu** is a Windows desktop productivity app built with **Electron + React (Vite)**.

- **Offline-first.** Everything must work without a network. No account is needed.
- **Data:** SQLite through `sql.js`, running in the Electron main process (`database.cjs`). Renderer code reaches it through `window.electronAPI.dbQuery(...)` (see `preload.js`).
- **Free** to use. Phase one adds AI features.

## Where to find the plan

| Need | File |
|---|---|
| What to build, and why | [docs/phase-one/PLAN.md](docs/phase-one/PLAN.md) |
| What to build next, in order | [docs/phase-one/TODO.md](docs/phase-one/TODO.md) |
| Dependencies and install steps | [requirements.md](requirements.md) |
| Landing page spec | [landing_page_spec.md](landing_page_spec.md) |

Items use stable IDs such as `TASK-1`, `AI-2`, `MOM-3`. Use them in commit messages, PR titles and code comments. Locked decisions (D-1 onward) are in PLAN.md Section 4. Do not change them without updating that table.

## Current phase

**Phase one in progress.** Phase zero (MVP) is done. Status per item is tracked in PLAN.md (status column) and TODO.md (checkboxes). When you finish an item, update both.

## Code layout

```
main.js              Electron main process (window, tray, mini mode, IPC handlers)
preload.js           Exposes window.electronAPI through contextBridge
database.cjs         SQLite (sql.js) setup and queries
index.html           Vite entry HTML
src/
  main.jsx           React entry
  App.jsx            HashRouter and route table (all pages)
  layouts/           Layout.jsx: app shell (header, audio, completion modal) and the small-window drawer state
                     Sidebar (NAV-1): Sidebar.jsx, sidebar.css (sb- prefix), navItems.js (single source: groups, items,
                     icons, routes, Ctrl+1..9 order), useNavSignals.js (feeds the dots; rules in utils/navSignals.js).
                     Modes: settings.sidebar.mode rail | expanded | auto. Brief: docs/phase-one/briefs/sidebar.md
  pages/             One file per section (Tasks, Goals, Habits, Notes, Diary, ...)
  context/           Global state (Tasks, Goals, Habits, Timer, Settings, Theme, Auth, ...)
  services/          Data access. Currently calls window.electronAPI directly (see below)
  components/        Reusable UI (Modal, Button, Card, ...)
  components/tasks/  Tasks page redesign: TodayFocusPanel, FocusPicker, ProgressPanel,
                     CategoryCard, RescheduleModal, EstimatePicker, tasks.css (tk- prefix)
  components/focus/  Focus Time redesign: FocusDial (hourglass SVG), FocusTaskPicker, focus.css (fx- prefix)
  components/settings/ Settings redesign: settingsRows.jsx (the registry: every setting is a row), controls.jsx,
                     settings.css (st- prefix). Add a setting = add a row + a default in SettingsContext.DEFAULT_SETTINGS
  components/profile/ Profile redesign: ProfileParts (identity card, year ribbon, totals), ProfileSheet, profile.css (pf- prefix)
  components/diary/  Diary redesign: LockScreen, VaultModal, MoodBar, Stickers, DiaryPanels, diary.css (dy- prefix)
                     Encryption lives in services/diaryVault.js (WebCrypto; key only in memory)
  components/notes/  Notes redesign: NoteEditor (TipTap), SketchPad/SketchNode, SortInbox, CaptureBox
                     (global-hotkey window, ?view=capture), notes.css (nt- prefix)
  components/calendar/ Calendar redesign: TimeGrid (day/week, drag), MonthGrid, AgendaList, SidePanel,
                     ItemModal, ItemPopover, WeekPlanner, calendar.css (cl- prefix)
  components/habits/ Habits redesign: HabitBuilder, HabitRow, HabitIntro, habits.css (hb- prefix)
  components/momentum/ Momentum (MOM): MomentumParts (level, coins, streak, quests, reward timeline, badge cards,
                     activity log), momentum.css (mo- prefix). Engine: services/rewardService.js (hash-chained
                     ledger, sync from real activity), rules + numbers: utils/rewardRules.js and docs/phase-one/ECONOMY.md.
                     context/RewardsContext.jsx runs the sync. Never pay coins outside the engine (rule 5).
  components/game/   Shared game shell (GAME-1/2): GameShell (header, focus-pause card, tabs, coach marks), game.css (gm- prefix),
                     snapshot.js (place previews for Momentum), scene/ (GameCanvas render-on-demand, CameraRig, PhaseLights, GridGhost)
  components/garden/ Cozy garden 3D game (GAME-2): GardenScene (island, soil tiles, signposts), Plants (code-made low-poly, stage morphs),
                     Almanac, garden.css (gd- prefix). Page: pages/CozyGarden.jsx (lazy, /momentum/garden). Data: data/gardenItems.js;
                     rules: utils/gardenGrowth.js (growth, thirst, sunshine) and utils/gardenGrid.js (land); storage: services/gardenService.js.
                     Garden never pays coins: only seeds and sunshine. Buying goes through rewardService.buy.
  components/room/   Cozy room 3D game (GAME-1, D-24): RoomScene (React Three Fiber, render-on-demand), Furniture
                     (code-made low-poly models), room.css (rm- prefix). Page: pages/CozyRoom.jsx (lazy, /momentum/room).
                     Catalog: data/roomItems.js; grid rules: utils/roomGrid.js; storage: services/roomService.js.
  components/dashboard/ Dashboard ("Today") redesign: DashboardParts (Now card, day strip, cards, Close your day),
                     dashboard.css (db- prefix). Rules in utils/dashboardInsights.js
  components/arrival/ Arrival (ARR-1, D-28; replaces the startup popups, delivers RIT-1/RIT-2): Arrival.jsx (once-a-day
                     controller, Welcome back chip), ArrivalBeats.jsx (breath, identity, action cards, tip), arrivalEvents.js
                     (Settings Preview), arrival.css (ar- prefix). Rules: utils/arrivalRules.js (mode, once-a-day, tip of the day).
                     Shared Close-your-day actions: services/dayRitual.js (Dashboard and Arrival both use it)
  components/extensions/ Extensions "Coming soon" page (EXT-1): ExtensionCard, ExtensionSheet, extensions.css (ex- prefix).
                     Catalog: data/extensions.js; page: pages/Extensions.jsx; interest and suggestions stored in the
                     app_meta table via services/appMetaService.js (in backups)
  components/goals/  Goals & Projects redesign: GoalCard, GoalTimeline, GoalWizard, JourneyPath,
                     MilestonePanel (steps), GoalSidePanel, people.jsx (team slots), goals.css (gl- prefix)
  utils/             taskInsights.js: pure rules for focus, nudges, stats (no React, no DB)
                     focusMath.js: dial angles, sand levels, eye-rest rule
                     goalInsights.js: horizon, pace forecast, stall detection, goal-gradient copy
                     habitInsights.js: never-miss-twice streaks, habit strength, schedules, heatmap
                     calendarInsights.js: repeats, overlap layout, day load, Find a time, quick-add parser
                     navSignals.js: sidebar dots (needs-you-now rules), Today glyph, sprout stage, focus ring numbers
  services/sessionService.js  Focus session records (pomodoro_sessions)
  platform/          index.js: the only file that touches window.electronAPI (F-1)
  ai/                tools.js: AI tool registry skeleton (F-2)
  hooks/             Custom hooks (useTimer, useKeyboardShortcuts)
  data/              Static content (articles.js, indianHolidays.js, themes.js = accent themes)
public/              Static assets (avatars, music)
documentation/       Older product docs (PDFs and Project_Documentation.md)
docs/phase-one/      Plan and build checklist (see above)
```

## Rules to follow

1. **Keep Electron code in one layer.** Pages, contexts and services must not call `window.electronAPI` directly once `F-1` in TODO.md is done. Until then, put new Electron calls behind the same pattern the existing services use, and note it. Android (Capacitor) comes later and cannot use Electron APIs.
2. **Offline first.** Any feature must work with the network off. AI features may show "AI not available" offline, but nothing else may depend on the network.
3. **Never embed API keys in the renderer.** Remote AI calls go through the backend server (`REL-1`). The endpoint address is a setting (`F-4`).
4. **AI tools are the source of truth for AI actions.** When the AI changes data, it calls a registered tool (`F-2`). It must not write to the database directly. Any change that the user did not explicitly ask for needs a confirmation step.
5. **Respect the coin economy.** Coins are capped per day (`ANTI-2`). Do not add any reward path that skips the caps.
6. **Goals plans, Tasks does** (D-7). Do not merge the two sections.
7. **Do not commit unless asked.** Do not commit `.env`, `node_modules/` or `dist/`.

## Known issues and traps

- **Old copy in the repo: `--win32-x64/`.** This is a stale Electron build with an older copy of `src/` and `electron/`. It is tracked by git and pollutes searches. Do not edit it or search it. Ask the user before deleting it.
- **Firebase is leftover.** `.env.example`, `firebase.json` and parts of `README.md` mention Firebase cloud sync, but `src/` does not use Firebase. The app is local-only. Do not add Firebase calls without asking.
- **Fake local user.** `src/context/AuthContext.jsx` creates a local user and has no real sign-in. This matches the no-account rule (D-2).
- **Missing icon.** `main.js` loads `assets/icon.png`, but the `assets/` folder is not in the repo.
- **Two `invoke` definitions in `preload.js`.** The second overrides the first. Check before changing either.
- **Version mismatch.** `package.json` says `1.0.0`, `README.md` badge says `1.3.1`.

## Commands

```bash
npm install             # install dependencies
npm run dev             # Vite dev server only (web)
npm run electron:dev    # Vite + Electron together (desktop, hot reload)
npm run electron:build  # production build and Windows installer (output in dist/)
npm run lint            # ESLint (no ESLint config file found in the repo yet)
```

## Working style for this repo

- Prefer small, focused changes. Reference the item ID in the change.
- When a plan decision is unclear, check PLAN.md Section 10 (deferred questions). Do not decide those without the user.
- For a new section redesign, read its design brief in `docs/phase-one/briefs/` first (created by `F-5`).
