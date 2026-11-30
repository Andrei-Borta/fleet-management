# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Fleet manager** (office, desktop): owns the fleet. Approves equipment requests and transfers, watches availability, utilization and costs against site budgets, manages users.
- **Site manager** (on site, phone or tablet, as much as at a desk): requests machines for their construction site, sees what is booked, requests transfers.
- **Mechanic** (workshop, desktop or tablet): handles defects, plans and runs repairs and revisions, logs parts and labour.
- **Operator** (on site, phone): runs the daily safety checklist before a shift, logs hours and fuel, reports defects.

Use is split about equally between desks in the office and phones or tablets on construction sites, outdoors, sometimes with gloves and in direct sunlight.

## Product Purpose
A web platform for construction companies that centralises their heavy equipment: which machine is where, who has it booked for which site and dates, what is broken or due for service, and what each site costs compared with its budget. Success: no double bookings, broken or overdue machines never sent to a site, maintenance planned before it is due, and site costs visible while the work is happening rather than when invoices arrive.

## Positioning
One place shared by all four roles, where the rules are enforced rather than remembered: conflicting requests are refused with free alternatives suggested, a critical defect or a failed safety check blocks the machine automatically, revisions are planned from real engine hours, and costs come from logged hours and fuel.

## Operating Context
- Requests and approvals happen days ahead of the work; checklists and usage logs happen every shift.
- Data is Romanian: sites in Bucharest, Voluntari and Giurgiu; money in RON (`1.250,00 RON`); dates `dd MMM yyyy`. The interface language is English.
- The product is a university team project. Each milestone is judged through a 5-minute screen-recorded demo with subtitles, so screens must read well in a 1080p recording, while still looking like a real B2B product a construction company would buy.

## Capabilities and Constraints
- Stack: Angular 20 (standalone components, signals) with Angular Material 3; FastAPI + PostgreSQL backend. Design tokens in `frontend/src/styles/_tokens.scss`, Material theme in `_theme.scss`, rules in `docs/STYLE_GUIDE.md`.
- Features: equipment and sites, reservations with conflict detection and alternatives, approvals inbox, central calendar, defects, repairs and revisions with parts and labour, automatic blocking, safety checklists, hours and fuel logs, dashboard with availability, utilization and costs against budget, notifications. Demo 2 adds sign-in with real roles, locations, a fleet map, transfers between sites, automatic revision planning and recommendations.
- Light and dark theme are both supported. Every key interactive element has a `data-testid` used by Playwright specs; redesign work must not change behaviour, routes or test ids.
- Terminology: equipment (machine), site, reservation (request, booking), defect, intervention (repair, revision), transfer.

## Brand Commitments
- Name: **Fleet Manager** (product: Fleet Management).
- The construction **amber** accent stays as the brand colour. Everything else (type, surfaces, density, components, motion) may change.
- Voice: short, plain English, sentence case, verbs on buttons ("Approve", "Report defect"), no exclamation marks.

## Evidence on Hand
- Seeded demo data only (`backend/seed.py`): 20 machines (CAT, Komatsu, Volvo, Liebherr, JCB, Bomag), 4 sites, bookings, defects, repairs, usage logs. No real customers, testimonials, logos or metrics exist; none may be invented.
- Screenshots of the Demo 1 UI in `docs/images/`.

## Product Principles
1. **Status is never ambiguous.** Whether a machine can be used is the most important fact on every screen.
2. **Prevent rather than report.** Rules block mistakes at the moment they would happen and explain why.
3. **Same app in the office and in the mud.** Every flow works on a phone outdoors as well as on a desktop.
4. **Numbers you can trust.** Costs, hours and dates are exact, aligned and traceable to their source.

## Accessibility & Inclusion
WCAG AA contrast in both themes, including outdoor readability on phones; touch targets usable with gloves on site screens; full keyboard access and visible focus; respect `prefers-reduced-motion`.
