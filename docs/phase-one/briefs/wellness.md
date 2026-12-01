# Design Brief: Wellness

**Plan items:** WELL-1 (articles; read-aloud with the Windows voice as an interim), WELL-2 (bookmarks / read later), WELL-3 (eye-rest / break engine), WELL-4 (wind-down mode). Foundation: F-5.
**Approved:** 2026-12-01. Decisions: read-aloud now uses the built-in Windows voice (speechSynthesis, offline); the AI assistant voice still depends on Q-5, which stays open. Break reminders on by default (every 50 min, never during focus). Wind-down switch lives on the Wellness page (and joins Settings in its redesign). Wind-down is off by default.

## Job of the page

Help the user **recover on purpose**: notice how they feel, do one tiny thing about it, take breaks before they're needed, and end the day calmly.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Just-in-time support.** Help at the moment of need beats a menu. | 5-second check-in → one suggested 2-minute practice. |
| **Decision fatigue.** | Guided, timed practices; nothing to configure. |
| **Physiological regulation is fastest.** | Physiological sigh, box and 4-7-8 breathing with an animated guide. |
| **Grounding for anxiety.** | 5-4-3-2-1 senses practice. |
| **Breaks restore attention** (attention restoration; 20-20-20 for eyes). | Break reminders after continuous activity, rotating eyes / stretch / water / walk. |
| **Don't break flow.** | Reminders wait until a focus session ends; snooze and skip. |
| **Sleep hygiene as a cued routine.** | Wind-down: warm, dim, quiet app; close open loops (tomorrow's top 3, evening review); breathing. |
| **Knowledge → action** (implementation intention). | Each article ends with one "Try this today" that becomes a task or habit. |
| **Progress principle, no guilt.** | Today's breaks and practices, kindly counted. |

## Screen
- **Check-in** (energy × stress) and **suggestion**.
- **Today**: breaks, practices, focus minutes, Diary mood (if written and readable).
- **Calm toolkit**: Physiological sigh, Box breathing, 4-7-8, Eye rest, Desk stretch, 5-4-3-2-1, Gratitude line (can save to today's Diary).
- **Break reminders** card (on/off, interval 20/30/50/90, snoozed status) and **Wind-down** card (off by default; bedtime; lead time; start routine now).
- **Library**: Continue reading, Bookmarks, categories, search; reader with progress, bookmark, read aloud, key takeaway, Try this today.

## Engines (run app-wide)
- **Breaks**: active time = input inside the app with gaps < 5 min. After the interval, if no focus session is running and not snoozed: in-app card + Windows notification (click opens the practice). A practice or a 5-minute pause resets it.
- **Wind-down**: from bedtime − lead until 06:00: `data-winddown` on the page (warm dim, badges hidden, motivational notifications muted); one notification at the start and one at bedtime.

## Data
- `wellness_log (id, kind, seconds, created_at)`; `article_state (article_id, bookmarked, progress, read_at, updated_at)`.
- Settings: `wellness.breaks {enabled, everyMin}`, `wellness.windDown {enabled, bedtime, leadMin}`.
- Article covers are drawn locally (gradient + emoji); internet images removed (offline-first).
