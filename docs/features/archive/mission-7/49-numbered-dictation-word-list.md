# Feature 49 — Numbered dictation word list

> Priority: Medium · Mission 7 · **Status: Done — merged in [PR #165](https://github.com/RhaegarC/words-wizard/pull/165)**
> Depends on: 43 (the child dictation detail and the portal record).
> Blocks: none.
> Source of truth: [Mission 7 sprint](../../00-mission-7-sprint.md).

## Summary

Both dictation review views show the saved words as a vertical list. Show them as one flowing,
numbered sequence instead — `1. apple  2. banana  3. grape` — wrapping automatically, so a parent
or teacher can read the whole dictation at a glance beside the photo.

The words, their order and the saved record do not change.

## User story

As a **parent or teacher**, I want the dictation words numbered and flowing on one line, so I can
compare them with the handwriting photo quickly.

## Design

### Child detail

`DictationDetailScreen` renders the snapshot in an ordered list. The list becomes a wrapping flex
row:

- each item is `${index + 1}. ${word.text}`, in snapshot order;
- list markers are removed (`list-style: none`) so the number is not announced twice;
- the row uses `display: flex; flex-wrap: wrap; gap: 4px 14px`;
- the `<ol>` stays, so assistive technology still reads the sequence as ordered.

### Portal record

The portal's record detail mirrors it with Tailwind: an `<ol>` with `list-none`, `flex`,
`flex-wrap`, `gap-x-4 gap-y-1.5`, and the same numbered text per item.

### Layout

- No fixed columns; long words wrap as a unit and the row never scrolls horizontally.
- The heading, photo, date and delete control are unchanged.

## Acceptance criteria

- [x] The child detail shows the snapshot words inline and numbered, in order.
- [x] The portal record shows the same numbered sequence.
- [x] The row wraps at phone and desktop widths with no horizontal scrollbar.
- [x] The saved record, order, photo and every other control are unchanged.
- [x] No API, schema, i18n or route change.

## Test plan

- **Page/portal** — no DOM renderer; `pnpm typecheck` guards the two components; the manual check
      compares the numbered row with the snapshot order.
- **Manual** — open a saved dictation in the child app and in the portal at desktop and phone
      widths; confirm `1. … 2. …` order and wrapping.

## Documentation impact

`docs/develop/page.md` and `docs/Portal.md` describe the numbered row. No PRD change; the backlog
item is removed when this feature doc is created.

## Risks

- **Long lists.** Thirty words (feature 51) make a taller row; wrapping keeps it readable without a
  new screen or pagination.
- **Screen readers.** The explicit `1.` text inside a marker-less `<ol>` keeps the order audible
  without a duplicate marker.

## Out of scope

Changing or editing the saved words or their order; adding meanings or images to the row; a table
or per-word card layout; pagination.

## Verification

**Verification-only.** The page and portal tiers have no DOM renderer, and this feature changes
only the markup and its styles, so no test can assert the rendered row — the feature's own test
plan names typecheck plus a manual check. `pnpm typecheck` passes all four projects;
`vitest run page/test portal/test` passes 49 files and **428 tests**; `pnpm build` and
`pnpm build:portal` pass.

**Manual (for the reviewer).** Open a saved dictation in the child app and in the portal at desktop
and phone widths; confirm `1. … 2. …` order matches the snapshot, the row wraps without a
horizontal scrollbar, and the photo, date and delete control are unchanged.
