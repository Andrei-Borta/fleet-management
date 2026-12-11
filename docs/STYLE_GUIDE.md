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

| Token                     | Light     | Dark      | Use                                          |
| ------------------------- | --------- | --------- | -------------------------------------------- |
| `--color-brand`           | `#0B3D91` | `#8FB0EA` | Links, info, focus ring in light             |
| `--color-brand-soft`      | `#E7EEFA` | blue 18%  | Info tint                                    |
| `--color-primary`         | `#E0A100` | `#E0A100` | Amber: the action colour, notification count |
| `--color-primary-outline` | `#E2C781` | `#7A601A` | Border of the outlined primary button        |
| `--color-primary-wash`    | `#FFFAF0` | amber 8%  | Hover fill of the outlined primary button    |
| `--color-primary-soft`    | `#FFF4D6` | amber 14% | Active nav item, soft amber highlight        |
| `--color-primary-text`    | `#8A6200` | `#F0B429` | Amber text and icons (AA on surface)         |
| `--color-on-primary`      | `#111418` | `#111418` | Text on amber (always dark, never white)     |

### 3.2 Neutrals

| Token                                       | Light                                         | Dark                                          | Use                                               |
| ------------------------------------------- | --------------------------------------------- | --------------------------------------------- | ------------------------------------------------- |
| `--color-bg`                                | `#ECEEF1`                                     | `#090B0D`                                     | Canvas behind the islands                         |
| `--color-surface`                           | `#FFFFFF`                                     | `#121519`                                     | Islands, cards, tables, dialogs, sidebar, top bar |
| `--color-surface-alt`                       | `#F4F5F7`                                     | `#1A1E23`                                     | Table header, icon wells, filter fields           |
| `--color-surface-hover`                     | `#F7F8F9`                                     | `#171A1F`                                     | Row and item hover                                |
| `--color-border` / `-soft`                  | `#E3E6EA` / `#EEF0F2`                         | `#262A30` / `#1E2227`                         | Island and card outlines / rules inside cards     |
| `--color-text` / `-2` / `-muted` / `-faint` | `#111418` / `#2B3038` / `#5E6570` / `#8B929C` | `#E9EBEE` / `#D3D7DC` / `#9AA1AB` / `#6F7680` | Text levels                                       |
| `--color-selection`                         | `#CFDCF5`                                     | `#23406F`                                     | Text selection                                    |

### 3.3 Feedback and focus

`--color-success` `#1E7A4C`/`#6FCF9A`, `--color-warning` `#B45309`/`#F0A640`, `--color-danger` `#C62828`/`#FF7B72`,
`--color-info` `#0B3D91`/`#7FB3F0` (light/dark, all at least 4.5:1 on the surface).
Focus ring: `--color-focus-ring` (blue in light, amber in dark).

### 3.4 Status (fixed map, used ONLY through `<app-status-badge>` and the fleet status card)

The badge is a neutral pill (border, `--color-text-2`) and the colour is only in its dot
(`--status-<tone>-dot`). `-fg` is for text that must name the status, `-bg` for soft fills.

| Status                             | Tokens                                      | Meaning                                                                                        |
| ---------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `available`                        | `--status-available-fg/bg/dot` (green)      | Free to reserve                                                                                |
| `reserved`                         | `--status-reserved-fg/bg/dot` (blue)        | Booked on an approved reservation                                                              |
| `in_service`                       | `--status-service-fg/bg/dot` (burnt orange) | In the workshop. Label it **"In workshop"**, never "In service" (on site that means "working") |
| `defective`                        | `--status-defective-fg/bg/dot` (red)        | Open critical defect, blocked                                                                  |
| `retired`                          | `--status-retired-fg/bg/dot` (grey)         | Out of fleet                                                                                   |
| `planned` / `in_progress` / `done` | = pending / in_service / available          | Maintenance planned, underway, completed                                                       |
| `pending`                          | `--status-pending-fg/bg/dot` (amber soft)   | Request awaiting approval                                                                      |
| `approved`                         | = available                                 | Reservation approved                                                                           |
| `rejected` / `cancelled`           | = defective / retired                       | Reservation closed                                                                             |
| `active` / `inactive`              | = available / retired                       | Account sign-in enabled or disabled                                                            |
| `requested`                        | = pending                                   | Transfer awaiting approval                                                                     |
| `completed`                        | = available                                 | Transfer arrived at its destination                                                            |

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
- **Spacing:** 4px grid via `--space-1` (4px) to `--space-8` (48px).
- **Shape:** islands `--radius-island` (8px) with `--island-gap` (2px) between them; cards `--radius-md` (6px);
  controls `--radius-sm` (5px). 1px borders everywhere.
- **Elevation:** flat. `--shadow-1` is none; `--shadow-island` only on the shell islands; `--shadow-2` for menus and dialogs.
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
  <button mat-flat-button>Add equipment</button>
  <!-- the ONE primary action -->
</app-page-header>

<section class="filters-bar">… filters …</section>
<!-- optional -->

<section class="card">… table / content …</section>
```

- Order is always header → filters → content. Pages have no big title block: the header lives in the top bar.
- Dashboards use a 12-column grid of cards (`.dash-grid`, `.span-5` / `.span-7`).
- Equipment detail: the hero (§6.4) first, then a `mat-tab-group` inside a card.

## 6. Components

| Element             | Rule                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **Primary button**  | `mat-flat-button`, rendered **outlined**: `--color-primary-outline` border, amber icon, `--color-primary-text` label, `--color-primary-wash` on hover. **Max one per view**, in the page header or bottom right of a form/dialog.                                                                                                                                                                                       |
| **Secondary**       | `mat-stroked-button`. Tertiary/cancel: `mat-button`. Destructive: `mat-flat-button` with class `danger`, always behind a confirm dialog.                                                                                                                                                                                                                                                                                |
| **Tables**          | `mat-table` full width inside a `.card` (no padding for a table-only card), header row on `--color-surface-alt` with `.text-caption` style, 52px rows, equipment rows start with the photo thumbnail, row hover uses `--color-surface-alt`, numbers right-aligned `.num`, status column uses `<app-status-badge>`, row actions are icon buttons at the far right. Add `mat-paginator` when there are more than 20 rows. |
| **Forms**           | `mat-form-field appearance="outline"`, one column on mobile, two on desktop (`.form-grid`). Validation errors inline via `mat-error`. Required fields marked by Material. Actions at the bottom right: Cancel (`mat-button`) and Save (`mat-flat-button`).                                                                                                                                                              |
| **Cards**           | `.card`: surface, 1px border, `--radius-md`, no shadow. The first `h2` (or a `.card-header` row) is the ruled header: a muted `.card-icon`, the title, optional controls on the right, a `--color-border-soft` rule below. No description line. Never nest cards.                                                                                                                                                       |
| **KPI / stat tile** | `.kpi.stat-tile` or `.stat-tile` in a `.stat-grid` (§6.3). A KPI that counts work (pending approvals, defects) links to that work.                                                                                                                                                                                                                                                                                      |
| **Status**          | Only `<app-status-badge [status]="…">`. Never colour statuses by hand.                                                                                                                                                                                                                                                                                                                                                  |
| **Equipment photo** | Only `<app-equipment-image [type]="…" size="thumb                                                                                                                                                                                                                                                                                                                                                                       | hero">` (§6.5). |
| **Dialogs**         | `MatDialog`, max width 560px, title in `h2`, actions bottom right. Confirm dialog for every destructive action.                                                                                                                                                                                                                                                                                                         |
| **Confirm dialog**  | `ConfirmService.confirm({ title, message, confirmLabel, destructive })` from `shared/confirm-dialog/`. Returns `Observable<boolean>`. Title is a question ("Delete site?"), confirm label is the verb ("Delete"), `destructive: true` makes the button red. Cancel gets the initial focus. Never open the dialog component directly.                                                                                    |
| **Feedback**        | `NotificationService` from `core/` (never `MatSnackBar` directly): `success()` closes after 3s, `error()` stays until dismissed. Failed HTTP requests already show an error through the interceptor, so don't add another (see `frontend/src/app/core/README.md`). Messages short, in sentence case, no exclamation marks.                                                                                              |
| **Empty state**     | Centered icon (48px, muted) + one line + primary action when relevant. Never a blank table.                                                                                                                                                                                                                                                                                                                             |
| **Loading**         | `mat-progress-bar` (indeterminate) at the top of the card, or skeleton rows. No full-page spinners. Pattern with signals: `frontend/src/app/core/README.md`.                                                                                                                                                                                                                                                            |
| **Errors**          | Inline error card with a retry button inside the affected card; the global interceptor shows a snackbar.                                                                                                                                                                                                                                                                                                                |
| **Dates**           | Display `dd MMM yyyy` (e.g. `12 Nov 2026`); date ranges as `12–14 Nov 2026`. Money: `1.250,00 RON`.                                                                                                                                                                                                                                                                                                                     |

### 6.3 Stat tiles

`.stat-tile` with an `.icon-chip.tone-<status>` (status colour at about 11% over the surface, icon in the dot
colour), a `.stat-label` and a neutral `.text-display` / `.stat-value` with an optional `.stat-unit`. Tiles sit
in a `.stat-grid`: 2×2 inside the hero, one row of four on medium screens, 2×2 again on phones.

### 6.4 The hero

`<app-equipment-hero [type] [name] [subtitle]>` (`shared/equipment-hero/`): photo, name and facts, stat tiles.
Slots: `[heroTags]` (status badge, "Top priority"), `[heroNote]` (the open problem with its one action),
`[heroFacts]` (`.hero-fact` items: location, engine hours, service) and `[heroStats]` (one `.stat-grid`).
The name is not a heading (the page title is the `h1`). Used on the dashboard (the top-priority machine:
critical defect, then defective, in service, most overdue service; else the KPIs alone) and on equipment detail.

### 6.5 Equipment photos

`frontend/public/equipment/<type>.webp` and `<type>-dark.webp` for excavator, crane, loader, bulldozer and
compactor, plus `generic` for any other type. `<app-equipment-image>` picks the file for the theme. Light
renders are cut out of a white studio and sit on `--photo-well`; dark renders are cut out with their contact
shadow. New types need both renders.

### 6.6 Fleet status card

Big "% ready to work", a thin split bar by status (`data-testid="fleet-status-bar"`, `role="img"` with a text
label), one row per equipment type with one soft cell per machine (links to the machine, tooltip with name and
status; defective cells are striped so it is not colour alone), then the status legend list with counts.

## 7. Copy and tone

English, sentence case ("Add equipment", not "Add Equipment"), short, verbs on buttons ("Approve", "Report defect").
Don't write "Click here". Use the same domain words everywhere: _equipment_, _site_, _reservation_, _defect_, _intervention_.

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
- [ ] One card recipe (ruled header, no description); no nested cards; outlined primary action
- [ ] Targets at least `--target-min` on site-role pages; numbers tabular
- [ ] Reused `shared/` components. A new reusable component goes in `shared/` (and gets mentioned in this guide and shown on the dev-only `/dev/ui-kit` page)
- [ ] Playwright spec updated

## Shell and list patterns

- **Sidebar:** collapsible to a 64px icon rail (`nav-collapse`) and resizable by dragging or with the arrow keys on its edge (`nav-resize`, 224–360px; double-click resets). Both are remembered in `localStorage`. On wide screens the account card (`user-menu`) sits at the bottom of the sidebar; on narrow screens it stays in the top bar.
- **Table cards:** `section.card.table-card` with optional `mat-tab-group.card-tabs` (count in an `aria-hidden` `.count-tag`), a `.toolbar` of `.compact-field` filters, then the table. Table cells have vertical padding so thumbnails never touch the row lines.
- **Machine cells:** `.machine-cell` with an `<app-equipment-image>` thumbnail, the name, and the serial in `.serial` (mono).
- **Row lists:** `ul.row-list` for short card lists (thumbnail, `.row-main` and `.row-sub`, status badge, `.row-when`). Overdue uses `.late`: neutral text with a red dot.
- **Card header links:** a quiet `.header-link` with a chevron at the right of `.card-header`, never a full button at the bottom of the card.
- **Row actions:** text buttons with `.compact` (30px): stroked for secondary, flat for the primary action.
- **Date ranges:** `formatDateRange()` from `shared/date-utils`, for example "18–22 Nov 2026" or "28 Nov – 03 Dec 2026".
