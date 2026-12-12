# CLAUDE.md: Shuuchuu Project Guide

Read this first in any session. It covers what the app is, where things live, and the rules that matter.

## What this is

**Shuuchuu** is a Windows desktop productivity app built with **Electron + React (Vite)**.

- **Offline-first.** Everything must work without a network. No account is needed. Cloud sync is optional and the diary only syncs encrypted, with its own passphrase.
- **Data:** SQLite through `sql.js`, running in the Electron main process (`database.cjs`). Renderer code reaches it through `window.electronAPI.dbQuery(...)` (see `preload.js`).
- **Free** to use. Phase one adds AI features.

## Where to find the plan

| Need | File |
|---|---|
| What to build, and why | [docs/phase-one/PLAN.md](docs/phase-one/PLAN.md) |
| What to build next, in order | [docs/phase-one/TODO.md](docs/phase-one/TODO.md) |
| Dependencies and install steps | [requirements.md](requirements.md) |
| Landing page spec | [landing_page_spec.md](landing_page_spec.md) |
| Desktop changes still to port to the web app | [docs/WEB_PORT_LOG.md](docs/WEB_PORT_LOG.md): add one entry (newest first) for every desktop change |

Items use stable IDs such as `TASK-1`, `AI-2`, `MOM-3`. Use them in commit messages, PR titles and code comments. Locked decisions (D-1 onward) are in PLAN.md Section 4. Do not change them without updating that table.

## Current phase

**Phase one in progress.** Phase zero (MVP) is done. Status per item is tracked in PLAN.md (status column) and TODO.md (checkboxes). When you finish an item, update both.

## Code layout

```
main.js              Electron main process (window, tray, mini mode, IPC handlers)
preload.js           Exposes window.electronAPI through contextBridge
database.cjs         SQLite (sql.js) setup and queries. Sync tracking (SYNC-1 Step 2): updated_at on every synced table, triggers write sync_outbox
                     (only when sync_state.enabled = 1, never while applying = 1), SYNC_TABLES, helpers for the future sync engine. Local deletes stay hard deletes
                     Shared goals (SOC-9): shared_id on goals/goal_phases/goal_steps/goal_activity + done_by on goal_steps; rows with shared_id never reach sync_outbox, allRows, a personal push or pull (trigger filter, coerce strip, pull guard);
                     social triggers write shared_outbox only while sync_state.social_user_id is set; helpers applyShared, shareGoalLocal, keepSharedCopy, dropShared, getSharedOutbox, clearSharedOutbox, sharedPending, requeueShared. Rewards and profile stats count only done_by IS NULL
auth.cjs             Accounts (AUTH-1): supabase-js client in the main process, session in userData/auth-session.bin encrypted with safeStorage,
                     IPC auth:* and event auth:changed, error mapping, fake backend for tests (SHUUCHUU_TEST=1 + SHUUCHUU_FAKE_AUTH=1).
                     Tokens never reach the renderer. db-query in main.js refuses sync_outbox and sync_state.
sync/                Cloud sync engine (SYNC-1 Step 4a-1), CommonJS, main process only: cloud.cjs (transport, injectable), coerce.cjs, engine.cjs
                     (push, pull, first-sync merge/wipe), push.cjs, pull.cjs, tables.cjs (SKIP list), scheduler.cjs, errors.cjs, index.cjs
                     (status, IPC sync:*, events), diary.cjs + diaryCrypto.cjs + keystore.cjs (diary passphrase, envelope), settings.cjs (settings row). Renderer side: platform `sync`, hooks/useSyncBridge.js. Check: node scripts/check-sync-engine.mjs
social/              Grove (SOC-2 skeleton built; brief docs/phase-one/briefs/friends.md): friends, habit buddies, shared goals. Main process, CommonJS, beside sync/. index.cjs (register, IPC social:*, events
                     social:status/changed/applied, scheduler 90 s / 10 min, sign-out clears cache and queue, test-fake-social), cloud.cjs (injectable transport over the signed-in client), engine.cjs
                     (cycle: my card, inbox, offline queue, snapshot, grove lists, SOC-8 habit buddies: publish my check-ins (done/more/rest, diff in rules.cjs), shared_pull partners into social_cache, never into habit_logs; SOC-4 handlers: grove, person, findByCode, growWith, stopGrowingWith, respond, removeFollower, block, unblock, online only with cached reads; shared items come in SOC-8+), rules.cjs (codes, whitelist, SocialError), testFake.cjs (in-memory world: aiko, ben, chen, dee;
                     SHUUCHUU_TEST=1 + SHUUCHUU_FAKE_AUTH=1 + SHUUCHUU_FAKE_SOCIAL=1). Local tables social_cache and social_queue (database.cjs; refused to the renderer like sync_outbox via isPrivateSql).
                     auth.cjs getSocialSession() (also answers for the fake backend). Renderer side: platform `social`, onSocialStatus/Changed/Applied. Check: node scripts/check-social-engine.mjs
                     (index.cjs, cloud.cjs, engine.cjs, rules.cjs, testFake.cjs). Cloud schema (SOC-1, written, not applied): docs/phase-one/migrations/2026-12-11_grove.sql
config/cloud.json    The ONE source of truth for the Supabase URL and publishable key (read by auth.cjs and src/config/cloud.js; in build.files)
index.html           Vite entry HTML
src/
  main.jsx           React entry (fonts come from fonts.css: latin subset, woff2 only; App.jsx lazy-loads every page)
  App.jsx            HashRouter and route table (all pages)
  layouts/           Layout.jsx: app shell (header, background music, session-end overlay) and the small-window drawer state
                     Header.jsx (slim header: title/trail, search field, bell, avatar), CommandPalette.jsx (Ctrl+K: Go to,
                     Do, Settings rows), header.css (hd- prefix, extends headerMenus.css), HeaderMenus.jsx (bell, avatar menu)
                     Sidebar (NAV-1): Sidebar.jsx, sidebar.css (sb- prefix), navItems.js (single source: groups, items,
                     icons, routes, Ctrl+1..9 order), useNavSignals.js (feeds the dots; rules in utils/navSignals.js).
                     Modes: settings.sidebar.mode rail | expanded | auto. Brief: docs/phase-one/briefs/sidebar.md
  pages/             One file per section (Tasks, Goals, Habits, Notes, Diary, ...)
  context/           Global state (Tasks, Goals, Habits, Timer, Settings, Theme, Auth, ...). AccountContext.jsx (AUTH-1): signed-in status + openAccount(view)
                     for the one Account sheet (not AuthContext, which is the old local-user stub)
  services/          Data access. Currently calls window.electronAPI directly (see below)
  components/        Reusable UI (Modal, Button, Card, ...)
  components/tasks/  Tasks page redesign: TodayFocusPanel, FocusPicker, ProgressPanel,
                     CategoryCard, RescheduleModal, EstimatePicker, tasks.css (tk- prefix).
                     CategoryChooser.jsx (TASK-11): the one category picker (no sideways scroll)
  components/TooltipLayer.jsx + tooltip.css (UI-8): the one tooltip; it restyles every `title="..."` app-wide (use a plain title, never a native-looking one)
  components/ActionMenu.jsx + actionMenu.css (am- prefix): the one "..." / right-click menu for the whole app
                     (items, dividers, inline segmented row, keyboard, edge-aware, portal). goals/Menu.jsx wraps it.
                     Brief: docs/phase-one/briefs/menus.md (UI-2)
  components/focus/  Focus Time redesign: FocusDial (hourglass SVG), FocusTaskPicker, SessionEnd (FOCUS-4: overlay, inline and mini end card), focus.css (fx- prefix)
                     FocusLine.jsx (FOCUS-5: the quiet companion line, replaces the typed quotes; Settings > Focus > Show focus lines). Lines: data/focusLines.js; rules: utils/focusLines.js
  components/settings/ Settings redesign: settingsRows.jsx (the registry: every setting is a row), controls.jsx,
                     settings.css (st- prefix). Add a setting = add a row + a default in SettingsContext.DEFAULT_SETTINGS
  components/profile/ Profile redesign: ProfileParts (identity card, year ribbon, totals), ProfileSheet, profile.css (pf- prefix)
                     Avatar (PROF-1): components/Avatar.jsx is the one face for avatars (image, old GIF, "mascot:<id>"); the 12 animated mascots are in components/profile/mascots/ (mc- prefix)
  components/diary/  Diary redesign: LockScreen, VaultModal, MoodBar, Stickers, DiaryPanels, diary.css (dy- prefix)
                     Encryption lives in services/diaryVault.js (WebCrypto; key only in memory)
  components/notes/  Notes redesign: NoteEditor (TipTap), SketchPad/SketchNode, SortInbox, CaptureBox
                     (global-hotkey window, ?view=capture), notes.css (nt- prefix)
  components/calendar/ Calendar redesign: TimeGrid (day/week, drag), MonthGrid, AgendaList, SidePanel,
                     ItemModal, ItemPopover, WeekPlanner, calendar.css (cl- prefix)
  components/habits/ Habits redesign: HabitBuilder, HabitRow, habits.css (hb- prefix). Idea cards (HABIT-6): HabitIdeas.jsx (row + reader),
                     HabitIdeaArt.jsx (code-drawn covers), content in data/habitIdeas.js; look reuses .wl-tool from wellness.css
  components/celebrate/ Quiet celebrations (UI-3): celebrate.css (ce- prefix). Logic in context/CelebrationContext.jsx: small wins are toasts,
                     goal achieved / habit milestone are one moment card (waits for Arrival, Welcome/Tour, Session End). Brief: briefs/celebrations.md
  components/momentum/ Momentum (MOM): MomentumParts (level, coins, streak, quests, reward timeline, badge cards,
                     activity log), momentum.css (mo- prefix). Engine: services/rewardService.js (hash-chained
                     ledger, sync from real activity), rules + numbers: utils/rewardRules.js and docs/phase-one/ECONOMY.md.
                     context/RewardsContext.jsx runs the sync. Never pay coins outside the engine (rule 5).
                     Reveal.jsx (MOM-8): the "since last time" reveal; rules in utils/revealRules.js
  components/game/   Shared game shell (GAME-1/2): GameShell (header, focus-pause card, tabs, coach marks), game.css (gm- prefix),
                     snapshot.js (place previews for Momentum), scene/ (GameCanvas render-on-demand, CameraRig, PhaseLights, GridGhost)
  components/garden/ Cozy garden 3D game (GAME-2): GardenScene (island, soil tiles, signposts), Plants (code-made low-poly, stage morphs),
                     Almanac, garden.css (gd- prefix). Page: pages/CozyGarden.jsx (lazy, /momentum/garden). Picking (GAME-6): Pick tool + Basket tab, utils/gardenPick.js; a pick becomes a vase row in room_items (Vase model in room/Furniture.jsx). Data: data/gardenItems.js;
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
  components/onboarding/ Welcome + Quick tour (SET-4): Onboarding.jsx (controller, mounted in Layout), Welcome.jsx, Tour.jsx (spotlight),
                     tourSteps.js (7 stops, data-tour targets), onboarding.css (ob- prefix). Rules: utils/onboardingRules.js (welcome, existing users,
                     Arrival day-one gate); state in app_meta.onboarding via services/onboardingService.js. Brief: briefs/beta-release.md
  components/extensions/ Extensions "Coming soon" page (EXT-1): ExtensionCard, ExtensionSheet, extensions.css (ex- prefix).
                     Catalog: data/extensions.js; page: pages/Extensions.jsx; interest and suggestions stored in the
                     app_meta table via services/appMetaService.js (in backups)
  components/grove/  Habit buddies (SOC-8): PartnerPanel.jsx (HabitDetails), InviteSheet.jsx (mutual friends, cap 4), useBuddies.js (cache reads for rows and panel); habits.shared_habit_id links my habit (Habits rows show partner faces; HabitBuilder `invite` prop prefills from an invite). Grove UI (SOC; gv- prefix): GroveParts (GroveFace, MyCard, CodeCard, StartForm, GroveNote) and grove.css built (SOC-3); PersonRow, PersonCard, BlockedList, AddByCode.jsx built (SOC-4); SnapshotView, LeafButton.jsx (LeafPicker + LeafButton) and GrovePublisher.jsx (headless, publishes the snapshot after Momentum syncs) built (SOC-6, SOC-7; snapshot rules in utils/groveSnapshot.js, publishing in services/groveService.js, never any coins); invite sheet planned. Page: pages/Grove.jsx (/grove and /grove/:userId, sidebar footer item next to Profile with the soft dot, SOC-5). Bell section "From your grove" is in layouts/HeaderMenus.jsx (fed from Layout.jsx).
                     context/GroveContext.jsx (useGrove: status, me, start, save, rotate, copy, lists, inbox, people actions with Undo/confirm; tells the engine Use Grove via platform.social.setEnabled), rules in utils/groveRules.js (check: node scripts/check-grove-rules.mjs). Profile shows it as "With friends" (WithFriends in ProfileParts); Settings > Grove rows
  components/goals/  Goals & Projects redesign: GoalCard, GoalTimeline, GoalWizard, JourneyPath,
                     MilestonePanel (steps), GoalSidePanel, people.jsx (team slots), goals.css (gl- prefix).
                     Shared goals (SOC-10): people.jsx useSharedGoal/useGoalMembers read the Grove cache (social.members); GoalSidePanel People panel (share, invite, remove, leave, stop sharing), MilestonePanel assignee picker + "Assigned to you", GoalDetails ended banner and sharing handlers (re-id'd goals navigate with replace; `moving` ref), InviteSheet goal mode (cap 8), hooks/useSocialBridge.js (removed/owner toasts). goalService sets shared_id on rows of a shared goal.
                     EstimateChip.jsx (GOAL-4: shared estimate control), GoalCover.jsx + CoverPicker.jsx (GOAL-5: cover banners; data/goalCovers.js,
                     utils/coverImage.js; SQL for the cloud columns in docs/phase-one/migrations/)
  components/CategoryIcon.jsx + CategoryIconPicker.jsx + categoryIcon.css (ci- prefix, UI-4): the one category icon ("lucide:Name", old emoji still render), data/categoryIcons.js;
                     SproutIcon.jsx: the code-drawn habit sprout (HabitGlyph = sprout unless the person picked an emoji)
  components/DateTimePicker.jsx + dateTimePicker.css (dtp- prefix, TASK-10): the one date-and-time picker (value "yyyy-MM-ddTHH:mm" or ""); use it, not native date inputs, for due dates
  components/Modal.jsx   Modal v2 (same API: isOpen, onClose, title, maxWidth; plus size, hideHeader, initialFocus): focus trap and return,
                     stacked Esc, bottom sheet under 640 px. components/ConfirmDialog.jsx + context/ConfirmContext.jsx: useConfirm()
                     for costly actions (tone, confirmLabel, cancelLabel, alternative(s), typeToConfirm). utils/undo.js: deleteWithUndo({ remove, restore,
                     message }) for small deletes; services/restoreService.js captures rows first so Undo restores the same ids. Toasts: context/ToastContext.jsx
                     + toast.css. Colour for destructive actions: var(--danger). Brief: docs/phase-one/briefs/dialogs.md (UI-1)
  utils/             taskInsights.js: pure rules for focus, nudges, stats (no React, no DB)
                     eveningRoutine.js (+ services/eveningRoutine.js): Evening routine progress that survives leaving the page (WELL-5)
                     spellcheck.js: Notes spellcheck setting, off by default (NOTE-13)
                     focusMath.js: dial angles, sand levels, eye-rest rule
                     focusMusic.js (FOCUS-9): pure focus-music rules (default Shuffle lo-fi beats: a random beat per session via rollShuffle, resolve/next track, settings migration; currentTrack is { id, name, type }, never a src). Catalog of the 4 built-in sounds: data/soundscapes.js. Hook: hooks/useMusicState.js
                     goalInsights.js: horizon, pace forecast, stall detection, goal-gradient copy
                     habitInsights.js: never-miss-twice streaks, habit strength, schedules, heatmap
                     calendarInsights.js: repeats, overlap layout, day load, Find a time, quick-add parser
                     rewardChain.js: reward ledger rules for several devices (per-device chains, dup and cap planning; SYNC-1 4a-2)
                     settingsSync.js: which settings travel between devices (device-only keys)
                     navSignals.js: sidebar dots (needs-you-now rules), Today glyph, sprout stage, focus ring numbers
  services/soundscapes.js  FOCUS-9/10: the built-in sound recipes on a shared kit (ctx, bus, vinyl, rain, burst, reverbSend, 2 s lookahead scheduler, renderSecs offline mode); only sound.js imports it
  services/lofiEngine.js   FOCUS-10: plays the 8 lo-fi beats (Rhodes/felt keys, bass, drums, lead, textures, tape chain) from utils/lofiPlan.js. Only soundscapes.js imports it; it receives ctx and the kit and never creates an AudioContext (UI-5)
  data/lofiTracks.js       FOCUS-10: the 8 lo-fi recipes (ids builtin:lofi-<slug>, never startsWith('builtin:lofi')) and calibrated trimDb; utils/lofiPlan.js: pure seeded bar planner (no WebAudio). Checks: node scripts/check-lofi-plan.mjs, node scripts/measure-soundscapes.mjs (loudness of every built-in, needs Electron)
  services/sessionService.js  Focus session records (pomodoro_sessions)
  services/sound.js   UI-5: the one place for app sounds, play('timerEnd'), and (FOCUS-9) the focus music player: musicPlay/musicPause/musicStop/musicSetVolume/onMusicState, built-in soundscapes from services/soundscapes.js (data/soundscapes.js, rules in utils/focusMusic.js), the user's MP3s through its one Audio element; WebAudio, notes in data/soundKit.js, rules (quiet hours, focus session, categories, 150 ms limit). Never new Audio() or a private AudioContext elsewhere. FOCUS-10: renderSoundscapeBuffer(id, secs) renders a built-in offline; the lo-fi engine receives ctx, never creates one
  services/syncedStore.js     SYNC-2: personal renderer state (profile, theme, categories, focus goal) in localStorage + synced app_meta rows state:<key>; use it, not raw localStorage, for anything personal
  components/account/ Account sheet (AUTH-1): AccountSheet.jsx (sign in, create account, 6-box code, forgot password, signed in), AccountRow.jsx
                     (Settings row control), SyncSettings.jsx (signed-in Settings rows: sync status, diary passphrase), accountRules.js (strength, code digits), account.css (acc- prefix). Header sync indicator: layouts/SyncIndicator.jsx (hd-sync-*, in header.css), copy and rules in utils/syncRules.js; sync status lives in AccountContext (syncStatus, syncNow, signOut choice flow). Opened via useAccount().openAccount('signin'|'signup'|'forgot'|'account')
  components/brand/  Wordmark.jsx (BRAND-1): the name as custom monoline lettering, the first h grows a leaf. Never redraw the
                     paths (briefs/header-brand.md). Icons: scripts/make-icons.mjs -> assets/, public/favicon.svg
  platform/          index.js: the only file that touches window.electronAPI (F-1). PDF: exportPdf({ html, suggestedName }) -> { ok, path } | { ok:false, cancelled|error } (pdf.cjs hidden offline window; builders in utils/pdfDoc.js, notePdf.js, diaryPdf.js; fonts inlined via utils/pdfFonts.js; tests: SHUUCHUU_TEST=1 writes to <userData>/pdf-exports). Accounts: auth.signUp/verifySignup/resendSignup/signIn/forgot/
                     verifyRecovery/setNewPassword/signOut/status, onAuthChanged(cb), authAvailable(). Sync: sync.status/now/decide/signOut/setDiaryPassphrase/clearDiaryPassphrase/resetDiaryCloud, onSyncStatus/onSyncApplied/onSyncNeedsDecision
  config/            cloud.js: Supabase URL + publishable key (public by design; RLS protects data). Setup guide: docs/phase-one/SUPABASE_SETUP.md
  ai/                tools.js: AI tool registry skeleton (F-2)
  hooks/             Custom hooks (useTimer, useKeyboardShortcuts)
  data/              Static content (articles.js, indianHolidays.js, themes.js = accent themes)
tests/smoke/        Playwright smoke suite (npm run test:smoke): lib.mjs (launch, error watch), run.mjs, flows/ (one file per flow group).
                     main.js honours SHUUCHUU_USER_DATA / SHUUCHUU_TEST for it only. Report: docs/phase-one/BETA_TEST_REPORT.md
public/              Static assets (avatars, music, favicon.svg). public/narration/: pre-rendered read-aloud audio for Wellness articles (WELL-6),
                     made offline by scripts/render-narration.mjs; played through services/narration.js (text in data/narration.js)
assets/              App icons for Electron and the installer (generated by npm run icons)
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
8. **Deletes: small and reversible means an Undo toast (`utils/undo.js`); costly means `useConfirm` with a gentler alternative. Never `window.confirm`.**
9. **Cloud sync runs in the main process (`sync/`).** The renderer never calls the cloud or holds tokens; it only uses `platform.sync` and listens for `sync:status` / `sync:applied`. **The diary only ever leaves this PC as ciphertext:** `diary_entries` is skipped until a diary passphrase is set on the device (`sync/diary.cjs`), every column except `id` and `updated_at` goes up inside one AES-256-GCM envelope, and `diary_vault` (the PIN-wrapped key) follows the same rule: skipped until the passphrase is set and only ever uploaded sealed inside the same envelope, never as the bare PIN-wrapped key (`sync/tables.cjs`, `sync/diary.cjs`). Vault offers (DIARY-9: a PC that cannot upload its vault publishes it as the app_meta row `diary_vault_offer:<device_id>`) follow the same rule: the whole offer is sealed in the same passphrase envelope, never a clear salt or wrapped value. Never add a code path that sends diary text or the vault to the cloud in the clear. Grove runs in `social/` in the main process; no social coins (D-30). Rewards sync too, but coins still come only from `rewardService` (rule 5): each device keeps its own hash chain and cross-device duplicates and cap overflow are cancelled with `dup` / `cap` rows (`src/utils/rewardChain.js`, `docs/phase-one/ECONOMY.md`).

## Known issues and traps

- **One global scrollbar (UI-6).** The only scrollbar style lives in `src/index.css` (`::-webkit-scrollbar`, tokens `--scrollbar-thumb*`). Component CSS must never set `scrollbar-width` or `scrollbar-color` (Chromium 121+ then ignores the webkit rules and shows a plain white bar); `scrollbar-width: none` to hide a bar is the only exception.
- **Old copy in the repo: `--win32-x64/`.** This is a stale Electron build with an older copy of `src/` and `electron/`. It is tracked by git and pollutes searches. Do not edit it or search it. Ask the user before deleting it.
- **Firebase is leftover; Supabase is the cloud layer.** `.env.example`, `firebase.json` and parts of `README.md` mention Firebase, but `src/` does not use it. Supabase (project ref `jmplqgwojpnszvpslshd`) is the cloud layer for optional sync (SYNC-1, AUTH-1; brief `docs/phase-one/briefs/cloud-sync.md`). Never touch the old project `atoudatskiysjenvmtvg`. Only the publishable key lives in the app (`config/cloud.json`, re-exported by `src/config/cloud.js`); never a service-role key. Do not add Firebase calls.
- **Fake local user.** `src/context/AuthContext.jsx` creates a local user and has no real sign-in. This matches the no-account rule (D-2).
- ~~**Missing icon.**~~ Fixed (BRAND-1): `assets/` now holds `icon.png`, `icon.ico`, `tray.png`, `tray@2x.png`. Regenerate with `npm run icons` (`scripts/make-icons.mjs`).
- **Remote alarm URLs removed.** `Layout.jsx` used to load a looping alarm from mixkit and Google. It is gone (FOCUS-4). The session-end chime is made with WebAudio in `src/utils/chime.js`, so nothing is fetched.
- **Two `invoke` definitions in `preload.js`.** The second overrides the first. Check before changing either.
- ~~**Version mismatch.**~~ Fixed (REL-0 step 3): `package.json` and the README badge say `0.9.0-beta.1`; Settings, Help & about shows it (read through `platform/getAppVersion`).
- **Only `sql.js` is a runtime dependency.** Everything the renderer uses (react, three, tiptap, ...) is in `devDependencies` because Vite bundles it into `dist/`. Put a new renderer package in `devDependencies`; only something `main.js`, `preload.js` or `database.cjs` `require()`s goes in `dependencies`. `build.files` is a short allow-list (dist, main.js, preload.js, database.cjs, assets, sql-wasm), so a new runtime file must be added there.
- **Building the installer on Windows.** `electron-builder` needs the `winCodeSign` cache; if extraction fails with "Cannot create symbolic link" (no Developer Mode), extract `winCodeSign/<n>.7z` by hand into `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` (the two macOS symlink errors are harmless). Run `npx vite build` from PowerShell, not Git Bash (drive-letter bug).
- **Develop on mock data.** `npm run electron:dev` opens the real data in `%APPDATA%/focus-bro`. Use `npm run electron:dev:mock` for day-to-day UI work.
- **Never launch the installed app without `SHUUCHUU_USER_DATA` + `SHUUCHUU_TEST=1`** when testing: it would open the real data in `%APPDATA%/focus-bro`.

## Commands

```bash
npm install             # install dependencies
npm run dev             # Vite dev server only (web)
npm run electron:dev    # Vite + Electron together (desktop, hot reload)
npm run electron:build  # vite build + NSIS installer only (output in dist/: Shuuchuu-Setup-<version>.exe and INSTALL.txt from scripts/INSTALL.txt)
npm run electron:dev:mock # desktop dev on SEPARATE mock data in .dev-data/ (seeded the first time; never your real data). npm run dev:data:reset starts it fresh. Seeder: scripts/seed-dev-data.cjs
npm run icons           # rebuild assets/ icons from the brand SVG (uses the project's Electron)
npm run lint            # ESLint (no ESLint config file found in the repo yet)
npm run test:smoke      # Playwright smoke test of every section against the real Electron app (tests/smoke/). Fresh temp data folder each run, never your real data. Needs nothing running: it starts Vite on :5173 if it is not up. Optional: `-- 3 tasks` runs only those flows, `-- --offline` blocks the network, `-- --dist` tests the built dist/ over file:// (run `npx vite build` first), `-- --exe "<path to installed Shuuchuu.exe>"` tests the installed app (fresh temp data folder, NODE_ENV=production)
```

## Working style for this repo

- Prefer small, focused changes. Reference the item ID in the change.
- When a plan decision is unclear, check PLAN.md Section 10 (deferred questions). Do not decide those without the user.
- For a new section redesign, read its design brief in `docs/phase-one/briefs/` first (created by `F-5`).
- For any UI work (new screen, component, dialog, copy), follow the `ux-principles` skill (`.claude/skills/ux-principles/SKILL.md`) and run its review checklist before calling it done. A section brief wins if it disagrees.
