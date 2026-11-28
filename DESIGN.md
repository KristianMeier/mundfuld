# DESIGN.md – Mundfuld

The visual system for the web app (`apps/web`). The iOS app (`apps/mobile`) follows
**`DESIGN-APP.md`** (system components, SF Symbols, Dynamic Type) and shares only the brand: the
accent, the plate and the macro colours below (`apps/mobile/src/theme/tokens.ts`).

## Idea

A Danish food diary you talk to. Calm Nordic surfaces, one deep spruce-green "plate" that holds the
day's numbers, and colour used only where it carries meaning (brand action, the three macros,
danger). It should feel like a well-made native health app, not a web form: icons on every action,
a tab bar, clear hierarchy, numbers that line up.

**The one bold thing:** the day summary (the "plate") — a deep spruce card with a calorie ring and
three colour-coded macro bars. Everything around it stays quiet: white cards on a cool paper
background, hairline borders, no shadows except on floating bars.

## Brand

- Mark: a speech bubble with a bite out of it (`docs/brand/mark.svg`) — "mundfuld" = mouthful, and
  you can *say* what you ate. App icon = off-white mark on brand green `#1e6b5d`.
- Wordmark: `logo-light.png` / `logo-dark.png` (unchanged).

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `surface` | `#f3f5f3` | `#0e1412` | Page background (cool paper, not cream) |
| `surface-raised` | `#ffffff` | `#171f1c` | Cards, inputs, sheets |
| `surface-sunken` | `#e9eeeb` | `#1f2925` | Segmented-control track, progress tracks, pressed rows |
| `ink` | `#16201c` | `#edf3f0` | Text |
| `ink-muted` | `#5b6762` | `#a1afa9` | Secondary text (≥ 4.5:1 on surface) |
| `line` | `#dde4e0` | `#28332f` | Hairlines and borders |
| `accent` | `#1f7363` | `#5cc4ae` | Primary actions, links, active tab, focus |
| `accent-ink` | `#ffffff` | `#0e1412` | Text on accent |
| `accent-soft` | `#e2f0eb` | `#1b3530` | Selected chips, icon wells |
| `plate` | `#163f36` | `#173a32` | Day-summary card |
| `plate-ink` | `#f2f8f5` | `#f2f8f5` | Text on plate |
| `plate-muted` | `#a8c6bc` | `#a8c6bc` | Secondary text on plate |
| `plate-ring` | `#7fd8c0` | `#7fd8c0` | Calorie ring fill (track = plate-ink at 14 %) |
| `protein` | `#3b6db3` | `#86aae8` | Protein bar/dot |
| `carbs` | `#c4861c` | `#e3b357` | Kulhydrat bar/dot |
| `fat` | `#8a5bb6` | `#bb99e3` | Fedt bar/dot |
| `danger` | `#b42318` | `#f97066` | Errors, delete |

On the plate the macro colours use the dark-mode variants (light tints read on spruce).
No gradients. Over-goal is never red ("no shame colours", SPEC 13): the ring just closes and the
text says "over målet" in plate-muted.

## Type

**Figtree** (variable, OFL) for everything — friendly geometric sans with real Danish glyphs.
Web: self-hosted via `@fontsource-variable/figtree` (no Google request, GDPR). The iOS app uses
the system font (DESIGN-APP.md). Numbers always `tabular-nums`.

| Role | Size / line | Weight | Tracking |
|---|---|---|---|
| Display (kcal on the plate) | 40 / 44 | 800 | −0.02em |
| Title (screen) | 28 / 34 | 800 | −0.02em |
| Heading (section, card) | 18 / 24 | 700 | −0.01em |
| Body | 16 / 24 | 400–500 | 0 |
| Small | 14 / 20 | 500 | 0 |
| Caption | 13 / 18 | 500 | 0 |

Sentence case everywhere. No all-caps labels, no eyebrows, no "→" on buttons.

## Shape and space

- Radius by hierarchy: plate 28 · card 20 · control (button, input, segment) 14 · chip/pill 999.
- Spacing scale 4/8/12/16/20/24/32. Page gutter 20 (mobile), 32 (desktop).
- Touch targets ≥ 48 px. Hairline 1 px borders; no shadows on cards. Floating tab bar / sticky
  action bar: `0 8px 24px rgb(22 32 28 / 0.08)` in light, none in dark.

## Icons

Lucide (ISC), the subset in `packages/shared/src/icons.ts`, 24 px grid, stroke 2 (1.75 at ≥ 24 px).
Web renders them inline (`<app-icon>`); the iOS app uses SF Symbols instead. Every action
button has an icon; icon-only buttons have an accessible label. Icons are `aria-hidden`.

## Components

- **Tab bar** (web < 768 px): Dagbog · Log mad · Historik · Indstillinger. "Log mad" is
  the accent pill in the middle. Desktop web: top bar with logo, the same destinations, and a
  "Log mad" button.
- **Screen header:** large left-aligned title; sub-pages get a round back button (chevron) left of
  the title instead of a "← Tilbage" link.
- **Plate (day summary):** ring (kcal eaten / goal, "kcal tilbage" in the centre), eaten / goal
  beside it, then three macro rows with a coloured dot, value and thin bar. Without a goal: no ring,
  just eaten kcal.
- **Meal section:** heading outside the card (name left, kcal right, muted). One card per meal with
  rows separated by hairlines (inset 16). Row: name (max 2 lines) + amount (muted) left, kcal right.
  Last row: "+ Tilføj" with plus icon in accent.
- **Buttons:** primary (accent fill), secondary (raised + line border), quiet (text in accent),
  danger (danger text, line border). Height 52 (48 compact). Icon 20 left of the label.
- **Segmented control** (log modes, theme, history week): sunken track, raised selected segment
  with ink text; log modes stack icon over label.
- **Lists in settings:** grouped rows like iOS settings — icon well, label, value/chevron.
- **Empty states:** an icon well, one sentence, one action.

## Motion

Only in response to the user: pressed states (opacity .85 / scale .98), the ring animating to its
value once on load, sheets sliding up. Respect reduced motion.

## Layout

- Phone-width web: single column, max 560 px.
- Desktop web (≥ 1024 px): top bar; diary in two columns — plate + quick actions sticky on the
  left (360 px), meals on the right; other pages a centred 720 px column.
