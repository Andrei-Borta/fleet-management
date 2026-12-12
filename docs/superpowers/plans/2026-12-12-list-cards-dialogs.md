# List cards and edit dialogs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the list tables with a shared toolbar and wide row cards (machine illustrations, snapshot mini maps), and give every edit dialog and form page one side-by-side style with a click-to-place location picker.

**Architecture:** Five shared pieces in `frontend/src/app/shared/` (list toolbar, row card, mini map + its snapshot renderer, edit frame, location picker), each built test-first through its first real page, then the remaining pages move onto them. Frontend only; the API already returns everything (`boundary` on locations and sites, latest positions per machine). Sorting, filtering and paging stay on the client.

**Tech Stack:** Angular 20 (standalone, signals), Angular Material M3, MapLibre GL 4.7 (already a dependency), Playwright (the only frontend test runner; API calls are mocked with `page.route`).

**Spec:** `docs/superpowers/specs/2026-12-12-list-pages-dialogs-design.md`

## Global Constraints

- Branch `feat/list-cards-dialogs` (from `main` after #173). One issue, one PR with `Closes #N`. No AI attribution anywhere.
- STYLE_GUIDE: tokens only (no hex/rgb/px font sizes in component styles; the map palette in `map-theme.ts` is the one exception), `<app-page-header>`, `<app-status-badge>`, `<app-equipment-image>`, no inline `style=`, new global CSS only under `src/styles/`, §6.7 interaction rules, 44px targets under 600px, AA contrast, dark mode.
- Cards follow the guide's card recipe: surface, 1px `--color-border-soft` border, `--radius-md`, no resting shadow; hover changes the border to `--color-border`.
- Keep every existing `data-testid` whose element survives and the accessible names of filters ("Type", "Status", "Location", "Site", "View", "Equipment type"), search ("Search by name…"), actions ("Approve reservation 1", "Archive site", "Save depot", …) and dialog fields ("Latitude", "Longitude").
- Lists: `ul` with `aria-label` equal to the old table's name ("Equipment", "Sites", "Locations", "Reservations", "Transfers"); one `li` per item; 20 items per page with `mat-paginator` when there are more than 20.
- Mini maps refresh every `MINI_MAP_REFRESH_MS = 30_000`; the full map page keeps its 5 s refresh.
- Map tiles stay stubbed in e2e (`stubMapTiles`, applied by the shared fixture).
- Done = `npm run lint`, `npm run build`, full `npx playwright test` green, plus a visual check at 375 px and 1440 px in light and dark.

## Review Focus

1. **More than 16 site or location cards on one page** — every card still shows a map (no blank WebGL canvases). Test in Task 2.
2. **A site or depot with no coordinates or no boundary** — the card shows a framed placeholder or a centred map, never an empty box or an error. Tests in Tasks 2 and 3.
3. **Map style or tiles fail to load** — mini maps fall back to the outline-and-dots drawing within 8 s; the list stays usable. Test in Task 2.
4. **Pressing a row action inside a card that is a link** (approve, reject, edit depot) — the action runs and the page does not navigate. Test in Task 4.
5. **Typing an invalid latitude or longitude in a dialog with a picker** — the pin stays where it was, the field shows its existing error, nothing throws. Test in Task 6.

---

### Task 1: List toolbar and row card, on the Equipment page

**Files:**
- Create: `frontend/src/app/shared/list-toolbar/list-toolbar.ts`, `frontend/src/app/shared/list-toolbar/sort.ts`, `frontend/src/app/shared/row-card/row-card.ts`
- Modify: `frontend/src/styles.scss` (or a new partial under `src/styles/` imported there) for `.chip-field`, `.row-list`, stretched-link rule; `frontend/src/app/features/equipment/equipment.page.{ts,html,scss}`
- Test: `frontend/e2e/equipment.spec.ts`

**Interfaces:**
- Produces:
  - `ListToolbar` (`app-list-toolbar`): `search = model<string | null>(null)` (no search box when null), `searchLabel = input('Search by name')`, `count = input<string>('')` (shown with `data-testid="list-count"`), `sortOptions = input<SortOption[]>([])` (no sort menu when empty), `sort = model<string>('')`. Projects filter chips through `<ng-content select="[toolbarFilter]">`. Search is a `matInput` with a leading search icon; the debounce stays in the page (`debounced()` as today).
  - `SortOption { value: string; label: string }` and `sortItems<T>(items: readonly T[], key: (item: T) => string | number | null, direction: 'asc' | 'desc'): T[]` in `sort.ts` (nulls last in both directions; strings by `localeCompare`).
  - Filter chips are `<mat-form-field toolbarFilter class="chip-field" appearance="outline" subscriptSizing="dynamic">` around a `mat-select` with the same `mat-label` as today, so they keep `role="combobox"` and their names. `.chip-field` makes it a 36 px pill (44 px under 600 px) with the active value shown.
  - The sort menu is a `chip-field` `mat-select` labelled "Sort by" (`data-testid="list-sort"`).
  - `RowCard` (`app-row-card`): slots `[rowMedia]`, default (body), `[rowAside]`; `link = input<unknown[] | string | null>(null)`, `linkLabel = input('')`. With a link, the title is an `<a>` whose `::after` covers the card (stretched link); anything in `[rowAside]` sits above it (`position: relative; z-index: 1`). Grid `132px 1fr auto`, min-height 104 px, media 132×84; under 600 px media becomes a 64×48 thumbnail beside the title and facts wrap below.
  - `.row-list` global class for the `ul` (grid, `gap: var(--space-2)`, no bullets).

- [ ] **Step 1: Rewrite the first test in `equipment.spec.ts` for cards**

Test `lists, sorts and filters the fleet` with the same three machines:
```ts
const list = page.getByRole('list', { name: 'Equipment' });
const rows = list.getByRole('listitem');
await expect(rows).toHaveCount(3);
await expect(rows.first().getByText('Available')).toBeVisible();
await expect(rows.first()).toContainText(/1\.250,00\s+RON/);
await expect(rows.first().getByRole('link', { name: 'Crawler excavator' })).toBeVisible();
await expect(page.getByTestId('list-count')).toHaveText('3 machines');
await page.getByRole('combobox', { name: 'Sort by' }).click();
await page.getByRole('option', { name: 'Engine hours' }).click();
await expect(rows.first()).toContainText('Crawler excavator'); // 120 h, highest first
await page.getByRole('combobox', { name: 'Type' }).click();
await page.getByRole('option', { name: 'Excavator' }).click();
await expect(rows).toHaveCount(2);
await expect(page.getByTestId('list-count')).toHaveText('2 of 3 machines');
// status filter, "No equipment matches these filters." and "Clear filters" as before
```
Add `searches by serial number`: serials `EXC-1`, `CRA-2`; typing `cra` in `getByRole('textbox', { name: /Search by name/ })` leaves one row, "Tower crane".
Add `shows the next service on the card`: a machine with `service_interval_days: 30`, `last_service_at` 34 days ago shows `Service overdue 4 days`; one due in 18 days shows `Service in 18 days`.
Update every other `table`/`tbody tr`/`columnheader` locator in the file to the list/listitem form.

- [ ] **Step 2: Run it, watch it fail**

Run: `cd frontend && npx playwright test e2e/equipment.spec.ts`
Expected: FAIL — no list named "Equipment".

- [ ] **Step 3: Build `sort.ts`, `ListToolbar`, `RowCard` and the global styles as in Interfaces**

- [ ] **Step 4: Move the Equipment page onto them**

Drop `MatTableDataSource`/`MatSort`; `visible = computed(...)` = filter → `sortItems` → page slice (`pageIndex`, 20). Search matches name or `serial_no`. Sort options: `name` "Name" (asc), `status` "Status" (asc, order available, reserved, in_service, defective, retired), `service` "Next service" (asc by `serviceDueInDays`, nulls last), `hours` "Engine hours" (desc). Default `name`. Count text: `"N machines"` or `"M of N machines"`. Card: media `<app-equipment-image [type] size="thumb">` scaled to the media box; title link to `/equipment/:id`; subtitle `serial_no` in `.serial`; facts: location name (or "Not assigned"), engine hours, next service text (`.late` class when overdue); aside: status badge, `hourly_cost` as `1.250,00 RON/h`. Keep the four filters as chips and the existing empty, loading and error states.

- [ ] **Step 5: Run the equipment specs and the style spec**

Run: `npx playwright test e2e/equipment.spec.ts e2e/style.spec.ts e2e/locations.spec.ts`
Expected: PASS (locations.spec's equipment-table assertions updated to the list form in this step).

- [ ] **Step 6: Commit** — `feat(ui): list toolbar and row cards on equipment`

---

### Task 2: Snapshot mini maps, on the Sites page

**Files:**
- Create: `frontend/src/app/shared/mini-map/mini-map-renderer.ts`, `frontend/src/app/shared/mini-map/mini-map.ts`, `frontend/src/app/shared/mini-map/map-attribution.ts`
- Modify: `frontend/src/app/features/sites/sites.page.{ts,html,scss}`, `frontend/src/app/features/locations/locations.models.ts` (add `boundary?: number[][] | null` to `Location`)
- Test: `frontend/e2e/sites.spec.ts`

**Interfaces:**
- Consumes: `ListToolbar`, `RowCard`, `sortItems` (Task 1); `BASE_STYLE`, `applyQuietTheme`, `QUIET` from `features/map/map-theme.ts`; `MapService.latestPositions()`; `ThemeService`.
- Produces:
  - `MiniMapScene { ring: number[][] | null; center: [number, number] | null; dots: MiniMapDot[] }`, `MiniMapDot { lng: number; lat: number; status: EquipmentStatus; offline: boolean }`.
  - `MiniMapRenderer` (root service): `render(scene: MiniMapScene, mode: 'light' | 'dark'): Promise<string | null>`. One hidden MapLibre map (off-screen fixed container 264×168, `preserveDrawingBuffer: true`, `interactive: false`, no attribution control, `pixelRatio` 2), a FIFO queue processed one scene at a time; frame to the ring's bounds (padding 12) or to `center` at zoom 15; ring as fill (primary, opacity 0.14) + dashed line layers; dots as a `circle` layer (radius 5, white stroke 2; offline: white fill with `--status-retired-dot`-equivalent stroke from `QUIET`); wait for `idle`, return `canvas.toDataURL('image/png')`. Cache by `JSON.stringify(scene with coordinates rounded to 5 decimals) + mode`. Returns `null` when the style errors or `idle` has not fired within 8 000 ms (and keeps serving later scenes).
  - `MiniMap` (`app-mini-map`): inputs `scene: MiniMapScene`, `label: string` (the image alt, e.g. "Map of Dambovita Bridge with 4 machines"). Shows `<app-skeleton>` until ready, then `<img data-testid="mini-map-image">`; on `null` shows an inline SVG fallback (`data-testid="mini-map-fallback"`: ring and dots projected into the box, `--color-surface-alt` background, primary ring); when `ring` and `center` are both null shows a placeholder icon `location_off` with "No location yet" (`data-testid="mini-map-empty"`). Re-renders when `scene` or the theme changes.
  - `MapAttribution` (`app-map-attribution`): one muted line under any list with mini maps: "Maps © OpenFreeMap © OpenMapTiles © OpenStreetMap contributors", with links; `data-testid="map-attribution"`.
  - `MINI_MAP_REFRESH_MS = 30_000` exported from `mini-map.ts`.

- [ ] **Step 1: Rewrite `sites.spec.ts` list tests for cards and add the mini-map tests**

Existing list tests: `getByRole('table', { name: 'Sites' })` → `getByRole('list', { name: 'Sites' })`, rows → listitems; archive/restore, "Include archived" radio, `site-archived`, empty states unchanged.
New tests (positions mocked at `**/api/v1/logistics/positions/latest`):
```ts
test('each site card shows its area and machines as a map picture', ...)
  // 2 sites with boundary + 3 positions on site 1's location
  await expect(rows.first().getByTestId('mini-map-image')).toHaveAttribute('src', /^data:image\/png/);
  await expect(rows.first().getByRole('img', { name: /3 machines/ })).toBeVisible();
  await expect(page.getByTestId('map-attribution')).toBeVisible();
test('twenty site cards all get a map picture', ...)
  // 20 sites with boundaries; every mini-map-image has a data: src (Review Focus 1)
test('a site without coordinates shows a placeholder', ...)
  // lat/lng/boundary null → mini-map-empty visible, no mini-map-image (Review Focus 2)
test('falls back to an outline when the map style cannot load', ...)
  // page.unroute + route '**/tiles.openfreemap.org/**' → abort; mini-map-fallback visible within 10 s (Review Focus 3)
test('redraws the map pictures in dark mode', ...)
  // read src, click theme-toggle, expect src to change
test('sorts sites by budget', ...)
  // Sort by → "Budget" puts the larger budget first
```
Card facts asserted in the first test: address, `"3 machines on site"`, the date range from `formatDateRange`, budget `/29\.000,00\s+RON/`.

- [ ] **Step 2: Run, watch it fail**

Run: `npx playwright test e2e/sites.spec.ts`
Expected: FAIL — no list named "Sites".

- [ ] **Step 3: Build `MiniMapRenderer`, `MiniMap`, `MapAttribution` as in Interfaces**

- [ ] **Step 4: Move the Sites page onto the shared pieces**

Load positions with the sites (`latestPositions()`), then every `MINI_MAP_REFRESH_MS` (stop on destroy); group by `location_id`. Scene: `ring = site.boundary`, `center = [lng, lat]` when set. Card: media mini map; title link to `/sites/:id`; subtitle address; facts: machines on site, date range with the existing progress/used-budget figure as a thin bar; aside: status badge (active/archived) and budget. The active/archived radio group stays, restyled as a chip-style segmented control in the toolbar (keeps `role="radiogroup"` "Sites shown"). Search by name or address. Sort options: `name` "Name" (asc), `start` "Start date" (asc), `budget` "Budget" (desc).

- [ ] **Step 5: Run the site specs**

Run: `npx playwright test e2e/sites.spec.ts e2e/site-map.spec.ts`
Expected: PASS

- [ ] **Step 6: Commit** — `feat(ui): site cards with snapshot mini maps`

---

### Task 3: Locations page

**Files:**
- Modify: `frontend/src/app/features/locations/locations.page.{ts,html,scss}`
- Test: `frontend/e2e/locations.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–2.

- [ ] **Step 1: Update `locations.spec.ts`** — `table 'Locations'` → `list 'Locations'`; `tbody tr`/`row` → listitems; `add-depot`, `Edit site` link, dialog tests unchanged. Add `a depot card shows its parked machines`: depot with boundary + 4 positions with that `location_id` → card shows `"4 machines parked"`, its `mini-map-image` alt contains `4 machines`, and an "Edit depot" button; a site location card shows the `Edit site` link and no Edit depot button. Add `a depot without a boundary is centred on its coordinates`: `boundary: null`, lat/lng set → `mini-map-image` still rendered (Review Focus 2).

- [ ] **Step 2: Run, watch it fail** — `npx playwright test e2e/locations.spec.ts` → FAIL (no list).

- [ ] **Step 3: Move the page onto the shared pieces.** Scene from `location.boundary` / lat-lng + positions at that location. Facts: address, kind, machines here ("N machines parked" for depots, "N machines on site" for sites); aside: kind badge text and the row action (Edit depot button opening the dialog; for sites the `Edit site` link). Filter chip "Kind" (All / Depots / Sites); search by name or address; sort `name` "Name", `kind` "Kind". Positions refresh every `MINI_MAP_REFRESH_MS`. Attribution line under the list.

- [ ] **Step 4: Run** — `npx playwright test e2e/locations.spec.ts` → PASS.

- [ ] **Step 5: Commit** — `feat(ui): location cards with mini maps`

---

### Task 4: Reservations and the transfers inbox

**Files:**
- Modify: `frontend/src/app/features/reservations/reservations.page.{ts,html,scss}`, `frontend/src/app/features/transfers/transfers-inbox.{ts,html}`
- Test: `frontend/e2e/reservations.spec.ts`, `frontend/e2e/transfers.spec.ts`, `frontend/e2e/reservations-integration.spec.ts` (locators only)

**Interfaces:**
- Consumes: Task 1. Produces: `PeriodBar` is not a component — a `.period-bar` global class (track + fill showing elapsed share of the date range; full when ended, empty when not started).

- [ ] **Step 1: Update the specs.** Rows → `getByRole('list', { name: 'Reservations' }).getByRole('listitem')`; `getByRole('cell', { name: 'Bridge' })` → `toContainText('Bridge')` on the item; transfers `td.mat-column-route` → the item's `getByTestId('transfer-route')`. Tabs, "Approve reservation 1", conflicts dialog, paging ("Next page") unchanged. Add `approving from a card does not open the reservation`: click "Approve reservation 1" → the approve request is sent and `page` URL is still `/reservations` (Review Focus 4). Add `sorts reservations by machine`.

- [ ] **Step 2: Run, watch them fail** — `npx playwright test e2e/reservations.spec.ts e2e/transfers.spec.ts` → FAIL.

- [ ] **Step 3: Move both onto cards.** Reservation card: media machine illustration (type from the loaded equipment list; `generic` when unknown); title = machine name (no link: there is no reservation detail page, so no stretched link); facts: site, `formatDateRange`, `.period-bar`; aside: status badge + the existing approve/reject/cancel buttons with their names. The tabs stay; the toolbar (site chip, search by machine or site, sort `start` "Start date" asc / `machine` "Machine" / `site` "Site") sits under them. Transfer card: illustration, machine name, `from → to` (`data-testid="transfer-route"`), date, status + existing actions; sort `date` "Date".

- [ ] **Step 4: Run** — `npx playwright test e2e/reservations.spec.ts e2e/transfers.spec.ts e2e/reservations-integration.spec.ts e2e/demo-flow.spec.ts` → PASS.

- [ ] **Step 5: Commit** — `feat(ui): reservation and transfer cards`

---

### Task 5: Calendar and map page toolbars

**Files:**
- Modify: `frontend/src/app/features/calendar/calendar.page.{html,scss}`, `frontend/src/app/features/map/map.page.{html,scss}`
- Test: `frontend/e2e/calendar.spec.ts`, `frontend/e2e/map.spec.ts`

- [ ] **Step 1: Add assertions** — calendar: the "View", "Equipment type" and site selects are inside `app-list-toolbar` (`page.locator('app-list-toolbar').getByRole('combobox', { name: 'View' })`) and the timeline's machine column shows `app-equipment-image` per row; map: "Type", "Status", "Location" and the "Offline only" switch are inside `app-list-toolbar`, `map-count` still shows the count.

- [ ] **Step 2: Run, watch them fail** — `npx playwright test e2e/calendar.spec.ts e2e/map.spec.ts` → FAIL.

- [ ] **Step 3: Wrap the existing controls in `<app-list-toolbar>`** as chip fields (no search, no sort; `count` empty on the calendar, the machine count on the map page keeps `data-testid="map-count"`). The Offline switch becomes a chip-styled `mat-slide-toggle` (role stays `switch`). Calendar machine column: thumbnail + name + serial, card-like row styling; timeline cells untouched.

- [ ] **Step 4: Run** — `npx playwright test e2e/calendar.spec.ts e2e/calendar-integration.spec.ts e2e/map.spec.ts` → PASS.

- [ ] **Step 5: Commit** — `feat(ui): toolbar chips on the calendar and map`

---

### Task 6: Edit frame and location picker, on the depot dialog

**Files:**
- Create: `frontend/src/app/shared/edit-frame/edit-frame.ts`, `frontend/src/app/shared/edit-frame/edit-dialog-config.ts`, `frontend/src/app/shared/location-picker/location-picker.ts`
- Modify: `frontend/src/app/features/locations/depot-dialog.ts`, `frontend/src/app/features/locations/locations.page.ts` (open with the new config), global styles for `.edit-dialog-panel`
- Test: `frontend/e2e/locations.spec.ts`

**Interfaces:**
- Produces:
  - `EditFrame` (`app-edit-frame`): inputs `icon = input('')`, `equipmentType = input<string | null>(null)` (shows the machine thumbnail instead of the icon), `heading = input.required<string>()`, `subtitle = input('')`, `page = input(false)`. In dialog mode the heading is `<h2 mat-dialog-title>` (keeps the dialog's accessible name), the body is `mat-dialog-content`, a close icon button (`aria-label="Close"`, `mat-dialog-close`). Slots: default (fields, grouped in `<section class="edit-section"><h3>…</h3>…</section>`), `[editMap]` (right column; when absent the frame is one column), `[editActions]` (footer bar pinned at the bottom, `--color-surface-alt`, actions right). In page mode it renders as a `.card` with the same header, columns and a sticky footer.
  - `editDialogConfig<D>(data: D, wide: boolean): MatDialogConfig<D>` → `width: wide ? '920px' : '560px'`, `maxWidth: '100vw'`, `panelClass: 'edit-dialog-panel'`, `autoFocus: 'first-tabbable'`. Under 600 px `.edit-dialog-panel` is full screen and the map column stacks above the fields (240 px tall).
  - `LocationPicker` (`app-location-picker`, `data-testid="location-picker"`): inputs `lat: number | null`, `lng: number | null`; output `picked: { lat: number; lng: number }` rounded to 6 decimals. Live MapLibre map with `BASE_STYLE` + `applyQuietTheme` (follows the theme), zoom control, scroll zoom off, a draggable amber pin; click moves the pin and emits; drag end emits. Input changes move the pin only when both values are finite and in range; with no value it centres on Bucharest `[26.1025, 44.4268]` zoom 11 and shows no pin until the first click. A hint chip "Click the map to move the pin".

- [ ] **Step 1: Add tests to `locations.spec.ts`**
```ts
test('placing the depot pin fills the coordinates', ...)
  // open Add depot; click the centre of getByTestId('location-picker');
  // Latitude/Longitude spinbuttons now have values with up to 6 decimals; Save depot sends them
test('typed coordinates move the pin and invalid ones do not', ...)
  // edit depot at 44.4095/26.2018; type latitude 95 → "Enter -90 to 90 with up to 6 decimal places." shown,
  // no page error (page.on('pageerror') collects none) (Review Focus 5)
test('the depot dialog uses the side-by-side layout', ...)
  // dialog has heading "Edit depot", the picker is to the right of the Name field at 1440 px
  // (boundingBox().x of picker > Name field's), and stacked above it at 375 px
```
Keep the existing depot dialog tests (validation messages, "Save depot", conflicts) unchanged.

- [ ] **Step 2: Run, watch them fail** — `npx playwright test e2e/locations.spec.ts` → FAIL.

- [ ] **Step 3: Build `EditFrame`, `editDialogConfig`, `LocationPicker`**

- [ ] **Step 4: Move the depot dialog onto them** — icon `warehouse`, heading "Add depot"/"Edit depot", subtitle "Where machines are parked between jobs"; sections "Details" (name, address) and "Coordinates" (lat, lng + hint "Set by the pin on the map; type here to fine-tune."); picker in `[editMap]`; Cancel + "Save depot" AsyncButton in `[editActions]`; open with `editDialogConfig(data, true)`.

- [ ] **Step 5: Run** — `npx playwright test e2e/locations.spec.ts` → PASS.

- [ ] **Step 6: Commit** — `feat(ui): edit frame and location picker on the depot dialog`

---

### Task 7: The other dialogs

**Files:**
- Modify: `frontend/src/app/features/calendar/event-dialog.ts` (+ opener in `calendar.page.ts`), `frontend/src/app/features/maintenance/intervention-dialog.ts` (+ opener in `maintenance-board.ts`), `frontend/src/app/features/users/change-user-role-dialog.ts`, `frontend/src/app/features/users/create-user-dialog.{ts,html}` (+ openers in `users.page.ts`), `frontend/src/app/features/transfers/transfer-request-dialog.{ts,html}` (+ opener in `equipment-detail.page.ts`)
- Test: `frontend/e2e/calendar.spec.ts`, `maintenance-board.spec.ts`, `users.spec.ts`, `transfers.spec.ts`

- [ ] **Step 1: Add one assertion per dialog** that it renders the frame: `dialog.locator('app-edit-frame')` visible and its heading as today ("Add user", "Change role", "Request transfer", "Parts and labour", the calendar event title). Event dialog and transfer request show the machine thumbnail (`dialog.locator('app-equipment-image')`).

- [ ] **Step 2: Run, watch them fail** — `npx playwright test e2e/calendar.spec.ts e2e/maintenance-board.spec.ts e2e/users.spec.ts e2e/transfers.spec.ts` → FAIL.

- [ ] **Step 3: Move each dialog into `<app-edit-frame>`** with `editDialogConfig(data, false)`. Icons: event → machine thumbnail; intervention `build`; change role `badge`; add user `person_add`; request transfer → machine thumbnail. The event dialog is read-only: no `[editActions]` save, just Close. Fields keep their labels, validation and buttons.

- [ ] **Step 4: Run** the same specs → PASS.

- [ ] **Step 5: Commit** — `feat(ui): one dialog style everywhere`

---

### Task 8: The three form pages

**Files:**
- Modify: `frontend/src/app/features/equipment/equipment-form.page.{ts,html}`, `frontend/src/app/features/sites/site-form.page.{ts,html}`, `frontend/src/app/features/reservations/reservation-form.page.{ts,html}`
- Test: `frontend/e2e/equipment.spec.ts`, `sites.spec.ts`, `reservation-form.spec.ts`, `reservation-form-integration.spec.ts`

- [ ] **Step 1: Add tests** — each form page renders `app-edit-frame` in page mode with its heading ("Add equipment"/"Edit equipment", "Add site"/"Edit site", "New reservation"); the equipment form header shows the machine thumbnail for the selected type and updates when the type changes; the site form has a `location-picker` and clicking it fills Latitude/Longitude, then Save sends them.

- [ ] **Step 2: Run, watch them fail** — `npx playwright test e2e/equipment.spec.ts e2e/sites.spec.ts e2e/reservation-form.spec.ts` → FAIL.

- [ ] **Step 3: Move each page into `<app-edit-frame [page]="true">`.** Sections — equipment: "Machine" (name, type, serial), "Costs and hours" (hourly cost, engine hours), "Service" (intervals, last service), "Location"; site: "Site" (name, address), "Schedule and budget", "Coordinates" with the picker in `[editMap]`; reservation: keep its current steps/fields in sections "Machine", "Site and dates", "Notes". Save and Cancel move into the sticky `[editActions]` footer with their current labels.

- [ ] **Step 4: Run** the same specs plus `e2e/reservation-form-integration.spec.ts e2e/demo-flow.spec.ts` → PASS.

- [ ] **Step 5: Commit** — `feat(ui): form pages in the edit frame`

---

### Task 9: Style guide, UI kit, full verification

**Files:**
- Modify: `docs/STYLE_GUIDE.md` (§6 table: "Tables" row becomes "Lists" — toolbar + row cards; "Dialogs" row: `app-edit-frame`, 560 px, 920 px with a map; new rows for mini map and location picker; "Shell and list patterns": replace table-card text), `frontend/src/app/dev/ui-kit.page.ts`
- Test: `frontend/e2e/ui-kit.spec.ts`

- [ ] **Step 1: Add to `ui-kit.spec.ts`** that the kit shows `app-list-toolbar`, `app-row-card`, `app-mini-map` and `app-edit-frame`.
- [ ] **Step 2: Run, watch it fail** — `npx playwright test e2e/ui-kit.spec.ts` → FAIL.
- [ ] **Step 3: Add the four pieces to the UI kit page and update the style guide.**
- [ ] **Step 4: Full checks**

Run: `cd frontend && npm run lint && npm run build && npx playwright test`
Expected: lint clean; build succeeds (initial-bundle budget warning was pre-existing; MapLibre stays in lazy chunks: the initial bundle is no larger than on `main`, about 680 kB); all specs pass.

- [ ] **Step 5: Visual check** in the browser pane against the dev backend: Equipment, Sites, Locations, Reservations, Calendar, Map, the depot dialog and the site form at 1440 px and 375 px, light and dark. Fix anything off before committing.
- [ ] **Step 6: Commit** — `docs(ui): lists, mini maps and edit frame in the style guide`

---

## Self-review notes

- Spec coverage: toolbar + cards (T1–T4), mini maps with snapshots and fallback (T2–T3), calendar machine column and toolbar (T5), map filters (T5), dialogs side by side with picker (T6–T7), form pages (T8), phones (T1 card stacking, T6 dialog stacking, T9 visual check), Users/Costs untouched, style guide (T9).
- MapLibre stays out of the initial bundle: import `maplibre-gl` statically as `fleet-map.ts` does. Every page that uses the mini map or picker is a lazy route, so it lands in lazy chunks; Task 9's build check confirms the initial bundle did not grow.
