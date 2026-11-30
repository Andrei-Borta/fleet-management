---
version: 1
slug: "app-features-dashboard-dashboard-page-ts-f404c72f"
primary_target: "frontend/src/app/features/dashboard/dashboard.page.ts"
related_targets: ["frontend/src/app/app.html"]
---

## Scope and mode
The whole Fleet Manager app (shell plus every page), starting with the Dashboard. Mode: Operate. Audience: fleet manager at a desk, site managers and operators on phones outdoors, mechanics in the workshop.

## Direction contract
THESIS: Sites and machines are presented like the legal site identification board on every Romanian construction site: official labelled fields and big numbers readable from across a yard. Refuses the generic SaaS card grid with grey icon tiles and a donut.

OWN-WORLD: Regulatory blue (#0B3D91) owns the shell and board bands; white boards on a light steel ground; near-black ink rules; amber (#E0A100) only for the primary action, active navigation and the "needs you" accent; status colours only through the status badge. Archivo, with wide bold numerals for figures. Square 4px corners, 2px framed boards, no soft shadows.

STORY: The fleet manager sees what needs action first (approvals, overdue service, defects, sites over budget), then where the fleet is, then what it costs; everyone else lands on their own work.

FIRST VIEWPORT: Shell with blue navigation, a "Needs your action" board first, the fleet board with large numerals beside it, then the fleet network (depot and sites as stations, transfers on lines) and the site boards with budget meters. Primary action "New reservation" top right.

FORM: Site Board (pinned by the user) with the Fleet Lines network diagram adopted as the dashboard's map element, redrawn in Site Board's palette. seed: none (pinned) "I like a combo between Site Board and Fleet lines (as in i want the map somewhere on the dashboard)"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved decisions
- Whether the blue band moves to the top bar (as in the sketch) or stays on the side navigation: decided in #138 (shell).
- Network diagram data needs locations and transfers (#114, #119).
