# Design Brief: Diary

**Plan items:** DIARY-1 (privacy lock), DIARY-3 (photo stickers), DIARY-4 (shop: free starter pack now, shop after coins/M7), DIARY-2 (voice, Soon: VA-1, Q-5). Foundation: F-5.
**Approved:** 2026-12-01. Decisions: lock = PIN + encryption + one-time recovery code; "Today in Shuuchuu" and insights use local app data; gentle support card included; export built now.

## Job of the page

A private, warm place to **notice and name** how life feels, so writing a little each day is easy and looking back brings perspective.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Safety enables honesty.** | PIN lock with real encryption, auto-lock, blurred when locked. |
| **Blank-page paralysis / small steps.** | Daily prompt, Gratitude, Evening review templates, 10-second check-in. |
| **Expressive writing & gratitude** (Pennebaker; Seligman "three good things"). | Free write and Gratitude formats. |
| **Affect labeling.** Naming a feeling lowers its intensity. | Emotion words next to the mood scale. |
| **Context aids recall.** | "Today in Shuuchuu": tasks, focus, habits, events of that day. |
| **Pattern awareness, kindly.** | Year in Pixels, mood trend, "Your better days often include…" (needs enough data, positive framing only). |
| **No fragile streaks.** | "Days written this month". |
| **Reminiscence.** | "On this day" (1 month / 1 year ago). |
| **Ownership.** | Stickers made from your photos; export to a file. |
| **Care.** | Gentle, dismissible support card on self-harm wording, with help lines. |

## Screens
- **Lock screen** (when protected): PIN pad, "Forgot PIN? Use recovery code".
- **Home:** header (title, days written this month, New entry ▾ with the 4 formats + Check-in, Lock, Export, Protect/Settings); left column = month calendar with mood dots, search, filters (mood, emotion, tag), timeline of entries; right = selected entry or Insights.
- **Entry:** date header (editable date), format chip, prompt (if any), mood + emotions + tags bar, editor (shared with Notes, no note links), sticker layer, "Today in Shuuchuu" side card, support card when needed.
- **Insights:** Year in Pixels, 30-day trend, better-days factors, days written, On this day.
- **Sticker tray:** starter pack (20) + your photo stickers + "Make a sticker" (photo → shape cutout with white border) + Shop (Soon).

## Encryption
- Random 256-bit data key (AES-GCM). Wrapped by a PIN key (PBKDF2-SHA-256, 250k) and by a recovery-code key. Wrong PIN = unwrap fails.
- Encrypted per entry: title, content, prompt, emotions, tags, stickers (`cipher`). Plain: date, type, mood score, word count (no text).
- Auto-lock after 5 idle minutes (changeable) and when the window is hidden/minimized. The key is only ever in memory.
- Turning protection off decrypts everything back. Changing PIN re-wraps the key. Recovery code resets the PIN.

## Data
- `diary_entries` + `entry_date, entry_type (free|prompt|gratitude|evening|checkin), prompt, mood_score (1–5), emotions, tags, stickers, word_count, encrypted, cipher`.
- `stickers (id, name, src, kind, created_at)`; `diary_vault (id, salt_pin, wrapped_pin, salt_rec, wrapped_rec, auto_lock_min, created_at)`.
- Old moods map: happy→4, neutral→3, sad→2 (sad), productive→4 (proud), stressed→2 (stressed).

## Removed
- Draggable book window, 5-icon mood picker.
