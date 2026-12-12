# Operations Today Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Operations page with a Today board of machine cards. The safety checklist and
the hours log open from each card, and every critical answer needs hold to confirm.

**Architecture:**
- Frontend only (Angular 20 standalone + signals), in `frontend/src/app/features/operations/`.
- A pure function derives each machine's status for today from equipment and today's checklists.
- The board reuses `app-list-toolbar`, `app-row-card` and `.card-list`.
- The checklist and the hours log are `app-edit-frame` dialogs.
- Critical answers use the existing `appHoldToConfirm` directive.
- The old `DailyChecklist` and the form part of `UsageLog` are removed.

**Tech Stack:** Angular 20, Angular Material M3, Playwright (APIs mocked with `page.route`; the
date is pinned with `page.clock.setFixedTime`).

**Spec:** `docs/superpowers/specs/2026-12-12-operations-today-design.md`

## Global Constraints

- **No backend or API changes.** Use only these endpoints:
  - `GET /api/v1/equipment`
  - `GET /api/v1/sites`
  - `GET /api/v1/operations/checklists?date=`
  - `POST /api/v1/operations/checklists`
  - `GET /api/v1/operations/usage`
  - `POST /api/v1/operations/usage`
- **Style:** tokens only, no hard-coded colours, no inline `style=`, `<app-page-header>`,
  `<app-status-badge>`. New global CSS goes only under `src/styles/`.
- **Phones:** 44 px targets under 600 px, AA contrast, dark mode, no horizontal scroll at 375 px.
- **Checklist items:** names and critical flags stay exactly as they are:
  - Critical: Brakes; Lights and indicators; Fluid or hydraulic leaks; Tires or tracks.
  - Not critical: Horn and warning signals; Mirrors and visibility.
- **"Today"** is the browser's local date (`YYYY-MM-DD`). The checklist date is always today; there
  is no date field.
- **Copy:**
  - Statuses: "Not checked", "Checked today", "Blocked".
  - Card actions: "Start check", "View check", "View machine", "Log hours".
  - Submit buttons: "Submit checklist" and "Submit and block machine".
  - Warning: "Do not operate this machine. Submitting blocks it because <items> failed."
  - Snackbars: "Safety check saved" and "Machine blocked and reported to maintenance".
- **Testing:** every flow gets a Playwright spec. Run `npx playwright test` from `frontend/`.
  Lint (`npx ng lint`) and build (`npx ng build`) must pass.
- **Commits:** no AI attribution of any kind.

## Review Focus

1. **An assistive-technology double activation on a critical answer.** The directive arms on the
   first bare click and confirms on the second. That must record exactly one answer, and a single
   bare click must record none.
2. **A machine marked `defective` whose latest check today passed.** The card shows Blocked with
   "Open critical defect", never Checked.
3. **The board left open past midnight.** When the tab becomes visible on a new date, it reloads
   for the new day and doesn't show yesterday's checks.
4. **A scroll on a phone that starts on a hold button.** The page scrolls; no hold starts and
   nothing is recorded.
5. **A failed checklist post after "Submit and block machine".** The dialog stays open with every
   answer kept. The card is not changed.

---

## File Structure

- **Create `features/operations/today-status.ts`:** a pure `todayStatus()` function and the
  `TodayStatus` types, plus `localToday()`.
- **Create `features/operations/today-board.ts` (+ `.html`, `.scss`):** the Today tab (toolbar,
  cards, states, data loading).
- **Create `features/operations/checklist-dialog.ts` (+ `.html`, `.scss`):** the checklist in the
  edit frame, with answer and view modes.
- **Create `features/operations/usage-dialog.ts`:** "Log hours and fuel" in the edit frame.
- **Rewrite `features/operations/usage-log.ts` / `.html` / `.scss` as the Hours and fuel tab:**
  filters, totals and history as cards, with no form.
- **Modify `features/operations/operations.page.ts`:** tabs Today and Hours and fuel.
- **Modify `features/operations/operations.service.ts`:** add `listChecklists(date)`.
- **Modify `shared/status-badge/status-badge.ts`:** add the statuses `not_checked`, `checked` and
  `blocked`.
- **Delete `features/operations/daily-checklist.*`.**
- **Tests:**
  - Create `e2e/operations-today.spec.ts` (board, checklist, view, log, layout).
  - Rewrite `e2e/operations-usage.spec.ts` (the Hours and fuel tab).
  - Delete `e2e/operations-checklist.spec.ts`; its cases move to `operations-today.spec.ts`.
- **Docs:** `docs/STYLE_GUIDE.md` (the hold answer row) and `src/app/dev/ui-kit.page.ts` (a sample
  row).

Shared test fixture (top of `operations-today.spec.ts`): `page.clock.setFixedTime(new
Date('2026-12-13T08:00:00'))`, plus helpers:

- `machine(id, overrides)`: returns an `Equipment` with a site `location`.
- `checklist(id, equipmentId, failed: string[] = [])`: returns a `ChecklistRead` dated
  `2026-12-13`, with the six items and the named ones failed.
- `mockOps(page, { equipment, checklists, usage, sites })`: routes all the GET endpoints above.

---

### Task 1: Today status and the board

**Files:**
- Create: `today-status.ts`, `today-board.ts`, `today-board.html`, `today-board.scss`.
- Modify: `operations.page.ts`, `operations.service.ts`, `shared/status-badge/status-badge.ts`.
- Test: `e2e/operations-today.spec.ts`.

**Interfaces:**
- Produces, in `today-status.ts`:
  - `type TodayState = 'not_checked' | 'checked' | 'blocked'`
  - `interface TodayStatus { state: TodayState; checklist: ChecklistRead | null; failed: string[] }`
  - `function todayStatus(machine: Equipment, todays: ChecklistRead[]): TodayStatus`. `todays`
    holds today's checklists for every machine. The function picks this machine's highest `id`.
    - `defective` gives `blocked`. `failed` holds the latest checklist's failed critical names,
      or is empty, in which case the card shows "Open critical defect".
    - Otherwise, a latest checklist with every critical item ok gives `checked`.
    - Otherwise, `not_checked`.
  - `function localToday(now = new Date()): string`, returning `YYYY-MM-DD` in local time.
- Produces, in `OperationsService`: `listChecklists(date: string): Observable<ChecklistRead[]>`,
  calling `GET /operations/checklists?date=`.
- Produces: `TodayBoard` (selector `app-today-board`), which reloads after a dialog closes with a
  result. Tasks 2–4 add the dialog openers to it.
- Produces, in `status-badge`: `Status` gains `'not_checked' | 'checked' | 'blocked'`, with tones
  pending, available and defective. The `checked` label is "Checked today".

- [ ] **Step 1: Write the failing tests** in `e2e/operations-today.spec.ts`:
  - `test('each machine card shows today’s safety status')`
    - Machines:
      - 1: available, no checklist;
      - 2: available, with a passing checklist;
      - 3: defective, with a checklist failing Brakes;
      - 4: retired;
      - 5: defective, with a passing checklist;
      - 6: available, with checklist 7 failing Brakes, then checklist 8 passing.
    - Expect:
      - five cards in `list 'Machines'`;
      - card 1 has "Not checked" and a "Start check" button;
      - card 2 has "Checked today" and "View check";
      - card 3 has "Blocked", "Brakes" and a "View machine" link to `/equipment/3`;
      - card 5 has "Blocked" and "Open critical defect";
      - card 6 has "Checked today";
      - no card for 4.
  - `test('a repaired machine whose latest check failed needs a new check')`: an available machine
    whose only checklist today failed Brakes shows "Not checked".
  - `test('filters the board by status and site, searches and sorts')`
    - Expect the status chip "Not checked" to leave only the unchecked cards.
    - Expect the site chip to filter to machines whose `location.id` equals the chosen site's
      `location_id`. The chip lists active sites from `GET /sites`, which the board also loads.
    - Expect a search for a serial to leave one card.
    - Expect the default sort (Status) to order Not checked, then Blocked, then Checked.
    - Expect Sort by Name to order alphabetically.
    - Expect the count to read "N machines".
  - `test('the board shows loading, error, empty and no-match states')`
    - Equipment 500 → "Try again" retries.
    - `[]` → "There is no active equipment to check."
    - A filter matching nothing → "No machines match" with "Clear filters".
  - `test('the board reloads for a new day when the tab comes back')`
    - Set the clock to `2026-12-13T23:59:00`, then run `page.clock.setFixedTime('2026-12-14T07:00:00')`.
    - Dispatch `visibilitychange` with `document.visibilityState` visible.
    - Expect a request to `checklists?date=2026-12-14`.

- [ ] **Step 2: Run the tests and watch them fail.**
  Run `cd frontend && npx playwright test e2e/operations-today.spec.ts`.
  Expected: FAIL, because there is no `list 'Machines'`.

- [ ] **Step 3: Implement.**
  - `todayStatus`, `localToday`, `listChecklists` and the badge statuses.
  - `TodayBoard`:
    - It loads equipment, today's checklists, usage and sites with `forkJoin`. Usage gives today's hours
      per machine.
    - Signals: `query`, `state` (`'all' | TodayState`), `siteId`, `sort` (`'status' | 'name' |
      'site'`) and `pageIndex`. An effect on the inputs resets the page.
    - It uses `app-list-toolbar` (`searchLabel` "Search by name or serial") with the chip-field
      selects as `toolbarFilter`, and `ul.card-list aria-label="Machines"` of `app-row-card`s. The
      media is `app-equipment-image size="card"`; the facts are location, today's hours and the
      badge. The aside has the main action plus "Log hours" (a disabled stub until Task 4).
    - It listens for `visibilitychange` (via `DOCUMENT` and `DestroyRef`) and reloads when
      `localToday()` differs from the loaded date.
  - `OperationsPage`: tabs "Today" (`app-today-board`) and "Hours and fuel" (the existing
    `app-usage-log` for now), styled like the reservations page tabs.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit** with `feat(ui): operations Today board`.

### Task 2: The checklist dialog with hold to confirm

**Files:**
- Create: `checklist-dialog.ts`, `checklist-dialog.html`, `checklist-dialog.scss`.
- Modify: `today-board.ts` / `.html`.
- Delete: `daily-checklist.*`.
- Test: `e2e/operations-today.spec.ts`. Delete `e2e/operations-checklist.spec.ts` after porting its
  payload assertions.

**Interfaces:**
- Consumes: `localToday()`, `OperationsService.createChecklist`, `editDialogConfig`,
  `HoldToConfirm`.
- Produces:
  - `interface ChecklistDialogData { machine: Equipment; view: ChecklistRead | null }`.
  - `ChecklistDialog` closes with the saved `ChecklistRead`, or `undefined` on cancel.
  - `TodayBoard.openCheck(machine)` opens it with `editDialogConfig({machine, view: null}, false)`.
    On a result, it updates that card at once (the new checklist is added to today's list), shows
    the snackbar, then reloads quietly.
- Produces: the `CHECKLIST_ITEMS` constant, moved to `checklist-dialog.ts` and exported.

- [ ] **Step 1: Write the failing tests:**
  - `test('a plain click on a critical answer records nothing and shows the hint')`
    - Click "OK" in the Brakes row.
    - Expect the row's state text to be absent and the progress to read "0 of 6 checked".
    - Expect the button's accessible description to be "Hold to confirm Brakes are OK".
  - `test('holding a critical answer records it; changing it needs another hold')`
    - Run `holdToConfirm(OK)` → the row shows "OK" and the progress reads "1 of 6 checked".
    - A plain click on "Not OK" leaves "OK".
    - `holdToConfirm(Not OK)` → the row shows "Not OK".
  - `test('a critical answer can be held with the keyboard')`
    - Focus "OK" in the Lights row.
    - Run `keyboard.down('Enter')`, wait 1200 ms, then `keyboard.up('Enter')`.
    - Expect "OK" to be recorded.
  - `test('two bare activations confirm a critical answer for assistive technology')`
    - Run `dispatchEvent('click')` twice within 5 s on "OK" in the Leaks row.
    - Expect exactly one answer to be recorded ("OK").
  - `test('other items take a single click')`: Horn "OK" clicked once is recorded.
  - `test('a passing checklist submits with a plain button and the card turns Checked')`
    - Answer all six as OK; submit is "Submit checklist".
    - Expect the POST body to equal `{equipment_id, date: '2026-12-13', items: [six items in order, ok true, critical flags]}`.
    - Expect the dialog to close, the snackbar "Safety check saved", and the card "Checked today".
  - `test('a critical failure warns and needs a hold to block the machine')`
    - Brakes is Not OK; the rest are OK.
    - Expect the warning text "Do not operate this machine. Submitting blocks it because Brakes failed."
    - Expect a plain click on "Submit and block machine" to send no POST.
    - Holding it sends the POST, closes the dialog, shows "Machine blocked and reported to
      maintenance", and the card (re-mocked as defective on reload) reads "Blocked".
  - `test('a failed submit keeps every answer and the card')`
    - The POST returns 500.
    - Expect the dialog to stay open with all six answers and the card unchanged.
  - `test('submit appears only once every item is answered')`

- [ ] **Step 2: Run the tests and watch them fail.**
  Run `npx playwright test e2e/operations-today.spec.ts -g "critical|checklist|submit|single click|assistive"`.
  Expected: FAIL, because "Start check" opens nothing.

- [ ] **Step 3: Implement `ChecklistDialog`.**
  - Frame: `equipmentType` = machine type, heading = machine name, subtitle "Safety check · dd MMM
    yyyy". The progress "N of 6 checked" goes at the top of the body.
  - Two `edit-section`s, "Critical" and "Other".
  - Each row is `fieldset` > `legend` (the name) plus its answers.
    - Critical answers are two `button[appHoldToConfirm]`s with the hints "Hold to confirm <name>
      are OK" and "Hold to report <name> as faulty".
    - Other answers are two plain toggle buttons with `aria-pressed`.
  - The recorded state shows as a check or cross icon plus the text "OK" or "Not OK", for example
    in `.answer-state`.
  - The footer appears once every item is answered.
    - With no critical failure: a `mat-flat-button` with `appAsyncButton` and `asyncFailed`.
    - With a critical failure: the warning, plus a `button[appHoldToConfirm]` hinted "Hold to block
      <name>".
  - Saving disables the answers. Delete `daily-checklist.*`.

- [ ] **Step 4: Run the tests and watch them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit** with `feat(ui): hold to confirm every critical safety answer`.

### Task 3: View check and Check again

**Files:**
- Modify: `checklist-dialog.*`, `today-board.*`.
- Test: `e2e/operations-today.spec.ts`.

**Interfaces:**
- Consumes: `ChecklistDialogData.view`.
- The "View check" button opens the dialog with `view` set to the status's checklist.
- "Check again" swaps the dialog to answer mode in place, with every answer blank.

- [ ] **Step 1: Write the failing tests:**
  - `test('view check shows the answers read-only')`
    - Open a checked card's "View check".
    - Expect six rows showing "OK", no hold buttons, and a "Check again" button.
  - `test('check again starts a blank checklist for the same machine')`
    - Expect "0 of 6 checked" and hold buttons present.
    - Submitting posts a second checklist for the same `equipment_id`.

- [ ] **Step 2: Run the tests and watch them fail.**
  Run `npx playwright test e2e/operations-today.spec.ts -g "view check|check again"`.
  Expected: FAIL.

- [ ] **Step 3: Implement the view mode:**
  - A `mode` signal, `'answer' | 'view'`, initialised from `data.view`.
  - The view renders `data.view.items` as results.
  - "Check again" sets the mode to answer and resets the items.

- [ ] **Step 4: Run the tests and watch them pass.** Expected: PASS.

- [ ] **Step 5: Commit** with `feat(ui): view today's check and check again`.

### Task 4: Log hours and fuel from a card

**Files:**
- Create: `usage-dialog.ts`.
- Modify: `today-board.*`.
- Test: `e2e/operations-today.spec.ts`.

**Interfaces:**
- Consumes: `OperationsService.logUsage`, `SitesService.list`, `editDialogConfig`, `AsyncButton`.
- Produces:
  - `interface UsageDialogData { machine: Equipment; sites: Site[] }`.
  - `UsageDialog` closes with the saved `UsageRead`, or `undefined`.
  - `TodayBoard.openLog(machine)`. When a result is dated today, it adds the hours to that card at
    once.

- [ ] **Step 1: Write the failing tests:**
  - `test('logs hours and fuel from a card and the card shows today’s hours')`
    - The machine's location is site 7.
    - Expect the Site field to show site 7, and Date to show `2026-12-13`.
    - Fill hours 6.5 and fuel 40.
    - Expect the POST body `{equipment_id, site_id: 7, date: '2026-12-13', hours: 6.5, fuel_liters: 40}`.
    - Expect the dialog to close and the card to read "6.5 h today".
  - `test('a failed log shows no success check and keeps the dialog')`: POST 500 → the dialog stays
    open, and the Save button has no done state.
  - `test('logging validates hours and fuel')`: the existing validator messages appear for empty or
    negative values.

- [ ] **Step 2: Run the tests and watch them fail.**
  Run `npx playwright test e2e/operations-today.spec.ts -g "log"`.
  Expected: FAIL, because the "Log hours" stub is disabled.

- [ ] **Step 3: Implement `UsageDialog`:**
  - The frame heading is "Log hours and fuel" and the subtitle is the machine name.
  - Fields, using the current usage-log validators and messages:
    - Site: active sites, preselected with the site whose `location_id` equals
      `machine.location?.id`.
    - Date, Hours worked and Fuel (liters).
  - The footer has Cancel and Save, using `appAsyncButton` and `asyncFailed`.
  - Enable "Log hours" on the board.

- [ ] **Step 4: Run the tests and watch them pass.** Expected: PASS.

- [ ] **Step 5: Commit** with `feat(ui): log hours and fuel from the machine card`.

### Task 5: The Hours and fuel tab as cards

**Files:**
- Rewrite: `usage-log.ts` / `.html` / `.scss` (the form is removed).
- Test: rewrite `e2e/operations-usage.spec.ts`.

**Interfaces:**
- `UsageLog` keeps the selector `app-usage-log` and loads `GET /operations/usage`, equipment and
  sites.
- Filtering, totals, grouping and paging happen in the browser.

- [ ] **Step 1: Write the failing tests** in `e2e/operations-usage.spec.ts`:
  - `test('the hours and fuel tab lists totals per machine and site and the history')`
    - Expect `list 'Totals by machine and site'` with a row per (machine, site) showing its entry
      count, hours and fuel.
    - Expect `list 'Usage history'` ordered newest first.
    - Expect the toolbar count to read "<total> h · <fuel> L".
  - `test('filters the hours and fuel tab by machine and site')`
  - `test('operator logs hours from the Today board and sees them in history')`: port the old
    operator test through the card's "Log hours".

- [ ] **Step 2: Run the tests and watch them fail.**
  Run `npx playwright test e2e/operations-usage.spec.ts`.
  Expected: FAIL, because those lists don't exist.

- [ ] **Step 3: Implement.**
  - Remove the form.
  - Use `app-list-toolbar [searchable]="false"` with the machine and site chips.
  - Two `ul.card-list`s of `app-row-card`s (with the equipment image as media), each paged at 20,
    with `aria-label` paginators.

- [ ] **Step 4: Run the tests and watch them pass.** Expected: PASS.

- [ ] **Step 5: Commit** with `feat(ui): hours and fuel as cards`.

### Task 6: Phones, the operator's landing page and docs

**Files:**
- Modify: SCSS as needed, `docs/STYLE_GUIDE.md` and `src/app/dev/ui-kit.page.ts`.
- Test: `e2e/operations-today.spec.ts` and `e2e/ui-kit.spec.ts`.

- [ ] **Step 1: Write the failing tests:**
  - `test('the today board and checklist fit a 375px screen in light and dark mode')`: for each
    theme:
    - no horizontal scroll;
    - the checklist dialog's surface is the full viewport;
    - every answer button is at least 44 px tall.
  - `test('a touch scroll that starts on a hold button scrolls instead of answering')`
    - Use `page.touchscreen` or CDP touch events.
    - Drag upward 200 px starting on a critical "OK".
    - Expect the body to scroll and no answer to be recorded.
  - `test('an operator lands on the Today board')`: `loginAs(page, 'operator')` → `/operations`
    shows `list 'Machines'`.
  - In `ui-kit.spec.ts`: `test('the kit shows a hold answer row')`.

- [ ] **Step 2: Run the tests and watch them fail.** Expected: FAIL. At least the kit test fails;
  the others may already pass.

- [ ] **Step 3: Implement:**
  - Make the phone layout fixes the screenshots call for.
  - Add the hold answer row to the UI kit.
  - Add a STYLE_GUIDE line under the Hold to confirm row: critical answers in a checklist are
    holds, and other answers are single taps.

- [ ] **Step 4: Run the tests and watch them pass.** Run them, then run lint, the build and the
  full suite: `npx ng lint && npx ng build && npx playwright test`.
  Expected: all pass.

- [ ] **Step 5: Check visually.** Look at the Today board, the checklist and the log dialog in
  light and dark, at 1440 and 375 px.

- [ ] **Step 6: Commit** with `docs(ui): hold answer rows in the style guide`.
