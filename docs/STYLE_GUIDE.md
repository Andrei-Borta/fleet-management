# UI style guide: "Crisp islands"

**Every frontend change MUST follow this guide.** It is binding for humans and AI agents alike.

> **Style decision (#112, 10 Dec 2026).** The app is a set of white **islands** on a light grey canvas:
> crisp 1px borders, small radii, calm cards with a ruled header, outlined amber actions and a big photo
> of the equipment where a page is about a machine. Amber stays the action colour; statuses keep their
> colour map but show it as a dot, never as a saturated block. It replaces the "Site Board" direction (#137).
> Why it looks this way is recorded in `docs/design/crisp-islands.md`; `DESIGN.md` holds the same system for
> the Impeccable design skills.

> The values below exist as code in `frontend/src/styles/_tokens.scss` (CSS variables),
> `frontend/src/styles/_theme.scss` (Angular Material theme) and `frontend/src/styles.scss` (type scale and
> shared classes). **Use the variables, never copy hex values into components.**

---

## 1. Design principles
1. **Status is never ambiguous.** Whether a machine can be used is the most important fact on every screen,
   shown with one vocabulary and one colour map everywhere (§3.4), always as a dot plus a label.
2. **Action first.** A screen leads with what needs the user (the top-priority machine, approvals, overdue
   service), then the inventory.
3. **Calm by default.** One card recipe, soft tints, no descriptions that repeat the content. Colour is for
   status and the one action, not decoration.
4. **Show the machine.** Equipment appears with its photo (§6.5) in tables, on the detail page and in the
   dashboard hero.
5. **Same app in the office and in the mud.** Every flow works on a phone outdoors with gloves: 44px targets,
   strong contrast, no hover-only actions.
6. **Numbers you can trust.** Figures are tabular, aligned and say their unit (RON, h, days).

## 2. Theme modes
- Light is the default. Dark uses a near-black canvas, dark islands, softer status colours and the dark
  equipment renders. Switch with `<html data-theme="dark">`; tokens follow automatically.
- The top-bar toggle goes through `ThemeService` (`core/theme.service.ts`), which saves the choice in
  `localStorage`. Don't set `data-theme` anywhere else.

## 3. Colour tokens

### 3.1 Brand and action
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-brand` | `#0B3D91` | `#8FB0EA` | Links, info, focus ring in light |
| `--color-brand-soft` | `#E7EEFA` | blue 18% | Info tint |
| `--color-primary` | `#E0A100` | `#E0A100` | Amber: the action colour, notification count |
| `--color-primary-outline` | `#E2C781` | `#7A601A` | Border of the outlined primary button |
| `--color-primary-wash` | `#FFFAF0` | amber 8% | Hover fill of the outlined primary button |
| `--color-primary-soft` | `#FFF4D6` | amber 14% | Active nav item, soft amber highlight |
| `--color-primary-text` | `#8A6200` | `#F0B429` | Amber text and icons (AA on surface) |
| `--color-on-primary` | `#111418` | `#111418` | Text on amber (always dark, never white) |

### 3.2 Neutrals
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-bg` | `#ECEEF1` | `#090B0D` | Canvas behind the islands |
| `--color-surface` | `#FFFFFF` | `#121519` | Islands, cards, tables, dialogs, sidebar, top bar |
| `--color-surface-alt` | `#F4F5F7` | `#1A1E23` | Table header, icon wells, filter fields |
| `--color-surface-hover` | `#F7F8F9` | `#171A1F` | Row and item hover |
| `--color-border` / `-soft` | `#E3E6EA` / `#EEF0F2` | `#262A30` / `#1E2227` | Island and card outlines / rules inside cards |
| `--color-text` / `-2` / `-muted` / `-faint` | `#111418` / `#2B3038` / `#5E6570` / `#8B929C` | `#E9EBEE` / `#D3D7DC` / `#9AA1AB` / `#6F7680` | Text levels |
| `--color-selection` | `#CFDCF5` | `#23406F` | Text selection |

### 3.3 Feedback and focus
`--color-success` `#1E7A4C`/`#6FD39A`, `--color-warning` `#B45309`/`#F3A35B`, `--color-danger` `#C62828`/`#F28B82`,
`--color-info` `#0B3D91`/`#8FB0EA` (light/dark, all at least 4.5:1 on the surface).
Focus ring: `--color-focus-ring` (blue in light, amber in dark).

### 3.4 Status (fixed map, used ONLY through `<app-status-badge>`, the fleet status card, the calendar bars and budget rows)
The badge is a neutral pill (border, `--color-text-2`) and the colour is only in its dot
(`--status-<tone>-dot`). `-fg` is for text that must name the status, `-bg` for soft fills.
Budget rows (the operating costs card and over-budget rows in Site costs) use the soft `-bg` fills as a meter:
`pending` while in budget, `service` from 90%, `defective` over budget, always with the figure and an "Over budget" label.

| Status | Tokens | Meaning |
|---|---|---|
| `available` | `--status-available-fg/bg/dot` (green) | Free to reserve |
| `reserved` | `--status-reserved-fg/bg/dot` (blue) | Booked on an approved reservation |
| `in_service` | `--status-service-fg/bg/dot` (burnt orange) | In the workshop. Label it **"In workshop"**, never "In service" (on site that means "working") |
| `defective` | `--status-defective-fg/bg/dot` (red) | Open critical defect, blocked |
| `retired` | `--status-retired-fg/bg/dot` (grey) | Out of fleet |
| `planned` / `in_progress` / `done` | = pending / in_service / available | Maintenance planned, underway, completed |
| `pending` | `--status-pending-fg/bg/dot` (amber soft) | Request awaiting approval |
| `approved` | = available | Reservation approved |
| `rejected` / `cancelled` | = defective / retired | Reservation closed |
| `active` / `inactive` | = available / retired | Account sign-in enabled or disabled |
| `requested` | = pending | Transfer awaiting approval |
| `completed` | = available | Transfer arrived at its destination |
| `archived` | = retired | Site finished and hidden from lists |

### 3.5 Charts
Series order: `--chart-1` (soft blue), `--chart-2` (dark amber), `--chart-3` (green), `--chart-4` (steel),
`--chart-5` (orange); bar tracks `--chart-track`. For status use the status dots. Never use a library default
palette; set Chart.js fonts from `--font-sans`, ticks in `--color-text-muted`, grid in `--color-border-soft`.
Bars are thin (14px) with 4px rounded ends. Fleet status is drawn in HTML, not as a doughnut (§6.6).

## 4. Typography, spacing, shape
- **Fonts** (loaded in `index.html`): **Geist** for UI text (`--font-sans`), **Outfit** for headings and big
  figures (`--font-heading`, weight 500), **Geist Mono** for serials, codes and numeric columns (`--font-mono`, `.mono`).
  Numbers everywhere are tabular.
- **Scale** (tokens `--text-*`, classes in `styles.scss`):
  | Class | Size / weight | Use |
  |---|---|---|
  | hero name | 34 / 500 Outfit | Machine name in the hero (§6.4) |
  | `.text-display` | 30 / 500 Outfit | KPI and stat values |
  | `h1` / `.text-h1` | 15 / 600 | Page title, shown in the top bar (§5.1) |
  | `h2` / `.text-h2` | 15 / 500 | Card titles |
  | `h3` / `.text-h3` | 14 / 600 | Sub-sections |
  | body | 14 / 400, line-height 1.5 | Default |
  | `.text-caption` | 12.5 / 400, muted | Helper text, metadata |
  | `.text-label` | 11 / 500 | Field labels, table headers |

  Between the steps: `--text-micro` (10, counts), `--text-small` (13, dense metadata), `--text-lead` (16),
  `--text-title` (20, the inline page title on phones), `--text-figure` (24) and `--text-figure-xl` (44, the
  fleet ready figure). Icons use `--icon-xs` (15), `--icon-sm` (18) and `--icon-md` (20). Component styles never
  set a font size in px.
- **Spacing:** 4px grid via `--space-1` (4px) to `--space-8` (48px).
- **Shape:** islands `--radius-island` (8px) with `--island-gap` (2px) between them; cards `--radius-md` (6px);
  controls `--radius-sm` (5px). 1px borders everywhere.
- **Elevation:** flat: cards have no shadow; `--shadow-island` only on the shell islands; `--shadow-2` for menus, dialogs and messages.
- **Touch:** every control on a page a site role uses is at least `--target-min` (44px) tall on phones; whole list rows are the link.
- **Motion:** 160ms with `--transition`, for hover, expand and state changes. KPI values count up once on the
  first load only; respect `prefers-reduced-motion`.
- **Icons:** Material Symbols **Rounded**, 18–20px. Card headers carry one muted icon (`.card-icon`); stat
  tiles carry a soft tinted chip (`.icon-chip`, §6.3). Icon-only buttons need `matTooltip` and `aria-label`.

## 5. Layout

### 5.1 App shell (exists in `app.html`, do not fork it)
- **Canvas and islands:** the app sits on `--color-bg` with `--island-gap` padding; the sidebar (logo island,
  nav island) and the main column (top bar island, page island) are separate islands.
- **Sidebar** `--sidenav-width` (248px), white, nav grouped as Fleet, Operations and Admin (`NavItem.group`).
  The active item has a `--color-primary-soft` fill, `--color-primary-text` label and a filled icon.
  Under 960px it becomes a drawer from the top-bar menu button: it opens over a `--color-scrim` backdrop and
  closes on a backdrop click, on Escape or after choosing a page; focus moves into the nav and back to the menu button.
- **Top bar** `--topbar-height` (52px): the page title and the page actions (from `<app-page-header>`, rendered
  there through a CDK portal by `PageHeaderHost`), then notifications, the user menu and the theme toggle.
  No search hint and no help button. Under 960px the page header renders inline at the top of the page.
- **Content:** one island, max width `--content-max-width`.

### 5.2 Page template (MANDATORY for every routed page)
```html
<app-page-header title="Equipment" subtitle="All machines in the fleet">
  <button mat-flat-button>Add equipment</button>     <!-- the ONE primary action -->
</app-page-header>

<section class="filters-bar"> … filters … </section>  <!-- optional -->

<section class="card"> … table / content … </section>
```
- Order is always header → filters → content. Pages have no big title block: the header lives in the top bar.
- Dashboards use a 12-column grid of cards (`.dash-grid`, `.span-5` / `.span-7`).
- Equipment detail: the hero (§6.4) first, then a `mat-tab-group` inside a card.

## 6. Components

| Element | Rule |
|---|---|
| **Primary button** | `mat-flat-button`, rendered **outlined**: `--color-primary-outline` border, amber icon, `--color-primary-text` label, `--color-primary-wash` on hover. **Max one per view**, in the page header or bottom right of a form/dialog. |
| **Secondary** | `mat-stroked-button`. Tertiary/cancel: `mat-button`. Destructive: `mat-flat-button` with class `danger`, always behind a confirm dialog. |
| **Lists** | List pages (equipment, sites, locations, reservations, transfers) are an `<app-list-toolbar>` (search, filter chips in `[toolbarFilter]`, a "Sort by" chip, the count) over a `ul.card-list` with an `aria-label`, one `<app-row-card>` per item: media on the left (`<app-equipment-image size="card">` or `<app-mini-map>`), title and mono subtitle, `.fact` lines (icon + value), status badge and row actions in `[rowAside]`. A card with a `link` makes its title a stretched link; actions in the aside stay clickable. 20 cards per page with `mat-paginator` when there are more. Tables remain only for dense data (users) with the old rules: `mat-table` in a `.card`, `--color-surface-alt` header, 52px rows, `.num` right-aligned. |
| **Forms** | `mat-form-field appearance="outline"`, one column on mobile, two on desktop (`.form-grid`). Validation errors inline via `mat-error`. Required fields marked by Material. Actions at the bottom right: Cancel (`mat-button`) and Save (`mat-flat-button`). |
| **Cards** | `.card`: surface, 1px border, `--radius-md`, no shadow. The first `h2` (or a `.card-header` row) is the ruled header: a muted `.card-icon`, the title, optional controls on the right, a `--color-border-soft` rule below. No description line. Never nest cards. |
| **KPI / stat tile** | `.kpi.stat-tile` or `.stat-tile` in a `.stat-grid` (§6.3). A KPI that counts work (pending approvals, defects) links to that work. |
| **Status** | Only `<app-status-badge [status]="…">`. Never colour statuses by hand. |
| **Equipment photo** | Only `<app-equipment-image [type]="…" size="thumb|card|hero">` (§6.5); `card` fills a row card's media box. |
| **Dialogs** | Every edit dialog is an `<app-edit-frame>` opened with `editDialogConfig(data, wide)` from `shared/edit-frame/`: 560px, or 920px with a map column; full screen under 600px. Header: icon (or machine thumbnail via `equipmentType`), title (`mat-dialog-title`), subtitle, Close. Fields go in `section.edit-section` blocks with a small `h3`; a map goes in `[editMap]` (stacks above the fields on phones); Cancel and Save go in `[editActions]`, the footer bar. Read-only dialogs have no footer. The three form pages use the same frame with `page`. Confirm dialog only where hold to confirm doesn't fit. |
| **Mini map** | `<app-mini-map [scene] [label]>` from `shared/mini-map/` on site and location cards: a snapshot picture (one shared hidden MapLibre map renders it), refreshed every 30s, an outline-and-dots drawing if the map can't load within 8s, "No location yet" without coordinates. Pages with mini maps show `<app-map-attribution>` once. |
| **Location picker** | `<app-location-picker [lat] [lng] (picked)>` from `shared/location-picker/` wherever a place is entered (depot dialog, site form): click or drag the amber pin; it emits 6-decimal coordinates; typed values move the pin only when valid. Always keep the Latitude and Longitude fields beside it. |
| **Hold to confirm** | Destructive actions (deactivate, cancel, archive, delete) are a red button with `appHoldToConfirm` from `shared/hold-to-confirm/`: it fills while held about 1s (pointer, Enter or Space) and fires `(confirmed)` at the end; releasing early cancels. Screen readers and voice control, which can't hold, send a bare click: the first one arms the button and announces it, a second within 5s confirms. The label is the verb ("Hold to deactivate" as its accessible description). No confirm dialog. |
| **Hold answer row** | A checklist answer (`.check-row` from `src/styles/_check-row.scss`): a `fieldset` with the item as its `legend`, the recorded answer (icon plus "OK" or "Not OK") and two 44px answer buttons with `aria-pressed`. Critical items answer with `appHoldToConfirm` ("Hold to confirm Brakes are OK", "Hold to report Brakes as faulty"), changing an answer needs a hold too; other items are a single tap. A checklist that will block a machine submits with a red hold button. Under 600px the answers stack below the item. |
| **Feedback** | `NotificationService` from `core/` (never `MatSnackBar` directly): `success()` closes after 3s, `error()` stays until dismissed. Messages are islands (surface, 1px border, `--shadow-2`) with a leading icon in the feedback colour. Failed HTTP requests already show an error through the interceptor, so don't add another (see `frontend/src/app/core/README.md`). Messages short, in sentence case, no exclamation marks. |
| **Empty state** | Centered icon (48px, muted) + one line + primary action when relevant. Never a blank table. |
| **Loading** | `<app-skeleton>` rows shaped like the content, never a spinner or progress bar. It keeps `role="progressbar"` and an `aria-label` ("Loading users"). |
| **Errors** | Inline error card with a retry button inside the affected card; the global interceptor shows a snackbar. |
| **Dates** | Display `dd MMM yyyy` (e.g. `12 Nov 2026`); date ranges as `12–14 Nov 2026`. Money: `1.250,00 RON`. |

### 6.3 Stat tiles
`.stat-tile` with an `.icon-chip.tone-<status>` (status colour at about 11% over the surface, icon in the dot
colour), a `.stat-label` and a neutral `.text-display` / `.stat-value` with an optional `.stat-unit`. Tiles sit
in a `.stat-grid`: 2×2 inside the hero, one row of four on medium screens, 2×2 again on phones.

### 6.3a Budget bars (Site costs)
One row per site in a `.card`, worst first: name and amounts, a 14px bar on `--chart-track`, the percentage
and a chevron. The bar shows hours (`--chart-1`), fuel (`--chart-2`) and maintenance (`--chart-4`) as a share
of the site's own budget on an axis to 125%, a 2px `--color-text` marker at the budget, and the part past it
hatched in `--status-defective-dot`. The whole row is a button with `aria-expanded`; its breakdown opens
under it. Above the list: three `.stat-tile`s and a status toggle in `<app-list-toolbar>`.

### 6.4 The hero
`<app-equipment-hero [type] [name] [subtitle]>` (`shared/equipment-hero/`): photo, name and facts, stat tiles.
Slots: `[heroTags]` (status badge, "Top priority"), `[heroNote]` (the open problem with its one action),
`[heroFacts]` (`.hero-fact` items: location, engine hours, service) and `[heroStats]` (one `.stat-grid`).
The name is not a heading (the page title is the `h1`). Used on the dashboard (the top-priority machine:
critical defect, then defective, in service, most overdue service; else the KPIs alone) and on equipment detail.

### 6.5 Equipment photos
`frontend/public/equipment/<type>.webp` and `<type>-dark.webp` for excavator, crane, loader, bulldozer and
compactor, plus `generic` for any other type. `<app-equipment-image>` picks the file for the theme. Light
renders are cut out of a white studio; thumbnails sit on `--color-surface-alt` and the hero on `--photo-glow`. Dark
renders are cut out with their contact shadow. New types need both renders.

### 6.6 Fleet status card
Big "% ready to work", a thin split bar by status (`data-testid="fleet-status-bar"`, `role="img"` with a text
label), one row per equipment type with one soft cell per machine (links to the machine, tooltip with name and
status; defective cells are striped so it is not colour alone), then the status legend list with counts.

### 6.7 Interaction and motion
- **Press:** buttons scale to 0.97 while pressed (`:active`, 120ms). Safe controls (tabs, toggles, filters, nav,
  carousel arrows, theme switch) act on `pointerdown` through `appPress`; submit, approve/reject, destructive actions
  and list rows act on click so a scroll on a phone never triggers them.
- **Async buttons:** `appAsyncButton` swaps the label for a spinner while the request runs, then a check for 1.2s.
- **Optimistic updates:** the UI changes before the server answers and rolls back with the error message if it fails.
- **Validation:** a failed submit shakes the invalid fields once (`shakeInvalid()`), then focuses the first.
- **Overlays:** dialogs and menus grow from their origin, from `scale(0.97)` and transparent to full size.
- **Theme switch:** no transitions run during the switch, so colours change in one frame.
- **Carousels:** drag with rubber-band resistance past the ends; edges fade with a `mask-image`.
- **Images:** a blurred placeholder fills the frame until the photo loads, so nothing jumps.
- **Search:** queries are debounced by 250ms.
- **Shape:** an inner radius is the outer radius minus the padding between them. Borders are translucent
  (`--color-border*` are alpha colours). Icons use the weight of the text next to them (`--icon-weight`).
- **Reduced motion:** every animation has a still fallback with the same end state.

## 7. Copy and tone
English, sentence case ("Add equipment", not "Add Equipment"), short, verbs on buttons ("Approve", "Report defect").
Don't write "Click here". Use the same domain words everywhere: *equipment*, *site*, *reservation*, *defect*, *intervention*.

## 8. Accessibility
- WCAG AA contrast. Amber is **never** used for body text on white (use `--color-primary-text`) and white text is **never** placed on amber.
- Visible focus ring: 2px `--color-focus-ring` outline with 2px offset (global in `styles.scss`, don't remove it);
  Material controls get the same ring through `mat.strong-focus-indicators` in `_theme.scss`.
- Touch targets at least `--target-min` (44px) on any page a site manager or operator uses.
- Every interactive element is reachable by keyboard and has an accessible name. Icon-only buttons need an `aria-label`.
- Add a `data-testid` to the key interactive elements (used by Playwright).

## 9. Rules for agents (checklist before you finish a UI task)
- [ ] The page uses `<app-page-header>` and the page template from §5.2
- [ ] No hex/rgb colours, `px` font sizes or ad-hoc shadows in component styles. Only `var(--…)` tokens.
- [ ] No inline `style="…"`. No new global CSS outside `src/styles/`.
- [ ] Statuses rendered with `<app-status-badge>`; one primary button per view
- [ ] Empty, loading and error states implemented
- [ ] Destructive actions use `appHoldToConfirm`; feedback goes through `NotificationService`; no extra message for failed HTTP requests
- [ ] Interaction rules from §6.7 (skeletons, optimistic updates, async buttons, press scale, appPress on safe controls, shake on invalid)
- [ ] Looks right at 375px and 1440px widths and in dark mode (`document.documentElement.dataset['theme']='dark'`)
- [ ] One card recipe (ruled header, no description); no nested cards; outlined primary action
- [ ] Targets at least `--target-min` on site-role pages; numbers tabular
- [ ] Reused `shared/` components. A new reusable component goes in `shared/` (and gets mentioned in this guide and shown on the dev-only `/dev/ui-kit` page)
- [ ] Playwright spec updated

## Shell and list patterns

- **Sidebar:** collapsible to a 64px icon rail (`nav-collapse`) and resizable by dragging or with the arrow keys on its edge (`nav-resize`, 224–360px; double-click resets). Both are remembered in `localStorage`. On wide screens the account card (`user-menu`) sits at the bottom of the sidebar; on narrow screens it stays in the top bar.
- **List pages:** `<app-page-header>`, optional `mat-tab-group.card-tabs` (count in an `aria-hidden` `.count-tag`), `<app-list-toolbar>` with `.chip-field` filters (pill selects, 36px, 44px on phones), then the `ul.card-list` of `<app-row-card>`s. Never put row cards inside a `.card`. The calendar and the fleet map use the same toolbar for their controls.
- **Table cards:** (users, costs only) `section.card.table-card`, a `.toolbar` of `.compact-field` filters, then the table. Table cells have vertical padding so thumbnails never touch the row lines.
- **Machine cells:** `.machine-cell` with an `<app-equipment-image>` thumbnail, the name, and the serial in `.serial` (mono).
- **Row lists:** `ul.row-list` for short card lists (thumbnail, `.row-main` and `.row-sub`, status badge, `.row-when`). Overdue uses `.late`: neutral text with a red dot.
- **Card header links:** a quiet `.header-link` with a chevron at the right of `.card-header`, never a full button at the bottom of the card.
- **Row actions:** text buttons with `.compact` (30px, 44px on phones): stroked for secondary, flat for the primary action.
- **Phones:** under 600px every button, toggle and card header link in the page is at least `--target-min` tall (one rule in `styles.scss`).
- **Date ranges:** `formatDateRange()` from `shared/date-utils`, for example "18–22 Nov 2026" or "28 Nov – 03 Dec 2026".
