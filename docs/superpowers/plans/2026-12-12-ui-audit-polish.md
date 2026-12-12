# Final audit and polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the #144 audit findings without changing behaviour.
**Architecture:** Global rules in `frontend/src/styles.scss` and `_tokens.scss`, then targeted edits in feature styles; guide updated in the same task that changes the matching code.
**Tech Stack:** Angular 20, Angular Material, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-12-ui-audit-polish-design.md`

## Global Constraints
- Tokens only; no px font sizes in component styles; keep every data-testid and accessible name.
- Phone breakpoint `max-width: 599px`; target `var(--target-min)` (44px).

## Review Focus
- Making row actions 44px on phones must not wrap or overflow table rows at 375px (style.spec overflow checks).
- Calendar event bars at 44px on phones must keep bars on one line per lane (lane-gap height matches).
- Removing tokens must not leave a `var(--removed)` reference anywhere (grep returns nothing).
- Dark mode contrast of changed text (`--color-text-faint` stays icon-only).

---

### Task 1: Phone touch targets
**Files:** `frontend/src/styles.scss`, `frontend/src/app/app.scss`, dashboard carousel, calendar scss; Test `frontend/e2e/style.spec.ts`
- [ ] Test `phone targets are at least 44px` at 375×812 on /reservations, /maintenance, /calendar, /dashboard, /sites: every visible `main button`, `main [role=button]`, `main a.header-link` has height ≥ 44 (excluding Material select triggers and inline text links). Run: FAIL.
- [ ] Add the phone rule (`.compact`, `.mat-mdc-icon-button`, `.carousel-arrow`, `.nav-btn`, `.header-link`, toggle buttons, calendar `.event`/`.lane-gap`). Run: PASS. Commit `fix(ui): 44px touch targets on phones`.

### Task 2: Type tokens and weights
**Files:** `_tokens.scss`, `styles.scss`, `_theme.scss`, every component listed by `grep -rnE "font-size:\s*[0-9.]+px|font:\s*[0-9]{3}\s+[0-9.]+px" frontend/src/app`; guide §4.
- [ ] Test `component styles use type tokens` (style.spec): reads computed font-size of `h1` in page header (= `--text-h1` value... ) — plus a source check in CI-free form: Node test in style.spec that greps `src/app` for px font sizes and expects none. Run: FAIL.
- [ ] Replace with tokens; add `--icon-sm`/`--icon-md`; weights per guide. Run: PASS. Commit `refactor(ui): type tokens everywhere`.

### Task 3: Guide alignment, stripes, budget card, tokens cleanup
**Files:** `docs/STYLE_GUIDE.md`, `_tokens.scss`, `styles.scss`, `costs.page.scss`, `operating-costs.widget.ts`, comments citing sections.
- [ ] Test: style.spec asserts no `.header-sub` on dashboard operating costs card and over-budget row has no left border wider than 1px on /dashboard/costs. Run: FAIL.
- [ ] Implement; update guide §3.3, §3.4, §6 tables row, §6.5; remove unused tokens (grep proves unused). Run: PASS. Commit `fix(ui): align guide and code, drop stripes and leftover tokens`.

### Task 4: Calendar polish and #143 leftovers
**Files:** `calendar/event-dialog.ts`, `calendar.page.html/scss`, `styles.scss` (leaflet), `auth/login.page.scss`; Test `e2e/calendar.spec.ts`.
- [ ] Test: dialog heading has no `#<id>`, equipment type capitalised, one-day event shows "Date" row; legend contains "Maintenance done". Run: FAIL.
- [ ] Implement. Run: PASS. Commit `fix(calendar): clearer event dialog and full legend`.

### Task 5: Verify and ship
- [ ] lint, build, full e2e green; detector clean; before/after screenshots; PR `Closes #144`, base `feat/143-ui-login-users-map`.
