# API conventions

- Base path `/api/v1`. Resources are plural nouns: `/equipment`, `/sites`, `/reservations`.
- `GET /x` list (supports `?status=`, `?type=` filters where relevant), `GET /x/{id}`, `POST /x`,
  `PATCH /x/{id}`, `DELETE /x/{id}`. Actions use sub-resources: `POST /reservations/{id}/approve`.
- JSON in **snake_case**. Dates are ISO 8601 (`2026-11-14`), datetimes are UTC ISO.
- Errors: `{"detail": "human readable message"}`, with `404` not found, `409` conflict
  (e.g. a reservation overlaps; the body includes `"alternatives": [...]`), and `422` validation.
- A reservation `409` caused by a booking or blocked equipment also has `"conflicts"`, a list of
  `{kind, id, start_date, end_date, status}`. `kind` is `reservation` or `maintenance`; `end_date`
  is `null` for maintenance in progress. It is empty when the equipment itself is blocked.
- `"alternatives"` in `409` lists other equipment of the same type that can be reserved for
  the period, as `{id, name, type, status, hourly_cost, score, reason}`, best first. `score` (0–100) adds
  low use over the last 30 days (40), low hourly cost (30) and short distance to the booking's site (30, half
  when unknown); `reason` explains it in words. Ties go to the cheaper, then the lower `id`. It skips
  defective, in service or retired equipment and anything booked or in maintenance then. It may be empty.
- `GET /reservations/alternatives?equipment_id=&start=&end=[&site_id=]` returns the same list on demand. The
  first three are required and the dates are inclusive (`422` when `end` is before `start`, `404` for unknown
  equipment). Without a known site with coordinates, distance does not change the order.
- `GET /recommendations/maintenance` predicts each non-retired machine's next service, soonest first:
  `{equipment_id, equipment_name, avg_daily_hours, predicted_by_days, predicted_by_hours,
  predicted_service_date, basis}`. Hours are averaged over the last 30 days; `basis` is `days` or `hours`. A machine
  already overdue is predicted for today, never a past date. The dates and `basis` are `null` when they cannot
  be predicted.
- Authentication: `POST /auth/login` takes `{email, password}` and returns `{access_token, token_type}`.
  Send the token as `Authorization: Bearer <access_token>`; `GET /auth/me` returns the current user.
  All `/api/v1` endpoints except login require a valid token. Missing, invalid, expired or inactive
  credentials return `401`; an authenticated user with insufficient permissions receives `403`.
  `X-Role` is ignored. The health endpoint `/api/health` remains public.
- Permission matrix (all authenticated roles may read fleet data and report defects):

  | Action | Fleet manager | Site manager | Mechanic | Operator |
  |---|---|---|---|---|
  | List, create or update user accounts | Yes | No | No | No |
  | Create, edit or delete equipment and sites | Yes | No | No | No |
  | Create, edit or delete depots | Yes | No | No | No |
  | Request or cancel reservations | Yes | Yes | No | No |
  | Request transfers | Yes | Yes | No | No |
  | Approve, reject, complete or cancel transfers | Yes | No | No | No |
  | Approve or reject reservations | Yes | No | No | No |
  | Create or update interventions and add parts | Yes | No | Yes | No |
  | Log usage and submit checklists | Yes | No | No | Yes |
  | Read or mark notifications for own role | Yes | Yes | Yes | Yes |

- User administration requires the fleet manager role.
  - `GET /users` returns active and inactive accounts (`200`).
  - `POST /users` takes `{email, full_name, role, password}` and returns the new active account (`201`).
    Emails are trimmed and stored in lowercase. A duplicate email returns `409`.
  - `PATCH /users/{id}` takes any subset of `{full_name, role, is_active}` and returns the updated
    account (`200`). Omitted fields keep their values. A missing account returns `404`. Attempting
    to deactivate your account or change your own role away from `fleet_manager` returns `409`.
  - User responses use the same fields as `GET /auth/me`
    (`id`, `email`, `full_name`, `role`, `is_active`, `created_at`). The initial password is write-only.
  - Editable fields reject `null`, and `is_active` takes a JSON boolean. Names are trimmed and must
    contain 1–200 characters. Normalized emails allow up to 254 characters. Passwords must contain 1–1024
    characters. Invalid fields and unexpected keys return `422`.
- Money: `Decimal` serialized as a number with 2 decimals. Currency: RON.
- Frontend models mirror the response schemas in `features/<x>/<x>.models.ts`. Check them against
  `/docs` (Swagger) when the backend changes.
- Frontend error handling relies on this error format: the HTTP interceptor shows `detail` (a string,
  or FastAPI's list of validation errors) for every error except `409`, which the calling page
  handles. `alternatives` is optional in a `409` body. See `frontend/src/app/core/README.md`.
- `GET /equipment` filters: `?type=`, `?status=` and `?available_from=&available_to=` (both required
  together, inclusive dates, `422` otherwise). With a period, only equipment that can be reserved for it
  is returned: not defective, in service or retired, with no approved reservation or open maintenance
  overlapping it (filtered in a single query). A duplicate `serial_no` on create or update is a `409`.
  `?location_id=` returns only the machines currently at that location.
- Every machine has a current location: equipment responses include `location_id` and
  `location: {id, name, kind}` (`null` only for machines created before any depot existed). `POST
  /equipment` puts a machine at the main depot (the oldest depot) unless `location_id` is given; the fleet
  manager moves it with `PATCH {"location_id": ...}` (`404` for an unknown location, `422` for `null`).
  Reservations do not move machines; completing a transfer does.
- Locations: `GET /locations?kind=depot|site` (depots first, then by name), `GET /locations/{id}`. Each is
  `{id, name, kind, site_id, address, lat, lng}`; `site_id` is set only for site locations, and `lat`/`lng`
  are decimal degrees (`null` until known). `POST`, `PATCH` and `DELETE /locations` manage depots only
  (`name`, `address`, `lat`, `lng`; `lat` and `lng` go together). A site location returns `409` there: it is
  created with its site and follows the site's name and address. Deleting a depot that still holds machines,
  or one with transfer history, is a `409`.
- GPS positions (simulated telematics): `POST /equipment/{id}/positions` records `{lat, lng}` for a machine
  (any authenticated role). `GET /logistics/positions/latest` returns one row per machine with its latest
  recorded position, plus equipment status and current location.
- Transfers move a machine between locations: `GET /transfers?status=&equipment_id=` (newest transfer date
  first), `GET /transfers/{id}`, `POST /transfers` (`equipment_id`, `to_location_id`, `transfer_date`,
  optional `note`) and `POST /transfers/{id}/approve|reject|complete|cancel`. Each is `{id, equipment: {id,
  name, type}, from_location, to_location, transfer_date, status, requested_by: {id, full_name, role} | null,
  requested_by_role, note, created_at, completed_at}` with locations as `{id, name, kind}`.
  - `from_location` is where the machine is when the transfer is requested. The status goes `requested` →
    `approved` → `completed`; `rejected` and `cancelled` end it. Only requested transfers can be approved or
    rejected, only approved ones completed, and requested or approved ones cancelled (`409` otherwise).
  - A request or an approval is a `409` when the destination site is archived, the machine is defective or
    retired, or it has an approved booking at another site on the transfer date (a booking at the
    destination site is fine). A request is also a `409` when the machine is already at the destination,
    has no location yet, or already has a requested or approved transfer; an approval when the machine
    moved since the request or its date has passed. A new request with a `transfer_date` before today is
    a `422`.
  - Completing ("Arrived") moves the machine to `to_location` and sets `completed_at`; nothing moves
    automatically. The fleet manager is notified of a new request, and the requester's role of the decision.
- Equipment with reservations, transfers, defects or service history cannot be deleted (409), preserving the
  history. Retire it with `PATCH {"status": "retired"}` instead.
- `POST` and `PATCH /equipment` only accept the status `available` or `retired` (`422` otherwise).
  `defective` and `in_service` are set by the maintenance logic, and `reserved` is derived from approved
  reservations. Retiring equipment with an approved reservation ending today or later is a `409`.
  Setting `defective` or `in_service` equipment to `available` is a `409` too; only the maintenance
  logic clears that block. Such equipment can still be edited otherwise, or retired.
- `GET /reservations/calendar?from=&to=&site_id=&equipment_id=` feeds the central calendar. `from` and
  `to` are required, inclusive ISO dates, at most 93 days apart (`422` otherwise, also when `to` is
  before `from`). It returns events `{type, id, equipment: {id, name, type}, site: {id, name} | null,
  start, end, status}`, ordered by `start`. `type` is `reservation` (pending and approved only),
  `maintenance` (planned, in progress or done) or `transfer` (approved only, on its day: `start` = `end`);
  `id` is the reservation, intervention or transfer id. Maintenance has no site and `end` is `null` while in
  progress. A transfer's `site` is its destination site, or the site it leaves when going to a depot
  (`null` between depots). Filtering by `site_id` returns that site's reservations and the transfers
  arriving at or leaving it, without maintenance.
- Defects live under `/maintenance/defects`: `POST` reports one (`equipment_id`, `description`,
  `severity` of `low`, `medium` or `critical`) and `GET` lists them, with `?equipment_id=` and
  `?open=true|false` (open or resolved only). `POST /maintenance/defects/{id}/resolve` marks a defect
  as resolved as a false alarm (no repair) and recomputes equipment status in the same transaction.
  Creating a defect, and resolving one by completing its repair, recomputes equipment status in that
  same transaction. An open critical defect sets the machine to `defective`, unless it is retired or
  an intervention is in progress (that stays `in_service`). Resolving the last open critical defect
  frees it again. When a machine turns defective, the fleet manager is notified about its approved
  future bookings. A missing machine is a `404`.
- Sites are archived instead of hard-deleted: `DELETE /sites/{id}` archives the site, and `PATCH
  /sites/{id}` accepts `archived` (`false` restores it). `GET /sites` hides archived sites by default;
  pass `?include_archived=true` to include them. Archiving keeps the site's location, reservation
  history and cost reporting. A site is archived only once its work is over: a `409` while machines are
  located there (move them first), while it has pending or approved reservations ending today or
  later, or while a requested or approved transfer goes to or from it. An archived site accepts no new
  reservations or transfers (`409`).
- Approved reservations can be cancelled only before their start date (`409` from the start date on),
  so past bookings stay in the history and costs. Pending ones can always be cancelled.
- Sites accept optional `lat` and `lng` on create and update (together, `422` otherwise) and return
  `location_id`, `lat` and `lng`. Without coordinates `lat` and `lng` stay `null` until set; the fleet
  map shows such a site at the main depot.
- A site's dates cannot be changed to exclude an approved reservation (409). A reservation outside
  the site dates is rejected on creation (422) and on approval, if the site has changed since (409).
- Maintenance interventions: `GET/POST /maintenance/interventions`, `GET/PATCH
  /maintenance/interventions/{id}`, and `POST /maintenance/interventions/{id}/parts`. Lists accept
  `equipment_id` and `status` filters. Create uses equipment, optional defect, kind, scheduled date,
  optional description, labour hours and rate. Responses include `auto_planned` (`true` for revisions
  created automatically, `false` otherwise). Status progresses `planned` → `in_progress` → `done`;
  completed interventions cannot be changed. Part creation returns the updated intervention with
  parts and total cost (parts plus labour hours × rate, rounded to two decimals). Revisions cannot
  overlap approved reservations or start before their scheduled date. A revision is expected to take
  one day, so starting it is rejected only by an approved reservation covering today; bookings later
  on do not block it. `started_at` is `null` while an intervention is planned and is set when it moves
  to `in_progress`. Repairs can be scheduled and started despite
  approved reservations. Completing a repair resolves its linked defect, if any; completing a revision
  records the equipment's service readings. Status is recomputed on starting and completing work.
- `GET /dashboard/fleet?from=&to=` returns availability and utilization for an inclusive period
  (`422` when `to` is before `from`). `by_status` has every status, including zeroes. It is a
  snapshot at today when today falls inside the period, otherwise at `to`: equipment with an
  approved reservation on that day counts as `reserved` unless it is defective, in service or
  retired. `by_type` is ordered by count. Utilization is approved reservation days / period days,
  clipping reservations to the period and merging overlaps. Retired equipment is counted in
  `by_status`/`by_type` but left out of `utilization`, `top_used` and `least_used`; the rankings
  return at most five items.
- `GET /dashboard/costs?site_id=` returns one row per site (or only the requested site, `404` if it
  does not exist). Equipment cost comes only from the usage logged at the site: `hours_cost` is
  logged hours × `hourly_cost` and `fuel_cost` is logged fuel litres × `FUEL_PRICE_RON` (default
  10.50); `equipment_cost` is their sum. A booked day without a usage log costs nothing: an idle
  machine is not billed as if it had worked. Maintenance cost is labour + parts for an intervention
  attributed to the site whose approved reservation of that equipment contains the intervention's
  `scheduled_date`; otherwise it is unattributed. Each row has `budget`, `hours_cost`, `fuel_cost`,
  `equipment_cost`, `maintenance_cost`, `spent` (equipment + maintenance), `remaining`,
  `percent_used` and `over_budget`.
- `GET /maintenance/due?within_days=&within_hours=` lists equipment whose service is overdue or will be
  within the given days (default 7) or engine hours (default 50); both are `>= 0` (`422` otherwise).
  Calling it also triggers automatic revision planning for due machines (as do logging usage and app
  startup). Retired equipment is left out. Each row is `{equipment_id, name, type, status,
  days_until_due, hours_until_due, overdue}`; the `*_until_due` values are negative when overdue and
  `null` when that interval or its last-service reading is not set. Overdue rows come first. This only
  reports: it does not change the equipment status.
- `POST /operations/checklists` records an operator daily safety checklist (`equipment_id`, `date`, `items: [{name, ok, critical}]`). If any critical item fails (`ok` is `false` and `critical` is `true`), an open critical defect is created and the equipment is auto-blocked to `defective` (unless retired or in service). `GET /operations/checklists?equipment_id=&date=` lists checklists with optional equipment and date filters.
- `POST /operations/usage` records equipment usage as `{equipment_id, site_id, date, hours, fuel_liters}` and returns the saved log. Fleet managers and operators may submit logs; hours and fuel litres cannot be negative (`422`), and missing equipment or site returns `404`. Logging usage increments engine hours and triggers automatic revision planning. `GET /operations/usage?equipment_id=&site_id=` returns `{items, total_hours, total_fuel_liters}`; both filters are optional and totals cover the returned items.
- `GET /notifications?unread=` lists the feed of the current role, newest first (at most 50);
  `unread=true` keeps only unread ones. Each item is `{id, role, title, body, link, created_at, read_at}`;
  `link` is an app route to open on click and `read_at` is `null` while unread. Notifications are created
  by the events themselves: an approved or rejected reservation notifies `site_manager` (link
  `/reservations`); a reported defect, including one from a failed critical checklist item, notifies
  `mechanic` and `fleet_manager` (link `/maintenance`); an automatically planned revision notifies
  `mechanic` and `fleet_manager` once per service cycle (link `/maintenance`); a machine overdue or due
  for service within 7 days or 50 engine hours notifies `fleet_manager` once per service cycle (link
  `/equipment/{id}`), checked when the fleet manager loads the feed and skipped while the machine has a
  planned or in-progress revision. `POST /notifications/{id}/read`
  marks one as read (`404` if it is missing or belongs to another role; reading it again keeps the
  first time). `POST /notifications/read-all` marks the role's unread notifications as read and returns
  `{marked}`.
