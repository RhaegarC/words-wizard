# Feature 40 — Home hero overlap

> Priority: Medium (bug) · Mission 5 · **Status: Done — merged in [PR #140](https://github.com/RhaegarC/words-wizard/pull/140)**
> Depends on: 11 (Home).
> Blocks: none.
> Source of truth: [Mission 5 sprint](../../00-mission-5-sprint.md).

## Summary

At some viewport widths the Home hero's buddy artwork and the buddy information collide: the text
column begins before the artwork ends, so the name, stage copy and meters sit on the picture. The
layout is correct on wide screens and correct again once it stacks on narrow screens, but the
intermediate breakpoint reserves less than the avatar's own width.

This is the scheduled fix for backlog bug 17. Its implementation PR records the defect in
`docs/bugs/` and is verified across the affected widths, because the change is CSS-only.

## User story

As a **child or parent**, I want the buddy picture and the buddy's information to stay in their own
places when the window or device rotates, so the Home card never looks broken.

## Design

### Root cause

The hero is a fixed-position composition:

- `.hero` reserves the avatar column with `padding-left: 310px`;
- `.hero-pet` is absolutely positioned at `left: 24px` with `width: 270px`;
- `.hero-copy` fills the remaining flex space and paints above the pet (`z-index: 2`).

At the `max-width: 900px` breakpoint the padding drops to `260px` and the pet moves to `left: 3px`,
but the pet stays `270px` wide. The copy therefore starts 13px inside the artwork and, because it
paints above it, covers it. Below `650px` the layout switches to a column and the collision
disappears.

### Fix

Make the reserved column a consequence of the avatar's size rather than a number copied beside it:

```css
.hero {
  --hero-pet-size: 270px;
  --hero-pet-inset: 24px;
  --hero-pet-gap: 20px;

  padding: 32px 38px 30px
    calc(var(--hero-pet-inset) + var(--hero-pet-size) + var(--hero-pet-gap));
}

.hero-pet {
  left: var(--hero-pet-inset);
  width: var(--hero-pet-size);
  height: var(--hero-pet-size);
  bottom: -23px;
}
```

At `max-width: 900px`, shrink the pet and its inset together instead of shrinking only the padding.
The old `padding-left: 260px` and `.hero-pet { left: 3px }` overrides are **removed**; only the
variables change:

```css
@media (max-width: 900px) {
  .hero {
    --hero-pet-size: 220px;
    --hero-pet-inset: 8px;
  }
}
```

The padding formula then reserves `8 + 220 + 20 = 248px` — narrower than today's 260px, so the copy
gains space while the overlap is gone. The existing `max-width: 650px` block already replaces the
padding with the stacked shorthand and sets `.hero-pet` to `position: static`; that block is kept
unchanged.

The decorative `.hero::after` circle is unrelated and untouched.

### Why not switch to a two-column grid entirely

An in-flow grid would also fix the collision, but it changes the pet's negative bottom offset and
the decorative composition, and it would need a new visual review at every width. The variable
approach keeps the current appearance on wide screens and makes the reservation impossible to
desynchronise from the avatar size.

### Breakpoints to verify

Desktop (≥1100px), 1024px, 901px, 900px, 768px, 651px, 650px, 480px, and a landscape phone
(844×390). At 900px and 651px the copy must start after the art; at 650px and below the stacked
layout must match today's.

## Acceptance criteria

- [x] At every width from 320px to 1440px, no text or control overlaps the buddy artwork.
- [x] The avatar column is derived from the avatar size, not duplicated as a padding literal.
- [x] At 900px the copy has at least the computed gap after the art.
- [x] The ≤650px stacked layout is visually unchanged.
- [x] No horizontal scrollbar appears on Home at any tested width.

## Test plan

- **Verification-only** — this is a CSS layout change with no runtime branch. The implementation PR
  records the widths checked (the list above), the browser (Chrome and Safari), and the observed
  result in a `Verification:` line, following the TDD standard's verification-only shape.
- **Existing tier** — `pnpm build` and `pnpm check:dist` must pass; no unit test can assert the
  geometry meaningfully without a browser, and inventing one would not fail when the CSS
  regressed.
- **Manual** — resize the Home screen continuously through 900–651px and rotate a phone; confirm the
  copy never paints over the art and that the layout snaps to the column only at 650px.

## Documentation impact

No PRD, route, i18n or schema change. The backlog bug row is removed when the feature lands, and
`docs/bugs/` receives the report with the verified widths.

## Risks

- **Other fixed-size art.** The same pattern (a literal padding matching an absolutely positioned
  element) may exist elsewhere; this feature fixes the Home hero only. A future sweep can use the
  same variable technique.
- **Browser zoom.** A zoomed page may cross the breakpoint differently; the formula still reserves
  the pet's actual CSS width, so the invariant holds.

## Out of scope

Redesigning the hero; changing the artwork or its blend mode; changing the stacked layout; auditing
every screen for similar fixed-padding collisions.
