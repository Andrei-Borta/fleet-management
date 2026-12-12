# Crisp islands: login, users and map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the login, users and fleet map pages to the Crisp islands guide without changing behaviour.

**Architecture:** Template and SCSS changes inside `features/auth`, `features/users`, `features/map`, reusing the global `.card`, `.card-header`, `.card-icon`, `.count-tag` classes and `<app-status-badge>`. No new shared component.

**Tech Stack:** Angular 20, Angular Material, Leaflet, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-ui-login-users-map-design.md`

## Global Constraints
- Tokens only (`var(--…)`): no hex/rgb, no px font sizes, no inline styles, no new global CSS outside `src/styles/` (except existing `styles.scss` blocks).
- Keep every `data-testid`, accessible name and locator the existing specs use (`heading 'Sign in'`, buttons named by role label, `table 'Users'`, `progressbar 'Loading users'`, `fleet-map`, `map-marker-*`, `map-*-filter`).
- One primary (`mat-flat-button`) per view; statuses only through `<app-status-badge>`.
- Before/after screenshots at 1440 light, 1440 dark and 375 for the PR.

## Review Focus
- 375px with the login demo buttons: four buttons must wrap without horizontal scroll (existing `login fits 375px` test covers it).
- Long user names/emails on phones must wrap, not widen the table (existing `overflow-wrap`).
- Map at 375px: the card must not exceed the viewport height so the filters stay reachable; test map box height ≤ viewport.
- Dark mode Leaflet controls and popups: already token-styled in `styles.scss`; verify by screenshot.
- Empty/failed map states keep their messages (existing specs).

---

### Task 1: Login island
**Files:** Modify `frontend/src/app/features/auth/login.page.{html,scss}`; Test `frontend/e2e/auth.spec.ts`
- [ ] Add test `login shows the product and demo roles`: `getByTestId('login-brand')` contains `Fleet Manager`; `getByRole('heading', { name: 'Demo accounts' })` visible; the four role buttons visible.
- [ ] Run `npx playwright test e2e/auth.spec.ts`; expect the new test to FAIL on `login-brand`.
- [ ] Wrap both sections in one `.login-island` card: brand row (`.logo`-style amber mark + "Fleet Manager", `data-testid="login-brand"`), `<app-page-header>` inline, the form, then a ruled `.demo-accounts` block with `h2` "Demo accounts" and the button row (no description line). Error line uses `--color-danger` with an icon.
- [ ] Run the spec; expect PASS. Commit `feat(ui): restyle the sign-in page`.

### Task 2: Users card header
**Files:** Modify `frontend/src/app/features/users/users.page.{html,scss}`; Test `frontend/e2e/users.spec.ts`
- [ ] Add assertion in the existing list test: `getByTestId('users-count')` has text equal to the number of mocked users.
- [ ] Run the spec; FAIL.
- [ ] Add `.card-header` (muted `group` `.card-icon`, `h2` "Accounts", `.count-tag` `data-testid="users-count"`, `aria-hidden` not set since it is the only count) above the table states; "You" becomes a neutral pill `.self-label` (border, `--radius-sm`, `--text-label`); card gets `.table-card`.
- [ ] Run the spec; PASS. Commit `feat(ui): restyle the users page`.

### Task 3: Map card
**Files:** Modify `frontend/src/app/features/map/map.page.{html,scss,ts}`; Test `frontend/e2e/map.spec.ts`
- [ ] Add test `map card shows a legend and fits the viewport`: `getByTestId('map-legend')` contains `Available` and `Defective` badges with counts `1`; at 375×812 the `fleet-map` bounding box height ≤ 812 and `scrollWidth <= innerWidth`.
- [ ] Run; FAIL.
- [ ] Add `.card-header` (`map` icon, `h2` "Machines", count tag of `filtered().length`) and a legend row of `<app-status-badge>` per status present in `filtered()` with its count (`legend = computed<{status, count}[]>`). Map body height `clamp(20rem, 100dvh - 18rem, 44rem)`; remove fixed 480px.
- [ ] Run map spec; PASS. Commit `feat(ui): restyle the fleet map page`.

### Task 4: Verify and ship
- [ ] `npm run lint && npm run build`, then the full `npm run e2e` with the backend running; all green.
- [ ] Screenshots before (from `main`) and after; open PR "feat(ui): crisp islands for login, users and map" with `Closes #143`.
