# Crisp islands: frontend redesign

Status: approved by the team lead, 10 Dec 2026. Story #112 (issues #138–#144). Replaces the "Site Board"
direction chosen in #137. The binding rules are in `docs/STYLE_GUIDE.md`; this file records why.

## Why
The Site Board look (blue bands, framed boards, wide heavy numerals) reads as loud and dated next to
modern fleet tools. The goal is the most professional-looking UI we can ship before the code freeze
(Sat 12 Dec 2026 18:00): calm, consistent cards, a big picture of the equipment, and the fleet's
state readable at a glance.

## Sources
- **FleetYo** (Dribbble): island layout, big vehicle photo on the detail and dashboard hero, outlined
  accent buttons, soft tinted stat chips.
- **Efferd dashboard-5** (shadcn blocks): crisp component style, ruled card headers, share-bar lists,
  tabular mono numbers, Geist / Geist Mono / Outfit fonts.
- **This repo**: light theme by default, dark mode kept, amber as the action colour, the status
  colour map, `data-testid`s and behaviour unchanged.

The approved reference was a clickable mockup; the screenshots in PR #160 are the record.

## Goals
- One look on every page: islands on a grey canvas, one card recipe, one button recipe.
- The equipment is visible: a photo per equipment type in tables, the detail page and the dashboard.
- Status is never colour alone: a dot plus a label, soft colours, no saturated blocks.
- Light, dark and 375px all work.

## Non-goals
- No backend or API changes. The dashboard derives everything from existing endpoints.
- No per-machine photo upload (later issue). Photos are one image per equipment type.
- No behaviour changes: routes, permissions, flows, test ids stay as they are.

## Anti-goals
- Loud UI: filled amber buttons everywhere, saturated status blocks, gradients.
- Decorative text: card descriptions and page subtitles that repeat what the content says.

## Approaches considered
1. **Token remap only.** Change `_tokens.scss` values and leave components alone. Cheap, but the
   shell, the dashboard and the page header can't become islands or a hero this way.
2. **Foundation first, then page by page (picked).** New tokens, fonts and theme; island shell;
   restyled shared pieces (page header, status badge, card, KPI); equipment images; then the dashboard
   and the other pages. Each step is its own commit and keeps the tests green.
3. **Install shadcn/Efferd blocks.** They are React + Tailwind; the app is Angular + Material. Rejected.

## Design decisions
- **Fonts:** Geist for UI text, Outfit for headings and the big figures, Geist Mono for codes, serials
  and numeric columns. Loaded from Google Fonts like Archivo was.
- **Layout: islands.** The app sits on a grey canvas (`--color-bg`); the sidebar is three islands
  (logo, navigation, user) and the main column is two (top bar, page). Islands are 2px apart, 8px
  radius; cards inside are 6px; controls 5px.
- **Sidebar:** white, grouped nav (Fleet, Operations, Admin) with the active item in soft amber.
- **Top bar:** the page title (from `<app-page-header>`) and the page actions live in the top bar, so
  pages have no big title block. `<app-page-header>` keeps its API and `data-testid="page-title"`; it
  renders its content into the top bar through a CDK portal.
- **Buttons:** the primary action is an outlined amber button (soft amber border, amber text and
  icon), not a filled one. Secondary buttons are neutral outlined.
- **Cards:** one recipe: white surface, 1px border, no shadow; a header row with a muted icon and a
  medium-weight title over a soft rule; no description line.
- **Status badge:** neutral pill (border, text colour), colour only in the dot. Labels unchanged.
- **Stat tiles:** a soft tinted icon chip in the status colour; the number stays neutral.
- **Equipment images:** `frontend/public/equipment/<type>.webp` and `<type>-dark.webp` for excavator,
  crane, loader, bulldozer, compactor, plus `generic`. Any other type uses generic. Dark mode uses the
  dark renders. The images are generated renders of unbranded machines, not photos of real products. A shared `<app-equipment-image>` picks the file.
- **Dashboard:**
  - Hero island first: the machine that most needs attention (open critical defect, then defective,
    then in service, then most overdue service), its photo, its open problem with an outlined
    "Plan repair" link, location, engine hours and service state; the four fleet KPIs on the right.
  - Fleet status: big "% ready to work", a thin split bar by status, one row per equipment type with
    one soft cell per machine, and the status legend with counts.
  - Utilization and the two widgets keep their data and tests, restyled to the card recipe.
- **Equipment detail:** the same hero pattern with the machine's own photo and four stat tiles.
- **Dark mode:** canvas `#090B0D`, islands `#121519`, softer status colours.

## Left to the builder
- Exact spacing inside each page, as long as it uses the tokens.
- Which Material component overrides are needed so Material controls follow the new radii and fonts.
- Responsive breakpoints for the hero (stack under ~1000px; single column at 375px).
