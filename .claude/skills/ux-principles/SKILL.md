---
name: ux-principles
description: Proven UI/UX principles for Shuuchuu. Use when designing, building, reviewing or restyling any screen, component, dialog, menu, empty state, form, flow or piece of copy in this app.
---

# Shuuchuu UX principles

Use this as a checklist when you build or review UI. Each principle has a rule and how it applies in this repo. If a section brief in `docs/phase-one/briefs/` disagrees, the brief wins for that section.

## How to use

1. Before building, read the section brief (CLAUDE.md, "Working style").
2. While building, check the principles marked **core** (1 to 8) every time.
3. Before finishing, run the "Review checklist" at the bottom and fix what fails.
4. In your reply, name any principle you had to bend and why.

## Core principles

### 1. Clarity first: one screen, one job (core)
Each screen has one primary action, visibly the strongest thing on it. Remove anything that does not help that job. Secondary actions are quieter (ghost or text buttons, `ActionMenu`).
- Repo: Tasks "Today focus", Dashboard "Now" card, and Arrival show one next step, not ten.

### 2. Visual hierarchy (core)
Size, weight, colour and space tell people what matters. Use at most 3 text levels per view (title, body, quiet meta). Group related items with space and cards, not with lines everywhere.
- Repo: use the existing tokens and CSS prefixes (`tk-`, `db-`, `gl-`, ...). Do not invent new colours, radii or font sizes; reuse tokens from `src/index.css` and the theme accents.

### 3. Consistency and reuse (core)
Same thing looks and works the same everywhere (Jakob's law: follow patterns people already know).
- Repo: reuse the one-of-each components: `Modal`, `ConfirmDialog` (`useConfirm`), `ActionMenu`, `DateTimePicker`, `CategoryChooser`, `CategoryIcon`, `Avatar`, toasts (`ToastContext`), `EstimateChip`. Never build a second picker, menu, modal or toast. Icons come from Shuuchuu's own icon set, not emoji.

### 4. Feedback for every action (core)
Every click, save, sync and error gets a visible, timely response: under 100 ms for a press state, a spinner or skeleton past about 400 ms, and a clear done or failed message. Never leave people guessing.
- Repo: toasts for small results; inline text for form errors next to the field; the sync indicator for cloud state.

### 5. Forgiveness: prevent errors, make undo easy (core)
Prefer undo over "Are you sure?". Confirm only costly or irreversible actions, and offer a gentler alternative.
- Repo (rule 8): small and reversible delete = `deleteWithUndo` (`utils/undo.js`). Costly = `useConfirm` with an alternative. Never `window.confirm`. Destructive colour is `var(--danger)`. Validate early, disable impossible actions with a reason, and keep drafts so nothing is lost on close.

### 6. Accessibility is not optional (core)
- Text contrast at least 4.5:1 (3:1 for large text and UI borders); check every theme accent, light and dark.
- Everything works with the keyboard alone: logical tab order, visible focus ring, Esc closes, Enter confirms. Modals trap and return focus (`Modal` already does).
- Targets at least 32 px high on desktop, 44 px for touch-sized controls.
- Never use colour alone to carry meaning (add an icon or text). Give icon-only buttons an `aria-label` and a tooltip. Use real `button`, `label`, `input` elements.
- Respect `prefers-reduced-motion`.

### 7. Offline-first and honest states (core)
Design every state, not only the happy one: empty, loading, error, offline, partial, first run, many items, very long text.
- Empty state = one line of what this is, plus one clear action. Never a blank page.
- Offline is normal (CLAUDE.md rule 2). Only AI features may say "not available". Never show a network error for local features.
- Errors say what happened and what to do next, in plain words. No codes, no blame.
- Warnings (missed, late, over limit, errors) use the soft red tokens `--warn` and `--warn-soft` from `src/index.css`, never raw amber or hard-coded red. Keep the words calm and kind; the colour alone is never the message. Amber stays for priority and decoration. (Changed 2026-12-12; before, warnings were amber.)

### 8. Calm, kind tone (core)
Shuuchuu is a focus app. It must lower stress, not add it.
- Copy: short, plain, warm, active voice, sentence case. Say "Add task", not "Submit". Avoid guilt, shouting, exclamation marks and streak-shaming (the habit rules use "never miss twice").
- Celebrate quietly (UI-3: toasts for small wins, one moment card for big ones). No nagging popups; respect quiet hours and focus sessions.
- Coins and rewards never pressure people (rule 5; no social coins, D-30).

## Supporting principles

### 9. Progressive disclosure
Show the common path first; tuck advanced options behind "More", a details panel or Settings. Do not front-load 12 fields. Smart defaults beat questions: pre-fill date, category, estimate.

### 10. Recognition over recall
Show options instead of asking people to remember them: pickers, suggestions, recent items, visible labels. The Command palette (Ctrl+K) lists every action by name. Do not hide features behind unlabeled icons.

### 11. Fitts's law and reachability
Big, close targets for frequent actions. Put the primary action near where the eye and hand already are (inline add, not a distant button). Do not put destructive actions next to the primary one.

### 12. Hick's law: fewer choices, faster decisions
Keep menus to about 7 items, group them with dividers, and put the most-used first. Offer one recommended choice when there are several.

### 13. Cognitive load and chunking
Break long forms and flows into steps (the Goal wizard). Group 3 to 5 related items. Use plain lists over dense tables. Keep line length around 50 to 75 characters for reading text (Notes, Diary, Wellness).

### 14. Direct manipulation and keyboard speed
Where it fits, let people drag, drop, resize and right-click (Calendar, Tasks). Give power users shortcuts (Ctrl+K, Ctrl+1..9) and show them in the menu or tooltip. Every shortcut also has a visible way in.

### 15. Motion with purpose
Animation explains change (where something went, what opened). 120 to 250 ms for UI, ease-out for entering, ease-in for leaving. Animate only `transform` and `opacity`. No motion that loops or distracts during focus sessions. Honour reduced motion.

### 16. Performance is UX
Page appears fast: lazy-load pages (already done in `App.jsx`), render 3D on demand, avoid layout shift, debounce search, virtualise very long lists. Never block typing on a slow save or sync.

### 17. Privacy and trust as UX
Be plain about what leaves the device. Diary is locked and encrypted (rule 9); never show diary text in notifications, previews, search results or logs without unlock. Ask permission before anything that sends data. Make opt-outs as easy as opt-ins.

### 18. Responsive to window size
The app is resizable and has a mini mode. Layouts must work from small windows (drawer sidebar, bottom-sheet modals under 640 px) to wide ones. No horizontal scroll for normal content, and no second scrollbar inside a scrollbar (see UI-6, the one global scrollbar).

## Review checklist

Answer each as yes or n/a before you call UI work done:

- [ ] One clear primary action per screen or dialog.
- [ ] Uses existing components and tokens; nothing duplicated.
- [ ] Press, hover, focus, disabled, loading, empty, error and offline states all designed.
- [ ] Keyboard-only path works; focus is visible; Esc closes; labels on icon buttons.
- [ ] Contrast checked in light and dark and with a non-default accent.
- [ ] Destructive actions use Undo or `useConfirm`, never `window.confirm`.
- [ ] Copy is short, plain, kind, sentence case; no jargon or error codes.
- [ ] Works at small window width and in the longest realistic text.
- [ ] No new scrollbar styling; no `scrollbar-width` or `scrollbar-color`.
- [ ] No coin or reward path added outside `rewardService`.
- [ ] Reduced motion respected; no motion that distracts during focus.
- [ ] Tested in the real app (use the `run` skill, with `SHUUCHUU_USER_DATA` and `SHUUCHUU_TEST=1`; never your real data).
