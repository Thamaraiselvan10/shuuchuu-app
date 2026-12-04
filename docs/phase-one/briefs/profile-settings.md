# Design Brief: Profile & Settings

**Plan items:** SET-1 (backup/export: fix, it is broken), SET-2 (custom shortcuts), SET-3 (global search: settings part only here), F-4/REL-3 (AI endpoint). Foundation: F-5.
**Approved:** 2026-12-01. Decisions: the startup popups become optional in Settings (each one); accent theme = curated, original mood-based palettes plus a custom color (future theme packs inspired by films, series and anime are planned, see D-23); start with Windows added; phase-two profile slots shown as Soon; Settings built first, then Profile. Built as SET-5 and SET-6.
**Constraints:** offline-first, local-only identity (D-2, no account), team-ready for phase two (the profile is what friends will see), no new reward paths (ANTI-2).

## Job of each page

- **Profile:** a mirror of *who you're becoming*: your identity, what you've built over time, and what works for you. Not a form.
- **Settings:** find any option in seconds, understand it in one line, change it safely, and trust that your data is yours.

## What's wrong today

| Area | Problem |
|---|---|
| Profile | Only an edit form (photo, name, bio). Nothing about the person's progress or identity. The startup "Who am I?" popup repeats the bio. |
| Settings structure | 10 tabs organized by code, not by intent. Settings for newer features live on their own pages only (break reminders, wind-down on Wellness; working hours on Calendar; capture hotkey on Notes; diary lock on Diary), so there's no single place to see them. |
| Broken / dead | Backup and Restore call IPC handlers that don't exist. `notificationTone` and `eventNotificationMinutes` have controls but nothing reads them. Shortcuts are display-only (SET-2 asks for editing). |
| Feedback | `alert()` popups, no "saved" signal, no way to see what you changed or reset it. |
| About | Version mismatch (1.0.0 vs 1.3.1). |

## Psychology principles

| Principle | Where it shows up |
|---|---|
| **Identity-based motivation.** People keep doing what fits who they think they are. | Profile hero: "I'm becoming someone who…" built from your habit identities. |
| **Progress principle, lifetime view.** | "Your story so far": totals that never reset, and a year-long activity ribbon. |
| **Self-knowledge without judgment.** | "What works for you": best focus hours, steadiest habit, better-day factors (from Diary). Positive framing only. |
| **Default effect.** Good defaults do most of the work. | Every setting shows its recommended value; "Changed" marks; "Reset this section". |
| **Choice overload / progressive disclosure.** | Common settings first; advanced ones folded; settings grouped by intent. |
| **Recognition over recall.** | Search box that finds any setting by plain words ("sound", "sleep", "backup"). |
| **Immediate feedback, reversibility.** | Live previews (theme, sounds); quiet "Saved"; Undo for risky changes; restore asks before overwriting. |
| **Autonomy and trust.** | "Your data lives only on this computer": storage used, export, backup, delete. |

## Profile (`/profile`)

1. **Identity card (hero).** Avatar (photo, the 5 mascots, or a generated initials badge in your color), name, one-line "about me", and **identity chips** pulled from habits ("reads every day", "moves their body"). Edit opens a side sheet with live preview instead of a separate form page.
2. **Your year.** The signature element: one ribbon of 365 days where each day's column shows what you did (focus, tasks, habits, diary) as stacked colored ticks. Hover a day to see it; click to open that day in Calendar.
3. **Your story so far.** Lifetime totals that never reset: days active, hours focused, tasks finished, habit check-ins, goals achieved, days written in the diary. Plus "since you started on …".
4. **What works for you.** Three or four kind insights, only when there is enough data: your best focus hours, your steadiest habit, the weekday you show up most, and "your better days often include…" (Diary, only when unlocked).
5. **Your why (optional).** A personal mission line and up to 3 values. Shown on the Dashboard later and given to the AI assistant as context (with permission) in M1.
6. **Phase-two slots (shown as Soon):** friend code / connect, which goals are shared, achievements shelf (MOM-2).
7. **Privacy note:** "Your profile stays on this computer. When team goals arrive, only your name and picture are shared with people you invite."

Startup popup: replace "Who am I?" with a 5-second **"Today, I want to…"** intention prompt (optional, skippable), or remove it. *(Decision for the user.)*

## Settings (`/settings`)

Layout: left list of groups, a **"Find a setting"** search at the top that filters across all groups, and a content column of rows. Each row = name, one plain sentence of what it does, control, and a dot when changed from default.

| Group | Settings |
|---|---|
| **General** | Theme (light, dark, follow Windows) with live preview; accent color *(decision)*; sounds on/off and volume with a test button; week starts on; 12/24-hour time; start Shuuchuu with Windows *(decision)*. |
| **Focus & breaks** | Default focus and break lengths; focus music (playlist upload, moved from its own tab); break reminders (mirrors Wellness); wind-down (mirrors Wellness). |
| **Notifications** | One master switch; task due reminders (lead time); motivational nudges (frequency, topics); break and wind-down notes; **quiet hours** (new, offline). A "Send a test notification" button. Dead options removed. |
| **Sections** | Tasks (auto-delete done tasks), Calendar (working hours, holidays, layers), Notes (capture hotkey), Habits (show intro again), Diary (privacy status, auto-lock, link to Diary), Dashboard (widgets). |
| **Keyboard** | Every shortcut editable with a key recorder (SET-2), conflict warning, reset to default. Includes the global capture hotkey. |
| **AI assistant** | Endpoint address (F-4), "Test connection" with clear offline status, what the AI can access (per-section toggles, ready for M1). |
| **Privacy & data** | Storage used; **Backup to file** and **Restore from file** (fixed, with real IPC and a confirm step); Export everything; open data folder; reset app (typed confirmation). |
| **Help & about** | How each section works (links to intros), what's new, version (fixed), credits. |

**Mirrored settings** (also editable where they're used: Wellness, Calendar, Notes, Diary) read and write the same `SettingsContext` keys, so they can never disagree.

## Visual direction

- Same system as the redesigned sections (tk/gl tokens, Space Grotesk headings, Plus Jakarta Sans body); new prefixes `pf-` (Profile) and `st-` (Settings).
- **Profile** is the expressive page: the identity card and the year ribbon carry the personality. Everything else on the page stays quiet.
- **Settings** is deliberately calm and dense: no cards-in-cards, no decorative icons per row. Rows aligned on one grid, generous line height, one accent only for "changed" and focus states.
- Copy is plain and specific: "Remind me 1 hour before a task is due", not "Task notification lead time".

## Data

- Profile: `user-profile` gains `color`, `about`, `mission`, `values[]`; lifetime stats are computed from existing tables (no new tables).
- Settings: new keys `general { timeFormat, weekStartsOn, accent, launchAtLogin }`, `notifications { quietHours }`; dead keys removed on load.
- New IPC: `db-backup`, `db-restore` (fix), `open-data-folder`, `set-launch-at-login`, `storage-usage`.

## Removed

- The separate Edit Profile form page (becomes a side sheet).
- Help cards that only restated the sidebar; the dead notification tone and event lead-time options; `alert()` dialogs.
