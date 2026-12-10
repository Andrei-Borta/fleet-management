---
version: 1
slug: "app-features-dashboard-dashboard-page-ts-f404c72f"
primary_target: "frontend/src/app/features/dashboard/dashboard.page.ts"
related_targets: ["frontend/src/app/app.html"]
---

## Scope and mode
The whole Fleet Manager app (shell plus every page), starting with the Dashboard. Mode: Operate. Audience: fleet manager at a desk, site managers and operators on phones outdoors, mechanics in the workshop.

## Direction contract
THESIS: The fleet's state and the machine that needs attention are readable at a glance, in a calm, professional B2B look: white islands on a grey canvas, one card recipe, a big picture of the equipment. Refuses loud UI: filled amber blocks, saturated status blocks, gradients and card descriptions that repeat the content.

OWN-WORLD: Crisp islands (DESIGN.md). White islands 2px apart on a light grey canvas, 1px borders, 8px island and 6px card corners, no shadows on cards. Amber (#E0A100) is the action colour, drawn as an outlined button, the active nav fill and icon, the tab underline and the notification count. Status is a dot plus a label in a neutral pill; stat tiles carry a soft tinted icon chip beside a neutral figure. Geist for text, Outfit for titles and big figures, Geist Mono for codes; every number tabular. Equipment renders (one per type, light and dark) in the hero and in table and list thumbnails.

STORY: The fleet manager sees the top-priority machine first (critical defect, then defective, in workshop, most overdue service) with its one action, beside the four fleet KPIs; then service due and fleet status; then utilization and pending requests; then site budgets. Everyone else lands on their own work.

FIRST VIEWPORT: Island shell (white grouped sidebar, top bar with "Dashboard / Fleet overview", "Site costs" and the one primary action "New reservation"). The equipment hero carousel: machine render, "Top priority" and status badge, name, the open problem with "Plan repair", location, engine hours and service facts, and a 2×2 stat grid: "Total equipment" (neutral chip), "Available", "Reserved", "In workshop" (defective chip only while a machine is defective, otherwise the service chip). Stat labels wrap, top-aligned with the chip, never clipped. Below: service due (7 columns) beside fleet status (5 columns: % ready to work, split bar, one cell per machine by type, status counts).

FORM: Crisp islands, approved by the project lead on 10 Dec 2026 (#112), replacing the Site Board direction from #137. References: island layout, big vehicle photo, outlined accent buttons and tinted stat chips from a fleet dashboard reference; ruled card headers, share-bar lists, tabular mono numbers and the Geist / Geist Mono / Outfit fonts from a component-block reference. The approved record is the screenshots in PR #160.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance. The equipment images are generated renders of unbranded machines, recorded in DESIGN.md and its sidecar.

## Unresolved decisions
- Resolved: where the shell's band lives. The Site Board blue band is gone; the shell is the island layout (white sidebar islands, top bar island carrying the page title and actions), decided in #138 and shipped with #160.
- Resolved: the network diagram dependency. Locations and transfers exist (#159). The Site Board fleet-network map was removed with that direction; transfers show on the calendar as white bars with a solid amber edge.
