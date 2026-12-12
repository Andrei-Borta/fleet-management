# Final audit and polish pass (#144)

## Intent
Last consistency pass before the 12 Dec 18:00 freeze, so every page follows docs/STYLE_GUIDE.md and works with gloves on a phone.

## Goals
1. Touch targets ≥ 44px on phones (< 600px): `.compact` row actions, icon buttons, carousel arrows, calendar nav and event bars, toggle buttons, card header links.
2. No fixed px font sizes in components: use `--text-*`; add `--icon-sm` (18px) and `--icon-md` (20px). Heading weights match the guide (h1/h3 600, hero 500, dialog title 500).
3. Guide follows the shipped code where they disagree: dark feedback colours, table hover (`--color-surface-hover`), `--photo-well` description. Budget rows keep their soft status tint; the guide's §3.4 lists that use. Operating costs card loses its description line.
4. No side-bar stripes: over-budget rows and the error snackbar use a tint plus icon.
5. Calendar dialog: title is event type + machine (no internal id), type capitalised, one "Date" row for one-day events; legend swatch for finished maintenance.
6. Remove unused Site Board tokens (keep `--color-on-brand*`, `--network-transfer`, which are used); fix stale section numbers in comments.
7. #143 leftovers: dark Leaflet container background, login mark sizes match the sidebar logo.

## Non-goals / anti-goals
No behaviour or data-testid changes, no new dependencies, no redesign.

## Approaches
1. **Global token and rule fixes plus targeted page edits (chosen):** one phone rule for targets, token sweep, small page edits.
2. Per-page rewrites: rejected, too much churn before the freeze.
3. Guide-only changes: rejected, the targets and stripes are real defects.
