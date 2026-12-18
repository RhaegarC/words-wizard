# Feature 60 — Daily-task streak redesign

> Priority: Medium · Mission 9 · **Status: Done — merged in [PR #191](https://github.com/RhaegarC/words-wizard/pull/191)**
> Depends on: 37 (badges), 59 (daily tasks), 07–09 (session accounting and the profile).
> Blocks: none.
> Source of truth: [Mission 9 sprint](../../00-mission-9-sprint.md).

## Summary

Replace the current practice-based streak with a strict **daily-task streak** and rebuild the
streak badges around it. A streak day is a UTC+8 day whose three daily tasks (new words or Random
Practice, dictation and timed challenge) are all complete. The old 7-day grace pause and Care Token freeze no longer
apply to the streak; Care Tokens still cover buddy dormancy. The old profile streak columns and
data are dropped and replaced by daily-task streak columns that start fresh at release. The three
old streak medals (3/7/30 days) are removed and six new streak badges unlock at **7, 14, 30, 90,
180 and 365** days of the best streak.

## User story

As a **child**, I want my streak to mean “I finished all three daily tasks”, day after day, and to
earn a badge at one week, two weeks, one month, three months, six months and one year. As a
**parent**, I want the streak to reflect a full day’s practice rather than any single activity.

## Design

### Definition

- **Streak day:** a UTC+8 day in which all three daily tasks of feature 59 are complete
  (new words or, when the current topic has no new words left, Random Practice + saved dictation +
  timed challenge with at least one answer).
- **Current streak:** the number of consecutive complete UTC+8 days ending today, or ending
  yesterday while today is still in progress (not yet complete); if the most recent complete day
  is older than yesterday, the current streak shows 0. Today becoming complete increments the
  current streak; completing today when it is already counted is idempotent.
- **Best streak:** the longest consecutive run of complete days ever recorded since the new streak
  began. It never decreases.
- **Strict:** no 7-day pause/grace; a missed day resets the current streak to 0 at the next
  complete day (which then starts a new run at 1). **A Care Token freeze no longer covers a missed
  streak day** — `applyFreeze` changes `frozenDays` for buddy dormancy only and leaves the streak
  untouched.

### Schema — migration 0008_daily_task_streak (after feature 57's 0007)

- Drop the old columns from `profiles` and discard their data: `streak_count`, `best_streak`,
  `last_streak_date`.
- Add the daily-task streak columns:
  - `daily_streak_count integer NOT NULL DEFAULT 0`
  - `daily_best_streak integer NOT NULL DEFAULT 0`
  - `daily_last_complete_date text` (nullable UTC+8 `YYYY-MM-DD`)
- **Start fresh at release:** no backfill from pre-existing sessions/dictations/challenges. The new
  columns start at 0/0/null for every profile; existing history is ignored for streak purposes.
  (Daily-task completion itself still derives from existing rows for the Home card in feature 59.)
- Migration rebuilds/alters the `profiles` table safely, preserving every other column and row;
  all profile/database model tests update to the new column set.

### Advancing the streak (Worker, pure helper + atomic save)

- Shared pure helper (e.g. `advanceDailyStreak(state, completedDay)` with state `{ count, best,
  lastDate }`):
  - if `lastDate` equals `completedDay` or is later → unchanged (same-day idempotent; an older
    day never rewinds);
  - if `lastDate` is the previous UTC+8 calendar day → `count + 1`;
  - otherwise (null or a gap) → `count = 1`;
  - `best = max(best, count)`, `lastDate = completedDay`.
- Whenever a daily-session commit, dictation save, or challenge commit is written, the Worker
  checks whether the activity's UTC+8 day now has all three tasks (using the feature 59 rules),
  starting from the activity being saved. If the day just became complete (and is not already the
  stored `last_complete_date`), advance the streak columns in the **same D1 batch** as the
  activity write; a failed write advances nothing. Only the activity event's own day is checked —
  past days are never scanned, which is how the fresh start at release is enforced.
- The old client-side `calcStreak`/grace logic is removed. Session commit payloads and validation
  drop `streakCount`, `bestStreak` and `lastStreakDate` from the profile commit; the server is the
  only writer of the new streak columns.
- Account read: `GET /v1/me` keeps returning `streakCount` and `bestStreak` for the existing
  Home/character/badge consumers, now computed from the new columns:
  - `bestStreak` = `daily_best_streak`;
  - `streakCount` = `daily_streak_count` when `daily_last_complete_date` is today or yesterday in
    UTC+8, otherwise 0 (the stored count is not rewritten until the next complete day).
- `config.streak.graceDays` and `tokenCoversDays` (streak usage) are removed; `applyFreeze` keeps
  only the dormancy effect (`frozenDays += 1`) and Quick wake is unchanged.

### Streak badges

- **Remove** the three old streak medals and their copy:
  `streak.bronze` (3), `streak.silver` (7), `streak.gold` (30), and the
  `badges.streak.bronze/silver/gold.name/description` keys in both locales.
- **Add** six streak badges in the `streak` category, measured on the monotonic `bestStreak` fact
  (best daily-task streak), with these thresholds and both-locale copy:

| Badge id | Threshold | English name | Chinese name |
|---|---|---|---|
| `streak.week1` | 7 | One-Week Streak | 连续一周 |
| `streak.week2` | 14 | Two-Week Streak | 连续两周 |
| `streak.month1` | 30 | One-Month Streak | 连续一个月 |
| `streak.month3` | 90 | Three-Month Streak | 连续三个月 |
| `streak.month6` | 180 | Six-Month Streak | 连续六个月 |
| `streak.year1` | 365 | One-Year Streak | 连续一年 |

- Each description says to complete all daily tasks for that many days in a row (localised).
- Extend the badge model/UI for the six streak entries: other categories keep their
  bronze/silver/gold three tiers, while the streak category has six ordered entries instead of
  three. `MEDAL_TIERS`/`BadgeTier` and the badge catalogue/rendering must accept the six streak
  tiers (or streak definitions carry their own tier ids/ranks); the featured/latest-badge ranking
  and unlock evaluation use threshold/order consistently. Medal count goes **15 → 18** (12 other
  medals + 6 streak medals) plus the per-topic trophies.
- Badges remain **derived, never stored**: `bestStreak` is monotonic, so a badge cannot un-earn and
  there are no earned dates or badge tables.
- Home's streak stat shows the new effective current daily-task streak; Profile/Badges show the
  six new streak badges from `bestStreak`.

## Acceptance criteria

- [x] A streak day is a UTC+8 day with all three daily tasks complete; current streak counts
      consecutive complete days ending today or yesterday (0 if older); best streak is the longest
      run.
- [x] No 7-day grace and no Care Token freeze affect the streak; Care Token freeze still extends
      buddy dormancy (`frozenDays`).
- [x] Migration 0008 removes the old streak columns/data and adds `daily_streak_count`,
      `daily_best_streak` and `daily_last_complete_date`, starting at 0/0/null with no backfill.
- [x] The third task saved on a UTC+8 day advances the streak atomically exactly once
      (same-day idempotent, consecutive +1, gap resets to 1, best never decreases); failed saves
      do not advance it.
- [x] The three old streak medals and their copy are removed; six new streak badges unlock at
      7/14/30/90/180/365 best-streak days in both locales; total medals are 18; badges remain
      derived and monotonic.
- [x] Session commits no longer send or accept streak fields; `/v1/me` returns the new effective
      current and best streak for existing consumers.
- [x] README/PRD/developer docs and tests are updated; Care Token freeze tests assert no streak
      change.

## Test plan

- **Unit** — streak helper: consecutive days, gap reset, same-day idempotent, earlier day ignored,
  best monotonic, today/yesterday effective current; `applyFreeze` dormancy-only; badge evaluation
  thresholds 7/14/30/90/180/365, six streak definitions, 18 medals, no old streak ids.
- **Model** — migration 0008 column drops/additions, defaults and constraints; `profiles` rebuild
  preserves other fields.
- **Database** — migration applies; fresh profiles get 0/0/null; user cascade unaffected.
- **Host** — completing the third daily task (each of the three orders) advances the streak once;
  a second save the same day does not increment; a gap resets to 1; a past day (pre-release
  history) does not backfill; Care Token freeze changes `frozenDays` only; session commit payloads
  with removed streak fields are rejected/ignored per the new validation; `/v1/me` returns
  effective `streakCount`/`bestStreak`.
- **Page** — `pnpm typecheck` guards the badge catalogue/screen and Home streak; manual check
  completes a day's tasks, verifies the streak increments and a 7-day badge unlocks (test fixtures
  can seed `bestStreak`), and verifies the Badges page shows six streak badges.

## Documentation impact

- PRD [40-PRD-MyBuddy.md](../../../prd/40-PRD-MyBuddy.md) (streak rules, Care Token freeze, badges,
  config/grace), [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md) (decisions/metrics if listed),
  [10-PRD-Home.md](../../../prd/10-PRD-Home.md) (streak stat).
- `docs/develop/page.md` (Home streak, badges), `docs/develop/worker.md` (migration, commit
  changes, `/v1/me`), `docs/develop/profile.md` (profile schema), both locale files.
- `src/shared/config.ts` streak config, `src/shared/badges.ts`, `progression.ts`,
  `character.ts`, session payload validation and tests updated.

## Risks

- **Fresh start surprises users.** Everyone's streak resets at release; old streak data is dropped
  by decision. Copy/docs must make clear the streak now means a full daily-task day.
- **No recovery.** A missed day resets the streak and a Care Token cannot cover it; the daily card
  and Home must make the three tasks clear.
- **Badge model.** The six-entry streak category breaks the three-tier assumption in badge types,
  UI and i18n; update the catalogue/ranking and both locales together.
- **Deletion edge.** Deleting a dictation after a day was already stamped complete does not
  un-stamp the stored streak day (the stored columns are authoritative once advanced), even though
  the task card derives from rows; tests should document this.
- **Migration order.** 0008 assumes 0007 has run; apply both in order.

## Out of scope

Keeping the old streak fields, metrics or earned records; backfilling the new streak from history;
grace periods or Care Token streak freezes; changing the daily-task definitions (feature 59);
changing Care Token earning/cadence, quick wake or buddy dormancy rules; adding new badge
categories beyond the streak redesign; streaks based on client timezone or any timezone other than
UTC+8.

## Verification

**Unit.** `src/shared/test/dailyStreak.test.ts` covers `advanceDailyStreak` (start at 1, consecutive
+1 across month/leap-year/year boundaries, same-day idempotent, earlier/future day ignored, gap
reset with best preserved, best only rises) and `effectiveDailyStreak` (today, yesterday,
older than yesterday, none, future, boundary rollover). `src/shared/test/character.test.ts` asserts
Care Token freeze changes dormancy/tokens only and never the streak; quick wake leaves it
unchanged. `src/shared/test/badges.test.ts` asserts 18 medals, the six streak tiers and thresholds
7/14/30/90/180/365, no `streak.bronze/silver/gold`, six ordered streak ranks, and that client
session facts no longer carry `bestStreak`. `src/shared/test/progression.test.ts` asserts session
commits omit streak fields; `src/shared/test/sessionPayload.server.test.ts` asserts removed streak
fields are rejected; `src/shared/test/config.test.ts` asserts the old streak grace config is gone;
`src/page/test/domain/badgeView.test.ts` asserts both locales carry the six names/descriptions and
no old keys; `worker/test/schema.test.ts` asserts the model columns and migration 0008 SQL.

**Model and database.** `worker/test/schema.test.ts` checks the new profile column set and that
migration 0008 rebuilds the table with the new defaults, constraints and no old streak columns.
`worker/test/database.test.ts` asserts fresh profiles default to `0/0/null`, the old columns are
absent, and a scratch database applying 0000–0008 drops old streak data, preserves other fields,
and starts the new columns at `0/0/null` (no backfill).

**Host.** `src/worker/test/dailyStreak.test.ts` (12 tests) runs against the real Worker, D1 and
RS256 tokens: `/v1/me` effective streak today/yesterday/older/none and no `lastStreakDate`;
completing the third task in each of the three orders advances the streak once; consecutive +1,
gap reset to 1, same-day extra saves idempotent, Random Practice counting only when the current
topic is fully introduced, pre-release history not backfilled, failed validation not advancing,
Care Token freeze changing `frozenDays` only, and legacy streak fields rejected from session
commits. Existing host suites passed after fixture updates:
`userData.test.ts`, `challenge.test.ts`, `badges.test.ts`, `exam.test.ts`, `clientSeam.test.ts`
(64 tests), plus `dictation.test.ts`, `dailyTasks.test.ts` and `dictationReview.test.ts`.

**Page/build.** `pnpm typecheck` (all four projects) and `pnpm build` pass. `pnpm exec vitest run
shared/test page/test worker/test/profileInput.test.ts worker/test/schema.test.ts
worker/test/dictationReview.test.ts` — 77 files, 964 tests passed. The full suite is left to
GitHub Actions. The manual browser check (complete a day's tasks, see the streak increment and a
7-day badge, view six streak badges on Badges) was not run in this environment.
