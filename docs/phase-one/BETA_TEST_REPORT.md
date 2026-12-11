# Beta test report (REL-0, step 2)

Quick test of every section of the real Electron app, then fix. Run on 2026-12-04.

## How it was tested

- **Suite:** `tests/smoke/` (Playwright driving the real Electron app). Run it with `npm run test:smoke`.
  - `npm run test:smoke -- 3 tasks` runs only those flows (number or id).
  - `npm run test:smoke -- --offline` runs every flow with the network blocked.
  - `npm run test:smoke -- --dist` runs against the built `dist/` over `file://`, like the installed app (run `npx vite build` first).
- **Safe by design:** each flow starts the app on a fresh temp data folder (`SHUUCHUU_USER_DATA`, `main.js`, test only) and deletes it afterwards. The launcher refuses the real `focus-bro` folder. The user's data was never opened.
- **Real UI steps:** flows click and type through the interface (roles, labels, `data-tour`). SQL is used only to check what was saved, or to seed one row where the UI path is not under test.
- **Fails on:** any console error, page error, failed request or HTTP 4xx/5xx (the Ollama probe on `localhost:11434` is ignored).
- **Focus speed-up:** the dial's shortest preset is 15 minutes, so the page clock is moved forward (`Date.now`), with no hook in the app.
- **Offline (flow 15):** every request that is not `localhost`, `file`, `data` or `blob` is cancelled and counted as a failure. The flow first proves the blocker works, then replays flows 1 to 14.

## Results

| # | Flow | Result | Covers |
|---|---|---|---|
| 1 | First run | PASS | Welcome on a true first run (name, Light/Dark), all 7 tour stops with spotlight, sidebar names during step 1 and rail after, name saved, `onboarding.welcomed` and `tour: done`, no Arrival on day one. Esc records `skipped`. Existing user (seeded task): no Welcome, one toast, none on the second launch. |
| 2 | Today | PASS | Loads all cards, quick-capture two tasks, pick one into Today's three, mark it done. |
| 3 | Tasks | PASS | Create category and task, Priority, Move to tomorrow, Add to Today's Focus, mark done and not done, Start focus (links the task), delete, Undo. Coin celebration shows, image loads, Esc closes it. |
| 4 | Focus | PASS | Choose task, 15 m, rules sheet, parking lot, pause/resume, finish (session recorded, linked), end card, take the break, End, second session ended early (saved as interrupted). |
| 5 | Goals | PASS | Wizard with a milestone, add a step, send it to Tasks, delete with Keep it, the gentler "Move to someday", then delete. |
| 6 | Habits | PASS | Intro slides hand over to the builder, create, check in, archive from the details page. |
| 7 | Calendar | PASS | Add a daily repeating event, Day/Week/Month/Agenda, delete one occurrence (and Undo), this and following, all events (and Undo). |
| 8 | Notes | PASS | Label, new note, type with formatting, label it, quick-capture window (through the test hook), Inbox, trash, restore, delete forever (Keep in Trash first). |
| 9 | Diary | PASS | Write an entry, set a PIN (text is encrypted at rest), lock, wrong PIN refused, unlock, export Markdown holds the decrypted text. |
| 10 | Wellness | PASS | Open an article, bookmark it, find it on the Read later shelf, eye rest practice (pause, close). |
| 11 | Momentum | PASS | A finished task pays 1 coin; page and sidebar match the ledger. Quests and activity log. Garden: plant on a soil tile, water. Room: pick up the cactus, put it away, place it again. |
| 12 | Extensions | PASS | Toggle "I'd use this" on a card and in the sheet, add a suggestion, all kept after a reload. |
| 13 | Settings | PASS | Light/Dark and accent change the colours, Sections switches hide and show sidebar items, back up to a file, restore (app reloads itself), a bad file is refused. |
| 14 | Profile and navigation | PASS | Edit profile, Ctrl+1 to 9, Ctrl+B, Ctrl+K (go to, do, settings row, tour), bell, avatar menu, Arrival preview, Welcome preview (stores nothing). |
| 15 | Offline | PASS | Flows 1 to 14 with the network blocked: no outside request, no error. |

Also run once against the built `dist/` over `file://` (flows 2 to 14): all pass. That is the closest check to the installed app that does not need a build of the installer (step 3 still has to test the real `.exe`).

## Bugs found and fixed

| ID | Severity | Where | Steps | Cause | Fix | Status |
|---|---|---|---|---|---|---|
| B-1 | High (installed app only) | Coin celebration | Finish the last task of a category. In the installed app the coin picture is missing. | `CelebrationContext.jsx` used a picture path that resolves only in dev. Electron loads `file://` with base `./`. | The coin popup and its picture were removed (UI-3): big wins are now a small inline-SVG moment card, small wins a toast. The suite checks the card and the toast. | Fixed (removed)
| B-2 | Low | Desktop notifications | A web notification used `icon: '/icon.png'`, an absolute path that does not exist (and is the drive root under `file://`). | Leftover from the web version. | Points at `./favicon.svg`. Other asset paths checked: avatars use `./avatars/…`, `index.html` is rewritten by Vite to `./favicon.svg`, no other `public\` or `/x` paths in `src/`. | Fixed |
| B-3 | Low | Habits intro | Slide 4's primary button says "Let's build one" but only closed the intro. | `onClose` was the only handler. | New `onBuild` prop: the button now opens the habit builder (and does nothing extra if the builder is already open behind it). | Fixed |
| B-4 | Low (accessibility) | Coin celebration | The overlay blocks the whole window and only the mouse could close it. | No key handler, no dialog role. | Esc closes it; `role="dialog"`, `aria-modal`, `aria-label` added. | Fixed |
| B-5 | Polish | Tour | "1 OF 7" was upper case with wide tracking. | `text-transform: uppercase` and `letter-spacing: 0.06em` in `onboarding.css`. | Sentence case ("1 of 7"), normal tracking. | Fixed |
| B-6 | Polish | Tour, step 1 | In rail mode the sidebar showed icons only, so "Hover to see names" had nothing to point at. | No way for the tour to open the sidebar. | `peekSidebar()` event (`onboardingEvents.js`): the tour widens the sidebar while step 1 is the target and lets go when the step ends or the tour closes. Rail, pinned and auto modes are unchanged. | Fixed |

## Not fixed, with reason

| Item | Reason |
|---|---|
| `preload.js` defines `invoke` twice (the second wins). | Already listed in CLAUDE.md as a trap. Harmless today (the two do the same job); left as is to keep this step small. |
| Several Undo toasts stack when you delete in quick succession (calendar occurrences, for example). | Works correctly (each Undo restores its own delete), only looks busy. A design decision for the toast system, not a defect. |
| `NotificationService.js` has an unused variable (`icon`). | Pre-existing lint noise, no behaviour. |
| Garden and room are 3D scenes: the suite finds tiles by scanning clicks over the canvas. | It works but is slow (about 50 s for flow 11). A stable hook would need app code; not worth it for the beta. |
| The real installer, packaged-mode sql.js in the asar, and the `.exe` itself. | Step 3. |

## Test hooks added to the app (test only)

- `main.js`: `SHUUCHUU_USER_DATA` (sets `userData` before anything reads it), `SHUUCHUU_TEST=1` (turns on the rest), `SHUUCHUU_PROD_ONBOARDING=1` (the Welcome and Arrival day-one gate behave like a production build), `SHUUCHUU_DIST=1` (load `dist/` instead of the Vite server), an IPC `test-show-capture` (opens the capture box without the global hotkey), and the global capture hotkey is not registered while testing.
- `preload.js`: `electronAPI.testFlags` (all false unless `SHUUCHUU_TEST=1`).
- `src/platform/index.js`: `isDevBuild()` replaces `import.meta.env.DEV` for the onboarding and Arrival gates, so tests can exercise the real first-run path.
- There is no single-instance lock in `main.js`, so the user's own `npm run electron:dev` never clashes with a test run (the tests also use their own `userData`, which separates Chromium's profile locks).

---

# Step 3 results (REL-0): slim down, build, test the installed app

Run on 2026-12-05. Version is now `0.9.0-beta.1`.

## Sizes, before and after

Both measured from a clean `dist/win-unpacked` with `electron-builder` on Windows x64.

| | Before (1.0.0) | After (0.9.0-beta.1) |
|---|---|---|
| NSIS installer | 186,617,203 B (178.0 MB) | 72,880,721 B (69.5 MB) |
| Portable .exe | 186,403,218 B (177.8 MB) | not built (dropped) |
| `win-unpacked` | 605.9 MB | 221.2 MB |
| `resources/app.asar` | 353.8 MB | 5.7 MB (5,990,339 B) |
| Locale packs | about 55 | 1 (`en-US`) |
| Main JS chunk | 1.3 MB | 292 KB (each page is its own chunk) |
| `avatar1.gif` | 7.5 MB | 399,556 B |

Most of the remaining 221 MB is Electron itself (Chromium, `Shuuchuu.exe` is 176 MB). The app code is 5.7 MB.

## What changed

- **Dependencies:** only `sql.js` stays in `dependencies` (the one package `database.cjs` requires; `main.js` and `preload.js` require only Node and Electron built-ins). Everything else, including the renderer packages and `electron-progressbar` (not required anywhere), moved to `devDependencies`. The lockfile is updated.
- **`build`:** NSIS only, `electronLanguages: ["en-US"]`, `files` is an allow-list (`dist`, `main.js`, `preload.js`, `database.cjs`, `assets`, `package.json`), minus the build output itself and the unused sql.js variants (asm, debug, worker, zips). `sql-wasm.wasm` stays and loads from inside the asar (verified by the installed-app run, no `asarUnpack` needed).
- **Avatar:** `avatar1.gif` resized to 240 px and every second frame merged (same name, so saved profile choices keep working). `dev-icon.PNG` removed (nothing referenced it).
- **Fonts:** `src/fonts.css` declares only the latin subset, woff2 only (no Cyrillic, Greek, Vietnamese, latin-ext, or `.woff` copies).
- **Lazy pages:** every page in `src/App.jsx` is `React.lazy` inside a `Suspense` whose fallback waits 250 ms before showing a quiet "Loading..." (no flash). The mini timer and capture windows are unaffected (flows 4 and 8 pass).
- **Version:** `0.9.0-beta.1` in `package.json`, README badge fixed, shown in Settings, Help & about (already read through `platform/getAppVersion`).
- **Build script:** `npm run electron:build` also copies `scripts/INSTALL.txt` to `dist/INSTALL.txt` (the plain-English note for a friend).
- **Windows build trap:** the first build failed extracting `winCodeSign` ("Cannot create symbolic link", no Developer Mode). Fixed by extracting the archive by hand once into `Cache\winCodeSign\winCodeSign-2.6.0` (see CLAUDE.md).

## Tests

| Run | Result |
|---|---|
| `npm run test:smoke -- --dist` (built `dist/` over `file://`) | 16 of 16 flows pass (flows 1, 3, 11, 16 re-run after the test fixes below, flow 15 replays 1 to 14 with the network blocked) |
| `npm run test:smoke -- --exe "%LOCALAPPDATA%\Programs\Shuuchuu\Shuuchuu.exe"` (the installed app, `isPackaged` true, code in `app.asar`) | 16 of 16 flows pass, including offline |
| Dev server, flows 1, 3, 11, 16 | pass |

All runs use a fresh temp data folder (`SHUUCHUU_USER_DATA`) and `SHUUCHUU_TEST=1`; the installed app was never started on the real data.

Installed-app checks: first run and Welcome, tasks, focus, goals, habits, calendar, notes, diary, Momentum with garden and room (3D, lazy chunks), settings backup and restore, profile and navigation, extensions, offline.

**sql.js in the packaged asar:** works. The database file is written to the data folder, and a new flow (16, `persist`) closes the app and relaunches it on the same folder: the task and `app_meta` row are still there.

## Tests added or fixed

- **Flow 3 (tasks) now also checks undo and redo of rewards** (`rewardService.sync` step 2): a task backdated 10 minutes is finished (full 4 coins), marked not done (balance back to 0), done again (balance back to 4), not done again (0), done again, and Momentum shows the ledger balance. It also checks the ledger rows alternate: `reverse task:<id>`, `restore task:<id>`, `reverse task:<id>#1`. The one-in-twelve "Lucky find" row is a separate, never-reversed payment, so it is left out of the compared balance.
- **Flow 11 (momentum)** looked for two fixed quest names, but the three daily quests are picked from a pool by date, so it failed on 2026-12-05. It now checks that three quests show.
- **Flow 1 (first run), part C** seeded an "existing user" after the launcher had already dismissed Welcome (which only happens against `dist/` and the installed app). The first launch now keeps Welcome so the seed counts as an existing user.
- **New flow 16 (`persist`)** and **new option `--exe "<path>"`** (`tests/smoke/lib.mjs`, `run.mjs`): runs the whole suite against an installed `Shuuchuu.exe` with `NODE_ENV=production` and the temp data folder.

## Not done, and notes

- **The installer is not code-signed**: Windows SmartScreen will warn ("More info", "Run anyway"). Explained in `dist/INSTALL.txt`.
- **An older `Shuuchuu 1.0.0` (all users) was already installed in `C:\Program Files\Shuuchuu`.** It was left alone (removing it needs admin). The new build installed per user next to it, in `%LOCALAPPDATA%\Programs\Shuuchuu`. Uninstall the old one from Windows Settings, Apps when you like. Both use the same data folder (`%APPDATA%\focus-bro`), which was not touched.
- The remaining large files are Electron's own (`LICENSES.chromium.html` 9 MB, `icudtl.dat` 11 MB, software GL files): not trimmed, to avoid breaking Chromium.
- `uninstall` deletes app data (`deleteAppDataOnUninstall: true`, unchanged); INSTALL.txt tells friends to back up first.

## Grove (SOC-2 to SOC-11) notes

- **How it was tested:** only against the fake auth backend and the in-memory fake Grove world (`SHUUCHUU_FAKE_AUTH=1`, `SHUUCHUU_FAKE_SOCIAL=1`); the smoke suite never talks to a cloud. Flows: `grove` (f19), `habit-buddies` (f20), `shared-goals` (f21, which also covers the SOC-11 exits), and `offline` (f15, now with a Grove part: Grove page, a person card and a shared goal read from the cache with the network blocked and the cloud unreachable, no errors). `node scripts/check-social-engine.mjs` covers delete-my-data, pause and account switching at engine level. The real cloud was checked once by the owner with `scripts/check-social-cloud.mjs` (3 throwaway users).
- **Exits covered:** Leave a shared goal (keep a copy, or remove from this PC), the ended banner "Remove from this PC", the sign-out warning "N shared changes are not sent yet", Delete my Grove data (typed word; "Pause Grove instead" first), and signing in as a second account on the same PC.
- **Not tested by a person yet:** the real cloud from the app (delete my Grove data against Supabase, hand-over of an owned goal), two real PCs at once.
- **Known gaps:** Delete is disabled while Use Grove is off (turn it on first). Pause is best effort offline (the cloud card is not changed until the next time Grove is on and online). Dashboard "Team activity" stays "Soon".
