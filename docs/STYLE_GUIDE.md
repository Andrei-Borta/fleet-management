# UI style guide: "Site Board"

**Every frontend change MUST follow this guide.** It is binding for humans and AI agents alike.

> **Style decision (#137, 30 Nov 2026).** The app looks like the legal **site identification board**
> on every Romanian construction site: regulatory-blue bands, white framed boards, labelled fields and
> large wide numerals readable from across a yard. Amber stays the brand and action colour. The dashboard
> also gets a **fleet network** (from the "Fleet Lines" direction): the depot and the sites drawn as
> stations of a metro-style map, with transfers on its lines (§6.2).
> Chosen with the [Impeccable](https://impeccable.style) design skills; the direction contract lives in
> `.impeccable/surfaces/`, the product context in `PRODUCT.md`, the recorded system in `DESIGN.md`, and
> the approved reference sketches in `docs/design/` (open them in a browser).

> The values below exist as code in `frontend/src/styles/_tokens.scss` (CSS variables),
> `frontend/src/styles/_theme.scss` (Angular Material theme) and `frontend/src/styles.scss` (type scale and
> shared classes). **Use the variables, never copy hex values into components.**

---

## 1. Design principles
1. **Status is never ambiguous.** Whether a machine can be used is the most important fact on every screen,
   shown with one vocabulary and one colour map everywhere (§3.4).
2. **Action first.** A screen leads with what needs the user (approvals, overdue service, defects, budgets
   over the limit), then the inventory.
3. **Boards for what matters, quiet panels for the rest.** The framed board (§6.1) is reserved for the few
   facts a page is about. Everything else is a plain panel or table. If everything is a board, nothing is.
4. **Same app in the office and in the mud.** Every flow works on a phone outdoors with gloves: 44px targets,
   strong contrast, no hover-only actions.
5. **Numbers you can trust.** Figures are tabular, aligned, never animated through wrong values, and say
   their unit (RON, h, days).

## 2. Theme modes
- Light is the default and the outdoor mode. Dark is a night rendition of the same board (navy ground,
  lighter blue frames, amber focus). Switch with `<html data-theme="dark">`; tokens follow automatically.
- The top-bar toggle goes through `ThemeService` (`core/theme.service.ts`), which saves the choice in
  `localStorage`. Don't set `data-theme` anywhere else.

## 3. Colour tokens

### 3.1 Brand and action
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-brand` | `#0B3D91` | `#1D4FA8` | Regulatory blue: navigation, board bands, links, first chart series |
| `--color-brand-strong` | `#08306F` | `#163F88` | Pressed / hover on blue surfaces |
| `--color-brand-soft` | `#E7EEFA` | `#16264A` | Selected toggles and rows, info tint |
| `--color-on-brand` / `-muted` | `#FFFFFF` / `#BFD0EE` | `#FFFFFF` / `#C4D4F2` | Text on blue (muted for labels in bands) |
| `--color-primary` | `#E0A100` | `#F2B400` | Amber: the ONE primary button, active nav, notification count |
| `--color-primary-hover` / `-pressed` | `#C78E00` / `#A87700` | `#FFC21A` / `#D99F00` | Primary states |
| `--color-on-primary` | `#111418` | `#111418` | Text on amber (always dark, never white) |
| `--color-primary-soft` | `#FFF4D6` | `#3A3016` | Soft amber highlight |
| `--color-primary-text` | `#8A6200` | `#F2B400` | Amber-tinted text (AA on surface) |

### 3.2 Neutrals
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-bg` | `#E8EBEE` | `#0C1320` | App ground (steel) |
| `--color-surface` | `#FFFFFF` | `#141C2B` | Boards, panels, tables, dialogs, top bar |
| `--color-surface-alt` | `#F1F3F5` | `#1B2536` | Table header, hover, filter fields |
| `--color-sidenav` | = brand | `#0F2A5C` | Side navigation |
| `--color-border` | `#D3D8DE` | `#2A3549` | Dividers, panel outlines |
| `--color-frame` | = brand | `#3D6FCF` | Board frames (2px) |
| `--color-rule` | `#111418` | `#C9D2E0` | The ink rule above board fields |
| `--color-text` / `-muted` | `#111418` / `#5E6570` | `#EEF1F6` / `#A7B0BF` | Text |
| `--color-selection` | `#CFDCF5` | `#23406F` | Text selection |

### 3.3 Feedback and focus
`--color-success` `#1E7A4C`/`#6FCF9A`, `--color-warning` `#B45309`/`#F0A640`, `--color-danger` `#C62828`/`#FF7B72`,
`--color-info` `#0B3D91`/`#7FB3F0` (light/dark, all at least 4.5:1 on the surface).
Focus ring: `--color-focus-ring` (blue in light, amber in dark); on blue surfaces `--color-focus-ring-on-brand` (amber).

### 3.4 Status (fixed map, used ONLY through `<app-status-badge>`)
| Status | Token (fg / bg) | Meaning |
|---|---|---|
| `available` | `--status-available-fg/bg` (green) | Free to reserve |
| `reserved` | `--status-reserved-fg/bg` (blue) | Booked on an approved reservation |
| `in_service` | `--status-service-fg/bg` (burnt orange) | In the workshop. Label it **"In workshop"**, never "In service" (on site that means "working") |
| `defective` | `--status-defective-fg/bg` (red) | Open critical defect, blocked |
| `retired` | `--status-retired-fg/bg` (grey) | Out of fleet |
| `planned` / `in_progress` / `done` | = pending / in_service / available | Maintenance planned, underway, completed |
| `pending` | `--status-pending-fg/bg` (amber soft) | Request awaiting approval |
| `approved` | = available | Reservation approved |
| `rejected` / `cancelled` | = defective / retired | Reservation closed |
| `active` / `inactive` | = available / retired | Account sign-in enabled or disabled |

### 3.5 Charts and the fleet network
Series order: `--chart-1` (blue), `--chart-2` (dark amber), `--chart-3` (green), `--chart-4` (steel), `--chart-5` (orange);
all at least 3:1 against the surface. For status charts use the status colours. Never use a library default palette,
and set Chart.js fonts from `--font-sans`.
Network: `--network-line-1` to `-5` for site lines, `--network-transfer` (amber) for a transfer in transit,
`--network-station` / `--network-station-ring` for stations, `--network-ground` behind the diagram.

## 4. Typography, spacing, shape
- **Font:** **Archivo** (variable width, loaded in `index.html`); fallback `system-ui, sans-serif`. Numbers everywhere are tabular.
  Figures and titles use Archivo **wide**: `font-stretch: var(--font-stretch-display)` (118%) and weight 800.
- **Scale** (tokens `--text-*`, classes in `styles.scss`):
  | Class | Size / weight | Use |
  |---|---|---|
  | `.text-display` / `.site-board-num` | 40 / 800 wide | Board numerals and KPI values (larger on the fleet board) |
  | `h1` / `.text-h1` | 28 / 800 wide | Page title (one per page, in the page header) |
  | `h2` / `.text-h2` | 17 / 700 | Board and panel titles |
  | `h3` / `.text-h3` | 15 / 700 | Sub-sections |
  | body | 14 / 400, line-height 1.5 | Default |
  | `.text-caption` | 12 / 500, muted | Helper text, metadata |
  | `.text-label` | 11 / 600, uppercase, tracked | Board field labels, table headers |
- **Spacing:** 4px grid via `--space-1` (4px) to `--space-8` (48px). Page padding `--space-6`, gap between boards and panels `--space-4` to `--space-5`.
- **Shape:** square: `--radius-sm` and `--radius-md` 4px, `--radius-lg` 6px. Boards have a `--border-frame` (2px) frame; panels a 1px border.
- **Elevation:** boards and panels sit flat on the ground (border, `--shadow-1` at most). `--shadow-2` only for menus and dialogs.
- **Touch:** every control on a page a site role uses is at least `--target-min` (44px) tall; whole list rows are the link.
- **Motion:** 150 to 200ms with `--transition` (ease-out), for hover, expand and state changes only. No count-up animations
  on numbers. Respect `prefers-reduced-motion` (progress bars keep moving).
- **Icons:** Material Symbols **Rounded**, 20px in buttons and tables, 24px in nav. Icons sit next to labels, not instead of them
  (icon-only row buttons need `matTooltip` and `aria-label`). No decorative icon tiles on KPIs.

## 5. Layout

### 5.1 App shell (exists in `app.html`, do not fork it)
- **Sidenav** 240px, regulatory blue (`--color-sidenav`), white text. The active item is highlighted with amber.
  (#138 may move the blue band to the top bar, as in the reference sketch; the tokens stay the same.)
  Collapses to a top-bar menu button under 960px. There it opens over a `--color-scrim` backdrop and
  closes on a backdrop click, on Escape or after choosing a page; focus moves into the nav and back to the menu button.
- **Top bar** 64px, surface colour, bottom border: page context left; role switcher and notifications right.
- **Content:** `--color-bg`, padding `--space-6`, max width 1280px, centered.

### 5.2 Page template (MANDATORY for every routed page)
```html
<app-page-header title="Equipment" subtitle="All machines in the fleet">
  <button mat-flat-button>Add equipment</button>     <!-- the ONE primary action -->
</app-page-header>

<section class="filters-bar"> … filters … </section>  <!-- optional -->

<section class="card"> … table / content … </section>
```
- Order is always header → filters → content. Dashboards use a `.grid` of cards and KPI tiles.
- Detail pages: header with a back link plus title, then a `mat-tab-group` inside a card.

## 6. Components

| Element | Rule |
|---|---|
| **Primary button** | `mat-flat-button` (amber fill, dark text). **Max one per view**, top right in the page header or bottom right of a form/dialog. |
| **Secondary** | `mat-stroked-button`. Tertiary/cancel: `mat-button`. Destructive: `mat-flat-button` with class `danger`, always behind a confirm dialog. |
| **Tables** | `mat-table` inside `.card`, header row on `--color-surface-alt` with `.text-caption` style, 52px rows, row hover uses `--color-surface-alt`, numbers right-aligned `.num`, status column uses `<app-status-badge>`, row actions are icon buttons at the far right. Add `mat-paginator` when there are more than 20 rows. |
| **Forms** | `mat-form-field appearance="outline"`, one column on mobile, two on desktop (`.form-grid`). Validation errors inline via `mat-error`. Required fields marked by Material. Actions at the bottom right: Cancel (`mat-button`) and Save (`mat-flat-button`). |
| **Panels** | `.card`: surface, 1px border, `--radius-md`, padding `--space-5`. Title in `h2`. The default container. Never nest panels. |
| **Boards** | `.site-board` (see §6.1): only for the facts a page is about. |
| **KPI tile** | `.kpi` with a `.text-label` label and a `.text-display` value. A KPI that counts work (pending approvals, defects) links to that work. |
| **Status** | Only `<app-status-badge [status]="…">`. Never colour statuses by hand. |
| **Dialogs** | `MatDialog`, max width 560px, title in `h2`, actions bottom right. Confirm dialog for every destructive action. |
| **Confirm dialog** | `ConfirmService.confirm({ title, message, confirmLabel, destructive })` from `shared/confirm-dialog/`. Returns `Observable<boolean>`. Title is a question ("Delete site?"), confirm label is the verb ("Delete"), `destructive: true` makes the button red. Cancel gets the initial focus. Never open the dialog component directly. |
| **Feedback** | `NotificationService` from `core/` (never `MatSnackBar` directly): `success()` closes after 3s, `error()` stays until dismissed. Failed HTTP requests already show an error through the interceptor, so don't add another (see `frontend/src/app/core/README.md`). Messages short, in sentence case, no exclamation marks. |
| **Empty state** | Centered icon (48px, muted) + one line + primary action when relevant. Never a blank table. |
| **Loading** | `mat-progress-bar` (indeterminate) at the top of the card, or skeleton rows. No full-page spinners. Pattern with signals: `frontend/src/app/core/README.md`. |
| **Errors** | Inline error card with a retry button inside the affected card; the global interceptor shows a snackbar. |
| **Dates** | Display `dd MMM yyyy` (e.g. `12 Nov 2026`); date ranges as `12–14 Nov 2026`. Money: `1.250,00 RON`. |

### 6.1 The site board (signature)
The board is the legal site identification board turned into a component. Use it for the fleet summary,
each site, "Needs your action" and the header of a detail page. Markup:
```html
<section class="site-board" aria-labelledby="pipera-title">
  <header class="site-board-band"><h2 id="pipera-title">Pipera Business Park</h2><span class="text-label">Site</span></header>
  <div class="site-board-body"><span class="site-board-num text-display">112%</span> of budget spent</div>
  <dl class="site-board-fields">
    <div><dt>Budget</dt><dd class="num">20.000,00 RON</dd></div>
    <div><dt>Spent</dt><dd class="num">22.480,00 RON</dd></div>
    <div><dt>Ends</dt><dd>31 Mar 2027</dd></div>
  </dl>
</section>
```
Rules: blue band with the title, one big wide numeral, labelled fields over the 2px ink rule. At most one
numeral per board. No icons in the band. On phones a board is full width.

### 6.2 The fleet network (dashboard map)
A metro-style diagram on the dashboard: the **Main depot** is the interchange, each active site is a station
with its machine count, lines bend only at 45 and 90 degrees, and a transfer in transit is an amber marker on its line
(with "arrives 2 Dec" next to it). It is an SVG inside a board titled "Fleet network"; stations link to the
site, the transfer marker links to the transfer. Data comes from locations and transfers (#114, #119). It complements
the geographic map page (#130), it does not replace it. Keep it readable at 390px: stack the stations vertically on one line there.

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
- [ ] Destructive actions go through `ConfirmService`; feedback goes through `NotificationService`; no extra message for failed HTTP requests
- [ ] Looks right at 375px and 1440px widths and in dark mode (`document.documentElement.dataset['theme']='dark'`)
- [ ] Boards only for the page's key facts; panels for the rest; no nested panels; no decorative icon tiles
- [ ] Targets at least `--target-min` on site-role pages; numbers tabular and not animated
- [ ] Reused `shared/` components. A new reusable component goes in `shared/` (and gets mentioned in this guide and shown on the dev-only `/dev/ui-kit` page)
- [ ] Playwright spec updated
