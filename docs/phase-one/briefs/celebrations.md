# Design Brief: Quiet Celebrations (UI-3) and Habit Idea Cards (HABIT-6)

**Status:** Approved 2026-12-04 ("Quiet moments"; "Intro as toolkit cards"). Use the next free IDs if UI-3 or HABIT-6 are taken.

**Built 2026-12-04 as UI-3 and HABIT-6.** Notes: toasts and the moment card live in `CelebrationContext.jsx` (card styles in `components/celebrate/celebrate.css`, `ce-`); the card is Modal v2 `sm`, and waits while Arrival, Welcome/Tour (module stores) or a finished focus session (`mode === 'completed'`) is up. `goals` now takes the goal title. Idea cards: `data/habitIdeas.js`, `HabitIdeaArt.jsx`, `HabitIdeas.jsx` (row + reader), styles in `habits.css` (`hb-idea-`), reusing `.wl-tool` from `wellness.css`. `HabitIntro.jsx` removed. Row collapsed state: localStorage `habits_ideas_collapsed` (auto: collapsed at 3+ habits). Smoke: `dismissCelebration` now closes the moment card, new `toastShown` helper.

## Part 1: Quiet celebrations (replaces `CelebrationContext`'s full-screen popup)

**Why:** the old popup used LeetCode's coin GIF (`public/leetcode-leetcodecoin.gif`, not ours to ship), blocked the whole window, and showed a random "neuroscience" quote. A full stop for every small win teaches people to dismiss it. Shuuchuu's rewards are honest and calm, like the session-end card.

| Trigger (existing call sites) | New moment |
|---|---|
| `habits`: all habits done today (Habits.jsx) | **Toast:** "All habits done today. That's a full day." |
| `goals`: a goal step done (GoalDetails.jsx) | **Toast:** "Step done. One closer to *goal*." (or "Step done." if no title is passed) |
| `tasks_category`: a category cleared (TasksContext.jsx) | **Toast:** "*Work* is clear." |
| `habit_milestone` (Habits.jsx) | **Moment card** |
| `goal_achieved` (Goals.jsx, GoalDetails.jsx) | **Moment card** |

- Toasts use the existing `showToast` (success type), no action button.
- **Moment card:** a small centred card (Modal v2, size `sm`, or its own light overlay at a low blur), not full screen. Content:
  1. **The one bold thing:** an inline SVG drawn in code: a ring closes and a leaf unfurls from it (the brand leaf idea), about 900 ms, once. Fade only under reduced motion. Accent colour.
  2. Title: "Goal achieved" / "Habit milestone" (sentence case, no "!").
  3. One honest line: `You finished "Learn Spanish".` / `Morning run: 30 days.` (the existing customData).
  4. One button: **Keep going** (Enter and Esc close; focus starts on it). Backdrop click closes.
  5. No quotes, no coin image, no invented numbers. If a reward was really paid, that already shows elsewhere; don't add one here.
- **Never stack:** if Arrival, Welcome/Tour or Session End is open, the moment card waits until they close (reuse `useArrivalOpen` / `useOnboardingOpen`). Only one card at a time; a second big win while one is open replaces its text rather than stacking.
- Keep the `useCelebration().triggerCelebration(type, data)` API so call sites don't change (pass the goal title for `goals` where it's cheap to do so).
- Delete `public/leetcode-leetcodecoin.gif` and the inline `<style>` block. Styles go in a CSS file (`celebrate.css`, `ce-` prefix, or in `toast.css`).
- Update the smoke test that checked the GIF loads: it now checks the moment card on goal achieved, and a toast on a cleared category.

## Part 2: Habit idea cards (replaces the emoji slides in `HabitIntro`)

**Why:** "How habits work" is four big ideas shown as emoji slides. The Calm toolkit in Wellness (`wl-tool` cards with `PracticeArt` covers) is the app's best card look; the habit ideas should match it.

- **Four cards**, same look as `.wl-tool` (cover + body), each with its own **code-drawn cover illustration** (inline SVG like `PracticeArt.jsx`, theme-aware, no emoji, no image files):
  1. *A habit is a shortcut*: a path worn smooth over time (or a strength arc filling toward "Automatic").
  2. *Every habit has a loop*: four dots on a loop (cue → craving → action → reward).
  3. *Start smaller than feels useful*: a tiny seed with a two-minute ring.
  4. *Bad habits aren't deleted, they're replaced*: two paths at a fork, one fading.
  Cover corner chip: "1 min read". Body: title + one short line (the `tip` or a shortened `body`).
- **Where:** a "How habits work" row on the Habits page (horizontal row of four, wraps on narrow widths). It is collapsible (remember collapsed state in settings or localStorage via the existing pattern); for a brand-new user with no habits it is open, and once they have 3+ habits it starts collapsed.
- **Click a card:** opens a reader (Modal v2, `md`) with the big cover on top, the full `body`, the `tip` as a highlighted note, and Back / Next between the four ideas (arrows work). The last idea's primary button is **Build a habit** (opens the builder, same as the B-3 fix via `onBuild`).
- The first-visit intro still appears once, but as this reader starting at idea 1 (no emoji slides). "How habits work" buttons open the reader too.
- Code: `src/components/habits/HabitIdeaArt.jsx` (covers), `HabitIdeas.jsx` (row + reader), styles in `habits.css` (`hb-idea-` prefix). Move the SLIDES content to `src/data/habitIdeas.js`. `HabitIntro.jsx` becomes the reader or is removed.

## Done when
- No GIF, no full-screen popup; toasts and moment cards as above; nothing stacks.
- Habits page shows the four idea cards; covers look right in light and dark.
- `npx vite build` passes; `npm run test:smoke -- 5 6 3` passes (goals, habits, tasks).
