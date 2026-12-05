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
