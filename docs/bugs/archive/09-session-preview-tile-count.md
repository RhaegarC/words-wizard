# Bug 09 — The session landing previews more words than the plan has

> Severity: Normal · Status: Fixed — [PR #138](https://github.com/RhaegarC/words-wizard/pull/138) merged
> Reported: 2026-12-11 · Feature: 07 (session plan), 11 (Home and session landing), 34 (practice hub)

## Summary

The daily session card shows more artwork tiles than the plan has words — six tiles for a
five-word day, for example. The preview slices the first six entries of `plan.words`, but the plan
also holds one **comprehensive** entry per word, so the slice counts plan entries rather than
distinct words. The monthly review landing had the same slice and the same mismatch.

## Environment

- Production Pages build and the local dev server
- A daily plan with fewer than six learning words, so the comprehensive entries fall inside the
  six-entry slice
- The same code on the monthly review landing; a review plan is built by the same `buildSession`

## Steps to reproduce

1. Open a day whose plan has five learning words.
2. On the session landing, compare the artwork strip with the "new words" count.
3. Open a monthly review whose plan has fewer than six distinct words and compare the same way.

## Expected

One artwork tile per distinct planned word, in plan order, capped at six. The count labels, chips
and estimated minutes are unchanged.

## Actual

The strip shows six tiles for five words. The tiles stop corresponding to the words the card
describes because the last entries are the comprehensive repeats.

## Triage

- Security: none. The defect is display-only; no data is read or written differently.
- Severity: **Normal** — the card promises more words than the session holds, but the session,
  progress and commits are unaffected.
- Fix branch `feature/39-session-intro-icon-count` off `develop`.

## Root cause

Both landing screens built the preview as:

```ts
const previewWords = plan.words
  .slice(0, 6)
  .map((entry) => getWord(entry.wordId))
  .filter((word) => word !== undefined)
```

`buildSession` returns the per-word learning entries followed by one comprehensive entry per word,
so a five-word plan has ten entries. Slicing six entries therefore selects five learning entries
plus the first comprehensive repeat.

## Fix

`src/shared/session.ts` gains `previewWordIds(plan, limit = 6)`: it walks the plan in order, skips
`comprehensive` entries and any `wordId` it has already returned, and stops at the limit. Both the
session and review landings map those ids through `getWord`, so one helper now defines what "one
word" means for every preview strip. The counts, chips and minutes are untouched.

## Regression tests

`src/shared/test/session.test.ts`:

- five per-word entries plus five comprehensive entries return five ids;
- ten distinct words return six;
- order follows the plan, including a comprehensive entry between two words;
- a repeated non-comprehensive word id returns once;
- a custom limit is honoured;
- an empty plan returns an empty array.

## Verification

2026-12-11 — the six new tests failed before the fix with
`TypeError: previewWordIds is not a function` (43 existing tests passed), and pass after it:
`shared/test/session.test.ts` 49 passed. The frontend suites (`page`, `shared`, `portal`) pass with
847 tests. The full suite (`pnpm test`) passes: 88 files, 1193 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck` is clean.

The manual check remains: open a daily session with fewer than six words and one with more, at
desktop and phone widths, and compare the tiles with the "new words" count; do the same on a short
monthly review.
