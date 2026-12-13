# Maintenance: one work queue, ordered by urgency

## Intent
The brief: "Maintenance is good but it might require a redesign since the hierarchy is all over the place."
Today the page shows three things side by side with equal weight: a Service due card (top left, the
largest), an Open defects card, and a three-column Planned / In progress / Done board where finished
work takes as much space as work to do. A mechanic opening the page can't tell what to do first.

The user was away during this design round and asked for every call to be made without them, so
**every decision below is the builder's call**, made to match the Operations redesign (#177) that they approved.

## Goals
- What needs doing first is at the top: open defects (critical first), then work in progress, then planned work.
- One visual language with Operations, Equipment and Sites: the list toolbar, row cards with the
  equipment picture, and status badges.
- Finished work moves out of the way to a History tab.
- Service due stops being a separate card: its facts (overdue / due soon, days and hours left) sit on
  the machine's planned revision, and a due machine without a revision shows as a card with "Plan now".

## Non-goals
- No backend changes. No new actions: Report defect, Plan repair, Resolve (hold), Start, Complete
  (hold), Parts and labour / View costs and Plan now keep their current behaviour and API calls.
- The dashboard's service-due card and the defect report page are unchanged.

## Anti-goals
- Losing any action or fact the current page has.
- A mechanic having to switch tabs to find work that's due.

## Design
**Page.** Header "Maintenance" with "Report defect" (unchanged). Two tabs, as on Operations: **Work** and **History** (lazy).

**Work tab.** Toolbar: search by machine name, a Kind filter (All work / Repairs / Revisions), count
"N to do". Then up to three sections, each with an h2 and a `ul.card-list` of `app-row-card`s, shown only when not empty:
1. **Open defects**: open defects with no intervention yet; critical first, then medium, then low, then the oldest report first.
   Card: machine name (link to the machine), subtitle the machine type; facts: the description, "Reported dd MMM yyyy".
   Aside: a severity badge (Critical / Medium / Low), actions "Plan repair" (stroked) and "Resolve" (hold, hint "Hold to resolve as a false alarm").
   Defects count as Repairs in the Kind filter.
2. **In progress**: subtitle "Repair · dd MMM yyyy" or "Revision · …"; facts: the description, "N parts · X h labour", the total in RON, and the service fact if the machine is due.
   Aside: In progress badge, "Parts and labour", "Complete" (hold, same hint as today).
3. **Planned**: by scheduled date, then due machines without an open revision at the end.
   Intervention cards as above, with "Auto" as a fact for auto-planned revisions; aside Planned badge, "Parts and labour", "Start".
   Due-without-plan card: facts "Service 2 days overdue · 12,5 h left" (from `serviceDueRemaining`) and "No revision planned"; aside "Plan now".
   **Service fact** on a machine in the due list: "Service overdue: …" (danger text) or "Service due: …".
When nothing is left: "Nothing to do. No open defects or planned work." No match: "No work matches" with "Clear filters".
Loading skeleton; error "Maintenance could not be loaded." with "Try again".
Read-only roles (no `maintenance.manage`) see no action buttons except "View costs".

**History tab.** Done interventions, newest completed first. Toolbar: search, Kind filter, count "N done · total RON".
Card facts: description, "Completed dd MMM yyyy", parts and labour, total; aside Done badge and "View costs". 20 per page.

**Loading.** One load: `GET /maintenance/due` first (it runs the backend planner), then interventions, open defects and
equipment together. Start, Complete, Resolve and Plan now reload quietly afterwards, so service facts stay current.
Plan now that leaves the machine still without a revision shows "A revision could not be planned yet. Try again." on that card.

## Left to the builder
File split, the badge statuses for severity (added to `app-status-badge`), test ids, phone layout (cards stack, actions wrap).
