# Scope

- [Demo 2: the rest of the RFC](#demo-2-the-rest-of-the-rfc) (deadline Sunday, Dec 13)
- [Demo 1: MVP](#demo-1-mvp) (Thursday, Nov 12, done)

# Demo 1: MVP

The assignment: a video of at most 5 minutes showing the features that bring the **most value to the client**.
User management explicitly does **not** count, so there is **no login** in the MVP.

## Personas (demo roles, chosen with a role switcher in the top bar)
| Role | Cares about |
|---|---|
| Site manager | Requesting equipment for their site, seeing what's booked |
| Fleet manager | Approving requests, avoiding conflicts, fleet health and costs |
| Mechanic | Defects, service interventions, parts |
| Operator | Daily safety checklist, logging hours and fuel |

The selected role is sent as an `X-Role` header. Backend endpoints may use it to restrict actions.

## Must-have (P0): the demo storyline
1. **Equipment & sites**: CRUD for equipment (name, type, status, engine hours, hourly cost,
   service interval) and sites (name, address, budget, dates).
2. **Reservations**: a site manager requests equipment X for site Y from date A to date B.
   - **Conflict detection**: overlaps with approved reservations or blocked equipment are rejected.
   - **Alternatives**: when a request conflicts, the API suggests available equipment of the same type.
   - The fleet manager **approves or rejects** requests.
3. **Central calendar**: timeline of reservations and maintenance per equipment.
4. **Maintenance**: report a defect, track a service intervention (status, parts, costs);
   **equipment is blocked automatically** while defective or under repair, or when service is overdue
   (by date or by engine hours).
5. **Dashboard**: availability (available / reserved / in service), utilization %, and cost per
   site compared with its budget.

## Should-have (P1), if time allows
- Daily safety checklist for operators (blocks usage if a critical item fails).
- Logging of usage hours and fuel (updates the engine hours, which feeds the service-due rule).
- In-app notifications (service due, defect reported, request approved or rejected).

## Deferred (post-demo)
Authentication and user management · GPS tracking and transfers between sites · AI recommendations · email notifications.

## Equipment status model
`available` → `reserved` (during an approved reservation) · `in_service` (open intervention) ·
`defective` (open defect, not yet in service) · `retired`.
Only `available` equipment can be reserved for a period; the backend enforces this.

## Timeline (deadline: Thursday, Nov 12)
| Day | Goal |
|---|---|
| Sun 8 – Mon 9 | Foundations merged: data model (#1), test fixtures and errors (#17), FE shell and theme (#18), API layer (#19), seed skeleton (#13) |
| Mon 9 – Tue 10 | All `priority:must` features in PRs and merged |
| Wed 11 | **Code freeze 18:00.** Bug fixing only, full demo dry run, storyboard final |
| Thu 12 | Record, edit and submit the video |

---

# Demo 2: the rest of the RFC

Same assignment format: a video of at most 5 minutes. This time we implement everything left in the RFC.
Board: [Fleet Management – Sprint 2](https://github.com/users/Andrei-Borta/projects/2) · milestone *Demo 2 – Dec 13*.

## What's left from the RFC
| RFC point | Demo 1 | Demo 2 story |
|---|---|---|
| Sign-in and role-based access rights | Role switcher, no enforcement | #106 |
| Managing locations; monitoring machine locations; transfers between sites | Sites only | #107 |
| Scheduling revisions by time or engine hours | Due dates and blocking, revisions created by hand | #108 |
| Operating costs compared with site budgets | 8 h per booked day | #109 |
| Smart allocation and maintenance recommendations (optional in the RFC) | Same-type alternatives only | #110 (optional) |
| Review fixes from Demo 1 | – | #111 |
| UI redo with Impeccable (team wish, Claude Code users only) | – | #112 (optional) |

Everything else in the RFC (equipment and sites, requests, calendar, approvals with conflicts and alternatives,
defects, repairs, parts and costs, automatic blocking, checklists, hours and fuel, dashboard, notifications) was
delivered in Demo 1.

## Must-have
- **Authentication:** user accounts, login with JWT, the backend enforces each role (401 / 403); a fleet manager
  manages users. The role switcher is replaced by the signed-in user (demo accounts on the login page for the video).
- **Logistics:** every machine has a current location (depot or site); simulated GPS positions on a map;
  transfers requested, approved and completed, refused when they clash with a booking elsewhere.
- **Automatic revisions:** a planned revision is created when a machine is due within 7 days or 50 engine hours.
- **Real costs:** logged hours × hourly cost + fuel × fuel price (`FUEL_PRICE_RON`, default 10.50); booked days
  without a usage log cost nothing.
- **Review fixes** from Demo 1.

## Should-have
- Smart recommendations (explainable rules: service forecast from recent usage, ranked alternatives).
- UI redo with Impeccable (`claude-ui` issues).

## Timeline (deadline: Sunday, Dec 13)
| Days | Goal |
|---|---|
| Mon 30 Nov – Wed 2 Dec | Auth backend, locations, auto revisions, real costs; login UI on mocks; UI style decided |
| Thu 3 – Sun 6 Dec | Role enforcement, users, transfers, GPS; role UI, users page, locations, revisions and costs UI; e2e migration |
| Mon 7 – Thu 10 Dec | Transfers UI, map, review fixes, optional recommendations, UI redo, permission tests, docs |
| Fri 11 Dec | Integration, bug fixes, demo dry run |
| **Sat 12 Dec 18:00** | **Code freeze** |
| Sun 13 Dec | Record, subtitle and submit the video |
