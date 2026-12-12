# List pages and edit dialogs: design

Project 2 of the UI redesign (after `2026-12-12-map-gps-design.md`). Status: draft for approval (builder check done).

## Intent

The list pages and edit screens are what the room looks at most during Demo 2 (13 Dec 2026), and
today they look like a default admin template: a row of boxed dropdowns over a plain table, and
dialogs that are a stack of fields (Edit depot even asks for raw latitude and longitude). The goal
is pages that feel like a finished product and make use of what we already have: the machine
illustrations and the new Quiet maps.

## Goals

- One list language everywhere: a **toolbar** (search, filter chips, a count, "Sort by") over
  **wide row cards** about 100 px tall.
- Row cards lead with a picture: the machine illustration for equipment, reservations and the
  calendar list; a **mini map** of the work area with machine dots for sites and locations.
- One **edit-dialog style** everywhere, in the "side by side" layout: icon + title header, fields
  in labelled sections on the left, a large map on the right when the thing has coordinates, a save
  bar pinned at the bottom. Coordinates are set by clicking or dragging a pin; the lat/lng fields
  stay for fine-tuning.
- Phones: rows stack (thumbnail beside the name, facts wrapping under it); dialogs go full screen
  with the map above the fields.

## Non-goals

- No change to what the pages do or to the API. Same data, same actions, same routes.
- The calendar timeline itself is not redesigned. There is no calendar list view today and none is
  added (builder's call): the calendar gets the new toolbar, and the timeline's sticky machine column
  gets the machine thumbnail and card styling.
- Users and Costs pages keep their tables (not in the request; builder's call). The transfers inbox
  sits inside Reservations, so it moves to row cards with the rest of that page.
- Maintenance and operations pages (projects 3 and 4).
- No cards/table switch: tables go away.

## Anti-goals

- Inconsistency between pages (the reason for shared pieces).
- Blank or flickering maps in lists (the reason for snapshots).
- Losing anything the old pages could do: every current filter, sort that matters, and action
  (approve, reject, cancel, archive, edit) must still be reachable, by keyboard too.

## Decisions (made with the user)

1. **Mini maps** for sites and locations (not new illustrations). Depots show their bays and how
   many machines are parked.
2. **Cards replace tables, with a "Sort by" menu** (no table toggle).
3. **Layout A, wide rows** (not a tile grid). Mockup: `.superpowers/brainstorm/1546-1797093815/content/lists-v2.html`.
4. **One dialog style**; the three full-page forms (equipment, site, reservation) stay pages but
   take the same look (no side panel; routes unchanged).
5. **Layout B, side by side** for dialogs. Mockup: `dialog-v1.html` in the same folder.
6. **Snapshot mini maps**: one hidden MapLibre map renders each card's map once to an image; images
   are cached and re-rendered on theme switch and on a slow refresh (~30 s), so any number of cards
   works without hitting the browser's ~16 WebGL-context limit.

## Approaches considered

- **Structure.** Shared components then migrate each page (picked) vs page-by-page restyle with
  shared CSS (faster per page, drifts across the pages and two kinds of form).
- **Mini maps.** Snapshots (picked) vs live maps created only while in view (live dots, but blank
  tiles while scrolling and heavy on phones) vs outline-only on a plain background (light, loses the
  real-place feel).
- **Edit screens.** One dialog style with forms kept as pages (picked) vs a right-side panel for all
  edits (modern, but routes, tests and back-button behaviour change).

## The parts

### Shared pieces (`frontend/src/app/shared/`)

- **List toolbar**: a search box (with icon, debounced like today), filter chips that open a menu
  (single choice, the active value shown in the chip with a clear "x"), a result count ("30
  machines", "12 of 30"), and a "Sort by" menu on the right. Wraps on narrow screens: search full
  width first, chips scroll horizontally, sort stays visible.
- **Row card**: three slots, media (132 px wide picture or mini map), body (title, mono subtitle
  such as serial or address, a facts line with icons), aside (status badge on top, one figure or the
  row's actions under it). The whole card is a link when the row opens a detail page; actions inside
  stop propagation. Hover lifts the border; `Press` feedback as per STYLE_GUIDE §6.7.
- **Mini map snapshot**: input = a ring (optional), a centre, dots (lng, lat, status/offline),
  size; output = an `<img>`. One hidden renderer map serves a queue; results cached by
  (ring, dots rounded, theme). Skeleton shimmer until the image is ready. If tiles fail, show the
  ring and dots on the Quiet land colour rather than nothing.
- **Edit dialog frame**: header (icon or machine illustration, title, one-line subtitle, close),
  sections with small uppercase labels, an optional right-hand map column, a pinned footer with
  Cancel and the primary AsyncButton. Phones: full screen, map stacked above the fields.
- **Location picker**: a Quiet map with a draggable pin; click moves the pin; lat/lng fields are
  two-way bound (6 decimals, same validators as today: `coordinate-validators.ts`).

### Pages

| Page | Media | Body facts | Aside | Sort by | Filters |
|---|---|---|---|---|---|
| Equipment | illustration | serial; location; engine hours; next service (warning colour when overdue) | status; hourly rate | name, status, next service, engine hours | type, status, location, search (name or serial) |
| Sites | mini map (area + machines) | address; machines on site; dates with a progress bar | Active/Archived; budget | name, start date, budget | active/archived, search |
| Locations | mini map (depots: bays) | address; kind; machines here | kind badge; edit action for depots | name, kind | kind, search |
| Reservations | machine illustration | machine; site; dates with a small period bar | status; approve/reject/cancel actions as today | start date, machine, site | tabs stay (All/Pending/…); site filter; search |
| Calendar (toolbar + machine column) | thumbnail in the machine column | machine name, serial | — | — (timeline order) | the existing three selects become chips |
| Transfers inbox (Reservations tab) | machine illustration | machine; from → to; date | status; approve/reject as today | date | as today |
| Map page | — | — | — | — | the three selects and "Offline only" become toolbar chips |

### Dialogs and forms in scope

Edit/Add depot (with location picker), calendar event, intervention (parts and labour), change user
role, add user, request transfer; and the equipment, site and reservation form pages (the site form
gets the location picker).

## Constraints

- STYLE_GUIDE: tokens only, `<app-page-header>`, `<app-status-badge>`, §6.7 interaction rules
  (skeletons, press, hold to confirm on destructive actions, AsyncButton on saves). Touch targets
  44 px on phones.
- Every page and flow keeps a Playwright spec; specs are updated, not deleted. Keep existing
  `data-testid`s where the element still exists (e.g. `equipment-search`, `equipment-type-filter`,
  `site-filter`, `show-archived`, `approve-reservation`, `add-depot`, `map-*`); keep accessible
  names of filters ("Type", "Status", "Location") so role-based tests keep working where possible.
- Map tiles stay stubbed in e2e (`stubMapTiles`); snapshot rendering must work with the stub style.
- Builds on branch `feat/map-gps` (PR #173): new branch from it, or from `main` once #173 is merged.
- Deadline 13 Dec 2026, 23:59. One issue, one PR. Everything in scope ships; there is no cut list
  (the user has the night and the full day). Order of work is the builder's.

## Left to the builder

- Exact component names and APIs, the snapshot queue and cache details, how the toolbar's filter
  chips are built (Material menu or select styled as a chip), animation details, and the order in
  which pages migrate.
