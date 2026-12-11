# User guide

Fleet Management keeps construction equipment, site bookings, transfers, maintenance and costs
in one place. Sign in with a demo account to use the application; the signed-in role controls
which pages and actions are available. The API also enforces permissions, so changing a role in
the browser or sending an `X-Role` header does not grant access.

See [SETUP.md](../SETUP.md#demo-sign-in) for the demo accounts and passwords.

| Role | Starts on | Main pages |
|---|---|---|
| Fleet manager | Dashboard | Dashboard, Equipment, Sites, Locations, Map, Reservations, Calendar, Maintenance, Operations, Users |
| Site manager | Dashboard | Dashboard, Equipment, Sites, Map, Reservations, Calendar |
| Operator | Operations | Equipment, Reservations, Calendar, Maintenance (read-only), Operations |
| Mechanic | Maintenance | Equipment, Calendar, Maintenance |

Opening a page your role cannot use redirects you to your role's start page. Some actions, such
as editing equipment or approving transfers, are restricted even when the page itself is visible.

Statuses used everywhere:

| Status | Meaning |
|---|---|
| Available | Can be reserved |
| Reserved | On an approved booking today |
| In workshop | A repair or revision is in progress |
| Defective | Has an open critical defect; it cannot be reserved |
| Retired | Out of the fleet |

Equipment that is overdue for service (by date or engine hours) cannot be reserved either.

---

## Site manager

You request the machines your site needs.

1. Open **Sites**, choose your site and select **Reserve equipment**. You can also use
   **Reservations → New reservation** and pick the site yourself.
2. Enter the start and end dates. They must be inside the site's dates.
3. Click **Equipment**, search or filter by category, and pick a machine. Each machine shows
   whether it is free for your dates.
4. Select **Submit request**. The request is *Pending* until the fleet manager decides.

**If the machine is taken**, you see *Equipment unavailable* with the overlapping booking or
maintenance, and a list of free machines of the same type. Select **Request this** next to one,
or **Edit request** to change the dates.

Your site page lists every booking for the site with its status.

**Moving a machine.** To bring a machine to your site (or send it back to the depot), open it from
**Equipment** and select **Request transfer**. Choose the destination and a date, today or later.
The fleet manager approves it, and the machine's location changes only when it is marked arrived.
See [Locations, transfers and the map](#locations-transfers-and-the-map).

**Map** shows where every machine was last seen; filter it by location, type or status.

## Fleet manager

You own the fleet, approve requests and watch costs.

- **Dashboard**: equipment counts by status, utilization per machine (1 month to 1 year),
  machines due for service and the number of pending requests.
- **Equipment**: search and filter the fleet, open a machine for its details and bookings,
  **Add equipment** or **Edit equipment** (name, type, serial number, engine hours,
  hourly cost, service interval).
- **Sites**: add or edit sites with their address, budget and dates.
- **Locations**: add, edit or delete depots. Site locations are managed through **Sites**.
- **Map**: view the latest recorded position of each machine and filter by location, equipment
  type or status.
- **Reservations**: the *Pending* tab is your inbox. Use the approve or reject buttons on each row.
  Approval is checked again, so a request that now overlaps a booking or a blocked machine is
  refused with the reason.
- **Reservations → Transfers**: review transfer requests, approve or reject them, and mark an
  approved transfer as arrived when the machine reaches its destination.
- **Calendar**: a week or month timeline per machine with bookings and maintenance. Filter by site
  or equipment type and click an entry for its details.
- **Dashboard → Site costs**: each site's budget and spending from logged operating hours, fuel and
  attributed maintenance. Equipment cost is logged hours × hourly cost plus logged fuel litres ×
  the configured fuel price. A booked day without a usage log costs nothing. The breakdown shows
  hours, fuel and maintenance; sites over budget are marked in red. The **Operating costs** card on
  the dashboard lists every site's spending against its budget; click a site to open its breakdown.
- **Users**: create and update user accounts. Only the fleet manager can manage users.

## Operator

You run the machines and report problems.

1. Open the machine under **Equipment** and select **Report defect**, or use
   **Maintenance → Report defect** and pick the machine.
2. Choose a severity and describe the problem, then select **Report defect**.

A **critical** defect blocks the machine straight away: it becomes *Defective* and cannot be
reserved until the repair is closed.

You can follow repairs on **Maintenance**, but only a mechanic or the fleet manager can change them.
In **Operations**, submit the daily safety checklist and log the machine's working hours and fuel.
A failed critical checklist item creates a defect and blocks the machine. Usage logs update engine
hours and can trigger automatic revision planning.

## Mechanic

You repair machines and record what each repair cost.

Open **Maintenance**. It shows the machines due for service soon, the open defects and a board
with the columns *Planned*, *In progress* and *Done*.

1. Next to an open defect, select **Plan repair**. The repair is planned for today.
2. Select **Start** on the card. While the repair is in progress the machine is *In service*.
3. Select **Parts and labour** to add every part (name, quantity and unit cost) and to save the
   labour hours and rate. The total updates as you add them.
4. Select **Complete**. Closing the repair resolves the linked defect and makes the machine
   available again.

The repair cost is charged to the site that had the machine booked on the repair date.
The fleet manager can use the board too.

When a machine is due for service within 7 days or 50 engine hours, the system automatically plans
a revision. Planning is checked at application startup, when due equipment is requested, and when
usage is logged. Only one planned or in-progress revision is created for a service cycle; its date
is moved past conflicting approved reservations where needed.

## Locations, transfers and the map

The **Locations** page lists depots and site locations. Fleet managers manage depots there; site
locations follow the corresponding site's name and address. Site coordinates are edited with the
site details.

The **Map** page shows machines with recorded positions. Filter by location, equipment type or
status. Select a marker to see the machine and its status, then **View details** to open it.
Positions refresh every 30 seconds.
The map uses the latest recorded machine position; a machine without a recorded position has no
marker.

To request a transfer, open the equipment details, select **Request transfer**, choose a
destination and date, and submit. The fleet manager reviews requests in the **Transfers** tab on
the Reservations page. A machine moves to the destination only after an approved transfer is
marked **Arrived**; requesting or approving it does not move the machine.

A transfer is *Requested* until the fleet manager decides, then *Approved* or *Rejected*. It is
*Completed* once the machine has arrived, or *Cancelled* if it is called off.
