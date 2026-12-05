# Plan: Friends Beta Build (REL-0)

**Goal:** a small, working Windows installer a friend can install, use and give feedback on.
**Status:** Approved 2026-12-04. No feedback option; NSIS installer only; the user approves each step before the next starts.
**Order, one agent at a time:** (1) Welcome + Tour, (2) smoke tests → fix bugs, (3) slim down → build → test the installed app.

---

## Step 1: Welcome and Quick Tour (SET-4, plus the first-run welcome)

The tour is the last phase-one item, and it coordinates with Arrival: **on day one the Welcome and Tour run; Arrival starts the next day.**

### Welcome (first launch only)
One calm, full-window screen, not a stack of popups.
- **The one bold moment:** the wordmark draws itself and the leaf on the first **h** unfurls (about 1.2 s, once; fade only under reduced motion).
- Line: "A calm place to plan, focus and grow. Everything stays on this computer. No account needed."
- **What should we call you?** (optional, saved to Profile). **Light / Dark** choice, which applies as you click it.
- Buttons: **Take the 2-minute tour** (primary) and **Explore on my own**.
- Stored as `app_meta.onboarding = { welcomed: date, tour: 'done' | 'skipped' | null }`.

### Quick tour (coach marks on the real app)
A spotlight on the real element (the page dims around it), a small card with one or two sentences, **Back / Next**, "3 of 7", and **Skip tour**. It navigates between pages by itself. Keyboard: arrows and Esc. Respects reduced motion.

| # | Where | What it says |
|---|---|---|
| 1 | Sidebar | "Everything lives here, grouped by your day. Hover to see names; Ctrl+1–9 jumps." |
| 2 | Today | "Your day at a glance and one clear next step." |
| 3 | Tasks → Today's Focus | "Pick just a few tasks for today. A short list is easier to finish." |
| 4 | Focus (sidebar ring) | "Start a session. The ring shows time left; stray thoughts go to the parking lot." |
| 5 | Goals / Habits | "Goals plan the big things; habits make them daily." |
| 6 | Momentum | "Real work earns coins, up to 60 a day. Spend them in your cozy room and garden." |
| 7 | Search (Ctrl+K) | "Jump anywhere or do anything from here." Finish button: **Start my day**. |

- Replay it from **Settings → General → Take the tour again**, the **command palette** ("Take the tour"), and the profile menu's **Help**.
- Code: `src/components/onboarding/` (`Welcome.jsx`, `Tour.jsx`, `tourSteps.js`, `onboarding.css`, `ob-` prefix), plus `data-tour="…"` attributes on the target elements.

---

## Step 2: Quick test of every section, then fix

A **smoke test suite** that drives the real Electron app with Playwright (`tests/smoke/`, `npm run test:smoke`).
- **Safe by design:** it runs with a **fresh, temporary data folder** (`main.js` honours `SHUUCHUU_USER_DATA` for tests only), so it never touches your real data.
- **Flows (each fails on any console error or page error):**
  1. First run: Welcome → tour, step through all 7 stops → finish. Arrival does not show on day one.
  2. Today: loads; "Pick today's three" works.
  3. Tasks: create a category, add a task, mark it done, delete it, then Undo. Use the menu items (Start focus, Move to tomorrow, Priority).
  4. Focus: start a 1-minute session (test speed-up hook), end it, see the session-end card, take the break.
  5. Goals: create a goal with a milestone, send a step to Tasks, delete it (confirm and alternative).
  6. Habits: intro, create a habit, check in, archive.
  7. Calendar: add an event; day, week and month views; delete a repeating event (all three choices).
  8. Notes: create, type, label, capture, trash, restore, delete forever.
  9. Diary: write an entry, set a PIN lock, unlock, export.
  10. Wellness: open an article, bookmark it, eye rest.
  11. Momentum: page loads, quests show, garden (plant, water) and room (place an item) open, coins are read correctly.
  12. Extensions: toggle "I'd use this", add a suggestion.
  13. Settings: change theme and accent, toggle sections, export a backup and re-import it.
  14. Profile, command palette (Ctrl+K), sidebar keyboard jumps, Arrival preview.
  15. Offline: run the whole suite with the network blocked (rule 2).
- **Bugs already found:** the coin celebration image path broke in the installed app (fixed by removing the popup, UI-3).
- **Output:** a bug list (`docs/phase-one/BETA_TEST_REPORT.md`) → fix each one → re-run until green. Anything not fixed is listed with a reason.

---

## Step 3: Make it small, then build the .exe

**Status: done.** Sizes and test results are in `docs/phase-one/BETA_TEST_REPORT.md` (Step 3 results).

| Change | Why | Expected saving |
|---|---|---|
| Move renderer-only packages (react, three, tiptap, recharts, framer-motion, fontsource, lucide, dnd-kit, date-fns, uuid, router) to **devDependencies**. Keep only what `main.js`, `database.cjs` and `preload.js` `require()` (sql.js). | Vite already bundles them; today electron-builder packs them a second time into the installer. | **Very large** (tens of MB unpacked) |
| `electronLanguages: ["en-US"]` | Drops about 50 Chromium language packs. | ~30–40 MB unpacked |
| Shrink `avatar1.gif` (7.2 MB), e.g. to an animated WebP or a smaller GIF under 400 KB. Remove `dev-icon.PNG` if unused. | | ~8 MB |
| Fonts: import the **latin** subset only (drop Cyrillic, Greek and Vietnamese, plus the `.woff` duplicates of JetBrains Mono). | | ~0.5 MB |
| **Lazy-load each page** (`React.lazy`), so the 1.3 MB main chunk shrinks and the app starts faster. | Faster first paint. | Startup speed |
| `files`: only `dist/`, `main.js`, `preload.js`, `database.cjs`, `assets/`. Drop `test.js` and `*.js`. Never include `--win32-x64/`. | | small |
| Build **one target** (NSIS installer). Drop "portable" unless asked. | Half the build time. | build time |
| Version **0.9.0-beta.1**, shown in Settings → About. | Fixes the 1.0.0 / 1.3.1 mismatch; feedback says which build. | n/a |

Then: run `npm run electron:build` → **install the .exe on this PC** → launch the installed app with the smoke test (packaged mode, where sql.js has to work inside the asar) → report the installer size before and after.

### Note for your friend
The app isn't code-signed, so Windows SmartScreen will say "Windows protected your PC". They need to click **More info → Run anyway**. A one-page `INSTALL.txt` explaining this ships next to the installer.
