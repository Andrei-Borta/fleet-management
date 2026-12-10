---
name: Fleet Manager
description: Heavy-equipment fleet management for construction companies, laid out as calm white islands on a grey canvas.
colors:
  brand: "#0b3d91"
  brand-soft: "#e7eefa"
  primary: "#e0a100"
  primary-hover: "#c78e00"
  primary-pressed: "#a87700"
  on-primary: "#111418"
  primary-soft: "#fff4d6"
  primary-text: "#8a6200"
  primary-outline: "#e2c781"
  primary-wash: "#fffaf0"
  bg: "#eceef1"
  surface: "#ffffff"
  surface-alt: "#f4f5f7"
  surface-hover: "#f7f8f9"
  sidenav-text: "#2b3038"
  border: "#e3e6ea"
  border-soft: "#eef0f2"
  text: "#111418"
  text-2: "#2b3038"
  text-muted: "#5e6570"
  text-faint: "#8b929c"
  selection: "#cfdcf5"
  scrim: "rgb(10 20 40 / 35%)"
  success: "#1e7a4c"
  warning: "#b45309"
  danger: "#c62828"
  info: "#0b3d91"
  on-danger: "#ffffff"
  focus-ring: "#0b3d91"
  status-available-fg: "#1e6b42"
  status-available-bg: "#e2f3ea"
  status-available-dot: "#1e7a4c"
  status-reserved-fg: "#0b3d91"
  status-reserved-bg: "#e7eefa"
  status-reserved-dot: "#2f62c0"
  status-service-fg: "#9a4a07"
  status-service-bg: "#fcefe3"
  status-service-dot: "#d97706"
  status-defective-fg: "#b3261e"
  status-defective-bg: "#fdecec"
  status-defective-dot: "#c62828"
  status-retired-fg: "#4f5660"
  status-retired-bg: "#eceef1"
  status-retired-dot: "#8b929c"
  status-pending-fg: "#7a5600"
  status-pending-bg: "#fff4d6"
  status-pending-dot: "#e0a100"
  chart-1: "#6b88c4"
  chart-2: "#9a6d00"
  chart-3: "#1e7a4c"
  chart-4: "#5e6570"
  chart-5: "#b45309"
  chart-track: "#eef0f2"
  network-transfer: "#e0a100"
typography:
  hero:
    fontFamily: "Outfit, Geist, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  display:
    fontFamily: "Outfit, Geist, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Outfit, Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.005em"
  title:
    fontFamily: "Outfit, Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "-0.005em"
  subtitle:
    fontFamily: "Outfit, Geist, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
  stat-label:
    fontFamily: "Geist, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.25
  body:
    fontFamily: "Geist, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum' 1"
  caption:
    fontFamily: "Geist, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
  label:
    fontFamily: "Geist, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.06em"
  mono:
    fontFamily: "'Geist Mono', ui-monospace, 'SFMono-Regular', monospace"
    fontSize: "0.93em"
    fontWeight: 400
rounded:
  sm: "5px"
  md: "6px"
  lg: "8px"
  island: "8px"
spacing:
  island-gap: "2px"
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
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary-text}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.primary-wash}"
    textColor: "{colors.primary-text}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.text}"
  button-text:
    textColor: "{colors.primary-text}"
    rounded: "{rounded.sm}"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-danger}"
    rounded: "{rounded.sm}"
    height: "36px"
  button-compact:
    rounded: "{rounded.sm}"
    height: "30px"
    padding: "0 10px"
  island:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.island}"
  sidenav:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.sidenav-text}"
    rounded: "{rounded.island}"
    width: "248px"
  nav-item:
    textColor: "{colors.sidenav-text}"
    rounded: "{rounded.sm}"
    height: "38px"
    padding: "0 12px"
  nav-item-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-text}"
    rounded: "{rounded.sm}"
  topbar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.island}"
    height: "52px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "16px"
  card-header:
    textColor: "{colors.text}"
    typography: "{typography.title}"
    height: "48px"
    padding: "8px 16px"
  stat-tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-2}"
    typography: "{typography.stat-label}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
  stat-value:
    textColor: "{colors.text}"
    typography: "{typography.display}"
  icon-chip:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.md}"
    size: "30px"
  icon-chip-service:
    backgroundColor: "{colors.status-service-bg}"
    textColor: "{colors.status-service-fg}"
    rounded: "{rounded.md}"
    size: "30px"
  icon-chip-defective:
    backgroundColor: "{colors.status-defective-bg}"
    textColor: "{colors.status-defective-fg}"
    rounded: "{rounded.md}"
    size: "30px"
  status-badge:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-2}"
    rounded: "999px"
    height: "22px"
    padding: "0 9px"
  table-header:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.text-muted}"
    typography: "{typography.caption}"
    height: "40px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    height: "52px"
  table-row-hover:
    backgroundColor: "{colors.surface-hover}"
  equipment-thumb:
    backgroundColor: "{colors.surface-alt}"
    rounded: "{rounded.sm}"
    width: "52px"
    height: "38px"
  compact-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    height: "36px"
    width: "220px"
  calendar-event-reserved:
    backgroundColor: "{colors.status-reserved-bg}"
    textColor: "{colors.status-reserved-fg}"
    rounded: "{rounded.md}"
    height: "30px"
  calendar-event-pending:
    backgroundColor: "{colors.status-pending-bg}"
    textColor: "{colors.status-pending-fg}"
    rounded: "{rounded.md}"
    height: "30px"
  calendar-event-maintenance:
    backgroundColor: "{colors.status-service-bg}"
    textColor: "{colors.status-service-fg}"
    rounded: "{rounded.md}"
    height: "30px"
  calendar-event-transfer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary-text}"
    rounded: "{rounded.md}"
    height: "30px"
  calendar-event-done:
    backgroundColor: "{colors.surface-alt}"
    textColor: "{colors.text-muted}"
    rounded: "{rounded.md}"
    height: "30px"
  notification-count:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "999px"
    height: "18px"
---

# Design System: Fleet Manager

<!-- Recorded from the shipped build of story #112 (tokens, Material theme, global styles, island shell, shared components and pages) on 10 Dec 2026. Human-facing rules: docs/STYLE_GUIDE.md. Rationale: docs/design/crisp-islands.md. Dark values of every token live in frontend/src/styles/_tokens.scss under [data-theme='dark'] and in the sidecar. -->

## Overview

**Creative North Star: "Crisp islands"**

The app is a set of white islands on a light grey canvas. The sidebar is a stack of islands (logo, navigation, account) and the main column is two (top bar, page), all 2px apart, each with a crisp 1px border and an 8px corner. Inside the page island everything is one calm card recipe: a white surface, a 1px border, a 6px corner and a ruled header with one muted icon and a medium-weight title. Nothing floats, nothing is filled loud. The one amber action is outlined, not a block, and status colour lives in a small dot next to a plain label.

Where a page is about a machine, the machine is shown: a cut-out render of its equipment type, large in the hero on the dashboard and the detail page, small as a thumbnail at the start of table rows and lists. The images are generated renders of unbranded machines, one per type, with a light and a dark version. The fleet's state reads at a glance from neutral figures beside soft tinted icon chips, a thin split bar and one soft cell per machine.

The same app runs at an office desk and on a phone outdoors with gloves, so contrast passes AA in both themes, controls grow to 44px on small screens and nothing important is hover-only. Dark mode is the same island layout on a near-black canvas with dark islands, softer status colours and the dark renders.

**Key Characteristics:**
- White islands on a grey canvas, 2px apart, 1px borders, 8px island corners, 6px card corners, 5px control corners.
- One card recipe: ruled header with a muted icon and a 500-weight Outfit title; no description line; never nested.
- Amber is the action colour, drawn as an outline (soft amber border, amber-ink label, amber icon), at most one per view.
- Status is a dot plus a label inside a neutral pill; colour never carries a status alone.
- Geist for text, Outfit for titles and big figures, Geist Mono for serials and codes; every number tabular.
- The machine is visible: type renders in the hero, tables and lists.

## Colors

Cool, quiet neutrals carry almost everything; amber marks the one action; a fixed status map shows the fleet's state through dots and soft tints.

### Primary
- **Construction Amber** (`primary`): the brand colour. Used as an outline and icon colour on the primary button, the filled icon of the active nav item, the active tab underline, the logo tile, the notification count and the transfer edge in the calendar. Never a large fill.
- **Amber Ink** (`primary-text`): amber that passes AA on white; the label of the primary button, the text button and the active nav item, and the text of a transfer event.
- **Soft Amber Border** (`primary-outline`): the resting border of the primary button and the sidebar resize handle on hover.
- **Amber Wash** (`primary-wash`): the hover fill of the primary button.
- **Amber Haze** (`primary-soft`): the active nav item fill, today's column in the calendar and unread notifications.
- **Hover and press** (`primary-hover`, `primary-pressed`): reserved for Material state layers; the outlined button itself changes only its fill and border.

### Secondary
- **Regulatory Blue** (`brand`): links, the info colour, the text caret and the light-mode focus ring. It no longer fills any shell or band. **Blue Wash** (`brand-soft`) is the info tint.

### Neutral
- **Canvas Grey** (`bg`): the canvas behind the islands, and the mask behind the sticky top bar.
- **Island White** (`surface`): islands, cards, tables, dialogs, the sidebar, the top bar, the status badge and the transfer event.
- **Pale Steel** (`surface-alt`): table header rows, icon chips at rest, thumbnail wells, initials circles, finished maintenance in the calendar.
- **Hover Mist** (`surface-hover`): row, list and nav hover.
- **Hairline** (`border`) and **Soft Rule** (`border-soft`): island and card outlines, then the rules inside a card (header rule, row rules, tile outlines).
- **Ink scale** (`text`, `text-2`, `text-muted`, `text-faint`): body and figures; badge labels and stat labels; captions and metadata; card icons and quiet glyphs.
- **Selection** (`selection`) and **Scrim** (`scrim`): text selection and the mobile drawer backdrop.

### Feedback, status and charts
- **Feedback** (`success`, `warning`, `danger`, `info`): at least 4.5:1 on the surface. Danger fills the destructive button; success and danger also draw the 4px left edge of the matching snackbar.
- **Status triplets** (`status-<tone>-fg`, `-bg`, `-dot` for available, reserved, service, defective, retired, pending): the dot carries the colour in badges, the split bar, the machine cells and the late marker; `-bg` and `-fg` tint stat-tile icon chips and calendar bars. Maintenance, approval, closed and account states reuse these tones.
- **Chart series** (`chart-1` to `chart-5`, `chart-track`): soft blue first. Utilization bars use `chart-1`, 14px thick with 4px rounded ends; ticks are `text-muted`, grid lines `border-soft`.
- **Transfer amber** (`network-transfer`): the solid edge of a transfer bar in the calendar and its legend swatch.

### Named Rules
**The Outlined Amber Rule.** Amber is the action colour and it is drawn, not poured: an outline, an icon, an underline, a dot. Amber text on white uses `primary-text`; text on an amber fill is always `on-primary`, never white.

**The Dot Carries the Colour Rule.** A status is a neutral label with a coloured dot (or a soft tint with a dark label). No saturated status blocks, and no status shown by colour alone: defective machine cells are also striped, overdue is a red dot beside neutral text.

**The In Workshop Rule.** The `in_service` state is called "In workshop" wherever it is named, because on site "in service" means "working".

## Typography

**Display Font:** Outfit (with Geist, system-ui, sans-serif)
**Body Font:** Geist (with system-ui, -apple-system, Segoe UI, sans-serif)
**Label/Mono Font:** Geist Mono (with ui-monospace, SFMono-Regular, monospace)

**Character:** A clean grotesque for everything you read and a slightly rounder geometric face for the names and numbers you scan. Weights stay at 400 to 600; hierarchy comes from size and colour, not from heavy type.

### Hierarchy
- **Hero** (600, 34px, clamped down to 24px, line-height 1.08, -0.025em): the machine name in the equipment hero. Not a heading; the page title stays the `h1`.
- **Display** (500, 30px, line-height 1, -0.02em): KPI and stat values, clamped between 22px and 30px inside stat tiles, always neutral ink, with a muted caption-size unit beside it.
- **Headline** (500, 15px, line-height 1.3): the page `h1`, shown in the top bar; on phones it renders inline at the top of the page at 20px. A subtitle follows a slash on wide screens and hides below 1200px.
- **Title** (500, 15px): card titles in the ruled header and dialog titles.
- **Subtitle** (500, 14px): sub-sections inside a card.
- **Stat label** (500, 13px, line-height 1.25, `text-2`): the label beside a stat tile's icon chip.
- **Body** (400, 14px, line-height 1.5, tabular figures): default text, table cells, forms.
- **Caption** (400, 12.5px, `text-muted`): helper text, metadata, table headers, units, dates in lists.
- **Label** (500, 11px, 0.06em, uppercase, `text-faint`): field-style labels; the sidebar group names use the same size in sentence case.
- **Mono** (0.93em): serials, codes, initials and count tags.

### Named Rules
**The Tabular Figures Rule.** Every number in the app is tabular (`font-variant-numeric: tabular-nums` on the body) and carries its unit (RON, h, days, machines). Big figures are neutral; colour belongs to the chip beside them.

**The No Title Block Rule.** Pages have no big title block. The page title and its one primary action live in the top bar through the page header component.

## Layout

The canvas holds the shell with `island-gap` (2px) padding. The sidebar is 248px wide, sticky and full height; it collapses to a 64px icon rail and can be resized between 224px and 360px by dragging or with the arrow keys on its edge, both remembered across visits. Its navigation is grouped as Fleet, Operations and Admin. The main column stacks a sticky 52px top bar island over one page island with 24px padding and a 1440px maximum content width.

Under 960px the sidebar becomes a drawer over the scrim, opened from the top-bar menu button and closed by the backdrop, Escape or a choice; the canvas padding drops to zero, the top bar runs full-bleed with only a bottom rule, the page island loses its border and its padding drops to 16px, and the page header renders inline. Under 768px buttons and toggles grow to the 44px glove target.

Spacing runs on a 4px grid (`space-1` 4px to `space-8` 48px). Cards stack 12px apart. Dashboards use a 12-column grid of cards (7 and 5 columns side by side, full width under 1100px). Stat tiles sit in a 2-column grid 6px apart: 2×2 beside the hero, one row of four between 700px and 1320px, 2×2 again on phones. Forms are one column on phones and two from 768px. Generic card grids use `auto-fit` columns of at least 240px.

The page template is always header, then optional filters, then content. A table card runs edge to edge: optional card tabs with counts, a toolbar of 36px compact fields, then the table. On phones tables drop secondary columns and show those facts under the row's name.

### Named Rules
**The Glove Target Rule.** On any page a site manager or operator uses, every control is at least 44px tall on small screens and whole list rows are the link. No action is hover-only.

## Elevation & Depth

Flat by default, separated by borders. Cards, tiles, tables and the page content take no shadow at all; depth comes from the grey canvas showing between white islands and from 1px hairlines. The shell islands carry an almost invisible resting shadow so they lift a hair off the canvas. Only things that genuinely sit above the page (menus, the notification panel, popovers, dialogs and the mobile drawer) take the overlay shadow.

### Shadow Vocabulary
- **Island lift** (`box-shadow: 0 1px 2px rgb(17 20 24 / 4%), 0 4px 12px rgb(17 20 24 / 3%)`; dark: a 2% white hairline ring): the sidebar islands, the top bar and the page island only.
- **Overlay** (`box-shadow: 0 8px 24px rgb(17 20 24 / 12%), 0 2px 6px rgb(17 20 24 / 6%)`; dark: 50% and 40% black): menus, popovers, the notification panel, dialogs, the mobile drawer.

### Named Rules
**The Border Not Shadow Rule.** A card never has a shadow. If two surfaces need separating, use a border, a soft rule or the canvas gap.

## Shapes

Small, consistent radii nested by depth: 8px on islands, 6px on cards, stat tiles, icon chips, the hero and calendar bar ends, 5px on buttons, fields, nav items, menus and thumbnails. Pills (fully rounded) are kept for the status badge, the notification count, chart bar ends and the split bar segments; circles for initials, the note icon and status dots. Borders are always 1px: `border` around islands and cards, `border-soft` for rules inside them. The hero's photo sits on a soft amber glow ellipse under the machine; thumbnails sit in a pale steel well with a soft border.

## Components

### Buttons
Quiet and outlined; the primary action is found by its amber edge, not by a slab of colour.
- **Shape:** gently rounded (5px), 36px tall on desktop with 14px side padding, 44px under 768px.
- **Primary:** Material's flat button restyled as an outline: white fill, `primary-outline` border, `primary-text` label, amber icon. At most one per view, in the page header (top bar) or bottom right of a form or dialog.
- **Hover / Focus:** hover fills with `primary-wash` and the border turns full amber; focus is the global 2px ring with 2px offset (blue in light, amber in dark), drawn on Material controls through strong focus indicators and only for keyboard focus.
- **Secondary:** stroked, white with ink text and a `border` outline; hover fills `surface-hover`.
- **Text / Cancel:** amber-ink label without a container.
- **Destructive:** danger fill with white text, always behind the confirm dialog.
- **Compact:** 30px tall, 10px padding, 12.5px label, for row actions (stroked for secondary, flat for the row's primary).
- **Icon box:** 34px square bordered icon buttons for notifications and the theme toggle.

### Chips
- **Icon chip:** a 30px square, 6px corners, that sits beside a stat label. Neutral at rest (`surface-alt`, soft border, muted icon); with a tone class it takes the status dot colour at 11% over the surface, an 18% border and the status `-fg` icon colour.
- **Count tag:** a 20px mono count with a 1px border next to a tab or title.
- **Segmented toggles:** 32px Material button toggles with 5px corners; the selected segment is `surface-alt` with ink text.

### Cards / Containers
- **Corner Style:** 6px.
- **Background:** `surface`.
- **Shadow Strategy:** none (see Elevation & Depth).
- **Border:** 1px `border`.
- **Internal Padding:** 16px. The first `h2` or a `.card-header` row bleeds to the card edges as a 48px ruled header: a muted 18px icon, the title, optional controls or a quiet header link with a chevron at the right, and a `border-soft` rule below. Table cards and row lists run edge to edge.

### Inputs / Fields
- **Style:** Material outline fields mapped to the tokens, 5px corners. Toolbars use the 36px compact field (220px wide, no reserved hint line). The caret is regulatory blue.
- **Focus:** the 2px focus ring.
- **Error / Disabled:** inline `mat-error` in `danger`; disabled buttons keep a neutral 1px border.

### Navigation
- **Sidebar:** a logo island (32px amber tile with a dark machine glyph, the product name in Outfit 600), a nav island with sentence-case group names and 38px rows (20px muted icon, 400 label), and an account island with an initials circle, name and role. Hover is `surface-hover`; the active item is `primary-soft` with a `primary-text` 500 label and a filled amber icon. As a rail, labels hide and tooltips name each item.
- **Top bar:** the page title (and subtitle after a slash) with the page actions, then bordered icon boxes for notifications (amber count with dark ink) and the theme toggle, split by 24px hairline dividers. On phones the account name moves here and the menu button opens the drawer.
- **Card tabs:** quiet muted labels, ink when active, a 2px amber underline, a 1px divider, 44px tall.

### Status badge
A neutral pill: white, 1px `border`, `text-2` label at 12px/500, 22px tall, and a 6px dot in the status colour. It is the only way a status is written out.

### Stat tile (signature)
A 1px `border-soft` tile with 6px corners and 12px by 14px padding: a stat label with its icon chip on top, a neutral display figure with its unit below. Labels wrap (balanced) rather than clip and stay top-aligned with the chip. On the dashboard the four KPI tiles are "Total equipment" (neutral chip), "Available" (available tone), "Reserved" (reserved tone) and "In workshop", whose chip is the defective tone only while a machine is defective and the service tone otherwise; its figure counts in-workshop plus defective machines and its unit names the defective count. Figures count up once on the first load and never under reduced motion.

### Equipment hero (signature)
A card-styled panel in three columns: the machine render on its glow, the identity column (tags such as a red "Top priority" marker and the status badge; the hero name; type and serial; one note with its single action; a row of facts split by thin rules), and a stat grid. Under 1320px the stats move below; under 700px it stacks to one column. On the dashboard it is a carousel of top priorities (critical defect, then defective, in workshop, most overdue service) that steps every 7 seconds, pauses on hover and focus, and slides 32px with a 420ms ease-out.

### Equipment image
One render per type (excavator, crane, loader, bulldozer, compactor, generic) in light and dark. `thumb` is a 52 by 38px pale steel well at the start of table rows, lists and calendar rows; `hero` is a 4:3 frame over a soft amber glow.

### Fleet status
A large "% ready to work" figure in Outfit, a 6px split bar of status-dot segments with a text label, one row per equipment type with a 13px soft cell per machine (links to the machine; defective cells striped; retired faded), then the status badges with counts.

### Calendar timeline
A table card: machines down the sticky first column with thumbnails, days across, today in `primary-soft`, weekends hatched. Each event is a 30px bar with 6px rounded ends, a 15px icon and its label running across the bar; the label truncates and the bar carries a tooltip with the full label.
- **Reserved:** reserved tint with a faint reserved border.
- **Pending request:** pending amber tint with an amber dashed border.
- **Maintenance:** service tint with a faint service border.
- **Transfer:** white with a solid `network-transfer` amber border and `primary-text` label, so it reads apart from a pending request (amber tint, dashed) and from finished maintenance.
- **Finished maintenance:** grey `surface-alt` with a `border` edge and muted label.
- A legend under the timeline names each kind with its swatch.

### Row list
Short card lists bleed to the card edges in 56px rows: thumbnail, name over a muted line, status badge, and a right-aligned caption for when. Overdue is the late marker: neutral 500 text with a 6px red dot.

## Do's and Don'ts

### Do:
- **Do** take every colour, size, radius, shadow and duration from `frontend/src/styles/_tokens.scss`; component styles reference `var(--…)` only.
- **Do** keep the page template: page header (rendered in the top bar), optional filters, then cards on the page island.
- **Do** build every container from the one card recipe: white, 1px border, 6px corners, ruled 48px header with one muted icon.
- **Do** draw the primary action as the outlined amber button, at most one per view.
- **Do** write status only through the status badge and show it as a dot plus a label; call `in_service` "In workshop".
- **Do** give stat tiles a tinted icon chip and a neutral figure with its unit; let stat labels wrap, top-aligned with the chip.
- **Do** show the machine: an equipment image thumbnail at the start of every equipment row and the hero render where a page is about one machine.
- **Do** give a calendar transfer a white bar with a solid amber edge and amber-ink text, and give truncated event labels a tooltip.
- **Do** keep controls at 44px on small screens and check every screen at 375px and 1440px, light and dark.
- **Do** honour `prefers-reduced-motion`: no slides or count-ups, loading bars still move.

### Don't:
- **Don't** fill large areas with amber, or put white text on amber or amber text (other than `primary-text`) on white.
- **Don't** show a status as a saturated block or by colour alone.
- **Don't** give cards or tiles a shadow; shadows belong to the shell islands (faint) and to overlays.
- **Don't** add a description line under a card title or a subtitle that repeats the content.
- **Don't** nest cards.
- **Don't** colour a big figure; the colour lives in its chip.
- **Don't** label the workshop state "In service".
- **Don't** use gradients as decoration; the hero glow and the thumbnail well are the only soft fills.
- **Don't** use a chart library's default palette; use `chart-1` to `chart-5` or the status dots.
- **Don't** reintroduce the Site Board shell: no regulatory-blue sidebar, no blue bands, no wide heavy numerals.
