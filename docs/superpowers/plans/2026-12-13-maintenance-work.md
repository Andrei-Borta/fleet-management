# Maintenance Work Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Maintenance page's three equal cards and Kanban board with a Work tab ordered by urgency and a History tab.

**Architecture:** Two new standalone components under `features/maintenance/` (`maintenance-work`, `maintenance-history`) built on the shared list toolbar, row card, equipment image and status badge, inside Material tabs like Operations. `maintenance-board.ts` and `service-due-soon.ts` are deleted; `service-due.ts`, the dialogs and the service stay.

**Tech Stack:** Angular 20 signals, Angular Material tabs/select/paginator, Playwright with mocked APIs.

**Spec:** `docs/superpowers/specs/2026-12-13-maintenance-work-design.md`

## Global Constraints
- No backend changes; same API calls as today.
- docs/STYLE_GUIDE.md: tokens only, `<app-status-badge>` for statuses, no inline `style=`, no hard-coded colours.
- Every flow keeps a Playwright spec; lint, build and the full e2e suite pass.
- Hold-to-confirm stays on Resolve and Complete with today's hints.

## Review Focus
1. A due machine whose revision is in progress must not also show "Plan now" (only machines with no planned or in-progress revision get the due card).
2. A defect with an intervention (planned or in progress) must not show in Open defects.
3. A failed Start/Complete/Resolve puts the card back and shows a 409 detail, as today.
4. Read-only roles see no Plan repair / Resolve / Start / Complete / Plan now.
5. The Kind filter treats open defects as Repairs and due-without-plan cards as Revisions.

---

### Task 1: Work tab

**Files:**
- Create: `frontend/src/app/features/maintenance/maintenance-work.ts`, `.html`, `.scss`
- Modify: `frontend/src/app/features/maintenance/maintenance.page.ts` (tabs Work / History, History lazily; History placeholder until Task 2), `frontend/src/app/shared/status-badge/status-badge.ts` (statuses `critical`→defective "Critical", `medium`→pending "Medium", `low`→retired "Low")
- Delete: `maintenance-board.ts`, `service-due-soon.ts`
- Test: rewrite `frontend/e2e/maintenance-board.spec.ts` as `frontend/e2e/maintenance-work.spec.ts` (keep the in-memory mock)

**Interfaces:** Produces `MaintenanceWork` (`app-maintenance-work`), `load(quiet = false)`. Sections `section[aria-labelledby]` with h2 "Open defects" / "In progress" / "Planned", each `ul.card-list` with `li[data-kind]`. Test ids `work-kind-filter`, `service-fact`.

- [ ] Step 1: tests — sections in order and sorting (critical before medium; planned by date; due-without-plan last); service fact on the planned revision ("Service overdue: 2 days overdue · 12,5 h left"); plan repair moves the defect into Planned; start then hold Complete moves it out of Work; resolve (hold) and resolve failure; parts and labour total; 409 conflict; empty / no match / retry; operator read-only; Plan now; kind filter and search; old explain-invalid and Enter-in-part-name tests kept.
- [ ] Step 2: run, expect FAIL (no sections).
- [ ] Step 3: implement per the spec; reuse the old board's update/replace/showConflict and resolve logic.
- [ ] Step 4: run `npx playwright test e2e/maintenance-work.spec.ts e2e/defect-report.spec.ts e2e/dashboard.spec.ts`, expect PASS.
- [ ] Step 5: commit `feat(ui): maintenance work queue ordered by urgency`.

### Task 2: History tab and phone fit

**Files:**
- Create: `maintenance-history.ts`, `.html`, `.scss`
- Modify: `maintenance.page.ts`
- Test: `maintenance-work.spec.ts`

**Interfaces:** Consumes `MaintenanceService.interventions()`, `equipment.list()`. Test id `history-kind-filter`; paginator "History pages".

- [ ] Step 1: tests — History lists done work newest first with "Completed …" and cost, count "N done · X RON", search and kind filter, View costs opens read-only costs; Work and History fit 375 px light and dark with no horizontal scroll.
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: run the spec, expect PASS; `npx ng lint`, `npx ng build`.
- [ ] Step 5: commit `feat(ui): maintenance history tab`.
