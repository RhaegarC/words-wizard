# Bug 10 — The Home hero copy overlaps the buddy artwork at the 900px breakpoint

> Severity: Normal · Status: Fixed — [PR #140](https://github.com/RhaegarC/words-wizard/pull/140) merged
> Reported: 2026-12-11 · Feature: 11 (Home)

## Summary

At the intermediate breakpoint the Home hero reserves 260px for the buddy, but the artwork is
270px wide and starts 3px from the left edge, so the name, stage copy and meters begin 13px inside
the picture. The copy paints above the artwork (`z-index: 2`), so it covers it. Wide screens and the
stacked layout below 650px are correct.

## Environment

- Production Pages build and the local preview
- Viewports from 651px to 900px, including rotation to a landscape phone
- Chromium (Chrome and Edge share the layout engine); Safari expected to behave the same because
  the fault is arithmetic, not engine-specific

## Steps to reproduce

1. Sign in and open Home.
2. Resize the window through 900–651px.
3. Watch the left edge of the buddy information against the right edge of the artwork.

## Expected

The information column starts after the artwork, with the intended gap, at every width.

## Actual

Between 651px and 900px the copy starts 13px before the artwork ends and obscures it.

## Triage

- Security: none. The defect is presentational and reads no data.
- Severity: **Normal** — the Home card looks broken at common tablet and split-window widths, but
  nothing is unusable and no data is written.
- Fix branch `feature/40-home-hero-overlap` off `develop`.

## Root cause

The hero's reservation and the artwork's geometry were separate literals:

- `.hero { padding-left: 310px }` and `.hero-pet { left: 24px; width: 270px }`;
- at `max-width: 900px`, `.hero { padding-left: 260px }` and `.hero-pet { left: 3px }`, with the pet
  still 270px wide.

`3 + 270 = 273 > 260`, so the copy began 13px inside the art. The padding was correct only for the
base artwork size; changing one literal without the other is what created the overlap.

## Fix

The reserved column is now derived from the artwork:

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
}
```

At `max-width: 900px` only the variables change — `--hero-pet-size: 220px`,
`--hero-pet-inset: 8px` — which reserves 248px and leaves a 20px gap. The old `padding-left: 260px`
and `.hero-pet { left: 3px }` overrides are removed. The `max-width: 650px` stacked block is
unchanged.

## Verification

`pnpm build` and `pnpm check:dist` pass. A Chromium audit measured the production CSS bundle and
the Home hero's markup at the affected viewports:

| Viewport | Pet position | Copy–pet gap | Scroll width / viewport |
|---|---|---|---|
| 1440×900 | absolute | 20.0px | 1440 / 1440 |
| 1100×900 | absolute | 20.0px | 1100 / 1100 |
| 1024×900 | absolute | 20.0px | 1024 / 1024 |
| 901×900 | absolute | 20.0px | 901 / 901 |
| 900×900 | absolute | 20.0px | 900 / 900 |
| 768×900 | absolute | 20.0px | 768 / 768 |
| 651×900 | absolute | 20.0px | 651 / 651 |
| 650×900 | static | stacked | 650 / 650 |
| 480×900 | static | stacked | 480 / 480 |
| 360×780 | static | stacked | 360 / 360 |
| 320×780 | static | stacked | 320 / 320 |
| 844×390 | absolute | 20.0px | 829 / 844 |

Re-applying the old `260px` padding and 270px pet to the same harness reproduces the defect with a
**-13.0px** gap at 900px, 768px and 651px, so the measurement fails when the CSS regresses.

The audit uses a static fixture with the real hero markup and the built CSS because Home requires an
Entra sign-in; the remaining manual check is the live Home screen in Safari and a phone rotation.

`Verification:` Chromium at 1440, 1100, 1024, 901, 900, 768, 651, 650, 480, 360, 320 and 844×390 —
copy never overlaps the art above 650px, the pet is static at and below 650px, and no width
overflows horizontally.
