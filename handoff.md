# Handoff: Grove (friends) + lo-fi music session

For: the next Claude session continuing this work. Last updated: 2026-12-11.
Read CLAUDE.md first. Nothing below is committed yet (the user commits; do not commit unless asked).

## How the user wants work done

- Plan with an Opus agent, develop with Sonnet agents at **medium effort**, **one agent at a time** (sequential), ask product questions before development. (Saved in memory: agent-workflow-preference.)
- Each developer agent gets: the brief path, what earlier packages built, the acceptance list, the verify commands. Tell it to leave no background processes running.
- Smoke tests: call `node tests/smoke/run.mjs <flows>` directly. Under PowerShell, `npm run test:smoke -- --offline` swallows the flags.
- The user wants to be told when **everything** is done, not after every step.

## 1. Lo-fi focus music (FOCUS-10): DONE

- Brief: `docs/phase-one/briefs/lofi-music.md`. All 3 packages done; TODO/PLAN updated.
- 8 procedural lo-fi tracks (`src/data/lofiTracks.js`, `src/utils/lofiPlan.js`, `src/services/lofiEngine.js`), grouped picker ("Lo-fi beats" / "Ambient" / "Yours"), loudness calibrated to Soft rain minus 1.5 dB. Soft rain stays the default. No CC0 slot (user said no).
- Deleted `public/music/focus.mp3`, `lofi.mp3`, `piano.mp3` (junk HTML pages and a ringtone-site MP3) at the user's request; `public/music/README.md` explains the folder is intentionally empty.
- Open: nobody has listened to the tracks; the user should play a few (Night garden crickets bypass trimDb). CPU not profiled.

## 2. Grove (friends, habit buddies, shared goals): IN PROGRESS

- Brief (approved): `docs/phase-one/briefs/friends.md`. IDs SOC-1..SOC-12. Work packages in Section 10.
- User answers: name **Grove** (follow = "Grow with", "Grove code" SHU-XXXX-XXXX, kudos = "Send a leaf"); ask-first follow by default; find by grove code only (+ search inside own lists); sidebar footer next to Profile; shared task lists **dropped** (SOC-12); no social coins.

| Package | Items | Status |
|---|---|---|
| WP-0 | docs, decisions D-2 amended, D-30..D-32 | Done |
| WP-1 | SOC-1 cloud schema | Done. SQL `docs/phase-one/migrations/2026-12-11_grove.sql` **applied by the user** on jmplqgwojpnszvpslshd; verified 13 tables, RLS on all, 22 policies, 30 functions, anon has nothing. `scripts/check-social-cloud.mjs` run with 3 throwaway users: all checks passed. |
| WP-2 | SOC-2 social engine (`social/`) | Done |
| WP-3 | SOC-3 Grove card, code, settings | Done |
| WP-4 | SOC-4/5 Grove page, follow, requests, bell, sidebar | Done |
| WP-5 | SOC-6/7 snapshot + leaves | Done |
| WP-6 | SOC-8 habit buddies | Done (smoke f20-habit-buddies). social:removeMember / social:endShare exist in IPC without UI. HabitBuilder.onSave may return false. |
| WP-7 | SOC-9 shared-goal local layer (no UI) | Done. database.cjs: shared_id/done_by columns, shared_outbox + social_* triggers (only while sync_state.social_user_id set), helpers getSharedOutbox/sharedPending/requeueShared/applyShared/shareGoalLocal/keepSharedCopy/dropShared; coerce/pull/push guards; rewards+profile use done_by IS NULL. |
| WP-8 | SOC-10 shared goals UI + engine wiring | **Done** (WP-8a engine, WP-8b UI + smoke f21-shared-goals). Original scope notes: WP-7 left for WP-8: engine push of shared_outbox via shared_push/shared_delete (goals→items, item_id=shared_id, activity push-only), new social/apply.cjs (my id ↔ NULL in assignee_id/done_by/actor_id, ISO updated_at, never send task_id), pull with cursors → applyShared, reconcile (dropShared / keepSharedCopy), requeueShared after sign-in, share flow (shared_create → shareGoalLocal → push), extend testFake for goal tables. |
| WP-9 | SOC-11 exits, delete my Grove data, polish | Done. Delete my Grove data (typed confirm, Pause instead) wired to `social_forget_me` via `social:forgetMe`; `social:pause`; account switch drops the old account's Grove data; smoke in f21 and f15; TODO/PLAN/WEB_PORT_LOG/BETA report updated. |

### Open items for the user / next session

- **Delete the 3 throwaway test accounts** (my delete was declined by the Supabase prompt; they have no data):
  `delete from auth.users where email like 'grove-test-28cc0d31_@shuuchuu.test';`
- **Turn on leaked password protection** in Supabase (Authentication settings); flagged by the security advisor, unrelated to Grove.
- Advisor note for WP-9: helper functions `shared_status_of`, `shared_is_member`, `social_can_see_card` are callable directly by signed-in users (low risk: needs a random item id). Consider moving RLS helpers to a non-exposed schema.
- WP-4's agent was stopped before its own safety review; review its diff (Grove page, sidebar, bell, CommandPalette) before committing.
- Known flaky smoke steps (not caused by this work): f04 `.fx-end-back` on cold start; `momentum` garden "Almanac" tab click under load; `offline` replay of profile-nav "profile saved" once.
- Leaf limit decided by the user (2026-12-11): a plain "Send a leaf" is one per friend **per day** (`profileLeafTarget` in `src/services/groveService.js` now returns `day-YYYY-MM-DD`).
- Stop sharing decided by the user (2026-12-11): when the owner stops sharing a goal, the owner keeps a personal copy by default (`social.endShare(itemId, keepCopy = true)`).
- Final verification done 2026-12-11: full smoke 21/21, --offline 21/21 (after a launch retry in tests/smoke/lib.mjs for the cold-start "Resulting promise was garbage collected" error), npx vite build OK, --dist 21/21, all check scripts pass. Next: code review, then commit when the user asks.

### Where things live (Grove)

- Main process: `social/` (index, cloud, engine, rules, testFake). Fake world: SHUUCHUU_TEST=1 + SHUUCHUU_FAKE_AUTH=1 + SHUUCHUU_FAKE_SOCIAL=1; people aiko (open), ben (approves), chen, dee (not findable); test IPC `test-fake-social`.
- Renderer: `src/context/GroveContext.jsx`, `src/components/grove/` (gv- prefix), `src/pages/Grove.jsx`, `src/utils/groveRules.js`, `src/utils/groveSnapshot.js`, `src/services/groveService.js`.
- Checks: `scripts/check-social-engine.mjs`, `scripts/check-grove-rules.mjs`, `scripts/check-social-cloud.mjs` (real cloud, owner-approved only). Smoke: `tests/smoke/flows/f19-grove.mjs` (+ f20 habit buddies, f21 shared goals to come).
