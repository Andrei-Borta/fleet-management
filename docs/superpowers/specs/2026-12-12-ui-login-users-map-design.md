# Crisp islands: login, users and fleet map (#143)

## Intent
Bring the three Demo 2 pages in line with docs/STYLE_GUIDE.md so the app reads as one product at the Demo 2 review.

## Goals
- Login: one centred island on the canvas with logo, product name and the sign-in form; demo roles as a compact row of stroked buttons under a ruled "Demo accounts" divider, no description line.
- Users: ruled card header (muted icon, title, count), "You" as a neutral pill, role subline on phones.
- Fleet map: ruled card header, viewport-based map height (`clamp`) instead of a fixed 480px, Leaflet popups and controls on tokens so dark mode works.
- Light, dark and 375px all look right; Playwright green.

## Non-goals / anti-goals
- No behaviour change, no removed or renamed `data-testid`, no new dependencies, no hard-coded colours or px font sizes.

## Approaches
1. **SCSS and template restyle per page (chosen).** Smallest diff, stays inside the three features, reuses shared classes.
2. New shared "auth layout" component. Rejected: only one page uses it, and it adds scope before the freeze.
3. Leave the pages and fix only in #144's global pass. Rejected: #143 explicitly owns these pages.

## Left to the builder
Exact spacing, icon choice and the clamp values, within the tokens.
