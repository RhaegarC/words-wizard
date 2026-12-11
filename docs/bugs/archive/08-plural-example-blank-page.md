# Bug 08 — A plural example blanks the fill-blank exercise and the page

> Severity: Normal · Status: Fixed — [PR #134](https://github.com/RhaegarC/words-wizard/pull/134) merged
> Reported: 2026-12-10 · Feature: 07–08 (session engine and practice modes)

## Summary

A word whose first English example uses a plural form — `eye` with "Close your eyes." — makes the
fill-blank exercise throw while the screen is rendering. React unmounts the tree, so the child sees
an empty page instead of the exercise.

## Environment

- Production Pages build and the local dev server
- Any session that schedules `fillBlank` for the affected word (new-word rotation, comprehensive
  block, free practice, and monthly review all draw from the same mode pool)
- Content served from D1; the admin portal accepts the example because the content validator only
  reports a missing exact form editorially

## Steps to reproduce

1. Sign in and start a session (or free practice) where a word such as `eye` is scheduled with the
   fill-blank mode.
2. Open that exercise.
3. Watch the exercise route render.

## Expected

The exercise shows the example with the target word hidden — for "Close your eyes.", a blank for
"eyes" — and the usual word options.

## Actual

The screen is blank. The console shows an uncaught `Error: First example for "…" does not contain
"eye".` from `fillBlank.build`, thrown inside the `useMemo` that builds the exercise during render.
No exercise UI remains.

## Triage

- Security: none. No data is exposed, no credential is involved, and no write occurs. The failure is
  client-side rendering only.
- Severity: **Normal** — the affected session route is unusable and a reload returns to the same
  word, so the child cannot finish the session; there is no data loss. Fix branch
  `fix/plural-example-blank-page` off `develop`.

## Root cause

`extractBlank` matches only the exact citation form on a word boundary, and `fillBlank.build`
treats a `null` result as a hand-edited-bundle error and throws. The comment in `fillBlank.ts`
assumes "the content validator already guarantees the example contains the word", but
`shared/content/validate.ts` classifies `example-missing-word` as **editorial**, not fatal: a word
with a plural example is served and reaches the client. `buildExercise` runs during `useMemo` in
`SessionExerciseScreen`, so the throw is an uncaught render error and the app renders nothing.

The same code also only inspected `examples[0]`, so a word whose first example lacks the word but
whose second contains it failed despite having a usable example.

## Fix

- `extractBlank` now accepts the word's regular plural forms (`-s`, `-es`, `-ies`) after the exact
  form, and still requires a whole-word boundary. "eyes" is blanked as one token, and "eyesight" is
  not matched.
- `fillBlank.build` searches every example for the first usable one instead of only `examples[0]`.
- `buildExercise` checks `canFillBlank(word)` first. A word whose examples never mention it falls
  back to `wordToMeaning`, which every authored word supports, so content cannot blank the screen.
- `SessionExerciseScreen` labels and hints from the built exercise's mode rather than the planned
  mode, so a substituted exercise is described accurately.

## Regression tests

`page/test/modes/exercises.test.ts`:

- `extractBlank` blanks `eyes` for `eye`, `babies` for `baby`, and `boxes` for `box`;
- it still rejects `eyesight` for `eye` and a word inside another word;
- building fill-blank for the `eye`/`eyes` word yields a fill-blank exercise with the plural blanked;
- a word with no usable example builds a `wordToMeaning` exercise instead of throwing.

## Verification

2026-12-10 — `pnpm test`: 88 files passed, 1 skipped; 1186 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck` passed. The four new fill-blank tests failed before
the fix (plural extraction, plural build, second-example search, and the fallback) and pass after
it.

The manual check remains: run a session that schedules fill-blank for the affected word and confirm
the exercise renders with the plural blanked, rather than the empty page.
