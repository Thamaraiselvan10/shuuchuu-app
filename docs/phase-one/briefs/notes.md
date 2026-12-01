# Design Brief: Notes

**Plan items:** NOTE-1, NOTE-2, NOTE-3, NOTE-4, NOTE-5, NOTE-7 (inbox; AI sorting later), NOTE-8. NOTE-6 (voice) shown as Soon (VA-1, Q-5). Foundation: F-5.
**Approved:** 2026-12-01. Decisions: TipTap editor (new dependency, offline); global capture hotkey Ctrl+Shift+Space (changeable); note-to-note links now; Trash keeps notes 30 days.

## Job of the page

Get thoughts **out of your head in seconds**, write comfortably like in Docs, and **find and connect** them later.

## Psychology principles used

| Principle | Where it shows up |
|---|---|
| **Zeigarnik effect / cognitive offloading.** Uncaptured thoughts nag. | Capture bar and global hotkey; Enter and it's gone. |
| **Friction kills capture.** | No title, no folder at capture: everything goes to one Inbox. |
| **Decide later, in batches.** | "Sort the inbox" flow, one item at a time; nudge above 10. |
| **Familiarity lowers effort.** | Docs-like page and toolbar; Markdown-style typing shortcuts; "/" menu. |
| **Blank-page paralysis.** | Templates. |
| **Loss aversion / safety.** | Autosave with a quiet "Saved"; Trash with 30-day restore. |
| **Connection builds meaning** (second brain). | `[[` note links with "Mentioned in"; links to goals, tasks, events. |
| **Spacing / resurfacing.** | "From your notes" card brings back an older note. |
| **Plans become actions.** | Checklist line → Task. |

## Layout
- **Left nav:** Inbox (count), All notes, Sketches, labels (each a folder view; add, rename, delete), Archive, Trash. Capture hotkey setting.
- **Middle:** view title, search, List/Board toggle, sort, New (note, template, sketch), capture bar, resurface card, note list (pinned first).
- **Right:** editor. Title, Saved state, actions (pin, color, labels, link, archive, trash, focus mode), linked chips, toolbar, page, word count, "Mentioned in".
- **Board view:** Keep-style cards fill the space; opening a card shows the editor with a back button.
- **Focus mode:** only the page.

## Editor (TipTap)
Headings 1–3, bold, italic, underline, strike, highlight, bullet/numbered lists, checklists, quote, code block, divider, link. Shortcuts: `#`, `-`, `1.`, `[ ]`, `>`, ``` ``` ```. "/" opens a block menu. `[[` opens a note picker and inserts a note link. Sketch blocks. Undo/redo. Autosave 600 ms after typing stops.

## Sketches (NOTE-2)
Canvas with pen, highlighter, eraser, 6 colors, 3 sizes, undo/redo, clear; pressure from pen tablets. Stored as strokes (editable) plus a PNG preview. As a block in a note, or a standalone sketch note.

## Capture (NOTE-4, NOTE-5)
- Capture bar: Enter saves to Inbox. First line = title, rest = body.
- Global hotkey opens a small always-on-top capture window from anywhere (app minimized too). Enter saves and closes; Esc or clicking away closes. The Notes page updates live.

## Inbox sorting (NOTE-7, non-AI)
One item at a time: Keep as note · Add labels · Link to goal · Turn into task · Archive · Delete · Skip. Turning into a task creates it in Tasks (Inbox) and archives the note with a link to the task.

## Links (NOTE-3)
`note_links` rows to tasks, goals and calendar events. Goal side panel lists linked notes and can create one. Calendar event card: "Take notes" (Meeting template, linked). Note-to-note links are `note://id` links inside the text; backlinks found by search.

## Data
- `notes` + `plain_text, color, pinned, archived, trashed_at, inbox, kind (note|sketch), sketch`.
- `labels (id, name, color, created_at)`, `note_labels (note_id, label_id)`, `note_links (id, note_id, target_type, target_id, created_at)`.
- Existing notes stay normal notes (not Inbox). Old localStorage pins move into the database once.

## Removed
- The `execCommand` editor, localStorage pins and drafts.
