# Demo test plan

This document defines what "works" means for each demo scene and is the
acceptance checklist for a daily manual run.

## Test setup

1. Start PostgreSQL and apply the current Alembic migrations.
2. Reset and seed the database with `python seed.py --reset` from `backend/`.
3. Start the backend and frontend using the commands in `AGENTS.md`.
4. Sign in with the demo account for the role listed in each scenario. See [SETUP.md](../SETUP.md#demo-sign-in).
5. Record the result as `PASS` or `FAIL`. A failure must be reported with the
   [Bug report template](../.github/ISSUE_TEMPLATE/bug.yml), including the
   scenario name and reproduction steps.

The scenarios must be repeatable from a fresh seeded database. Where a
scenario changes data, reset and reseed before rerunning it.

## Scenario acceptance criteria

| ID | Module / scene | Role | Steps | Works when | Issue |
|---|---|---|---|---|---|
| AUTH-01 | Sign-in | Each role | Sign in with each demo account, reload the page, then sign out. | The correct user and role are shown; the session persists on reload and is cleared on sign-out. | [#106](https://github.com/Andrei-Borta/fleet-management/issues/106) |
| AUTH-02 | API permissions | Operator | Try a fleet-manager-only action, such as creating equipment or a depot. | The API returns `403` and does not perform the action. Requests without a valid token return `401`. | [#106](https://github.com/Andrei-Borta/fleet-management/issues/106) |
| USER-01 | User management | Fleet manager | Create a user, edit its role or active status, then try the same action as another role. | The fleet manager can manage accounts; other roles receive `403`. Passwords are not returned in user responses. | [#106](https://github.com/Andrei-Borta/fleet-management/issues/106) |
| EQ-01 | Equipment | Fleet manager | Open equipment; create an excavator with valid details; edit its name or hourly cost; reopen it. | The new equipment is visible in the list, saved fields persist after reload, and invalid or missing required data is rejected visibly. | [#43](https://github.com/Andrei-Borta/fleet-management/issues/43) |
| SITE-01 | Sites and budgets | Fleet manager | Create or open a construction site; enter its address, budget and date range; save and reopen it. | The site is listed with saved values, and reversed dates or invalid amounts cannot be saved. | [#44](https://github.com/Andrei-Borta/fleet-management/issues/44) |
| LOC-01 | Locations | Fleet manager | Add a depot with coordinates, edit it, then view site locations. | The depot persists with its address and coordinates; site locations are listed and managed through their sites. | [#107](https://github.com/Andrei-Borta/fleet-management/issues/107) |
| MAP-01 | Fleet map | Site manager | Open the map; filter by location, equipment type and status; open a machine marker. | Markers match the filters, the popup opens the equipment details, and positions refresh. | [#107](https://github.com/Andrei-Borta/fleet-management/issues/107) |
| RES-01 | Reservation request | Site manager | Request the seeded excavator for the seeded site for a valid date range. | A pending request is created with the selected equipment, site and dates. | [#45](https://github.com/Andrei-Borta/fleet-management/issues/45) |
| RES-02 | Reservation conflict and alternatives | Site manager | Request equipment for an overlapping period; inspect the conflict; choose a suggested same-type alternative. | The conflict is rejected clearly, alternatives are available when appropriate, and selecting one creates a request without double-booking. | [#45](https://github.com/Andrei-Borta/fleet-management/issues/45) |
| RES-03 | Reservation approval | Fleet manager | Open a pending request; approve it; repeat with another request and reject it. | Approval makes the equipment booked; rejection leaves it unreserved and changes the request to rejected. | [#46](https://github.com/Andrei-Borta/fleet-management/issues/46) |
| TRANS-01 | Transfer request and approval | Site manager, Fleet manager | Request a transfer from equipment details; approve it from the Transfers tab; mark it arrived. | The request follows requested → approved → completed, and the equipment's current location changes only when marked arrived. | [#107](https://github.com/Andrei-Borta/fleet-management/issues/107) |
| TRANS-02 | Transfer conflict and permissions | Site manager, Fleet manager | Request or approve a transfer that conflicts with an approved booking; try a decision action as site manager. | The conflict is explained without moving the equipment; only the fleet manager can approve, reject or complete transfers. | [#107](https://github.com/Andrei-Borta/fleet-management/issues/107) |
| CAL-01 | Central calendar | Fleet manager | Open the calendar after approving a reservation; inspect the equipment timeline. | The approved reservation appears on the correct equipment and dates, and maintenance periods are visible too. | [#47](https://github.com/Andrei-Borta/fleet-management/issues/47) |
| MAINT-01 | Defect reporting and auto-block | Operator | Report a defect for an available machine. | The defect is saved with its severity, the equipment becomes defective/unavailable, and it cannot be reserved while blocked. | [#48](https://github.com/Andrei-Borta/fleet-management/issues/48) |
| MAINT-02 | Intervention, parts and costs | Mechanic | Create an intervention; add parts and labour cost; mark it done. | Intervention and parts persist, total cost is correct, and equipment becomes available only after repair completion. | [#48](https://github.com/Andrei-Borta/fleet-management/issues/48) |
| REV-01 | Automatic revisions | Fleet manager, Mechanic | Trigger planning by loading due equipment or logging usage for a machine due within 7 days or 50 engine hours. | One revision is planned for the service cycle, and its date avoids conflicting approved reservations. | [#108](https://github.com/Andrei-Borta/fleet-management/issues/108) |
| COST-01 | Operating costs | Fleet manager | Log hours and fuel for equipment at a site; open the site's cost breakdown. | Hours cost is logged hours × hourly cost, fuel cost uses the configured fuel price, and maintenance is included when attributed to the site. Booked days without usage logs add no equipment cost. | [#109](https://github.com/Andrei-Borta/fleet-management/issues/109) |
| DASH-01 | Dashboard | Fleet manager | Open the dashboard before and after reservation, usage and maintenance scenes. | Availability, utilization and site costs update to reflect bookings, logged hours and fuel, maintenance costs and budget comparison. | [#49](https://github.com/Andrei-Borta/fleet-management/issues/49) |
| OPS-01 | Safety checklist | Operator | Submit a passing daily checklist; repeat with a critical item failing. | A passing checklist submits; a critical failure blocks usage and explains why. | [#50](https://github.com/Andrei-Borta/fleet-management/issues/50) |
| OPS-02 | Usage hours and fuel | Operator | Record usage hours and fuel; reopen history and equipment details. | The log persists, engine hours increase, the reading feeds service-due logic, and the usage can be reflected in site costs. | [#50](https://github.com/Andrei-Borta/fleet-management/issues/50) |
| NOTIF-01 | Notifications | Applicable role | Trigger defect, approval or service-due events; open the notification bell. | The correct role receives a readable notification and it can be marked read without duplicates. | [#51](https://github.com/Andrei-Borta/fleet-management/issues/51) |

## Full demo flow checklist

Run this sequence in order for the Demo 2 manual flow:

- [ ] Fleet manager sees the dashboard and equipment list.
- [ ] Fleet manager signs in; the site manager signs in and can request but not decide transfers.
- [ ] Fleet manager adds an excavator.
- [ ] Fleet manager adds or checks a depot and opens the fleet map; the map shows available position markers.
- [ ] A site manager requests a transfer; the fleet manager approves and marks it arrived.
- [ ] Site manager requests it for a site.
- [ ] An overlapping request produces a conflict and a same-type alternative.
- [ ] Fleet manager approves the valid request.
- [ ] The approved booking appears in the calendar.
- [ ] Operator reports a defect and the equipment is auto-blocked.
- [ ] Mechanic records an intervention, parts and cost, then closes the repair.
- [ ] A due machine receives one automatically planned revision.
- [ ] Operator logs hours and fuel; site costs reflect usage, fuel and attributed maintenance.
- [ ] Dashboard availability and cost-vs-budget values reflect the changes.
- [ ] No uncaught error, stale loading state or contradictory status is visible.

## Daily run record

Run the full flow on the demo branch/build every day. Add a row to the team's QA tracking:

| Date | Commit | Scenarios | Result | Bug issue |
|---|---|---|---|---|
| YYYY-MM-DD | `<short SHA>` | `AUTH-01 ... DASH-01` | PASS / FAIL | `#123` or `—` |

For every `FAIL`, file a bug immediately with the scenario ID, expected and
actual result, exact reproduction steps, role, browser, commit SHA and useful
screenshots or console/API details.

Update this plan whenever a demo scene, seed data, acceptance rule or related
issue changes.