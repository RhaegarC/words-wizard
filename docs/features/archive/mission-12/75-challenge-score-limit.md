# Feature 75 — Timed-challenge score limit

> Priority: Medium · Mission 12 · **Status: Done — merged in [PR #222](https://github.com/RhaegarC/words-wizard/pull/222)**
> Depends on: 53 (timed challenge), 66 (computed challenge score and history display).
> Blocks: none.
> Source of truth: [Mission 12 sprint](00-mission-12-sprint.md).

## Summary

Add a **1000-point limit** to the timed challenge. Once the live score reaches or crosses 1000,
the run stops immediately even if clock time remains; the remaining whole seconds are converted
1:1 into the final score (so the final score can exceed 1000 as a time bonus). The existing
60-second clock, +5s/−3s time adjustments, XP, badges, daily tasks and API/storage shape stay
unchanged.

## User story

As a **child**, I want the timed challenge to finish as soon as I hit the 1000-point goal, with
the time I saved turned into extra points, so a fast run is rewarded and I don't keep spelling
after reaching the target.

## Design

### Score limit rule

- Add shared constant **`CHALLENGE_SCORE_LIMIT = 1000`** alongside the feature 66 score
  constants/helpers in `src/shared/challenge.ts`.
- The live pre-bonus score remains `challengeScore(correct, incorrect) = max(0, 100 + 10×correct
  − 5×incorrect)`.
- **Early stop trigger:** after an accepted answer updates counts (and clock deadline), if the
  computed pre-bonus score is **`>= 1000`**, finish the run immediately — no next word is
  loaded and any remaining clock time is not played. The answer that reaches/crosses the limit
  is counted (for example 995 + 10 = 1005 still ends the run and the base is 1005).
- **Remaining-time conversion:** on a completed run, compute
  `totalClockSeconds = 60 + 5×correct − 3×incorrect` and the stored rounded
  `durationSeconds = round((finishedAt − startedAt)/1000)`. The time bonus is
  `max(0, totalClockSeconds − durationSeconds)` whole seconds, added **1 second = 1 point** to
  the final score. On a normal timeout `durationSeconds` equals total clock time, so the bonus is
  0; on an early stop it is the whole seconds left.
- **Final score helper:** update `challengeResultScore` (keeping its existing callers/tests
  compatible where appropriate) so a completed run's score is:
  - zero answers → **0** (unchanged);
  - answered run whose pre-bonus score is `< 1000` → pre-bonus score (unchanged);
  - answered run whose pre-bonus score is `>= 1000` → `preBonusScore + timeBonus`, which may
    exceed 1000.
- The score is still **computed from counts + duration**; no new persisted score column, API
  payload field or migration is needed. Existing history rows (all below 1000 in practice) keep
  their existing computed scores; live HUD, summary and history use the same helpers so their
  values agree.
- **Unchanged:** 60-second start, +5s correct / −3s incorrect adjustments (deadline still
  updates as today), wrong-answer floor 0, empty-submit no-op, zero-answer history-only save,
  XP/accounting (`buildChallengeResult` etc.), badges, daily-task qualification, streak, TTS,
  answer feedback timing, challenge history paging and APIs.

### Display and copy

- **Challenge run HUD:** keeps the live score display; show the limit/goal context in copy
  (for example “Score” with a “1000 max” hint or target label); the run ends early when the
  threshold is reached. The existing feedback/word flow still handles non-triggering answers.
- **Challenge summary:** shows the final score using the new result helper (including time
  bonus), alongside correct/incorrect, time played and XP. Zero-answer summary remains 0.
- **Challenge history:** each row shows the final score derived with counts + duration using
  the same helper, including old rows; `challenge_sessions`/history response shapes stay
  unchanged.
- **Challenge landing rules:** update the rule list copy in both `en.json` and `zh.json` to
  explain the 1000 limit/early finish and remaining-seconds bonus (alongside existing 60s,
  +5s/−3s and base/+10/−5 score rules). Add/adjust `challenge.*` keys with locale parity; keep
  existing clock/score copy tests updated.

### Implementation surfaces

- `src/shared/challenge.ts` — score limit constant/helpers and bonus computation; unit tests.
- `src/page/challenge/ChallengeProvider.tsx` — after accepting an answer, detect
  `challengeScore(correctRef.current, incorrectRef.current) >= CHALLENGE_SCORE_LIMIT` and call
  `finish()` immediately (still creating/saving the normal commit/history payload and result);
  ensure timer/race paths don't double-finish or count extra words. Existing timeout finish
  stays as-is.
- `ChallengeRunScreen.tsx`, `ChallengeSummaryScreen.tsx`, `ChallengeLandingScreen.tsx`,
  `ChallengeHistory.tsx` — display/compute final score with the updated helper (summary/history
  need duration as an input), rule copy; no API client changes.
- Do not modify submission payload fields, server validation, database schema/migrations,
  Worker routes, XP/badge/daily-task logic or landing eligibility.

## Acceptance criteria

- [x] Shared score helpers implement `CHALLENGE_SCORE_LIMIT = 1000` and the
      `>= 1000` early-stop condition; a wrong answer still subtracts 5 (floor 0) and cannot
      trigger a higher score.
- [x] A timed challenge stops immediately when the score reaches/crosses 1000, awards no
      further words, and saves a normal result/history row with the answers so far.
- [x] Final score for an early-stopped run equals pre-bonus score + remaining whole seconds
      (1:1, possibly >1000); normal timeout below 1000 keeps the current score; zero-answer
      timeout remains 0.
- [x] Run HUD, summary and history all display the final score consistently (history computes
      from stored counts + duration); no migration/API field is added; clock/+5s/−3s, XP,
      badges, streak and daily-task behavior are unchanged.
- [x] Challenge landing copy in both locales states the 1000 limit/early finish and time bonus;
      existing score copy/tests remain green with key parity.
- [x] Unit tests cover boundary scores (990/1000/1005), time bonus calculation at 0/partial/
      exact seconds, zero-answer, and normal timeout; page/typecheck tests cover provider early
      stop and displays.

## Test plan

- **Unit** — `src/shared/test/challenge.test.ts`: limit constant; early-stop predicate at
  below/equal/above 1000; pre-bonus score around boundary; `challengeResultScore` with duration
  for early stop vs normal timeout vs zero-answer; bonus floor at zero and integer rounding
  using the shared duration rule; existing clock/grade/queue/result tests stay green.
- **Provider/page** — challenge provider tests (if added) cover early stop after a correct
  answer, no extra queue word, normal timeout, zero-answer, and result payload counts/duration;
  `pnpm typecheck`/`pnpm build` guard HUD/summary/history/landing wiring; copy tests assert new
  rule keys in both locales and key parity.
- **Host/database** — existing challenge host/database tests stay green proving no API/schema
  change; no new migration.
- **Docs** — script/link tests; PRD/page doc updated.

## Verification

- `cd src && pnpm exec vitest run shared/test/challenge.test.ts` — 29 passed, including the
  1000 limit boundary (990/1000/1005, wrong-answer cases), time bonus at zero/partial/exact
  seconds and `challengeResultScore` for below-limit, early-stop, normal timeout and zero-answer
  runs.
- `cd src && pnpm exec vitest run shared/test/challenge.test.ts page/test/domain/challengeCopy.test.ts page/test/i18n/keys.test.ts`
  — 41 passed (score helpers, new landing/HUD copy in both locales and key parity).
- `cd src && pnpm exec vitest run page/test` — 51 files / 441 tests passed (type-safe display
  wiring and existing page behavior).
- `cd src && pnpm exec vitest run worker/test/challenge.test.ts` — 8 host tests passed, proving
  the Worker/API/storage shape is unchanged.
- `cd src && pnpm exec vitest run page/test/scripts` — 46 passed; `pnpm typecheck`, `pnpm build`
  and `pnpm check:dist` passed.

## Documentation impact

- `docs/prd/23-PRD-TimedChallenge.md` (Run/Accounting/History score limit, early stop, time
  bonus and zero-answer rule).
- `docs/develop/page.md` (challenge provider early finish, shared helpers, summary/history/HUD
  score computation).
- Both locale files; `docs/features/archive/mission-10/66-challenge-score.md` remains historical.
- No Worker/portal/operations/schema documentation changes beyond references to the shared
  helper.

## Risks

- **Rounding consistency.** Live remaining time vs stored rounded `durationSeconds` can differ
  by a second; compute the bonus through the same shared duration-based helper everywhere so
  live summary and history agree and document the rounded-second rule.
- **Double finish/race.** An early-stop answer near the deadline or an in-flight feedback timer
  must not save twice or load another word; guard with the existing phase/deadline checks and
  tests.
- **Over-threshold wording.** “1000 max” can be confused with a hard cap because the final score
  may exceed 1000 via time bonus; make copy and docs explicit that 1000 ends the run and leftover
  seconds are added after.
- **History recomputation drift.** Time bonus is derived from counts/duration; any future
  formula change would recalculate old rows, accepted as with feature 66 (no stored score).
- **Zero-answer edge.** A run with no answers must remain 0 and never receive a time bonus.

## Out of scope

Changing the 60-second base clock, +5s/−3s adjustments, wrong-answer penalty/floor, XP, badges,
daily tasks, streak or Care Tokens; adding a persisted score/limit column or changing
challenge_sessions/API commit/history shapes; leaderboards, ranks, rewards or unlockables tied to
score; changing word sampling/queue, feedback timing, TTS or landing eligibility; adding a time
bonus to dictation or other modes.
