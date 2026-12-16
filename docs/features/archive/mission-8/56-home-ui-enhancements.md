# Feature 56 — Home UI enhancements

> Priority: Medium · Mission 8 · **Status: Done — merged in [PR #180](https://github.com/RhaegarC/words-wizard/pull/180)**
> Depends on: 11 (Home), 38 (the profile link and avatar helpers).
> Blocks: none.
> Source of truth: [Mission 8 sprint](00-mission-8-sprint.md).

## Summary

Two Home-screen fixes:

1. Remove the duplicated profile identity **on top** — the shared shell's avatar + display name —
   because Home's own top bar already shows the avatar/initial and the user's name in its greeting.
2. Keep the user's avatar **undistorted** when the viewport changes size.

The greeting, stats, compact profile link, buddy hero and every other screen keep their behaviour.

## User story

As a **child or parent**, I want one profile identity at the top of Home and a photo that stays
round and sharp when I rotate the tablet or resize the window, so the page does not look doubled or
broken.

## Design

### One profile identity on Home

Today `AppShell` renders the top-bar identity chip (`ProfileLink` with `variant="chip"`: the photo
or initial plus `profile.name`) above every route, while `HomeScreen`'s own top bar also renders the
greeting “Welcome back, {name}!” and a compact `ProfileLink` (photo or initial) in `.top-stats`.
The chip duplicates them.

- On the **Home route only**, `AppShell` does not render the identity chip in `.shell-topbar`.
- Home keeps its own top bar unchanged: the greeting with the user's name, the streak and Care
  Token stats, and the compact `ProfileLink` that opens Profile (`#/settings`).
- On compact widths (≤ 900 px) the shell top bar still shows the brand; only the chip is removed
  on Home. On desktop widths (> 900 px) the shell top bar has no brand, so on Home it collapses
  and leaves no empty row or extra gap above Home's top bar.
- Every other route keeps the shell chip unchanged. The sidebar mini-profile remains the second
  entry on desktop and is unchanged.
- No copy, label, route or handler changes; Profile is still reached from Home through the compact
  avatar/initial link.

### Avatar stays undistorted

The uploaded profile photo (and the initial circle when no photo exists) is a flex item inside
`ProfileLink`, `.top-stats` and `.shell-topbar`. With the default `flex-shrink: 1`, changing the
viewport can compress the avatar's width while its height stays fixed, turning the circle into an
oval and cropping or stretching the picture.

- `.profile-link-photo`, `.profile-link-initials`, `.user-chip-photo`, `.user-chip-initials`,
  `.mini-profile-photo` and `.mini-profile-initials` never shrink or grow: `flex: 0 0 auto`
  (`flex-shrink: 0`), `aspect-ratio: 1 / 1`, with their existing fixed sizes (38 px compact, 34 px
  chip, 46 px mini-profile) and `object-fit: cover` on the photos. Photos are `display: block`.
- `.profile-link` itself does not shrink, so the avatar and the compact link keep their square
  footprint. When a header runs tight, the surrounding text or cards wrap/yield rather than the
  avatar.
- The same rule applies to the shared `ProfileLink` on every route, so the fix covers the Home
  compact avatar and the chip used on other screens; the buddy artwork in `AvatarStage` is
  unchanged (its square containers already keep it proportional).

## Acceptance criteria

- [x] On Home, the shell top bar no longer shows the avatar and display-name chip; the page shows
      only Home's greeting, stats and compact profile avatar/initial.
- [x] Other routes still show the shell identity chip; the sidebar mini-profile is unchanged.
- [x] Home still opens Profile from its compact avatar/initial link, and the greeting still shows
      the user's name.
- [x] At desktop widths Home has no empty top-bar gap; at compact widths the brand row remains.
- [x] The user's avatar photo and initial circle stay square (1:1) and undistorted at phone, tablet
      and desktop widths and while resizing; photos crop with `object-fit: cover`.
- [x] No copy, route, API, schema or i18n change.

## Test plan

- **Page** — the page tier has no DOM renderer; `pnpm typecheck` guards the shell and Home wiring;
  the manual check resizes the viewport and compares the avatar.
- **Manual** — on Home at phone, tablet and desktop widths, including crossing the 900 px
  breakpoint: confirm the top chip is gone, the greeting and compact avatar remain, Profile opens
  from the compact avatar, the brand row is right on compact widths and there is no blank gap on
  desktop; with an uploaded avatar, drag the width and confirm the circle stays round and the photo
  is not stretched or squashed; check the chip on another route and the sidebar mini-profile.

## Documentation impact

- [docs/develop/page.md](../../../develop/page.md): the “Profile link” paragraph — Home uses only its
  compact top-bar link, the shell chip is for other routes, and the avatar sizes are locked square.
- No PRD change: [10-PRD-Home.md](../../../prd/10-PRD-Home.md) still describes the top-right photo/initial
  link and the Home hub; no levels, rules or data change.

## Risks

- **Losing the profile entry on Home.** The compact avatar/initial link and the greeting remain;
  the manual check confirms Profile opens from Home.
- **Tight headers.** A non-shrinking avatar could crowd a narrow header; the greeting and title
  wrap and the stat cards keep their compact phone layout, so the avatar must not overflow the
  viewport.
- **Other screens.** The shared avatar rule touches the chip and sidebar; their layout must stay
  as designed.

## Out of scope

Changing the Home greeting, stats, buddy hero, quest cards, topic strip or profile navigation;
changing the profile page; removing the shell chip from other routes; changing the sidebar
mini-profile layout; changing the buddy artwork or profile photo upload; any API, schema or copy
change.

## Verification

**Verification-only.** The page tier has no DOM renderer and this feature changes the shell's
Home header rendering plus shared CSS, so no test can assert the rendered layout — the feature's
own test plan names typecheck plus a manual check. `pnpm typecheck` passes all four projects;
`vitest run page/test portal/test` passes 51 files and **437 tests**; `pnpm build` and
`pnpm build:portal` pass. Full suite: `pnpm test` — 98 files passed, 1 skipped; **1,321 tests
passed**, 5 skipped.

**Manual (for the reviewer).** On Home at phone, tablet and desktop widths and crossing the 900 px
breakpoint: confirm the top chip is gone, the greeting and compact avatar remain and open Profile,
the brand row is right on compact widths and there is no blank gap on desktop; with an uploaded
avatar, resize the viewport and confirm the circle stays round and the photo is not stretched or
squashed; check the chip on another route and the sidebar mini-profile.
