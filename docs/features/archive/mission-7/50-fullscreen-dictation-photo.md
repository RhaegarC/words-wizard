# Feature 50 — Full-screen dictation photo

> Priority: Medium · Mission 7 · **Status: Done — merged in [PR #167](https://github.com/RhaegarC/words-wizard/pull/167)**
> Depends on: 43 (the child detail photo and the portal record photo).
> Blocks: none.
> Source of truth: [Mission 7 sprint](../../00-mission-7-sprint.md).

## Summary

The handwriting photo is the point of a dictation record, but it sits at the side of the words. Let
a click open it across the viewport, and a second click return to the record. The image bytes are
the same object URL already fetched; nothing is fetched twice.

## User story

As a **parent or teacher**, I want to tap the photo and see the handwriting large, so I can read it
without squinting at a thumbnail, then return to the words.

## Design

### Interaction

- The record photo becomes a button with an accessible label ("View the photo full screen").
- Clicking it opens a fixed overlay (`position: fixed; inset: 0`) with a dark backdrop and the same
  object URL at `max-width: 96vw; max-height: 92vh; object-fit: contain`.
- Clicking the photo again closes it, as does a visible close button, the backdrop, or Escape.
- Opening moves focus to the close button; closing returns focus to the photo button.
- The overlay is a modal: `role="dialog"`, `aria-modal="true"`, labelled by the photo's description.
- While open, the page behind does not scroll.

It is a UI overlay, not the browser Fullscreen API, so it works on iOS Safari and needs no
permission.

### Both apps

- Child: `DictationPhoto` gains the expandable behavior for the detail view. The lazy list
  thumbnails stay non-expandable.
- Portal: `ChildPhoto` gains the same behavior in the record detail; the history thumbnails stay
  non-expandable.
- The object URL lifecycle is unchanged — the overlay reuses it and the component still revokes it
  on unmount.

## Acceptance criteria

- [x] Clicking the record photo in either app opens it full-viewport.
- [x] Clicking the photo, the close control, the backdrop or Escape closes it.
- [x] The overlay reuses the already-fetched bytes; no second request is made.
- [x] Focus enters the dialog and returns to the trigger; the dialog has an accessible name.
- [x] List thumbnails, the words, the record and every API remain unchanged.

## Test plan

- **Page/portal** — no DOM renderer; `pnpm typecheck` guards the components; the manual check
      exercises open/close, Escape, focus return, and the network panel (one photo request).
- **Manual** — child and portal record detail at desktop and phone widths; iPhone Safari.

## Documentation impact

`docs/develop/page.md` and `docs/Portal.md` describe the expandable record photo. No PRD, API,
schema or i18n change beyond the accessible labels; the backlog item is removed when this feature
doc is created.

## Risks

- **Accidental dismissal.** Clicking the photo to close matches the backlog request; the close
  button and Escape give explicit alternatives.
- **Large images.** The existing 1600px client normalisation bounds the bytes; the overlay scales
  the same object down.
- **Focus trap.** A full trap is not added; focus moves to the close control and returns on close,
  which covers the keyboard path without a focus-trap dependency.

## Out of scope

Zoom, pan, rotate, download, share or print; opening list thumbnails; changing the photo pipeline
or the record; a gallery across records.

## Verification

**Verification-only.** The page and portal tiers have no DOM renderer, and this feature changes
components and their styles, so no test can drive the overlay — the feature's own test plan names
typecheck plus a manual check. `pnpm typecheck` passes all four projects;
`vitest run page/test portal/test` passes 49 files and **428 tests** (including i18n parity for the
new labels); `pnpm build` and `pnpm build:portal` pass.

**Manual (for the reviewer).** Open a saved dictation in the child app and in the portal at desktop
and phone widths, plus iPhone Safari: open the photo, then close it by the photo, the close control,
the backdrop and Escape; confirm focus enters the dialog and returns to the trigger, the page behind
does not scroll, and the network panel shows no second photo request. Confirm a list thumbnail does
not open the overlay.
