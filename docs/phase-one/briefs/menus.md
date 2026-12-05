# Design Brief: Action Menus (UI-2)

**Replaces:** the Tasks context menu in `Tasks.jsx`, opened by the "⋯" button or a right-click on category and task cards, and `components/goals/Menu.jsx` (used by Goals and Habits). One shared menu for the whole app.
**Status:** Approved 2026-12-04 (recommended direction).

## Principles
- **Quiet list, one danger.** Icons are lucide line icons in muted ink, with no coloured boxes. Labels are sentence case. Delete sits last, after a divider, in `--danger` text with a trash icon. It is tinted only on hover or focus, never filled at rest.
- **Most-used first.** The actions people want right after clicking a task come first; rarely used ones go last.
- **No repeated header.** No big title repeating the card's name. A small muted caption is allowed only when the menu opened from a right-click far from the card.
- **Keyboard and edges.** `role="menu"` and `menuitem`. Arrow keys, Home/End, typing a letter jumps to that item, Enter runs, Esc closes and returns focus to the trigger. Placement flips or shifts to stay inside the window. The menu opens beside the trigger for "⋯" and at the pointer for a right-click.
- **Shortcut hints** are shown on the right where a shortcut exists. Muted, no monospace.

## Component
`src/components/ActionMenu.jsx` (+ `actionMenu.css`, `am-` prefix):
- `<ActionMenu items trigger? anchor? onClose label />`. It is triggered by its own "⋯" button, or controlled with an anchor point for right-clicks.
- Item: `{ label, icon, onSelect, danger?, hidden?, disabled?, hint?, checked? }`. `'divider'` makes a divider.
- Optional inline row item: `{ type: 'segmented', label: 'Priority', options: [{ value, label, color }], value, onChange }`. One row with three small dots or chips, so there's no submenu.
- The look matches Modal v2: `--card-elevated`, radius `--radius-md`, hairline border, one soft shadow, 4 px inner padding, 34 px rows, an accent-tint hover, and a 120 ms fade-and-scale from the anchor corner (none under reduced motion). Width is 220–260 px.
- `components/goals/Menu.jsx` becomes a thin wrapper around `ActionMenu` (or its call sites move over), so Goals and Habits match.

## Task menu (only actions the app already supports; skip any that aren't wired)
1. **Start focus** (Focus icon): opens Focus with this task.
2. **Add to Today's Focus** / **Remove from today**.
3. **Edit…**: opens the existing task editor.
4. **Mark complete** / **Mark not done**.
5. **Move to tomorrow** (only if there's a due or focus date), and **Reschedule…** if `RescheduleModal` can open for one task.
6. **Priority**: inline segmented row (High / Medium / Low), using the existing `onPriorityChange`.
7. divider
8. **Delete task**: Undo toast (UI-1), with no dialog.

## Category menu
1. **Open**
2. **Add task**
3. **Rename…** and **Change icon…**, only if the existing code supports editing a category. Otherwise leave them out.
4. divider
5. **Delete category**: follows UI-1 (Undo if empty, confirm with "Move tasks to…" if it has tasks).

## Also
- Calendar `ItemPopover` action buttons and other "⋯" menus found in a sweep should use `ActionMenu` where they are lists of actions. Leave popovers that are mainly content.
- Remove the old `.context-menu`, `.context-btn*` and `.gl-menu*` CSS once unused.
