# Feature 83 — Dictation level time and XP rewards

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #237](https://github.com/RhaegarC/words-wizard/pull/237)**
> Depends on: 42 (dictation), 51–52 (writing window and difficulty), 59–60 (daily tasks/streak),
> 79 (coins/cents rules).
> Blocks: none.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Give each dictation difficulty its own per-word writing window and its own fixed XP reward for a
saved dictation:

| Difficulty | Writing window per word | XP per saved dictation |
|---|---|---|
| Beginner | 15 seconds | 20 XP |
| Intermediate | 10 seconds | 40 XP |
| Expert | 5 seconds | 60 XP |

The chosen level is captured when the run starts, sent with the dictation save, and the Worker
credits the fixed XP once for that record in the same atomic save batch. The landing cards,
summary and saved screens show the time/reward, in both locales.

## Design

- `src/shared/dictation.ts` owns `DICTATION_DIFFICULTY_RULES` with `{ writingWindowMs, xp }` per
  level and helpers `dictationWritingWindowMs(difficulty)`, `dictationXp(difficulty)` and
  `isDictationDifficulty(value)`.
- `DictationProvider` starts each word's countdown from the captured `runDifficulty`'s window and
  sends `difficulty: runDifficulty` with the photo save. The summary/saved screen displays the
  level's fixed XP via `dictation.xpReward`.
- `POST /v1/me/dictations` accepts the optional `difficulty` form field (`beginner` default;
  invalid values are `422`), computes the fixed XP and adds it to `profiles.xp` in the same batch
  as the dictation row insert, guarded by `changes() = 1` so a repeated save with the same record
  id never awards XP twice. No progress, mastery, metric or schema change is introduced.
- The landing difficulty card copy states each level's per-word time and fixed XP reward in both
  locales.

## Acceptance criteria

- [x] Beginner uses 15 seconds per word and awards 20 XP per saved dictation; Intermediate uses
      10 seconds and 40 XP; Expert uses 5 seconds and 60 XP.
- [x] The landing shows the per-word time and XP for each level in both locales; the summary and
      saved screens show the earned XP.
- [x] XP is credited to the profile wallet once per saved dictation record; retries with the same
      record id do not award it again, and an invalid difficulty is rejected with `422`.
- [x] Existing dictation photo, record snapshot, daily-task and history flows remain unchanged;
      no schema or API payload break for a missing difficulty (defaults to Beginner).

## Verification

2026-12-26 — `pnpm test`: 135 files passed, 1 skipped; 1676 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and
`pnpm check:dist` passed.

New coverage: `shared/test/dictation.test.ts` (per-level writing windows, XP rewards and
difficulty guard), `page/test/domain/dictationDifficulty.test.ts` (both locales state time/XP;
provider/summary use the shared rules), `page/test/api/ApiProgressProvider.test.ts` (save form
carries the difficulty), and `worker/test/dictation.test.ts` (Beginner/Intermediate/Expert XP,
missing-difficulty default, repeat id no double XP, invalid difficulty `422`).
