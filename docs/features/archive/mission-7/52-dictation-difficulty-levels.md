# Feature 52 — Dictation difficulty levels

> Priority: Medium · Mission 7 · **Status: Done — merged in [PR #170](https://github.com/RhaegarC/words-wizard/pull/170)**
> Depends on: 42 (the dictation run), 48 (the picture/meaning clue).
> Blocks: none.
> Source of truth: [Mission 7 sprint](../../00-mission-7-sprint.md).

## Summary

Let the child choose how much help a dictation run shows before starting:

1. **Beginner** — the image (or emoji) **and** the Chinese meaning.
2. **Intermediate** — the image (or emoji) only.
3. **Expert** — no image or Chinese meaning.

The choice is per run, chosen on the dictation landing before **Start**. Beginner is the default.
The spelling is never shown at any level.

## User story

As a **child or parent**, I want to choose how much of a clue the dictation gives, so the same
exercise can be easier at first and harder as spelling improves.

## Design

### Landing

The instructions screen gains a three-option group under the lead:

| Level | Label | Clue |
|---|---|---|
| Beginner (default) | "Beginner" | image/emoji + Chinese meaning |
| Intermediate | "Intermediate" | image/emoji only |
| Expert | "Expert" | none |

- Buttons behave as a radio group (`role="radiogroup"` / `aria-checked`); the selected level is
  visibly marked.
- **Start** captures the current choice into the run; changing the selection on the landing after a
  run starts does not alter that run.
- Copy: `dictation.difficultyTitle`, `dictation.beginner`, `dictation.intermediate`,
  `dictation.expert` and a short body for each, in both locales.

### Run

`DictationRunScreen` renders the feature-48 clue according to the captured difficulty:

- Beginner: image/emoji + `meaningZh` (today's behavior);
- Intermediate: image/emoji, no meaning;
- Expert: no clue block.

A shared pure helper owns the visibility matrix:

```ts
export type DictationDifficulty = "beginner" | "intermediate" | "expert"

export function dictationClue(difficulty: DictationDifficulty): {
  readonly image: boolean
  readonly meaning: boolean
}
```

- `beginner` → `{ image: true, meaning: true }`
- `intermediate` → `{ image: true, meaning: false }`
- `expert` → `{ image: false, meaning: false }`

The image fallback chain is unchanged: authored image, else emoji, else 📘. Expert renders nothing.
The speech-failure retry keeps the same level's clue.

### State and data

- `DictationProvider` holds the landing selection for the current mount and a `runDifficulty`
  captured at Start; `reset` returns the selection to Beginner.
- The record, Worker payload and review screens do not store or show the difficulty.
- No API, schema, route or content change.

## Acceptance criteria

- [x] The landing offers Beginner, Intermediate and Expert, with Beginner selected by default.
- [x] Starting a run captures the selected level; the run's clue matches it for every word and the
      speech-retry state.
- [x] Beginner shows image/emoji and Chinese meaning; Intermediate shows image/emoji only; Expert
      shows neither.
- [x] The spelling, phonetic and English definitions are never shown at any level.
- [x] Changing the landing choice after a run has started does not change that run.
- [x] The saved record and review screens are unchanged.
- [x] Both locales cover the new copy.

## Test plan

- **Unit** — `shared/test/dictation.test.ts`: `dictationClue` returns the three visibility pairs.
- **Page** — no DOM renderer; `pnpm typecheck` guards the provider and run wiring; the manual check
      starts one run at each level and compares the clue, including the speech-retry state.
- **Manual** — Beginner/Intermediate/Expert on a word with an image, one with only an emoji, and
      one with neither; confirm no spelling anywhere.

## Verification

2026-12-14 — `pnpm test`: 94 files passed, 1 skipped; 1273 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build` and `pnpm check:dist` passed.

New coverage: `shared/test/dictation.test.ts` (`dictationClue` for the three levels and the Beginner
default); `page/test/domain/dictationDifficulty.test.ts` (all seven copy keys present in `en` and
`zh`). The landing radio group and the run clue wiring are guarded by `pnpm typecheck` and the
build; the page tier has no DOM renderer, so the manual check remains: start one run at each level
on a word with an image, one with only an emoji and one with neither, and confirm the speech-retry
state keeps the same clue and no spelling is shown at any level.

## Documentation impact

PRD §7.10 records the three levels and the per-run choice; `docs/develop/page.md` describes the
landing selection and the visibility helper. No API/schema change; the backlog item is removed when
this feature doc is created.

## Risks

- **Choosing Expert accidentally.** Beginner is the default and the selection is visible; the
  child can leave the run and start again at another level.
- **State coupling.** The run must use the difficulty captured at Start, not the live landing
  selection, or a later landing change could alter an active run.
- **No stored history.** Parents cannot see which level a saved record used; that is out of scope
  because the record shape is unchanged.

## Out of scope

Remembering the choice across runs or storing it in the record; adaptive or automatic difficulty;
difficulty in the review screens or portal; changing the word pool per level; changing the readings
or the writing window.
