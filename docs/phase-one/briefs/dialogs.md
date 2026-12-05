# Design Brief: Dialogs, Confirmations and Undo (UI-1)

**Covers:** every confirmation and the shared `Modal` (about 25 dialogs). Session End (FOCUS-3) and the command palette have their own briefs.
**Status:** Approved 2026-12-04 (undo toast for small deletes; inline note for the category limit).

## Principles

| Principle | Rule |
|---|---|
| **Forgiveness over permission** (undo beats "Are you sure?") | Small, reversible deletes happen **at once** and show a toast with **Undo** (6 s). People stop reading frequent confirmations, so a confirmation there protects nothing. |
| **Confirm only what's costly** | A dialog only when real history is lost or it can't be undone: a goal with its steps, a habit with its history, a diary entry, a category that still has tasks, restoring a backup, deleting a note forever. |
| **Offer the gentler path first** | Every costly confirm shows a safer alternative as a real button: Archive, Move to Someday, Move tasks to another category, Keep in Trash. |
| **Say what is lost, in numbers** | "Removes *Morning run* and 42 days of history." No "Are you sure?". |
| **Buttons are verbs** | "Delete habit", "Keep it". Never "OK" or "Yes". The same verb appears in the toast afterwards: "Habit deleted." |
| **Safe default** | Focus starts on the safe button. Esc and the backdrop click mean cancel. Enter never triggers a destructive action by default. |
| **No dead-end modals** | Limits and rules are shown inline where they apply, not in a blocking popup. |

## Components

### 1. `Modal` v2 (`src/components/Modal.jsx`, same API, so every existing dialog improves at once)
- Sizes: `sm` (420, confirmations), `md` (560), `lg` (720), mapped from the existing `maxWidth` prop when present.
- A lucide `X` close button with an aria-label. `role="dialog"`, `aria-modal`, `aria-labelledby`.
- **Focus trap**, initial focus on the first field or the safe button, and **focus returns** to the opener on close.
- Locks body scroll and handles stacked modals (Esc closes only the top one).
- Look: `--card-bg`, radius `--radius-lg`, a hairline border, one soft shadow, a backdrop of `rgba(0,0,0,.45)` with an 6 px blur, and a 160 ms rise-and-fade that respects reduced motion. Header and body padding stay consistent.
- Under 640 px wide it becomes a bottom sheet.
- Remove the old `hideOverlay` usages if nothing needs them any more (Arrival replaced the startup popups).

### 2. `ConfirmDialog` + `useConfirm()` (`src/components/ConfirmDialog.jsx`)
```js
const ok = await confirm({
  title: 'Delete "Morning run"?',
  body: 'Removes the habit and 42 days of history.',
  tone: 'danger',                         // 'danger' | 'neutral'
  confirmLabel: 'Delete habit',
  cancelLabel: 'Keep it',
  alternative: { label: 'Archive instead', onSelect: () => archive(h) },  // optional
  typeToConfirm: null,                    // e.g. 'delete' for wipe-everything actions only
});
```
- Layout: a small tone icon (trash for danger), the title, one or two lines of body, then the buttons right-aligned: alternative (soft), cancel (ghost), confirm (danger).
- The danger colour is a new token `--danger` (dark `#e5484d`, light `#d93036`), replacing hard-coded reds. A hover tint is derived from it.
- It replaces the copy-pasted `gl-confirm` blocks.

### 3. Undo toast
- Uses the existing `showToast(message, type, { action })`. Restyle the toast to fit: bottom-centre, `--card-elevated`, the action as an accent text button, and a thin progress line showing the 6 s window. Hovering pauses the countdown.
- A helper `deleteWithUndo({ remove, restore, message })` runs `remove` at once and calls `restore` on Undo. Where the data model has no soft delete, keep the removed row(s) in memory and reinsert them on Undo, with the same ids.

## Decisions per popup

| Popup | New behaviour |
|---|---|
| Delete task | **Undo toast** ("Task deleted. Undo"). No dialog. |
| Delete category (no tasks) | **Undo toast.** |
| Delete category (has tasks) | Confirm: "Delete *Work*? 12 tasks are in it." Alternative: **Move tasks to…** (select). Confirm label "Delete category". The tasks keep their data, as today. |
| 15-category limit | **No modal.** The "New category" button turns quiet, with the line "You have 15 categories, the most Shuuchuu keeps. Merge or delete one to add another." |
| Delete goal | Confirm with counts (milestones, steps). Alternative: **Move to Someday** (when active). |
| Delete habit | Confirm with day count. Alternative: **Archive instead**. |
| Delete diary entry | Confirm with the date. Cancel label "Keep it". If the vault is locked, it can't be reached anyway. |
| Calendar event delete | **Undo toast.** A repeating event asks: **This event / This and following / All events**. |
| Calendar "Remove rest" | **Undo toast.** |
| Note to Trash | Already reversible (Trash). Toast: "Moved to Trash. Undo". |
| Note "Delete forever" | Confirm (danger). "Empty trash" (if it exists) also confirms, with a count. |
| Note label delete | **Undo toast.** The label is removed from the notes and restored on Undo. |
| Note link remove, parked thought remove, sticker remove | **Undo toast.** |
| Sketch "Clear" | **Undo toast** (keep the strokes in memory). |
| Restore from backup | Confirm (neutral, not danger): what is replaced, plus "Make a backup first" as the alternative. |
| Any "clear all data" / reset | Confirm (danger) with **type-to-confirm** ("Type *delete* to continue"). |
| Every other dialog (forms, pickers, sheets) | Automatically gets Modal v2. Remove inline styles in the dialogs this pass touches. |

Anything the code search finds that isn't in this table follows the same rule: reversible and small means undo; costly means confirm with a gentler alternative.

## Code
- `src/components/Modal.jsx` and `Modal.css` (v2), `src/components/ConfirmDialog.jsx`, `src/context/ConfirmContext.jsx` (the `useConfirm` provider, mounted in `App.jsx`), and `src/utils/undo.js` (`deleteWithUndo`).
- Toast restyle in `ToastContext.jsx` (or a CSS file).
- The `--danger` token in `index.css` for both themes. Replace hard-coded reds (`#ff4444`, etc.) in the touched files.
- Update the call sites listed above.
