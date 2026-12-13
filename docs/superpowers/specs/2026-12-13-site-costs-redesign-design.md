# Site costs page redesign: budget at a glance

## Intent

The fleet manager should see at a glance which sites are over or close to their budget and what the
money went on. The page is also scene 8 of the demo video, where it has to read instantly on screen.
Today it is a plain table under a filter card (one dropdown and a Refresh button) that looks out of
place, with the breakdown in a separate card further down the page.

## Goals

- A totals strip: spent of the total budget, sites over budget, sites close to the limit.
- One bar per site, sorted by % of budget used (worst first). Each bar is split into hours, fuel and
  maintenance, with a marker at 100% of budget; spending past 100% is visibly past the marker.
- Status chips replace the dropdown: All, Over budget (> 100%), Above 80% (80–100%), On track
  (< 80%), each with its count.
- Clicking a row opens that site's breakdown under the row (hours, fuel, maintenance, total).
- Light and dark theme, phone width, keyboard and screen readers all work.

## Non-goals

- Spending over time, forecasts, or per-machine costs: the costs endpoint only has per-site totals,
  and adding history is backend work for later.
- Any backend change.

## Anti-goals

- Bars in lei: budgets range from 4.000 to 2.300.000 RON, so small sites would disappear. Bars are
  % of each site's own budget.
- Hard-coded colours, or a chart that ignores the theme.

## Constraints

- Frontend only, `frontend/src/app/features/dashboard/costs.page.*`. Follow `docs/STYLE_GUIDE.md`:
  tokens only, `<app-page-header>`, `<app-status-badge>` for statuses.
- The `?site_id=N` deep link (used by the dashboard's operating-costs widget and others) keeps
  working: it opens that site's breakdown.
- Every flow keeps a Playwright spec: update `e2e/costs.spec.ts` and the specs that use the page
  (`costs-integration`, `demo-flow`, `operations-today`, `operations-usage`).
- Money stays formatted with `formatRon`.

## Approaches

1. **Plain HTML/CSS bars** (chosen). Divs sized by percentage, coloured with tokens. Theme,
   accessibility (each segment labelled) and tests come for free; a short CSS grow-in replaces chart
   animation.
2. Chart.js horizontal stacked bars (installed already): canvas colours read from tokens in code and
   redrawn on theme change, the 100% line needs an uninstalled plugin, and tests can't see inside the
   canvas.
3. Hand-drawn SVG: full control but more code than 1 for the same picture; only worth it for a future
   spending-over-time chart.

Chosen: 1, because the design is simple bars and HTML gets theme, accessibility and tests right with
the least code.

## Decided

- Layout A from the mockups: totals strip, chips, bars sorted worst first, inline breakdown.
- Thresholds: over budget is the backend's `over_budget` (spent > budget, so also spending with no
  budget), above 80% is 80% or more otherwise, on track below that. Rows sort by status, then % used.
- Refresh becomes an icon button in the page header instead of a button in a filter card.

## Left to the builder

- The bar axis runs to a little past 100% (about 125%) so overspending shows; bars beyond the axis
  end are capped with a clear "over" marking.
- Segment colours: three distinct tokens for hours, fuel and maintenance (add `--chart-*` tokens if
  none fit), checked in both themes.
- A site with no budget (budget 0) shows its spend with "No budget allocated" instead of a bar.
- Paging stays only if there are more than 20 sites.
- After merging, retake demo scene 8 and `docs/images/site-costs.png`, and update the scene's text
  in `DEMO_SCRIPT.md` and `DEMO_VOICEOVER.md` if a click changes (Breakdown icon → click the row).
