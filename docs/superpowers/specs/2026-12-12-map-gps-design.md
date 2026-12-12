# Styled maps, site map and live GPS demo data

Date: 2026-12-12 · Owner: Andrei Bortă · Deadline: 2026-12-13 23:59 (Demo 2)

## Intent

Demo 2 should feel like a real fleet system. Today the maps are plain OpenStreetMap images, positions
are a handful of static seeded points, and nothing moves. After this work:

- every map in the app wears our own theme, in light and dark;
- opening a site shows that site zoomed in, with only its machines moving around its real work area;
- a background script makes the whole fleet move with purpose, on real places around Bucharest and the A1;
- a machine whose GPS tracker is broken shows as offline at its last known position;
- machines parked at the depot sit in neat rows in the depot yard.

This is the first of four projects agreed with the owner (map and GPS → list pages and dialogs →
operations → maintenance). The others get their own design.

## Goals

1. **Theme "Quiet"** (picked from three live mockups): a subtle greyscale map in the spirit of Snazzy
   Maps' "Subtle Grayscale", built from our tokens, with a dark twin. Machines and status colours carry
   the meaning; the map steps back. Mockup palettes, the starting point (tune against the real app):
   - light: land `#f2f3f5`, water `#d5dce4`, parks `#e6ebe6`, buildings `#e4e6ea`, major roads `#ffffff`
     with `#d9dce1` casing, minor roads `#ffffff`, rail `#d0d3d8`, labels `#5e6570` on a `#f2f3f5` halo,
     boundaries `#c3c7cd`; POI icons hidden.
   - dark: land `#14171b`, water `#0c1014`, parks `#171c1a`, buildings `#1b1f24`, major roads `#2a2f36`
     with `#1f2329` casing, minor roads `#22262c`, rail `#2a2e34`, labels `#8b929c` on a `#14171b` halo,
     boundaries `#30353c`.
   The theme follows the app's light/dark switch live, like the markers do today.
2. **One map component, three places:** the fleet map page, the dashboard fleet map card, and a new map
   card on the site page. All three use the theme.
3. **Site map:** on the site page, a map card zoomed to the site's work area, outlined as a dashed amber
   polygon with a faint amber fill. It shows only the machines assigned to that site (their location is
   the site), moving live. Under it: "6 machines · 5 live · 1 offline".
4. **Live movement:** maps refresh positions every 5 seconds (today the map page polls every 30 s), and
   markers glide to their new position instead of jumping. Clicking a marker keeps today's popup and
   "view details" link.
5. **Offline trackers:** a machine whose latest position is older than 5 minutes is *offline*. It is
   drawn as a dashed grey ring at its last position, with "last seen HH:MM" in its popup and next to its
   name in any list. The map filters gain an "Offline" choice. The app does not store a "tracker fault"
   flag: offline is derived only from silence, the way a real broken tracker behaves (owner's decision).
6. **Depot rows:** machines whose location is the depot are drawn in a tidy grid of parking bays inside
   the depot yard (Bulevardul Theodor Pallady 50), not stacked on one point.
7. **Real-world seed:** a bigger, believable fleet with real model names (CAT 320, Komatsu PC210, Volvo
   EC220E, Volvo L90, Liebherr LTM 1090, Bomag BW 213, Komatsu D61, JCB 3CX…), matched to each site's
   work (cranes and excavators at Dambovita Bridge, compactors, dozers and graders on A1 Section 4,
   excavators and loaders at North Ring Road and Pipera). Each site gets a real work-area polygon on its
   actual location. One machine starts with a broken tracker (its last position is hours old).
8. **GPS simulator script:** one command, runs until stopped, meant to run in the background during the
   demo. Every 5 s it reports a new position for every live machine through the app's real API
   (`POST /api/v1/equipment/{id}/positions`), the way a tracker would. Options: which machines have a
   broken tracker (they stop reporting), the tick interval, and a speed multiplier.
9. **Movement with purpose,** by machine type, inside the site's polygon:
   - excavators work back and forth between a dig face and a spoil pile;
   - loaders shuttle between a pile and a truck spot;
   - compactors and dozers run parallel lanes;
   - graders run long passes along the site's long axis;
   - cranes barely move (small slewing offsets);
   - machines at the depot stay in their bays;
   - a machine on an approved transfer dated today drives the real road route between its from and to
     locations. When it arrives, the simulator completes the transfer through the API
     (the existing fleet-manager-only complete endpoint, `POST /api/v1/transfers/{transfer_id}/complete`), as a tracker's "arrived" signal
     would, so the machine's location becomes the destination and it moves to that site's map; then it
     parks in its destination's pattern. A transfer approved while the script runs sets off within a
     minute. Restarting the script mid-drive starts the drive again from the origin.

## Non-goals

- No Google Maps, no API keys, no paid tile service.
- No tracker-fault flag, tracker management screen or alerts for offline trackers.
- No geofencing rules, speed alerts, history playback or route replay.
- No change to how transfers or reservations change a machine's location in the app: completing a
  transfer stays the only way a location changes. The simulator uses that same completion on arrival.
- The other three projects (list pages and dialogs, operations, maintenance) are out of scope here.

## Anti-goals (would make this a failure even if it technically works)

- Machines wandering randomly, outside their site, or across the river: movement must look intentional.
- A map that fights the page: the dashboard and site cards must not trap scrolling (keep the `compact`
  behaviour from #171: no wheel zoom, no one-finger pan on phones).
- Dark mode showing a light map, or a theme that only looks right in one mode.
- The demo depending on the simulator: with the script stopped, every map still shows the last positions
  (and machines go offline after 5 minutes, which is correct).
- Breaking existing behaviour or `data-testid`s on the map page and dashboard.

## Constraints

- Project rules (AGENTS.md, CLAUDE.md): tokens only, `<app-page-header>`, `<app-status-badge>`, STYLE_GUIDE
  rules including the frontend interaction rules (§6.7); every public `service.py` function has pytest
  tests (≥ 80% on services); every page or flow has a Playwright spec; lint, build and tests green; branch
  → PR with `Closes #N` → squash merge; no AI attribution anywhere.
- Map data: OpenFreeMap vector tiles (`https://tiles.openfreemap.org/styles/positron` as the base style,
  free, no key), attribution kept visible (OpenFreeMap, OpenMapTiles, OpenStreetMap).
- Leaflet is replaced by MapLibre GL JS in the frontend; the map stays lazy-loaded with its feature so the
  initial bundle doesn't grow.
- Positions keep their current storage: an append-only `equipment_positions` table and
  `GET /api/v1/logistics/positions/latest`.
- E2E tests must not depend on the network for tiles: tests stub the style and tile requests.

## Approaches considered

1. **Pre-styled raster maps (CARTO Positron / Dark Matter) in Leaflet.** One-line change, no key, light
   and dark. Rejected: their palette, not ours; looks like every other map.
2. **Our own theme on vector tiles with MapLibre (picked).** We colour every road, park, water body and
   label from our tokens, light and dark; smooth zoom and gliding markers. Costs a rewrite of the map
   component and markers and a heavier lazy chunk. Picked by the owner: the map is the demo's centrepiece
   and should look like part of the app.
3. **CSS filters over OpenStreetMap images.** Cheap; dark mode looks muddy. Ruled out.

Simulator transport: through the real positions API (picked, my call) rather than writing to the database
directly, so the demo exercises the same path a real tracker would.

## Decided by the owner

- Approach 2, theme A "Quiet".
- Site map shows only that site's machines, zoomed to the site.
- Offline is derived from silence; no tracker-fault flag.
- Depot machines lined up in the yard; real places; purposeful movement; a background script to run.
- Transfers: the machine drives once an approved transfer for today exists, and the simulator completes
  the transfer when it arrives (option A).

## My calls (owner can override)

- Offline threshold 5 minutes; refresh and simulator tick 5 seconds.
- A site's work area is a polygon stored with its location (a nullable GeoJSON column on `locations`,
  added by migration); the depot gets a yard polygon too, used to lay out parking bays.
- `GET /logistics/positions/latest` gains `location_id`, `location_kind` and an `is_offline` flag computed
  on the server against the 5-minute threshold, so every client agrees on "offline". The site map filters
  by `location_id`; a new `GET /sites/{id}` field or `GET /logistics/locations/{id}` returns the polygon.
- Transfer routes: road routes between the depot and each site are fetched once offline (e.g. from the
  public OSRM demo server) and stored as coordinates in the seed module, so nothing calls a routing
  service at demo time.
- The simulator lives in `backend/scripts/gps_simulator.py`, run with
  `python -m scripts.gps_simulator` from `backend/`, signs in as the fleet manager demo account, and logs
  one line per tick. It reads machines, locations and today's approved transfers from the API at start
  and every minute.
- The seed's existing machine count grows to about 30; existing serials and the dashboard's demo story
  (near-budget and over-budget sites, due services) stay intact.
- Machines that are not working: `defective` and `in_service` machines keep reporting but stand still
  (live, parked in their pattern's rest spot); `retired` machines are not drawn and do not report.
- Offline is an overlay, not a status: the marker becomes a grey dashed ring, the popup still shows the
  status badge, and "Offline" is a separate filter toggle next to the status filters (existing filters and
  `data-testid`s unchanged).
- "Last seen HH:MM" appears on the map page's side list, the site page's machine list and the equipment
  detail page; not on the equipment list.
- Machines with no position at all are left off the map; the site summary counts them as "no position
  yet". The seed gives every non-retired machine a position.
- Delivery: one issue, one PR.
- Markers keep today's status colours and an accessible name per machine; the offline ring has a text
  equivalent ("offline, last seen 09:42").

## Left to the builder

- Exact MapLibre layer-to-colour mapping for the positron style's layer ids.
- Marker implementation (HTML markers vs a symbol layer) as long as markers glide and stay accessible.
- Polygon coordinates for each site and the depot yard (trace the real locations), bay grid spacing.
- How the simulator picks dig faces, piles and lanes inside each polygon, as long as movement reads as
  the patterns in goal 9.
- Test structure, within the project rules.
