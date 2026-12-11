# Feature 39 — Session intro icon count

> Priority: High (bug) · Mission 5 · **Status: Done — merged in [PR #138](https://github.com/RhaegarC/words-wizard/pull/138)**
> Depends on: 07 (the session plan), 11 (Home and the session landing), 34 (the practice hub).
> Blocks: none.
> Source of truth: [Mission 5 sprint](../../00-mission-5-sprint.md).

## Summary

The daily session landing sometimes shows more artwork tiles than the plan has words — six icons
for five words, for example. The preview takes the first six entries of `plan.words`, but that
array also contains one **comprehensive** entry per word, so the tiles stop corresponding to the
words the landing describes.

The fix is to render one tile per distinct planned word, capped at six. The count labels and the
plan itself do not change.

This is the scheduled fix for backlog bug 16. Its implementation PR also records the defect in
`docs/bugs/` following the bug workflow.

## User story

As a **child**, I want the picture strip on the session card to show the words I am about to
practise, so the card does not promise more words than the session holds. As a **parent**, I want
the count and the pictures to agree at a glance.

## Design

### Root cause

`SessionLandingScreen` builds its preview with:

```ts
const previewWords = plan.words
  .slice(0, 6)
  .map((entry) => getWord(entry.wordId))
  .filter((word) => word !== undefined)
```

`buildSession` returns the per-word entries followed by one comprehensive entry per word, so a
five-word day has ten entries. The slice of six therefore counts plan entries, not words.

### Fix

Add a pure helper beside the other plan helpers, in `src/shared/session.ts`:

```ts
/** One id per distinct practice word, in plan order, capped at `limit`. */
export function previewWordIds(
  plan: SessionPlan,
  limit = 6,
): string[] {
  const seen = new Set<string>()
  const ids: string[] = []

  for (const entry of plan.words) {
    // Comprehensive entries repeat a word already in the plan.
    if (entry.kind === "comprehensive" || seen.has(entry.wordId)) {
      continue
    }

    seen.add(entry.wordId)
    ids.push(entry.wordId)

    if (ids.length >= limit) {
      break
    }
  }

  return ids
}
```

`SessionLandingScreen` maps those ids through `getWord` and renders the existing `WordArtwork`
tiles. The helper is the only place that decides what "one word" means for the preview, so the
screen cannot drift from it again.

Rejected alternatives:

- **`slice(0, newCount + repeatCount)`** — a daily plan can also contain review entries, and the
  chips already show them; a count-derived slice would still be wrong when the first entries are
  reviews.
- **Filtering by `kind !== "comprehensive"` alone** — correct today, but a future plan kind that
  repeats a word would reintroduce the mismatch; the distinct-id set is the real invariant.

### Rendering

- No layout or CSS change: the existing `.preview-words` strip renders between zero and six tiles.
- The strip stays `aria-hidden="true"`; the visible plan counts and chips carry the accessible
  information, so no new announcement is added.
- The count text (`preview.newCount + preview.repeatCount`), the chips and `screenCount` are
  untouched.

## Acceptance criteria

- [x] A five-word daily plan renders exactly five tiles; a one-word plan renders one; a ten-word
      plan renders six.
- [x] A comprehensive entry never adds a tile for a word that is already represented.
- [x] Tiles follow plan order and are distinct by `wordId`.
- [x] The count labels, chips and estimated minutes are unchanged.
- [x] The helper is covered by unit tests and the screen uses it; no second slice remains.

## Test plan

- **Unit** — `shared/test/session.test.ts`: a plan with five per-word entries and five
  comprehensive entries returns five ids; ten distinct words return six; a repeated word id appears
  once; order follows the plan; an empty plan returns an empty array.
- **Page** — the landing renders from the helper. The page tier has no DOM renderer, so the count
  is asserted at the helper boundary; `pnpm typecheck` guards the wiring.
- **Manual** — open a daily session with fewer than six words and at least seven, at desktop and
  phone widths, and compare the tiles with the "new words" count.

## Documentation impact

The PRD's session-landing description needs no change; the backlog bug row is removed when the
feature lands, and `docs/bugs/` receives the report. No i18n, route or schema change.

## Risks

- **Plan shape drift.** The helper intentionally treats any repeated `wordId` as one tile, so a
  future plan that practices one word in several blocks still previews one tile. That is the desired
  meaning of "the words in this session".
- **Artwork missing.** A word with no approved art already falls back through `WordArtwork`; the
  helper returns ids only, so the existing fallback is unchanged.

## Out of scope

Changing how modes are assigned; changing the six-tile cap; changing the count labels; adding a
carousel or animation.
