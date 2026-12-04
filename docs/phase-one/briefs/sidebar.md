# Design Brief: Sidebar (NAV-1)

**Replaces:** the auto-hide sidebar in `src/layouts/Layout.jsx` / `Layout.css`.
**Status:** Approved 2026-12-04 ("go with your recommendation").
**Constraints:** fits the existing visual language (Plus Jakarta Sans, Monoton wordmark, `--primary-color` accent themes, `--radius-*`, light and dark); calm, no-guilt signals (same rules as the Garden, Momentum and Arrival briefs); keyboard-first; leaves room for future extensions.

## Job

Get you to the right place in one move, show **what needs you now** (and nothing else), and stay quiet the rest of the time. The sidebar is furniture: it should be noticed only when it helps.

## What changes and why

| Today | New | Principle |
|---|---|---|
| Hidden; slides out when the mouse touches the left 20 px, hides 50 ms after leaving | **Always-visible slim rail** (64 px) that widens to labels on hover intent (150 ms) as an overlay, or stays open when pinned | Recognition over recall; no accidental triggers |
| Flat list of 10 | **Grouped by the flow of a day** | Chunking (Miller), Hick's law |
| Number badges on 5 items | **One soft dot, only when something needs you now.** Counts are opt-in. | Calm technology; no Zeigarnik nagging |
| A running focus session is invisible | **Live Focus item:** progress ring and minutes left; other items dim slightly | Protect attention; one source of truth for "now" |
| Active colour hard-coded `#4988C4` | Uses `--primary-color` | Accent themes must work everywhere |
| Inline styles, text glyphs `☰ ›` | Tokens and classes in `sidebar.css` (`sb-` prefix), lucide icons | Consistency |

## Structure

Group names appear only when expanded, in sentence case and muted (no all-caps eyebrows). In the rail, groups are separated by space alone.

| Group | Items |
|---|---|
| (top) | Wordmark: Monoton "Shuuchuu" when expanded, Monoton "S" in the rail. Pin button when expanded. |
| Today | **Today** (the Dashboard). Its icon is a **live time-of-day glyph**: sunrise → sun → sunset → moon, from `dayPhase`. |
| Do | Tasks, Focus, Calendar |
| Grow | Goals, Habits |
| Reflect | Notes, Diary |
| Recharge | Wellness, Momentum |
| Your tools | Extensions ("Soon" pill). Installed extensions will be listed here later. |
| (bottom) | Identity footer, then Profile (avatar) and Settings |

Rename "Dashboard" to "Today" and "Focus Time" to "Focus" in the sidebar label only (page titles unchanged). "Goals & Projects" becomes "Goals".

### Wireframes

```
Rail (default, 64px)          Expanded (hover overlay or pinned, 232px)
┌────────┐                    ┌──────────────────────────────┐
│   S    │                    │ Shuuchuu                 📌  │
│        │                    │                              │
│   ◒    │  Today             │ ◒  Today                     │
│        │                    │ Do                           │
│   ☑    │                    │ ☑  Tasks                     │
│  (◔)   │  Focus running     │ (◔) Focus           18 min   │
│   ▦ •  │  dot: event <30m   │ ▦  Calendar               •  │
│        │                    │ Grow                         │
│   ◎    │                    │ ◎  Goals                     │
│   ↻ •  │                    │ ↻  Habits                 •  │
│        │                    │ Reflect                      │
│   ✎    │                    │ ✎  Notes                     │
│   ▤    │                    │ ▤  Diary                     │
│        │                    │ Recharge                     │
│   ♡    │                    │ ♡  Wellness                  │
│   ✦    │                    │ ✦  Momentum                  │
│        │                    │ Your tools                   │
│   ⊞    │                    │ ⊞  Extensions          Soon  │
│        │                    │                              │
│  🌱    │                    │ 🌱 Level 4, Steady Hand  320 │
│  (A)   │                    │ (A) Profile                  │
│   ⚙    │                    │ ⚙  Settings                  │
└────────┘                    └──────────────────────────────┘
```

Everything is left-aligned. Icons sit on one vertical axis in both states, so expanding never moves them; only the labels fade in.

## The one bold thing: the live Focus item

While a session runs, the Focus icon is wrapped in a thin **progress ring** in `--primary-color` that empties as time passes, and the expanded label shows "18 min" (tabular numerals, main font). On a break, the ring turns soft green and the label reads "Break". This is the sidebar's only moving element, updating once a minute and never pulsing. Every other item drops to 55% opacity (still clickable, full opacity on hover), so the room goes quiet around the work.

Everything else is deliberately plain: no gradients, no shadows on items, no hover slide (the current `translateX(5px)` goes).

## Tokens

Reuse the app's tokens. New ones live in `sidebar.css` and derive from them:

| Token | Value | Use |
|---|---|---|
| `--sb-bg` | `var(--sidebar-bg)` | Rail and panel |
| `--sb-ink` | `var(--text-muted)` | Idle icon and label |
| `--sb-ink-strong` | `var(--text-color)` | Hover |
| `--sb-active-bg` | `rgba(var(--primary-rgb), 0.12)` | Active item pill (radius `--radius-md`) |
| `--sb-active-ink` | `var(--primary-color)` | Active icon and label |
| `--sb-dot` | `rgba(var(--primary-rgb), 0.85)` | "Needs you now" dot, 6 px, never red |

Type: Plus Jakarta Sans 600 at 0.9rem for labels. Group names are 0.72rem, weight 600, `--text-muted` at 70%, sentence case, normal tracking. The wordmark stays in Monoton.

**Active state:** a soft accent pill behind icon and label, plus a 3 px accent bar on the rail's left edge. Changing section **slides the pill to the new item** (one 200 ms transform). This is motion that answers your action, and it is disabled under reduced motion.

## Signals ("needs you now")

Pure rules in `src/utils/navSignals.js`; at most one dot per item, never a number unless "Show counts" is on.

| Item | Dot when |
|---|---|
| Today | Evening and the day isn't closed yet (links to Close your day) |
| Tasks | A task in Today's Focus is due within 60 min |
| Calendar | An event starts within 30 min |
| Habits | A habit scheduled for now (its time window) isn't checked |
| Momentum | A new badge, a claimable quest, or the garden has thirsty plants or an unclaimed gift |
| Focus | No dot. The ring shows its state. |

Dots are hidden during quiet hours and during a focus session (except for Calendar events within 10 min). Tooltips explain each dot in plain words, for example "Team sync in 20 min".

## Behaviour

- **Settings → General → Sidebar:** Rail (default) / Always expanded / Auto-hide (today's behaviour, fixed with a 150 ms intent delay and a 300 ms hide delay). Toggle "Show counts" (off).
- **Hover intent:** expand only after 150 ms over the rail. It expands as an overlay with no layout shift; it collapses 250 ms after leaving. Pinned pushes content.
- **Keyboard:**
  - Ctrl+B cycles rail and expanded.
  - Ctrl+1 to 9 jumps to the items in order. Check `useKeyboardShortcuts` for conflicts first and adjust if needed.
  - Arrow keys move inside the nav, and Home/End jump to the first/last item.
- **Accessibility:** `<nav aria-label="Main">`, `aria-current="page"`, and a visible `:focus-visible` ring. In the rail, each icon has a tooltip with label, signal reason and shortcut. Dots have screen-reader text.
- **Small windows** (< 720 px wide): the rail hides and a header button opens the expanded panel as a drawer. Mini-timer and rescue mode are unchanged.
- **Rewards off:** Momentum is hidden (as today) and the footer shows only Profile and Settings.
- **Identity footer:** a tiny sprout glyph whose stage follows the garden (seed / sprout / leafy / bloom by number of bloomed plants), then level, title and coins. It is quiet text, and clicking it opens Momentum.
- Settings → Sections can already hide sections; hidden ones drop out of the nav and the Ctrl+number order.

## Code

- `src/layouts/Sidebar.jsx` (new, extracted from Layout), `src/layouts/sidebar.css` (`sb-`), `src/layouts/navItems.js` (groups, items, icons, routes, shortcut order: single source).
- `src/utils/navSignals.js` (pure) and a small hook `useNavSignals` that reads existing contexts (tasks, habits, calendar events, rewards, garden state through `gardenService`, timer).
- `Layout.jsx` keeps only `<Sidebar />` plus its mode state. Remove the edge-trigger and the old `.sidebar` / `.nav-*` CSS once unused.
- `SettingsContext.DEFAULT_SETTINGS`: `sidebar: { mode: 'rail', showCounts: false }`, plus rows in `settingsRows.jsx`.
