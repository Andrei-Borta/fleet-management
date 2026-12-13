# Site costs redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Site costs table with a totals strip, status filter and one %-of-budget bar per site
(hours / fuel / maintenance, 100% marker, worst first) with the breakdown opening under the clicked row.

**Architecture:** Frontend only. Pure helpers in `costs.view.ts` (status, segments, totals) feed signals in
`CostsPage`; the template draws bars as plain divs sized in %, coloured with `--chart-*` tokens. The page
uses the shared `<app-list-toolbar>` like every list page.

**Tech Stack:** Angular 20 signals, Angular Material (button toggles, paginator), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-site-costs-redesign-design.md`

## Global Constraints

- Tokens only, no hard-coded colours (`e2e/style.spec.ts` enforces); `<app-page-header>`; `formatRon` for money.
- Status thresholds: over budget `percent_used > 100`; above 80% `80 <= percent_used <= 100`; on track `< 80`.
- Bar axis runs to 125% of budget; the 100% marker sits at 80% of the track width.
- Segment colours: hours `--chart-1`, fuel `--chart-2`, maintenance `--chart-4`; track `--chart-track`.
- `?site_id=N` opens that site's breakdown (and narrows the list to it).
- 20 rows per page, paginator only when more than 20.
- Never commit to `main`; no AI attribution anywhere.

## Review Focus

- A site with `budget === 0`: no bar, "No budget allocated", counts as on track, breakdown still opens.
- A site far over budget (e.g. 400%): the bar stops at the track end with the over part marked, no overflow.
- Phone width 375px in both themes: no horizontal scroll (covered by the existing layout test).
- Invalid `?site_id=` keeps the full list (covered by the existing test, updated).
- Keyboard: each row's toggle is a real button with `aria-expanded`; segments have text alternatives.

---

### Task 1: Redesigned page, specified by `e2e/costs.spec.ts`

**Files:**
- Create: `frontend/src/app/features/dashboard/costs.view.ts`
- Modify: `frontend/src/app/features/dashboard/costs.page.ts`, `costs.page.html`, `costs.page.scss`
- Test: `frontend/e2e/costs.spec.ts`

**Interfaces:**
- Produces (`costs.view.ts`):
  - `type CostStatus = 'over' | 'near' | 'ok'`; `costStatus(s: SiteCost): CostStatus` (budget 0 → `'ok'`)
  - `AXIS_MAX = 125`
  - `segments(s: SiteCost): { hours: number; fuel: number; maintenance: number; over: boolean }` — widths in
    % of the track: `cost / budget * 100 / AXIS_MAX * 100`, scaled down together so the sum never exceeds 100.
  - `totals(sites: SiteCost[]): { budget: number; spent: number; over: SiteCost[]; near: SiteCost[] }`
- Page DOM contract used by the specs:
  - status filter: `mat-button-toggle-group` `aria-label="Budget status"`, toggles "All N", "Over budget N",
    "Above 80% N", "On track N"; search via `<app-list-toolbar>` ("Search sites")
  - totals: `data-testid="cost-totals"` with `total-spent`, `sites-over`, `sites-near`
  - list: `ul` `aria-label="Budget used by site"`, one `li` per site (`data-testid="site-cost-row"`), sorted by
    `percent_used` desc; row toggle is a `button` named `View costs for <site>` with `aria-expanded`
  - bar: `data-testid="budget-bar"` containing `.seg.hours/.fuel/.maintenance` (each with a `title` like
    `Hours 750,00 RON`) and `.marker`; over-budget rows carry class `over` and `data-testid="over-budget-icon"`
  - breakdown under the row: `data-testid="cost-breakdown"` with `hours-cost`, `fuel-cost`,
    `maintenance-cost`, `total-cost`
  - budget 0: text "No budget allocated" instead of the bar

- [ ] **Step 1: Rewrite `e2e/costs.spec.ts` for the new page.** Keep the two-site fixture and add a third
  near-limit site (`site_id: 3`, `'Ring'`, budget 1000, spent 900, hours 600, fuel 300, maintenance 0,
  percent_used 90). Tests:
  - `shows totals, bars worst first and the breakdown under a row`: totals `total-spent` contains
    `2.150,00 RON`, `sites-over` "1", `sites-near` "1"; rows in order Bridge, Ring, Depot; Bridge row has
    `over-budget-icon`; clicking `View costs for Bridge` sets `aria-expanded="true"` and the breakdown inside
    that row shows hours `750,00 RON`, fuel `150,00 RON`, maintenance `350,00 RON`, total `1.250,00 RON`.
  - `status filter and search narrow the list`: "Over budget 1" → only Bridge; "On track 1" → only Depot with
    "No budget allocated"; "All 3" then search "Ring" → only Ring.
  - `bars are sized against the budget with a 100% marker`: Ring's hours+fuel segment widths sum to 72% of the
    track (±1px); the marker's left edge is at 80% of the track; Bridge's segments end at the track end
    (`scrollWidth <= clientWidth` on the bar) and the row has class `over`.
  - keep `empty and failed reports…` unchanged; update `paginates site costs` to count `site-cost-row` (20,
    then 1); update `dashboard cost card links…` to expect only Bridge listed and its breakdown open;
    update `zero cost breakdown and invalid site parameter…` to expect 3 rows and Depot's zeros;
    replace `over-budget rows…follow the card recipe` with a check that the over row has no side stripe
    (`border-left-width <= 1`) and shows the icon.
- [ ] **Step 2: Run it and watch it fail.** `npx playwright test e2e/costs.spec.ts` → Expected: the new tests
  FAIL (no `cost-totals`, no `site-cost-row`); `empty and failed` passes.
- [ ] **Step 3: Write `costs.view.ts`** with the interfaces above.
- [ ] **Step 4: Rebuild `CostsPage`.** Signals: `status` (`'all'|CostStatus`), `search`, `expandedId`;
  `sorted` (desc `percent_used`), `filtered` (status + case-insensitive name search), `visible` (page slice),
  `counts` per status. `?site_id` → `expandedId` and, once loaded, `search` set to that site's name. Drop the
  table, form field and select imports. Template: page header with the back link and a refresh icon button
  (`matTooltip="Refresh"`, `aria-label="Refresh site costs"`); `<app-list-toolbar>` with the toggle group in
  `[toolbarFilter]` and `[count]`; `.stat-grid` of three `.stat-tile`s; a `.card` with the `ul` of rows and a
  legend (Hours, Fuel, Maintenance, "| = budget"); skeleton, error and empty states kept.
- [ ] **Step 5: Styles.** Row grid `minmax(160px, 1.2fr) 3fr 64px` collapsing to two lines under 600px; track
  14px high, `--chart-track`, `--radius-sm`; marker 2px `--color-text`; over part hatched with
  `--status-defective-dot`; percentage coloured `--color-danger` (over) / `--color-warning` (near);
  grow-in `transform: scaleX` from left over `--motion-enter`, off under `prefers-reduced-motion`.
- [ ] **Step 6: Run the spec.** `npx playwright test e2e/costs.spec.ts e2e/style.spec.ts` → Expected: all pass.
- [ ] **Step 7: Commit** `feat(costs): budget bars, status filter and inline breakdown`.

### Task 2: Specs that drive the page through the real API

**Files:**
- Modify: `frontend/e2e/costs-integration.spec.ts`, `frontend/e2e/demo-flow.spec.ts`

- [ ] **Step 1:** costs-integration: after the deep link, assert the breakdown is already open (no
  `cell`/`View costs` click), keeping the four amounts. demo-flow: replace the combobox with
  `page.goto('/dashboard/costs?site_id=' + siteId)` (the site's id is already known in the test) and assert
  its breakdown shows maintenance and total `750,00 RON`.
- [ ] **Step 2: Run** `npx playwright test e2e/costs-integration.spec.ts e2e/demo-flow.spec.ts` against the
  running backend → Expected: pass.
- [ ] **Step 3: Commit** `test(costs): real-API specs use the deep link and inline breakdown`.

### Task 3: Docs and demo

**Files:**
- Modify: `docs/STYLE_GUIDE.md` (§6 Lists: costs no longer a table; one line on budget bars),
  `docs/DEMO_SCRIPT.md` scene 8, `docs/DEMO_VOICEOVER.md` scene 8, `docs/images/site-costs.png`

- [ ] **Step 1:** Scene 8 click path: Site costs → click the Pipera row (not the Breakdown icon); on-screen
  text describes the bar crossing the budget line. Voice-over mentions "the bar crosses the budget line".
- [ ] **Step 2:** Retake `site-costs.png` at 1440×900 from a fresh seed with the Pipera breakdown open.
- [ ] **Step 3: Commit** `docs: Site costs redesign in the style guide and demo`.

### Final checks

- `npm run lint`, `npm run build`, full `npx playwright test` → Expected: lint clean, build OK, all pass.
- Backend untouched (no backend tests needed beyond CI).
