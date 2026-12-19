# Feature 66 — Score for Timed Challenge

> Priority: Medium · Mission 10 · **Status: Done — merged in [PR #201](https://github.com/RhaegarC/words-wizard/pull/201)**
> Depends on: 53 (timed challenge), 59 (daily tasks/streak), 64 (Profile Challenges tab owns the
> embedded history list).
> Blocks: none.
> Source of truth: [Mission 10 sprint](00-mission-10-sprint.md).

## Summary

Add a **score** to the timed challenge while keeping the existing 60-second clock and
+5s/−3s time adjustments unchanged. The score starts at **100**, gains **+10** per correct
spelling, loses **−5** per incorrect spelling, and never drops below **0**. It is computed from
the correct/incorrect counts, so no database column or API change is needed; it appears live
during the run, on the summary, and in every history row (including old records).

## User story

As a **child**, I want to see a score during and after the timed challenge — starting at 100 and
going up for correct spellings and down for wrong ones — so I have a clear point total alongside
the clock and can compare runs in my history.

## Design

### Score rule

- Constants in `src/shared/challenge.ts`:
  - `CHALLENGE_SCORE_BASE = 100`
  - `CHALLENGE_SCORE_CORRECT = 10`
  - `CHALLENGE_SCORE_INCORRECT = 5`
- **Live score** during the run (including before the first answer): 
  `max(0, 100 + 10 × correctCount − 5 × incorrectCount)`.
- **Saved/result score** after a completed run:
  - if `correctCount + incorrectCount === 0` (zero-answer timeout), **0**;
  - otherwise `max(0, 100 + 10 × correctCount − 5 × incorrectCount)`.
- The formula is evaluated from counts with a floor of 0; a wrong answer when already at 0 keeps
  the score at 0. Score is separate from the clock: a correct answer still adds 5 seconds, a
  wrong answer still subtracts 3 seconds, and the 60-second deadline still ends the run exactly
  as before.
- **No persistence or API change:** `challenge_sessions` keeps its existing columns, the
  `POST /v1/me/challenges` payload/response and `GET /v1/me/challenges` history item keep their
  current shapes, and the score is recomputed wherever it is displayed. Old history rows therefore
  show their calculated score too.

### Display

- **Challenge run HUD:** show the live score next to the clock (and clue/feedback) throughout the
  run; it starts at 100 before any answer and updates on each submitted correct/incorrect answer.
  Use clear copy such as “Score” / “得分”.
- **Challenge summary:** add a score stat showing the saved/result score rule (so a zero-answer
  timeout shows 0, not 100) alongside correct/incorrect counts, time played and XP earned.
- **Challenge history:** every row shows the computed score for that record (using the same
  zero-answer rule) alongside date, correct/incorrect counts, time played and XP earned. The list
  is the Profile Challenges tab embedded by feature 64 (and any shared row component); coordinate
  if features land together.
- **Challenge landing rules:** update the existing read-once rules copy to mention the score:
  starts at 100, +10 per correct spelling, −5 per incorrect spelling, minimum 0; keep the
  existing 60-second clock and +5s/−3s rules visible.
- Both `src/page/i18n/locales/en.json` and `zh.json` carry the new labels/rules/history row copy
  with key parity; formatting is plain integer display (no locale-specific separators required at
  this range; use existing formatting helpers/patterns if any).

### Unchanged behavior

- XP accounting (+2 per correct, completion/mastery bonuses as before), badges, daily-task
  qualification (a completed challenge with at least one answer), streak, Care Token cadence,
  zero-answer history-only save, clock bonuses/penalties, TTS/clue behavior, keyboard, start/
  timeout/leave rules and history paging are unchanged.
- The score does not unlock anything, does not alter XP, does not end the run, and is not stored
  or sent to the Worker.

## Acceptance criteria

- [x] Live score starts at 100 on the challenge run HUD, adds +10 per correct and subtracts 5 per
      incorrect, updates on each submitted answer, and is floored at 0; the clock and its +5s/−3s
      adjustments remain unchanged.
- [x] The summary shows the score: `max(0, 100 + 10×correct − 5×incorrect)` when at least one
      answer was submitted, and **0** for a zero-answer run.
- [x] Every challenge history row (including old records) shows the calculated score using the
      same count/zero-answer rule, alongside the existing fields; history paging/API shapes are
      unchanged.
- [x] The Challenge landing rules copy mentions the 100 base, +10/−5 score and floor 0 in both
      locales; new/updated en and zh keys stay in parity.
- [x] No database migration, schema change, commit/history API field, XP/badge/daily-task change,
      or new Worker setting is introduced.
- [x] Unit tests cover the score rule/floors/zero-answer and history display derivation; page
      typecheck/build guards the run HUD, summary and history wiring.

## Test plan

- **Unit** — new tests in `src/shared/test/challenge.test.ts`: `challengeScore` (base 100;
  correct/incorrect combinations; floor at 0; large counts; zero-answer live 100 vs result 0) and
  a history/result helper if added; existing challenge rules/clock/grade tests stay green.
- **Page** — provider/challenge tests guard counts feeding the live score; `pnpm typecheck` and
  `pnpm build` guard the run HUD, summary stat and history row rendering; i18n/domain tests assert
  new labels/rules exist in both locales and key parity holds. No DOM renderer; manual check of a
  challenge run (correct/wrong taps, score floor, timeout zero-answer summary/history) and old
  history rows.
- **Host/database** — no change expected; existing challenge host/database tests stay green
  proving no API/schema regression.
- **Docs** — docs/script tests and link checks.

## Documentation impact

- `docs/prd/23-PRD-TimedChallenge.md` (Run/Accounting/History: score rules, zero-answer rule,
  display locations; no stored score).
- `docs/develop/page.md` (challenge run HUD, summary, history row computed score and constants).
- Both locale files.
- No Worker/portal/operations/schema docs change beyond the `challenge` shared helper docs if
  any.

## Risks

- **Zero-answer mismatch.** Live HUD starts at 100 while the completed zero-answer summary/
  history is 0; keep the two helpers (`liveScore` vs `resultScore`) distinct and tested so the
  saved view does not show 100 for an empty run.
- **Computed history drift.** Because old rows are computed, any future change to the formula
  would recalculate all history; this is accepted for now (no migration). Document the decision.
- **Display layout.** Adding score to the challenge HUD (already with clock/clue), summary grid
  (already four cells) and history row text needs responsive layout; avoid cramped mobile rows.
- **Feature 64 overlap.** The history row lives in the new Profile Challenges tab; ensure the
  same formatted row is used and no standalone list remains.
- **Double counting.** Update the score only when the provider accepts a submitted answer
  (`correct`/`incorrect` counts), not on empty submit or racing timeout; reuse existing count
  state as the source of truth.

## Out of scope

Changing the 60-second clock or +5s/−3s time adjustments; negative scores; persisting the score
or adding a migration/API field; leaderboards, high-score tracking, rewards or badges based on
score; using score to change XP, completion, difficulty, game-over or run length; changing the
word pool/queue, feedback timing, challenge history paging size/order, zero-answer save rules or
daily-task qualification; changing phrase support.

## Verification

**Unit.** `src/shared/test/challenge.test.ts` covers `CHALLENGE_SCORE_BASE`/`CORRECT`/`INCORRECT`
(100/+10/−5), `challengeScore` (starts at 100, correct/incorrect combinations, floor 0 including
large negative totals) and `challengeResultScore` (0 for a zero-answer run vs the live score for
any answered run). Existing challenge clock/grade/queue/result/cursor tests stay green.
`src/page/test/domain/challengeCopy.test.ts` covers the new `challenge.scoreLabel`,
`challenge.ruleScore` and `challenge.rowCounts` score placeholder in both locales while keeping
the old clock strings free of score values.

**Page/build.** `pnpm exec vitest run shared/test/challenge.test.ts page/test/domain/
challengeCopy.test.ts` passed (2 files, 30 tests); full `pnpm exec vitest run page/test` and
`pnpm typecheck`, `pnpm build`, `pnpm build:portal` passed, guarding the run HUD, summary stat,
landing rule list and Profile Challenges history row wiring. The manual challenge run (live
score, floor at 0, zero-answer summary/history 0, old history rows) was not run in this
environment.

**Docs.** `docs/prd/23-PRD-TimedChallenge.md` and `docs/develop/page.md` describe the computed
score rule, live/summary/history display, zero-answer behavior and no stored score/API change;
docs/script tests and link checks passed.
