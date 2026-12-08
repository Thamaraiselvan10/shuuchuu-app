# Shuuchuu: frontend handoff

For: Claude (claude.ai or Claude Code) designing or building the **web app** version of Shuuchuu.
Read this first. It says what the app is for, how it should feel, and the concrete rules the desktop UI follows, so the web version feels like the same product.
Source of truth for details: `CLAUDE.md`, `docs/phase-one/PLAN.md` (locked decisions D-1 onward), and one brief per section in `docs/phase-one/briefs/`. Desktop changes still to port: `docs/WEB_PORT_LOG.md`.

---

## 1. What the product is

Shuuchuu ("focus") is an all-in-one **calm productivity app**: tasks, goals, habits, focus timer, calendar, notes, diary, wellness, and a gentle reward layer (Momentum) with two small 3D games. It is free in phase one.

**The feeling we want:** a quiet, kind coach, not a taskmaster and not a slot machine. People open it, know what to do next within five seconds, do it, and close it feeling okay about the day.

**What it is not:** a streak-guilt app, a gamified casino, a dashboard of every metric, or a place that shouts.

## 2. Product principles (they decide design questions)

1. **Offline first.** Every feature works with no network. An account is optional and only adds sync. Never design a screen that needs the network to be useful (AI may say "not available" offline; nothing else may).
2. **Calm over clever.** Fewer things on screen, one clear next action, quiet colour. If a design needs a loud element, there is only **one** per screen (the "one bold thing").
3. **Honest.** No invented numbers, no fake urgency, no streak shaming. Say what happened in plain words ("Removes *Morning run* and 42 days of history").
4. **Forgiving.** Undo beats "Are you sure?". Costly actions get a confirmation with a gentler alternative.
5. **Private.** The diary only ever leaves the device as ciphertext, with its own passphrase. Never send diary text or the PIN vault in the clear. Never put secrets or API keys in the front end.
6. **Goals plan, Tasks does** (D-7). Goals hold the plan; Tasks hold what you do today. Do not merge them.
7. **People choose their focus** (D-8). Today's Focus is picked by the user, not auto-filled.
8. **No bad-habit tracking** (D-10). The app guides people to a replacement good habit.
9. **Coins are capped per day** and only come from the reward engine, never from UI code (D-11, D-25). Badges and levels give XP only.

## 3. Psychology behind the screens

Each section's brief lists the principle it uses. The ones that shape layout most:

| Principle | How it shows up |
|---|---|
| Decision fatigue | The Today "Now" card shows **one** suggestion and one button; "Something else" steps through the rest |
| Small wins, short lists | "Today's three", a done/total meter, "Done today" list |
| Never miss twice | Habit streaks forgive one miss; the tiny (two-minute) version always counts |
| Goal-gradient | Goals show the next step and a "Do it today" button |
| Zeigarnik closure | "Close your day": see what you did, move the rest to tomorrow, let it go |
| Honest progress | "Showed up 4 of 7 days", not a guilt streak |
| Time awareness | The day strip shows events, planned tasks, focused time and free blocks |

## 4. Visual language

**Dark by default, light supported.** Both themes are first class; every new component must be checked in both. Colours come from CSS variables, never hard-coded hex in components.

### Tokens (from `src/index.css`)
| Token | Dark | Light |
|---|---|---|
| `--bg-gradient` (page) | `#1e1e1e` | `#f8f9fa` |
| `--card-bg` | `#252526` | `#ffffff` |
| `--card-elevated` | `#2d2d30` | `#f3f4f6` |
| `--text-color` / `--text-muted` | `#e0e0e0` / `#9e9e9e` | `#1a1a1a` / `#6b7280` |
| `--primary-color` (accent) | `#4988C4` (default "Shuuchuu Blue") | same |
| `--danger` | `#e5484d` | `#d93036` |
| Hairline border | `rgba(255,255,255,.06)` | `rgba(0,0,0,.06)` |

- **Radii:** `--radius-sm` 8, `-md` 12, `-lg` 16, `-xl` 20. Cards use 16 to 20, chips and small pills 999 (fully round), inputs 10 to 12.
- **Elevation:** one soft shadow plus a hairline border. No heavy drop shadows, no neon glows (the one exception is the deliberate attention cue, section 8).
- **Section colours** (tasks area, reused elsewhere): success `#3ecf8e`, amber `#f0b44c`, coral `#f08a6c`, each with a soft 13 to 14% tinted background for chips.
- **Status colour is never the only signal.** Pair it with an icon or a word.

### Accent themes
The accent is a user setting (`src/data/themes.js`). Themes are **original, mood-based palettes** (Neon Rain, Desert Spice, Emerald Court, ...), never named after or built from any film, series or anime (D-23). An accent must stay readable both as a button fill under white text and as text on the dark background: relative luminance between 0.14 and 0.30. Use `var(--primary-color)` and `rgba(var(--primary-rgb), 0.1)` for tints so every theme works.

### Type
- **Body/UI:** Plus Jakarta Sans (variable).
- **Headings and big numbers:** Space Grotesk (variable).
- **Mono (rare, code-like only):** JetBrains Mono.
- Latin subset, woff2 only, bundled (no CDN; offline).
- Sentence case everywhere ("Add task", not "Add Task"). Page titles about 20 to 24 px; hero titles use `clamp(24px, 3vw, 34px)`; body 13.5 to 14.5 px; captions and eyebrows 11 to 12 px, uppercase with letter spacing only for tiny eyebrow labels.

### Icons
- **lucide line icons** (`lucide-react`), 1.75 to 2 stroke, `currentColor`, 14 to 20 px, in muted ink. No coloured icon boxes except category tiles.
- **No emoji as UI chrome.** Emoji appear only where the person chose them (a habit's own emoji). Category icons are stored as `"lucide:Name"` and old emoji values still render (`CategoryIcon`).
- **Hand-drawn SVG for brand moments**: the wordmark (custom monoline lettering where the first "h" grows a leaf), the habit **sprout** (`SproutIcon`: empty at 0, one leaf when partly done, both when done), the hourglass focus dial, habit idea covers. Draw in code, theme-aware with `currentColor`. **Never redraw the logo paths** (D-29; approved paths are in `briefs/header-brand.md`).

### Spacing rhythm
Use one scale per page and variables, not one-off numbers. The Today page is the reference:
- Between sections and cards `--db-gap` 20 to 28 px.
- Inside a card: 22 to 30 px top and bottom, 30 to 44 px left and right.
- Inside the hero (Now) card: 26 to 40 px top, 36 to 56 px left and right.
- Page content is centred, max about 1200 px, with side gutters about 5% of the width (24 to 80 px).
- Lists use 4 to 8 px between rows; rows are at least 34 px tall (44 px for touch targets).

### Fixed frames
A card's **size must not depend on the time of day or its content**. The Today "Now" card is a fixed three-row frame (header, body, strip) with one-line titles (ellipsis plus a `title` tooltip) and two-line clamped detail, so the page never jumps between morning, day and evening. Prefer reserving space over letting a layout reflow.

## 5. Voice and copy

- **Quiet, kind, specific.** Short sentences. Sentence case. No exclamation marks, no emoji in product copy, no hype ("crush it", "warrior"), no borrowed famous quotes.
- **Buttons are verbs:** "Delete habit", "Keep it", "Add task". Never "OK" or "Yes".
- **Say what is lost in numbers** in confirmations.
- **Empty states teach and invite:** one line of what goes here plus one clear action ("Add the first task to *Work*").
- **Words during focus protect attention.** The focus page shows a short situational line (`FocusLine`), changing at most every 5 minutes, crossfade 200 ms, never while the pointer rests on it, can be turned off. No typewriter effects.
- **Nudges:** at most one per interval, rotating habit, focus task, goal; titles "Habits", "Today's focus", "Goals"; silent during focus, wind-down and quiet hours.
- Copy for sync/errors is reassuring and blames nothing: "Your data is safe on this PC."

## 6. Interaction patterns (use the shared component, don't invent a new one)

| Need | Pattern |
|---|---|
| Dialog | **Modal v2**: sizes `sm` 420 / `md` 560 / `lg` 720, focus trap and focus return, stacked Esc, backdrop `rgba(0,0,0,.45)` with 6 px blur, 160 ms rise-and-fade, becomes a **bottom sheet under 640 px** |
| Confirm a costly action | `useConfirm()` with `tone`, a verb `confirmLabel`, a gentler `alternative` button (Archive, Move to Someday), safe default focus. Never `window.confirm` |
| Small delete | Delete at once and show an **Undo toast** (6 s) that restores the same ids |
| "..." / right-click menu | **ActionMenu**: quiet list, muted line icons, most-used first, delete last after a divider in `--danger` (tinted only on hover), arrow-key navigation, edge-aware, optional inline segmented row (priority) |
| Feedback | **Toasts** for small wins ("All habits done today. That's a full day."). One **moment card** only for big wins (goal achieved, habit milestone): small centred card, one drawn SVG animation (ring closes, leaf unfurls), one honest line, one "Keep going" button. It waits if Arrival, Welcome or Session End is open |
| Autosave | Changes save immediately. Show a small "Saved" tick next to the row for about 1.5 s. No Save button, no "unsaved" dot. Reset to default lives in a hover "..." on a row that differs from its default |
| Settings | A **registry of rows** (`settingsRows.jsx`): add a setting by adding a row and a default |
| Command palette | Ctrl+K: "Go to", "Do", "Settings rows" |
| Navigation | Left **sidebar** (rail, expanded, or auto), groups Today, Do (Tasks, Focus, Calendar), Grow (Goals, Habits), Reflect (Notes, Diary), Recharge (Wellness, Momentum), Your tools, Ctrl+1..9 jumps in visible order, small "needs you now" dots only when something truly needs attention |
| Drag and drop | Drag preview is portaled to the page body so it stays under the pointer; the drop target is the column **under the pointer**; start after 4 px so plain clicks still work |
| Floating windows | Category task windows are draggable but **clamped** so the title bar can never go under the header; positions reset each launch |
| Minimized windows | A floating **pill dock** at the bottom: icon, name, open count, hover preview of the top 3 tasks, restore animates from the chip |
| Time of day | Arrival (once a day, calm check-in), Close your day (evening ritual). No stacked popups at startup |

## 7. Motion and accessibility

- Motion is **short and eased**: 120 to 200 ms for UI, about 900 ms only for a single celebratory drawing. Easing `cubic-bezier(0.2, 0.8, 0.2, 1)` (`--tk-ease`) or `var(--transition-smooth)`.
- **Every animation respects `prefers-reduced-motion`**: no movement, only opacity or an instant change. 23 CSS files already do; copy that.
- Keyboard first: visible focus ring, logical order, menus and tabs with arrow keys, Esc closes the top layer and returns focus.
- Roles and labels: `role="dialog"` with `aria-modal`, `role="menu"`, `aria-label` on icon-only buttons, a `title` tooltip for truncated text.
- Contrast: body text at least 4.5:1, accents per the luminance rule above. Colour is never the only signal.
- Touch (web/mobile later): 44 px targets, bottom sheets instead of floating popovers on narrow screens.

### Sounds and avatars (UI-5, PROF-1)
- **Sounds:** warm and playful, made in code (soft kalimba and marimba plucks, a short reverb, a compressor); no audio files. Everything plays through one `play(name)` that obeys the Sound settings, quiet hours, the focus-session rule (only Focus sounds during a session), a 150 ms rate limit and no stacking. Interface clicks are off by default. Never create an `AudioContext` elsewhere. The timer-end sound plays in one window only.
- **Avatars:** render every avatar through the one `Avatar` component. A value is an image URL, an old GIF id, or `mascot:<id>` (12 original code-drawn animated mascots, accent coloured, CSS transform and opacity only, static under reduced motion).

## 8. Signature elements (the "one bold thing" per screen)

- **Today / Now card:** the light follows the time of day (dawn, daylight, dusk), a sun (a moon in the evening) travels along your working hours. One suggestion, one button.
- **Focus:** an hourglass dial (sand level, 5 to 120 minutes), the linked task and its description beside it, a quiet companion line, an end-of-session card (calm, honest numbers, eye-rest hint).
- **Habits:** the sprout, "tiny version" first, identity chips ("I'm becoming someone who..."), idea cards in the **Calm toolkit** card style (cover plus body, code-drawn art, "1 min read").
- **Momentum:** level, coins, quests, a hash-chained ledger shown as an **activity log grouped by date** (newest first, each day with its coin/XP total, sticky day headers, load 7 days at a time).
- **Games:** low-poly 3D with a fixed angled camera, render only on change (idle uses no GPU), paused during focus. The garden gives only seeds and sunshine, never coins; plants never die.
- **Attention cue** (used sparingly): one amber breathing glow plus a small bobbing badge, only for "N tasks need a new date" in Your progress, can be snoozed until tomorrow, static under reduced motion. Do not spread glows to other places.

## 9. Section-by-section intent (one line each)

- **Today:** answers "what should I do right now?" in five seconds, then gets out of the way.
- **Tasks:** categories as cards, a board/cards/list window per category, Today's Focus picker, a progress panel; a task needs a category and asks for an estimate ("Not sure" allowed).
- **Focus:** one task, one timer; sessions are recorded; breaks are not focus time.
- **Calendar:** day, week, month, agenda; overlapping events sit side by side (a "+N" card opens a list when they cannot fit); short events keep a readable minimum height; the now line sits behind cards; habits show as one chip per day with the sprout.
- **Goals:** plan and steps; a step becomes a task before it is done today.
- **Habits:** never-miss-twice, strength not streak, never track a bad habit.
- **Notes:** a fast capture inbox with a global hotkey, a rich editor, sketches.
- **Diary:** private, PIN-locked, encrypted on the device, synced only as ciphertext with its own passphrase.
- **Wellness:** a Calm toolkit of short practices and a check-in.
- **Momentum:** honest, capped rewards and two cozy games.
- **Profile and Settings:** your name, why and values appear back to you (on Today); every setting is a registry row.
- **Extensions:** a calm "coming soon" page; persona add-ons come in later phases.

## 10. Code conventions that affect design work

- **CSS prefixes per section** so styles never collide: `tk-` tasks, `st-` settings, `hb-` habits, `cl-` calendar, `db-` dashboard, `mo-` momentum, `nt-` notes, `dy-` diary, `fx-` focus, `gl-` goals, `pf-` profile, `ce-` celebrations, `am-` action menu, `sb-` sidebar, `hd-` header, `ci-` category icons, `gm-` game shell, `ar-` arrival, `ob-` onboarding, `acc-` account.
- **One platform layer.** Only `src/platform/index.js` talks to Electron. Everything else calls `platform`. On the web, ship a web version of that one file.
- **Personal state through `syncedStore`**, not raw `localStorage`, so it syncs; device layout (window positions, running timer, shortcuts, music paths) stays local.
- **Data access through services**, coins only through `rewardService`, AI actions only through registered tools with a confirmation step for anything the user did not ask for.
- Renderer packages go in `devDependencies` (bundled). Fonts and assets are bundled; nothing is fetched at runtime.
- When you change the UI, add an entry to `docs/WEB_PORT_LOG.md` (newest first).

## 11. Checklist before calling a screen done

- [ ] Works offline and in both themes, with at least two accent themes.
- [ ] One clear next action; at most one bold element.
- [ ] Uses the shared Modal, ActionMenu, toast, confirm and undo patterns.
- [ ] Sentence case, verb buttons, no exclamation marks or emoji chrome.
- [ ] Spacing from the page's scale; no card that changes size with its content.
- [ ] Keyboard path, focus ring, aria labels, reduced-motion handled.
- [ ] Empty, loading, error and "too much content" states designed.
- [ ] Nothing sends the diary or secrets anywhere; no direct reward writes.
