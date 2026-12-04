# Design Brief: Brand Wordmark and Slim Header (BRAND-1, NAV-2)

**Status:** Approved 2026-12-04. The logo is the user's choice, "G1: grown from the stem". The header redesign follows the recommendation.
**Constraints:** the logo is **the name only**, with no separate symbol. One letter carries the vision: the first **h** grows a leaf (*what you focus on grows*). Offline-first (fonts bundled). Light and dark themes, plus every accent theme.

## 1. The wordmark

Custom monoline lettering: one even, round-ended line, lowercase "shuuchuu". The stem of the first **h** bends at the top into a leaf. The letters use the current text colour (`currentColor`); the leaf uses `var(--primary-color)`, so it follows the user's accent theme.

### Exact drawing (do not redraw; reproduce these paths)

```svg
<svg viewBox="-3 -4 178 48" fill="none" stroke="currentColor" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Shuuchuu">
  <!-- s -->
  <path d="M10 22.6C8 20 0 19.5 0 25.2 0 30.6 11 29.6 11 35.2 11 40.6 2.2 40.8 0 37.6"/>
  <!-- h (growing): stem, arch, leaf -->
  <path d="M17 40V12"/>
  <path d="M17 28a8 8 0 0 1 16 0V40"/>
  <path class="leaf" d="M17 12.5C17 5 21.5 0.5 29 -0.5 28.6 7.2 24 11.8 17 12.5Z" fill="var(--primary-color)" stroke="none" mask="url(#vein)"/>
  <!-- u u -->
  <path d="M39 20v10a8 8 0 0 0 16 0M55 20V40"/>
  <path d="M61 20v10a8 8 0 0 0 16 0M77 20V40"/>
  <!-- c -->
  <path d="M100.1 22.9A10 10 0 1 0 100.1 37.1"/>
  <!-- h -->
  <path d="M109 4V40M109 28a8 8 0 0 1 16 0V40"/>
  <!-- u u -->
  <path d="M131 20v10a8 8 0 0 0 16 0M147 20V40"/>
  <path d="M153 20v10a8 8 0 0 0 16 0M169 20V40"/>
  <!-- leaf vein: cut out of the leaf (transparent, so it works on any background) -->
  <defs><mask id="vein" maskUnits="userSpaceOnUse" x="10" y="-6" width="26" height="24">
    <rect x="10" y="-6" width="26" height="24" fill="#fff"/>
    <path d="M17 12.5 25 3.5" stroke="#000" stroke-width="1.4" stroke-linecap="round"/>
  </mask></defs>
</svg>
```

- **Small variant** (rendered width under 120 px, e.g. the sidebar): the same drawing **without the vein mask** (a solid leaf). The vein vanishes at that size and only adds noise.
- **Mask ids** must be unique per instance (use React `useId`), because several wordmarks can be on screen at once.
- **Clear space:** at least the height of the "c" on every side. Never stretch, outline, add shadows or recolour the letters to the accent.

### The app icon (Windows taskbar, tray, installer, window)

The full name can't be read at 16 px, so the icon is **the growing h on its own**, taken from the wordmark. It is a letter of the name, not a new symbol. It sits on a rounded-square tile in Shuuchuu Blue `#4988C4`, with the h in white, the leaf in `#d8ecff`, and no vein.

```svg
<svg viewBox="5 -6 36 50" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round">
  <path d="M17 40V12"/><path d="M17 28a8 8 0 0 1 16 0V40"/>
  <path d="M17 12.5C17 5 21.5 0.5 29 -0.5 28.6 7.2 24 11.8 17 12.5Z" fill="#d8ecff" stroke="none"/>
</svg>
```

The tile is a full-bleed rounded square (radius 22% of its size), with the h at about 56% of the tile height, centred optically.

Files to produce:
- `assets/icon.png` (512) and `assets/icon.ico` (16, 24, 32, 48, 64, 128, 256). `main.js` already loads `assets/icon.png`; also point `electron-builder`'s `win.icon` at the .ico.
- `assets/tray.png` (32) and `assets/tray@2x.png` (64): the h alone in white, without the tile, for the dark Windows tray.
- `public/favicon.svg` and the `index.html` favicon link.

Render the PNGs with the project's own Electron (`webContents.capturePage` or Playwright `_electron`) from the SVG. Don't add an image library to the app's dependencies; a script outside `src/` is fine (e.g. `scripts/make-icons.mjs`), plus a dev-only `png-to-ico` if needed.

### In the app
- `src/components/brand/Wordmark.jsx`: `<Wordmark size="lg|sm" />`. It picks the vein or no-vein variant by size and takes `className`.
- **Sidebar:** expanded shows `<Wordmark size="sm" />`. The rail shows the **growing h alone** (same paths, text colour, accent leaf), sitting on the icon axis. This replaces the Monoton "S" and "huuchuu" spans. When the rail expands, the h stays put and the rest of the word fades in beside it. Build this by splitting the wordmark into the "s" + "h" group and the "uuchuu" group, or keep it simpler by cross-fading the rail h into the full wordmark. Nothing may jump.
- **Remove Monoton** from the app entirely (font link and CSS).

## 2. Bundled fonts (offline-first, rule 2)

The fonts currently load from Google Fonts in `index.html`, so offline users get fallback fonts. Bundle them instead:
- `@fontsource-variable/plus-jakarta-sans`
- `@fontsource-variable/space-grotesk`
- `@fontsource/jetbrains-mono` (400 and 500 only)

Import them once in `src/main.jsx`, then remove the Google `<link>`s and the preconnects. Keep the font family names in `--font-*` matching, or update the tokens.

## 3. Slim header (NAV-2)

The new sidebar already shows level, coins, Profile, Settings and a live Focus ring, so the header becomes a quiet context bar.

| Today | New |
|---|---|
| 70 px, empty left side | **56 px**. Left: the **page title** (from the route), with a trail on deeper pages: "Momentum / Garden", "Goals / <goal name>". |
| — | **Middle: "Search or jump to…" field with a Ctrl+K hint.** Opens a command palette that jumps to any section (same items as the sidebar), runs quick actions (New task, Start focus, Quick capture, New diary entry, Open settings) and matches Settings rows by their keywords (the registry already has them). Navigation and actions only; no AI, no content search yet (SET-3 extends it later). Arrow keys, Enter, Esc. |
| Coin and level pill | Removed (it's in the sidebar footer). Show it only when the sidebar is hidden (auto-hide mode or a window under 720 px). |
| Running-timer pill | Removed (the sidebar Focus ring shows it). Same exception as above. |
| Bell with a number | Bell with a **soft accent dot**, no number. The panel content stays the same. |
| Profile pill with name | A compact avatar button (28 px). The menu keeps the appearance switch and the shortcut hints; Profile and Settings links stay too. |
| Rescue button, appreciation message | Keep both working. Move the inline styles into CSS classes. |

- **Look:** transparent background over the page (no bar fill), with a hairline bottom border only after scrolling. Title in `--font-heading` at 600, 17 px. Plain and quiet; the sidebar's Focus ring stays the only live element.
- **Palette:** a centered sheet 560 px wide with soft backdrop blur, grouped results (Go to, Do, Settings) in sentence-case group names, and the shortcut shown on each row. Respects reduced motion.
- **Code:** `src/layouts/Header.jsx`, `src/layouts/CommandPalette.jsx`, `src/layouts/header.css` (`hd-` prefix, extending `headerMenus.css`). The palette's items come from `navItems.js` plus an actions list. Ctrl+K must not clash with existing shortcuts or editors (Notes TipTap uses Ctrl+K for links, so don't open the palette while an editor has focus).
