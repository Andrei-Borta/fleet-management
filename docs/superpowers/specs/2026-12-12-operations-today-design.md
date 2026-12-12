# Operations: Today board and hold-to-confirm checks — design

Project 3 of the December redesign (after map and GPS in #173, list cards and edit frame in #175).
Branch `feat/operations-hold`. Deadline: demo on 2026-12-13.

## Intent

The team leader's brief: "Operations needs a big redesign and i want hold to confirm on every critical
check."

Operations is the operator's home page. An operator is usually at the machine with a phone in one
hand. Today the page is a dropdown, six small OK / Not OK buttons and two tables. It never shows
which machines are already checked today, and the checklist disappears once it's submitted.

The redesign has two aims:

- **Machine first.** Start from the operator's real question, "which machines still need checking
  today?", and do each day's work from the machine's own card.
- **Deliberate safety answers.** Every answer on a critical item (brakes, lights, leaks, tyres or
  tracks) is a deliberate act, never a stray tap. The step that blocks a machine is the most
  deliberate of all.

It also has to demo well: check a machine, hold to block it, and watch its card turn red.

## Goals

- **Today tab:** a board of machine cards, each showing today's safety status and today's hours.
- **Checklist in the edit frame:** opened from a card, with hold to confirm on every critical answer
  and on submitting a checklist that will block the machine.
- **Log hours and fuel from the card:** a small edit-frame dialog for that machine.
- **Hours and fuel tab:** totals and history restyled as cards with the shared list toolbar.
- **Phones first:** everything works at 375 px with 44 px targets. Mouse, touch and keyboard all
  work.

## Non-goals

- No backend or API changes. Everything uses the existing endpoints.
- No new checklist items, and no per-machine-type checklists. The six items stay as they are.
- No operator-to-machine assignment. Every operator sees every machine, as now.
- No change to how a blocked machine is repaired. That stays in Maintenance.

## Anti-goals (a failure even if it technically works)

- A critical answer can be recorded, or changed, by a single tap or click.
- A machine can be blocked without the operator seeing why and holding to confirm.
- On a phone, the board scrolls badly, or a scroll gesture starts a hold.
- The operator can't tell, at a glance, which machines still need checking.

## Constraints

- **Repo rules** (AGENTS.md, CLAUDE.md, docs/STYLE_GUIDE.md):
  - Tokens only, no hard-coded colours, no inline `style=`.
  - Use `<app-page-header>` and `<app-status-badge>`.
  - 44 px targets under 600 px, AA contrast, and dark mode.
  - Every page or flow needs a Playwright spec, with APIs mocked through `page.route`.
  - Lint, build and the full e2e suite must pass. CI runs them all.
  - No AI attribution anywhere.
- **Building blocks from #175 to reuse:**
  - `app-list-toolbar` (search, filter chips, Sort by, count)
  - `app-row-card` (wide card; `heading`, `subtitle`, `link`; picture slot; aside for actions)
  - `app-equipment-image` (`size="card"`)
  - `app-edit-frame` and `editDialogConfig(data, wide)`
  - the `.card-list` class
- **Hold-to-confirm** is the existing `button[appHoldToConfirm]` directive in
  `shared/hold-to-confirm/hold-to-confirm.ts`.
  - It has inputs `hint` and `holdMs` and an output `confirmed`.
  - It works with pointer, touch, and Enter or Space held down.
  - A plain click shows the hint and does nothing.
  - Reuse it as it is. Use `e2e/support/hold.ts` (`holdToConfirm`) in tests.
- **Existing endpoints:**
  - `GET /operations/checklists?date=YYYY-MM-DD&equipment_id=` lists checklists, newest first.
  - `POST /operations/checklists` takes `{equipment_id, date, items[{name, ok, critical}]}`. A failed
    critical item opens a critical defect and recomputes the machine's status, which becomes
    `defective`. Fleet managers and operators may post.
  - `GET /operations/usage?equipment_id=&site_id=` returns `{items, total_hours, total_fuel_liters}`.
  - `POST /operations/usage` takes `{equipment_id, site_id, date, hours, fuel_liters}`.
  - `GET /equipment` (with `status` and `location`) and `GET /sites` are used as they are today.

## Approaches considered

1. **A Today board of machine cards** (chosen). Each card shows today's check status and hours.
   The checklist and the hours log open from the card. Totals and history go to a second tab.
   - For: answers "what's left today", reuses the approved cards, and tells the demo story.
   - Against: more work than a restyle.
2. **Keep the two tabs and restyle them.** A photo picker, larger item rows, and the tables as
   cards.
   - For: cheaper.
   - Against: still no view of what's done today.

The team leader picked 1.

**On the holds,** the options were a hold on every critical answer, or a hold only where a machine
gets blocked. The team leader picked **every critical answer**. "Brakes OK" is the statement that
matters on site, and four one-second holds per machine are cheap.

## The design

### Page

- **Header:** `<app-page-header title="Operations" subtitle="Daily safety checks, working hours and
  fuel">`.
- **Tabs:** "Today" (the default) and "Hours and fuel", in the style the reservations page uses
  since #175.

### Today tab

- **Toolbar** (`app-list-toolbar`):
  - search by machine name or serial;
  - a status chip: All, Not checked, Checked, Blocked;
  - a site chip: All sites, or one site, where a machine counts as on a site when its current
    location is that site;
  - Sort by: Status (the default; Not checked, then Blocked, then Checked), Name, or Site;
  - the count, e.g. "30 machines".
- **Cards:** a `.card-list` of `app-row-card`s, one per machine that isn't `retired`, paged at 20
  like the other lists.
  - Picture: the machine illustration.
  - Heading: the machine name. Subtitle: the serial.
  - Facts: the current location, and today's hours (e.g. "6.5 h today", or "No hours today").
- **Today's status** is derived for each machine, in this order:
  1. **Blocked** if the machine's status is `defective`, whatever today's checklists say.
     - The badge says "Blocked".
     - If today's latest checklist has failed critical items, the card names them (e.g. "Brakes,
       Lights and indicators"). Otherwise it reads "Open critical defect".
     - The card's action is "View machine", a link to `/equipment/:id`, where its defects show.
  2. **Checked** if today's latest checklist passed all of its critical items.
     - The badge says "Checked today". There is no time: checklists store a date but no
       timestamp, and adding one would need a migration, which is out of scope (builder call).
     - The action is "View check".
  3. **Not checked** otherwise. This includes a machine that has been repaired since today's
     failed check: it is no longer `defective`, so it needs a new check.
     - The badge says "Not checked".
     - The action is "Start check".
- **Today's latest checklist** for a machine is the one with the highest `id` among today's (the
  API lists them newest first). Only the latest counts. An earlier failed check today is history.
- **A machine that is `defective` for any reason**, including a defect reported elsewhere, can't be
  checked from the board until Maintenance clears it. It is out of service either way.
- **Machines in service** (status `in_service`) show as usual. Checking them is allowed; the
  backend decides what happens.
- **Every card has "Log hours"** as a second action.
- **Badges** use `<app-status-badge>` with the existing status tones: Not checked as warning,
  Checked as success, Blocked as danger.
- **States:**
  - Loading uses the existing skeleton.
  - A failure shows an error with "Try again".
  - With no active machines: "There is no active equipment to check."
  - When filters match nothing: "No machines match" with "Clear filters".
- **"Today"** is the browser's local date. It's used for both the board query and the posted
  checklist. The board refetches when the tab becomes visible again and the date has changed, so a
  page left open overnight doesn't show yesterday.
- **Data:** on load, three requests run in parallel: `GET /equipment` (not paginated: it returns
  every machine),
  `GET /operations/checklists?date=<today>` and `GET /operations/usage`, with today's hours summed
  in the browser. After a submit or a log, the board updates that machine at once, then re-fetches
  quietly.

### Checklist (edit frame, dialog)

Opened with `editDialogConfig(data, false)`, so it's full screen on phones.

- **Frame header:** `equipmentType` thumbnail, the machine name as the heading, and the subtitle
  "Safety check · <today's date>".
- **Date:** always today, in the browser's local time. The date field is removed. This is a
  builder call: the board is about today, and back-dated checks are out of scope.
- **Body:**
  - one `edit-section` captioned "Critical", with the four critical items;
  - one captioned "Other", with horn and mirrors.
  - Each item is a large row: its name, then its two answers.
- **Critical items:**
  - OK and Not OK are both `appHoldToConfirm` buttons.
  - Their hints are "Hold to confirm Brakes are OK" and "Hold to report Brakes as faulty".
  - Holding records the answer, and the row shows it: a green check with "OK", or a red cross
    with "Not OK".
  - A plain tap or click only shows the hint.
  - To change an answer, hold the other button.
- **Item names and critical flags** stay exactly as in today's `daily-checklist.ts` (Brakes; Lights
  and indicators; Fluid or hydraulic leaks; Tires or tracks are critical; Horn and warning signals;
  Mirrors and visibility are not). View check and the Blocked card read the posted names back.
- **Other items:** a single tap on OK or Not OK (a segmented toggle), as now.
- **Progress:** "4 of 6 checked", in the frame subtitle area or at the top of the body.
- **Warning:** as soon as any critical item is Not OK, a warning sits beside the footer: "Do not
  operate this machine. Submitting blocks it because <items> failed."
- **Footer** (`editActions`), shown once all six items are answered:
  - **No critical failure:** a normal "Submit checklist" button.
  - **Any critical failure:** an `appHoldToConfirm` button, "Submit and block machine", with the
    hint "Hold to block <machine name>".
  - While saving, the button shows progress. On success the dialog closes, a snackbar says
    "Safety check saved" or "Machine blocked and reported to maintenance", and the card updates.
  - On failure the answers stay and the error interceptor reports it.
- **"View check":** the same frame, read-only. Answers appear as results, not buttons, with a
  "Check again" button that starts a blank checklist for the same
  machine. A second checklist the same day is allowed (for example after a repair), and the
  latest one counts.

### Log hours and fuel (edit frame, dialog)

- **Header:** machine thumbnail, the heading "Log hours and fuel", and the machine name as the
  subtitle.
- **Fields:**
  - Site: active sites, preselected when the machine's current location is a site.
  - Date: defaults to today; any past date allowed, as the backend accepts.
  - Hours worked and Fuel (litres), with the existing validators and messages.
- **Footer:** Cancel, and Save (an async button). It shows the success check only when the save
  succeeded.
- **On save:** the dialog closes and the card's "today" hours update when the date is today.

### Hours and fuel tab

The existing usage-log content, minus its form (logging now starts from a card):

- **Data:** one `GET /operations/usage` loads every entry. The filters, totals, per-machine rows
  and paging are computed in the browser, as the current usage log does.
- **Toolbar:** equipment and site filter chips, with no search.
- **Totals by machine and site:** a card list of rows (illustration, name, site, entries, hours,
  fuel).
- **History:** a card list, newest first, paged at 20.
- **The page totals** (total hours, total fuel) appear in the toolbar count area.

## Testing

Rewrite `e2e/operations-checklist.spec.ts` and `e2e/operations-usage.spec.ts`, with APIs mocked.
They must at least cover:

- **The board:**
  - status per machine (Not checked, Checked today, Blocked naming its items, and a repaired
    machine whose latest check failed showing Not checked);
  - the status and site chips, search and sort;
  - retired machines left out;
  - the empty, error and no-match states.
- **The critical holds:**
  - a plain click on a critical OK records nothing and shows the hint;
  - holding records it;
  - keyboard: holding Enter records it;
  - changing an answer needs a hold on the other button.
- **Other items:** a single click records the answer.
- **Submitting:**
  - with all items passing, a plain submit posts the right payload, and the card becomes Checked;
  - with a critical failure, the warning shows, a plain click on "Submit and block machine" posts
    nothing, and holding posts and turns the card Blocked;
  - a failed post keeps the answers.
- **View check and Check again.**
- **Log hours:** the site is preselected; the payload is right; the card's hours update; a failed
  save shows no success check.
- **The Hours and fuel tab:** totals, history and filters.
- **Layout:** 375 px light and dark with no horizontal scroll; the checklist is full screen; and a
  touch scroll that starts on a hold button scrolls the page instead of starting a hold.
- **The operator role** lands on the Today board.

Update the STYLE_GUIDE and the dev UI kit only where a new pattern appears (the hold answer
row).

## Left to the builder

- Component and file names, and how the operations feature is split into files.
- Exact copy for hints and empty states, beyond what's written here.
- The exact visual treatment of the answer row and the progress count, within the tokens and the
  edit frame.
- Whether "today's hours" counts entries from all sites (yes, unless that proves confusing).
- Polling: none is needed. Refetch on submit, on log and on "Try again".
