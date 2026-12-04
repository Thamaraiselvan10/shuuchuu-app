# Design Brief: Extensions (Coming soon)

**Plan items:** EXT-1 (Extensions page, coming soon), EXT-2 (extension manifest contract, design only). The working extension system remains a later phase (see PLAN "Later phases").
**Status:** Approved 2026-12-04 (8 extensions; "I'd use this" toggle + suggestion box, local only).

## Job of the section

Shuuchuu stays a calm, general toolkit. Extensions let each person add **only the tools their life needs** (gym, money, health, study…) without cluttering the app for everyone else. For now the page shows the vision, sets expectations honestly ("Coming soon"), and lets people say which ones they would use. That tells us what to build first.

## Psychology

| Principle | How it shows up |
|---|---|
| **Choice without overload** (Hick's law) | Only 8 extensions, grouped into 3 shelves (Body, Mind, Life), each with one sentence and up to 3 bullets. |
| **Autonomy / self-determination** | "Your Shuuchuu, your tools": the user decides what joins the app. Nothing auto-installs. |
| **Anticipation without dark patterns** | Honest "Coming soon" badge, no fake countdowns, no "only X spots left". |
| **Commitment and consistency** (light) | "I'd use this" toggle: a tiny, private way to say "this matters to me", stored locally. |
| **Integration over add-on** | Each card says **where it plugs in** ("Adds a Workouts tab to Habits, gym blocks to Calendar, a badge set to Momentum") so it feels like part of the app, not a separate app. |

## Page (`/extensions`, sidebar item near Settings, label "Extensions" with a small "Soon" pill)

1. **Hero:** "Make Shuuchuu yours." One line: "Add the tools your life needs, and nothing else. Extensions are coming soon." A soft illustration of puzzle pieces fitting into the app.
2. **Shelves** (cards in a grid):
   - **Body:** Gym & Fitness, Health (water, sleep, medicines), Meals & Nutrition.
   - **Mind:** Study (timetable, exams, spaced revision), Reading (books, pages, quotes into Wellness).
   - **Life:** Finance (budget, expenses, savings goals), Home & Chores, Travel planner.
3. **Each card:** icon, name, one-line promise, "Plugs into" chips (Tasks, Habits, Calendar, Goals, Momentum, Notes…), 2–3 example features, badge "Coming soon", a toggle **"I'd use this"** (local only), and "See what it adds" which opens a detail sheet with a mock preview.
4. **"Something else?"** A small box: "What tool would you add?" The text is saved locally (exported with backups). There is no network call (offline-first).
5. **Footer note on trust:** "Extensions will run inside Shuuchuu, work offline, and never see your diary unless you allow it." This sets the permission promise early.

Nothing on the page can install anything; there are no disabled fake "Install" buttons. The only action is the interest toggle.

## Manifest contract (design only, for the future system; recorded so the page's "Plugs into" chips stay truthful)

```js
{
  id: 'gym', name: 'Gym & Fitness', version: '1.0.0',
  plugsInto: ['habits', 'calendar', 'momentum'],
  routes: [{ path: 'ext/gym', label: 'Workouts' }],          // own pages under /ext/<id>
  tables: ['ext_gym_workouts'],                              // namespaced ext_<id>_*, in backups
  aiTools: ['gym.logWorkout'],                               // registered in ai/tools.js (F-2, rule 4)
  rewards: [{ source: 'ext:gym:workout', coins: 3 }],        // only through rewardService, under the daily cap (rule 5)
  permissions: ['habits.read', 'calendar.write'],            // asked at install
  settingsRows: [...],                                       // joins the Settings registry
}
```

Rules for later: extensions use only the platform layer (rule 1), work offline (rule 2), pay coins only through the engine under the cap (rule 5), and never read Diary without an explicit permission.

## Code (now)
- `src/data/extensions.js`: the 8 catalog entries (static).
- `src/pages/Extensions.jsx`, `src/components/extensions/` (`ExtensionCard`, `ExtensionSheet`, `extensions.css`, `ex-` prefix).
- Interest toggles and the suggestion text go in a new `reward_meta`-style key-value store or `localStorage` (`ext_interest`), and are included in backup export.
- Route `/extensions` in `App.jsx`; sidebar item in `Layout.jsx`; a Settings → Sections row to hide the sidebar item.
