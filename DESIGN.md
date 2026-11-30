---
name: Fleet Manager
description: Heavy-equipment fleet management for construction companies, dressed as the legal site identification board.
colors:
  brand: "#0b3d91"
  brand-strong: "#08306f"
  brand-soft: "#e7eefa"
  on-brand: "#ffffff"
  on-brand-muted: "#bfd0ee"
  primary: "#e0a100"
  primary-hover: "#c78e00"
  primary-pressed: "#a87700"
  on-primary: "#111418"
  primary-soft: "#fff4d6"
  primary-text: "#8a6200"
  bg: "#e8ebee"
  surface: "#ffffff"
  surface-alt: "#f1f3f5"
  border: "#d3d8de"
  rule: "#111418"
  text: "#111418"
  text-muted: "#5e6570"
  selection: "#cfdcf5"
  success: "#1e7a4c"
  warning: "#b45309"
  danger: "#c62828"
  on-danger: "#ffffff"
  status-available-fg: "#1e6b42"
  status-available-bg: "#e2f3ea"
  status-reserved-fg: "#0b3d91"
  status-reserved-bg: "#e7eefa"
  status-service-fg: "#9a4a07"
  status-service-bg: "#fcefe3"
  status-defective-fg: "#b3261e"
  status-defective-bg: "#fdecec"
  status-retired-fg: "#4f5660"
  status-retired-bg: "#eceef1"
  status-pending-fg: "#7a5600"
  status-pending-bg: "#fff4d6"
  chart-1: "#0b3d91"
  chart-2: "#9a6d00"
  chart-3: "#1e7a4c"
  chart-4: "#5e6570"
  chart-5: "#b45309"
  network-ground: "#f1f3f5"
  network-station: "#ffffff"
  network-station-ring: "#111418"
  network-line-1: "#0b3d91"
  network-line-2: "#c62828"
  network-line-3: "#1e7a4c"
  network-line-4: "#9a6d00"
  network-line-5: "#5e6570"
  network-transfer: "#e0a100"
typography:
  display:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 118"
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 118"
  title:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.3
    fontVariation: "'wdth' 112"
  board-title:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.5
    fontVariation: "'wdth' 112"
  subtitle:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum' 1"
  caption:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
  label:
    fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.09em"
rounded:
  sm: "4px"
  md: "4px"
  lg: "6px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "24px"
  space-6: "32px"
  space-7: "40px"
  space-8: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-primary-active:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
  button-text:
    textColor: "{colors.primary-text}"
    rounded: "{rounded.sm}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-danger}"
    rounded: "{rounded.sm}"
  site-board:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
  site-board-band:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    typography: "{typography.board-title}"
    height: "36px"
    padding: "0 16px"
  site-board-numeral:
    textColor: "{colors.text}"
    typography: "{typography.display}"
  site-board-field:
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    padding: "8px 16px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "24px"
  kpi-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "24px"
  filters-bar:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  sidenav:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.on-brand}"
    width: "240px"
  sidenav-item:
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  topbar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    height: "64px"
    padding: "0 32px"
  select-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  notification-count:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.caption}"
  status-available:
    backgroundColor: "{colors.status-available-bg}"
    textColor: "{colors.status-available-fg}"
  status-reserved:
    backgroundColor: "{colors.status-reserved-bg}"
    textColor: "{colors.status-reserved-fg}"
  status-in-workshop:
    backgroundColor: "{colors.status-service-bg}"
    textColor: "{colors.status-service-fg}"
  status-defective:
    backgroundColor: "{colors.status-defective-bg}"
    textColor: "{colors.status-defective-fg}"
  status-retired:
    backgroundColor: "{colors.status-retired-bg}"
    textColor: "{colors.status-retired-fg}"
  status-pending:
    backgroundColor: "{colors.status-pending-bg}"
    textColor: "{colors.status-pending-fg}"
---

# Design System: Fleet Manager

<!-- Recorded from the build of issue #137 (tokens, Material theme, global styles, app shell). Pages adopt the world in later issues; anything marked "specified, not yet built" is the direction, not shipped code. Human-facing rules: docs/STYLE_GUIDE.md. Reference sketches: docs/design/. -->

## Overview

**Creative North Star: "The Site Board"**

Every Romanian construction site carries a legal identification board at its gate: a regulatory-blue band, a white framed panel, labelled fields and a few big figures that can be read from across a yard. Fleet Manager borrows that object as its whole visual language. Sites and machines are presented as official boards; the shell is the same blue; figures are wide, heavy and tabular. The aim is a tool that looks like it belongs on site rather than in a generic SaaS dashboard.

The system is dense but calm. A light steel ground holds white surfaces; near-black ink draws the rules; one amber marks what the user should act on. Boards are scarce and reserved for the facts a page is about; everything else is a quiet panel or table with a 1px border. Depth comes from frames and rules, not from floating cards. The same app is used at an office desk and on a phone in sunlight with gloves, so contrast is high, targets are 44px and nothing depends on hover.

Dark mode is a night rendition of the same board: a navy ground, lighter blue frames, pale ink rules and an amber focus ring. Every token has a dark value under `[data-theme='dark']`; components reference tokens and follow automatically.

**Key Characteristics:**
- Regulatory blue owns the shell and the board bands; amber is the single action colour.
- White boards framed in 2px blue on a light steel ground, with a 2px ink rule above labelled fields.
- Archivo throughout; figures and titles set wide (118%) and heavy (800), always tabular.
- Square 4px corners; flat, framed surfaces instead of soft elevation.
- Status speaks only through one badge with a fixed colour map.
- Glove-sized 44px targets on every site-role screen.

## Colors

A disciplined two-colour brand (regulatory blue and construction amber) on cool steel neutrals, with a fixed semantic map for status and a separate line palette for the fleet network.

### Primary
- **Construction Amber** (`primary`): the brand colour kept from Demo 1. Fills the one primary button per view, marks the active navigation item and the notification count, and is the transfer marker on the fleet network. Hover deepens to Hazard Amber (`primary-hover`), press to Ochre (`primary-pressed`). Text on amber is always dark ink (`on-primary`).
- **Amber Ink** (`primary-text`): amber-tinted text that passes AA on white, for text buttons and amber wording. Use it wherever amber would otherwise be text.
- **Amber Wash** (`primary-soft`): a soft highlight for unread rows and pending states.

### Secondary
- **Regulatory Blue** (`brand`): the colour of the legal board. Owns the side navigation, every board band and board frame, links, the reserved status and the first chart series. Pressed and hover on blue use Deep Regulatory Blue (`brand-strong`); selected toggles and rows use Blue Wash (`brand-soft`).
- **Board White and Band Label Blue** (`on-brand`, `on-brand-muted`): text on blue; the muted tint is for labels and captions inside bands.

### Neutral
- **Steel Ground** (`bg`): the app background behind all surfaces.
- **Board White** (`surface`): boards, panels, tables, dialogs, the top bar.
- **Pale Steel** (`surface-alt`): table header rows, hover fills, filter fields, the network ground.
- **Steel Hairline** (`border`): 1px dividers and panel outlines.
- **Ink** (`text`, `rule`): near-black body text and the 2px rule above board fields.
- **Weathered Steel** (`text-muted`): captions, field labels, secondary text.

### Feedback, status and charts
- **Feedback** (`success`, `warning`, `danger`): all at least 4.5:1 on the surface. Danger also fills the destructive button.
- **Status pairs** (`status-*-fg` / `status-*-bg`): available green, reserved blue, in-workshop burnt orange, defective red, retired grey, pending amber. Maintenance, approval and closed states reuse these pairs (see docs/STYLE_GUIDE.md §3.4).
- **Chart series** (`chart-1` to `chart-5`): blue, dark amber, green, steel, orange, in that order; all at least 3:1 on the surface.
- **Network lines** (`network-line-1` to `-5`, `network-transfer`, `network-station`, `network-station-ring`, `network-ground`): the fleet network palette, already tokenised; the diagram itself is specified, not yet built.

### Named Rules
**The One Amber Rule.** Amber marks action and attention only: the single primary button per view, the active nav item, the notification count, a transfer in transit. It is never body text on white and never carries white text.

**The Badge-Only Status Rule.** Status colours appear only through the status badge. Nothing else is coloured green, red or orange to mean a machine's state.

**The Blue Belongs to the Board Rule.** Regulatory blue fills the shell and board bands; content surfaces stay white. Blue as a fill anywhere else turns a panel into a board, which it must earn.

## Typography

**Display Font:** Archivo, variable width (with system-ui, -apple-system, Segoe UI, sans-serif)
**Body Font:** Archivo (same stack)

**Character:** One grotesque used at two widths. Normal width carries body and controls; the wide cut (112% to 118%) at weights 700 to 800 is the board's voice for titles and figures, the way signage letters are stretched to read from a distance.

### Hierarchy
- **Display** (800, 40px, line-height 1, width 118%, tabular): board numerals and KPI values. Larger on the fleet board in the reference sketch; one per board.
- **Headline** (800, 28px, line-height 1.1, width 118%): the page title, one per page, in the page header.
- **Title** (700, 17px, line-height 1.3, width 112%): panel and dialog titles.
- **Board title** (700, 15px, width 112%): the title inside a board's blue band.
- **Subtitle** (700, 15px): sub-sections.
- **Body** (400, 14px, line-height 1.5, tabular figures): default text, tables, forms.
- **Caption** (500, 12px, muted): helper text and metadata.
- **Label** (600, 11px, 0.09em tracking, uppercase, muted): board field labels and table headers.

### Named Rules
**The Wide Numeral Rule.** Figures that matter are set wide, heavy and tabular, carry their unit (RON, h, days) and are never animated through intermediate values.

**The Label Is a Field Rule.** The uppercase tracked label names a field, a column or a board's category. It never sits above a heading as a decorative eyebrow.

## Layout

A fixed shell around a centred content column. The side navigation is 240px of regulatory blue; the top bar is 64px of surface with a bottom hairline; content sits on the steel ground with 32px padding and a 1280px maximum width. Under 960px the navigation becomes an off-canvas drawer over a scrim, opened from a menu button in the top bar, and page padding drops to 16px. Whether the blue band moves from the side navigation to the top bar (as in docs/design/site-board-dashboard.html) is open in #138; the tokens stay the same either way.

Spacing runs on a 4px grid (`space-1` 4px to `space-8` 48px). Gaps between boards and panels are 16px to 24px; panel padding is 24px; board bodies are padded 16px. Responsive grids use `auto-fit` columns of at least 240px; forms are one column on phones and two from 768px. Every control on a site-role page is at least 44px tall.

Page compositions (the Site Board dashboard with "Needs your action", the fleet board, the fleet network and the site boards with budget meters) are specified in the direction contract and the reference sketch, not yet built.

### Named Rules
**The Glove Target Rule.** Every control on a page a site manager or operator uses is at least 44px tall, and whole list rows are the link. No action is hover-only.

## Elevation & Depth

The system is framed, not floating. Boards have no shadow at all: a 2px blue frame and a 2px ink rule do the work. Panels, filters and KPI tiles sit nearly flat on the ground with a 1px hairline and at most the faint `shadow-1`. Only menus, the notification panel, dialogs and the off-canvas drawer, which genuinely sit above the page, take `shadow-2`.

### Shadow Vocabulary
- **Hairline lift** (`box-shadow: 0 1px 2px rgb(17 20 24 / 8%)`): panels and KPI tiles only; the most a resting surface may have.
- **Overlay** (`box-shadow: 0 8px 24px rgb(17 20 24 / 14%), 0 2px 6px rgb(17 20 24 / 8%)`): menus, popovers, dialogs, the mobile drawer.

### Named Rules
**The Framed-Not-Floating Rule.** Resting surfaces are separated by frames, rules and hairlines. A soft shadow on a board, or anything above `shadow-1` on a resting surface, is wrong.

## Shapes

Square and official. Corners are 4px (`sm`, `md`) on buttons, boards, panels, fields and nav items; 6px (`lg`) is the largest radius in the system and is used by KPI tiles and Material's large containers. Boards carry a 2px frame; panels, filter bars and fields a 1px border. Board fields are separated by 1px vertical hairlines and sit under a 2px ink rule. On the fleet network (specified, not yet built), lines bend only at 45 and 90 degrees.

### Named Rules
**The Square Corner Rule.** No radius above 6px on surfaces or controls. The board is a signboard, not a card.

## Components

### Buttons
Plain, flat and decisive; the amber button is rare enough to be found instantly.
- **Shape:** square-cornered (4px) Material buttons at default density.
- **Primary:** amber fill with dark ink text (`mat-flat-button`). At most one per view, top right in the page header or bottom right of a form or dialog.
- **Hover / Focus:** fill deepens to `primary-hover`, then `primary-pressed`; focus is a 2px ring with 2px offset (blue in light, amber in dark and on blue surfaces).
- **Secondary:** stroked, white with ink text and a hairline outline (`mat-stroked-button`).
- **Text / Cancel:** amber-ink text (`primary-text`) without a container.
- **Destructive:** danger fill with white text, always behind a confirm dialog.

### Chips
Not used as a free component; status uses the badge below. Button toggles act as segmented filters: 44px tall, square, selected state on Blue Wash with ink text.

### Cards / Containers
- **Panel (default container):** Board White, 1px Steel Hairline border, 4px corners, 24px padding, at most hairline lift. Title in a Title heading. Never nested.
- **KPI tile:** Board White, 1px hairline, 6px corners, 24px padding; an uppercase label over a display numeral. A KPI that counts work links to that work. No decorative icon tiles.
- **Filters bar:** a single white strip (1px hairline, 4px corners, 12px by 16px padding) above the content.

### Inputs / Fields
- **Style:** Material outline form fields mapped to the tokens: white field, hairline outline, 4px corners. The shell's native select uses the same recipe (6px by 12px padding).
- **Focus:** the global 2px ring; Material controls draw it through strong focus indicators. The caret is regulatory blue.
- **Error / Disabled:** inline `mat-error` in `danger`; Material's disabled treatment.

### Navigation
- **Side navigation:** 240px of regulatory blue (a darker navy in dark mode). Items are 4px-cornered rows with a 22px icon and a 500-weight label in 82% white. Hover lifts the fill slightly; the active item turns white, its icon turns amber and an amber bar marks its left edge. Under 960px it becomes a drawer over the scrim, closed by the backdrop, Escape or a choice.
- **Top bar:** 64px of surface with a hairline below: menu button (mobile), then notifications, role switcher and theme toggle on the right. The unread count is amber with ink text.

### Status badge
The only carrier of status colour: a tinted background with matching dark text and a small dot, from the fixed `status-*` pairs. The in-service state is labelled "In workshop". The shipped badge still has a 999px pill shape from before #137; under the Square Corner Rule it takes 4px corners when it adopts the world.

### Site Board (signature)
The legal site board turned into a component, used for the fleet summary, each site, "Needs your action" and the header of a detail page.
- **Frame:** Board White, 2px regulatory-blue frame, 4px corners, no shadow.
- **Band:** 36px regulatory-blue band holding the board title (wide, 700) and, optionally, a muted category label after it. No icons in the band.
- **Body:** 16px padding around one wide display numeral and its caption. At most one numeral per board.
- **Fields:** a row of labelled fields under a 2px ink rule, each cell padded 8px by 16px and divided by hairlines; uppercase labels over bold, tabular values.
- **Mobile:** full width.

### Fleet network (specified, not yet built)
The dashboard map adopted from the Fleet Lines direction and redrawn in Site Board's palette (docs/design/fleet-network-reference.html shows the original): an SVG inside a board titled "Fleet network". The main depot is the interchange; each active site is a white station with an ink ring, labelled with its machine count; site lines use `network-line-1` to `-5` and bend only at 45 and 90 degrees; a transfer in transit is an amber marker on its line with its arrival date. Stations link to their site, the marker to its transfer. At 390px the stations stack vertically on one line. Depends on locations and transfers (#114, #119).

## Do's and Don'ts

### Do:
- **Do** take every colour, size, radius, shadow and duration from the tokens in `frontend/src/styles/_tokens.scss`; component styles contain only `var(--…)` references.
- **Do** keep exactly one amber primary action per view, with dark ink text on it.
- **Do** reserve the Site Board for the few facts a page is about, with one wide numeral and labelled fields under the 2px ink rule.
- **Do** render every status through the status badge, and label `in_service` as "In workshop".
- **Do** set figures wide, heavy and tabular, with their unit, and keep them still.
- **Do** keep controls on site-role pages at least 44px tall and check every screen at 375px and 1440px, light and dark.
- **Do** keep the 2px focus ring with 2px offset, amber on blue surfaces.

### Don't:
- **Don't** put amber text on white (use `primary-text`) or white text on amber.
- **Don't** colour a machine's state by hand or use status colours for anything but status.
- **Don't** give boards a soft shadow or any resting surface more than `shadow-1`.
- **Don't** round surfaces or controls beyond 6px.
- **Don't** put icons in a board band or decorative icon tiles on KPIs.
- **Don't** use the uppercase label as an eyebrow above a heading.
- **Don't** make everything a board, nest panels, or animate numbers counting up.
- **Don't** use a charting library's default palette; use `chart-1` to `chart-5` or the status colours.
