# Feature 55 — Dictation landing UI enhancements

> Priority: Medium · Mission 8 · **Status: Done — merged in [PR #178](https://github.com/RhaegarC/words-wizard/pull/178)**
> Depends on: 52 (the dictation difficulty selector) and 42 (the dictation landing and actions).
> Blocks: none.
> Source of truth: [Mission 8 sprint](00-mission-8-sprint.md).

## Summary

Two layout refinements to the dictation landing screen only:

1. The three difficulty cards — Beginner, Intermediate and Expert — sit **on one line**.
2. **Start dictation** and **Back to practice** sit **on one line**.

The levels, their clues, the run, the writing window and the saved record do not change.

## User story

As a **child or parent**, I want the three levels side by side and the start actions beside each
other, so I can compare the levels and start or go back without scrolling past a stacked column.

## Design

### Difficulty cards on one line

- `DictationLandingScreen` keeps the same three level buttons inside the existing
  `.dictation-difficulty-options` radio group: Beginner, Intermediate and Expert, Beginner selected
  by default.
- `.dictation-difficulty-options` becomes one row of three equal columns —
  `display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: stretch` with the
  existing gap — so the cards are always side by side at phone, tablet and desktop widths.
- Cards are equal width and height within the row; each card's label and short body are centred
  and wrap inside the card on narrow screens instead of pushing the row to a second line or
  scrolling horizontally. Card padding and type scale may step down on narrow phones so the text
  stays legible.
- The radio-group semantics (`role="radiogroup"`, `role="radio"`, `aria-checked`), the selected
  style, the click handlers and the copy are unchanged.
- The difficulty container's existing max-width may widen (for example to ~560 px) if needed for
  three readable cards; the row still fits a 320 px-wide screen.

### Start actions on one line

- The landing wraps **Start dictation** (`dictation.start`) and **Back to practice**
  (`dictation.backHome`) in one action row — the same one-line pattern as feature 54's challenge
  landing.
- The row is `display: flex; flex-wrap: nowrap; justify-content: center; align-items: center` with
  a gap; both buttons stay on the same line at every width, wrapping their own labels rather than
  stacking, and never scroll horizontally.
- Button order, labels, classes, handlers and the loading, error, empty and no-speech states are
  unchanged; those states keep their single action button.

## Acceptance criteria

- [x] The three difficulty cards are on one line at phone, tablet and desktop widths, equal in
      width and height, with no second row and no horizontal scroll.
- [x] Card labels and bodies wrap inside the cards on narrow screens without clipping.
- [x] The three levels remain selectable with the same radio semantics, default and selected
      style; the chosen level still applies to the run.
- [x] **Start dictation** and **Back to practice** are on one line at every width with no
      horizontal scroll.
- [x] The loading, error, empty and no-speech states, the run and the saved record are unchanged.
- [x] No API, schema, route or i18n change.

## Test plan

- **Page** — the page tier has no DOM renderer; `pnpm typecheck` guards the landing wiring and the
  manual check covers the layout.
- **Manual** — open the dictation landing at phone (~320–390 px), tablet and desktop widths:
  confirm the three level cards share one row, text wraps inside them, selecting each level still
  marks it and starts with the right clue, and Start dictation / Back to practice share one line.

## Documentation impact

- [docs/develop/page.md](../../../develop/page.md): the landing's one-line difficulty row and action row.
- No PRD change: the levels, clue rules and per-run choice in §7.10 are unchanged.
- No locale change; no API or schema change.

## Risks

- **Narrow phones.** Three cards across 320 px are tight; the body copy wraps to several lines and
  the cards grow together. A slightly wider container and a smaller type step keep them readable.
- **Long labels.** "Intermediate" and "Back to practice" can wrap; the row must not wrap.
- **Touch targets.** The level cards and both buttons still meet the app's touch size.

## Out of scope

Changing the levels, labels, clue visibility, default, per-run capture or storage; making the
level selection remembered or stored; changing the Start/Back handlers, the loading, error, empty
or no-speech states; changing the run, the readings, the writing window or the record; a shared
keyboard or any feature 54 change.

## Verification

**Verification-only.** The page tier has no DOM renderer and this feature changes only the
landing's markup and CSS, so no test can assert the rendered layout — the feature's own test plan
names typecheck plus a manual check. `pnpm typecheck` passes all four projects;
`vitest run page/test portal/test` passes 51 files and **437 tests**; `pnpm build` and
`pnpm build:portal` pass. Full suite: `pnpm test` — 98 files passed, 1 skipped; **1,321 tests
passed**, 5 skipped.

**Manual (for the reviewer).** Open the dictation landing at phone (~320–390 px), tablet and
desktop widths: confirm the three level cards share one row with text wrapping inside them and no
horizontal scroll, selecting each level still marks it and starts with the right clue, and Start
dictation / Back to practice share one line.
