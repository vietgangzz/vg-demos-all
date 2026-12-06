# CardMap Design System (v4)

> Bản xem trực quan: `design/design-system.html` (sinh bằng `bun scripts/build-design-system.ts` từ token và component thật). File này chỉ ghi quy ước.

Tokens live in `src/tokens.css` (single source of truth). `src/styles.css` only consumes tokens; never hard-code a hex.

## Principles
1. **Map first.** Chrome stays thin; the map and result list own the screen.
2. **Trust is explicit.** Readiness (can I pay?) and verification (how sure are we?) are separate signals. Status is never color-only: dot + label.
3. **Calm jade, one warm accent.** Jade = brand/primary/success. Coral = contactless accent only (logo, brand period). Amber/red = caution/limit.
4. **Soft, tactile.** Rounded surfaces, 1px green-tinted borders, light elevation; hover lifts, press scales.

## Color
| Role | Token | Value |
|---|---|---|
| Primary | `--jade-600` (hover `--jade-700`) | #087f5b |
| Primary tint | `--jade-50/100/200` | #f2fbf6 / #dff7ea / #b9ecd2 |
| Accent | `--coral-500` | #f08060 |
| Text | `--ink-900` / `--ink-700` / `--ink-500` | #12302a / #2f4f45 / #5b756a |
| Canvas / Surface | `--canvas` / `--surface` | #f4f9f6 / #fff |
| Border | `--line` / `--line-strong` | #e1ece6 / #cddfd5 |
| Ready | `--ok-fg/bg/dot` | #0b6b49 / #dcf7e8 / #16805d |
| Conditional | `--warn-*` | #8a5a05 / #fff0c9 / #ab7415 |
| Limited | `--bad-*` | #a0401f / #ffe7dd / #b75c43 |
| Unknown | `--none-*` | #546a78 / #e9eef1 / #64748b |

Contrast: all `*-fg` on `*-bg` pairs and ink-700/900 on surface pass WCAG AA (≥4.5:1).

## v4 contrast rules
- Green is a signal, not wallpaper: primary buttons and "ready" only. Chrome is near-black (`--night` #0c2820) and cool neutral grays (`--canvas` #eceeeb, `--line-strong` #b4bdb7).
- Layers are separated by value: dark header → light-gray canvas → white cards with strong borders.
- Status uses solid fills with a dot: ready green #0a8a5c / conditional amber #f5b301 (dark text) / limited red #d6402b / unknown slate #6b7a84. Review outcomes follow the same semantics (summary tiles, option bars, card edges).
- Selected = filled near-black (chips, count, toggle), never a pale tint.
- Body text ≥ 7:1 (`--ink-900` on white); secondary `--ink-500` ≥ 5.5:1.

## Typography — Be Vietnam Pro
xs 11 (eyebrow, caption, uppercase +0.09em) · sm 13 (UI/body small) · md 15 (card title, body) · lg 18 (section) · xl 22 (page/panel title). Weights 400 / 500 / 600 / 700; brand wordmark 800, tracking −0.05em. Line-height 1.55 body, 1.35 headings.

## Space, shape, elevation
Space on a 4px base (`--s-1…--s-8`). Radius: `sm 8` inputs/buttons · `md 12` cards/filters · `lg 16` dialogs · `pill` chips/tags/toggles. Shadow: `1` resting card · `2` hover/floating map UI · `3` dialog. Focus ring: `--ring` (3px jade 40%). Motion: 160ms `--ease`; respects `prefers-reduced-motion`.

## Components
- **Button** — default (white, jade hover), `.primary` (jade fill), icon button, pill toggle. Min height 40 (44 primary). States: hover, active (scale .98), focus ring, disabled (50%).
- **Input / Select / Textarea** — 44px, `--r-sm`; search uses `--r-md` with focus-within ring.
- **Category chip** — pill with venue icon; `aria-pressed` = jade fill.
- **Readiness pill** — `.readiness.level-N`: dot + label (5/4 ready, 3 conditional, 1–2 limited, 0 unknown).
- **Card-network chip** — mini card glyph + network name; `.compact` in lists.
- **Place card** — surface, border, `--shadow-1`; hover border jade + lift + chevron slide.
- **Venue badge** — 46px tinted tile per category (`venue-icons.tsx`).
- **Map pin** — teardrop; body = readiness color, white disc + category-colored glyph; name label at zoom ≥ 14. Active = 1.32× scale, near-black outline, dark label, pulse ring. **Cluster** — near-black disc, white count; jade when it holds the selection.
- **Floating map UI** — translucent white + blur, pill/`md` radius, `--shadow-2`.
- **Review card / outcome** — success/difficult/failed use ok/warn/bad tokens; moderation state pills.
- **Dialog** — `--r-lg`, `--shadow-3`, blurred jade-tinted backdrop.
- **Notice** — info (blue-tint), stale (warn), app-notice (jade), demo ribbon (apricot).

## Assets
Logo `cardmap-mark.svg`, scene `cardmap-scene.svg`, venue icons `design/venue-icons/`. See `brand/BRIEF.md`.

## UX review notes (applied in v2)
- Header + filters + ribbon took ~200px before content → header 64px, tighter filter bar, slim apricot ribbon.
- Blue demo ribbon clashed with palette → apricot, matches caution semantics.
- Flat divider list gave no card affordance → bordered cards with hover/selected feedback and result-count pill.
- Status was text-only chips → dot + label pills; card networks get card glyph.
- Category row looked like low-emphasis text links → pills with clear active state.
- Cluster/pin contrast and size raised (34px pins, 38px clusters) for map legibility.

## v3 layout
Full-bleed map; floating results panel (left, 408px, radius 20, elevated) and a floating search dock (search + selects + locate, then category chips and ready toggle as individual pills). Notices float as a dark toast. Map tiles are desaturated and tinted jade (`.leaflet-tile-pane` filter) so pins carry the color. Fit-to-pins and selection centering offset for the panel. Below 700px the layout stacks (map, filters, list).

## v7 community & trust
- **Readiness** = 1–5 stars, the most-voted value (tie → lower star). Copy: "3 sao · Có điều kiện (22/48)". Admin value is only the baseline until votes exist.
- **Verification** (separate from readiness): gray = 0 moderators, amber = 1–4, green = 5+ or agreed partner. Always dot + label + 5-segment meter.
- **Levels** (points): Lv1 0 · Lv2 20 · Lv3 80 (moderator, can verify) · Lv4 250. Points: approved review +10, readiness vote +2, verification +5. Thresholds live in `src/levels.ts` and SQL `level_of()`.
- **Route**: A/B markers, white-halo jade line, results ordered by km along the route with distance from the line.

## Open follow-ups
Cluster pins only show on dense areas; consider list↔map hover sync, a "selected" state on the list card, and a bottom-sheet list on mobile.
