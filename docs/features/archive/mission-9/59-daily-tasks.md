# Feature 59 — Daily tasks

> Priority: Medium · Mission 9 · **Status: Done — merged in [PR #190](https://github.com/RhaegarC/words-wizard/pull/190)**
> Depends on: 42 (dictation), 53 (timed challenge), 21–23 (the user API and D1 reads).
> Blocks: 60 (the daily-task streak reads this completion rule).
> Source of truth: [Mission 9 sprint](../../00-mission-9-sprint.md).

## Summary

Every UTC+8 calendar day has three tasks for the child:

1. **New words or Random Practice** — complete a daily session, or — when the current topic has
   no new words left — complete a Random Practice run.
2. **Dictation** — save a dictation record (with its photo).
3. **Timed challenge** — complete a challenge run with at least one submitted answer.

A Home **Daily tasks** card lists the three tasks, marks each done, links to each activity and
shows a completed state when all three are done. Completion is **derived from existing rows** under
a UTC+8 day boundary; no new table is added and no extra reward is granted (it feeds the streak in
feature 60).

## User story

As a **child**, I want to see the three things I should do today and watch them tick off, so I know
when my day is complete before I put the tablet away.

## Design

### The UTC+8 day

- A daily-task day is the calendar day in **UTC+8** (fixed +08:00, no DST). The Worker computes the
  day from stored timestamps; the child's device timezone and the client `localDate` are not used
  for task completion.
- Shared pure helper (e.g. `src/shared/dailyTasks.ts`): `utc8DayKey(timestamp)` → `YYYY-MM-DD` and
  the day's UTC millisecond range `[start, end)` (shift by `8 * 60 * 60 * 1000`, floor to 24-hour
  day). Both the Worker query and tests use it.

### Completion rules (derived, no new table)

For a user and a UTC+8 day range `[start, end)`:

| Task | Counts as done when | Does not count |
|---|---|---|
| **New words or Random Practice** | `sessions` has a row for the user with `kind = 'daily'` and `finished_at ∈ [start, end)`, **or** the current topic has no new words left and `sessions` has a row with `kind = 'free'` and `finished_at ∈ [start, end)` | Monthly Review (`kind = 'monthly'`), abandoned sessions, and a Random Practice run (`kind = 'free'`) while the current topic still has an unintroduced word |
| **Dictation** | `dictation_sessions` has a row for the user with `created_at ∈ [start, end)` (photo uploaded, record saved) | abandoned dictations; a deleted dictation record stops counting |
| **Timed challenge** | `challenge_sessions` has a row for the user with `finished_at ∈ [start, end)` and `correct_count + incorrect_count > 0` | zero-answer timeouts; abandoned runs |

- A daily session is only committed when a run completed; a repeat-practice daily session
  (`kind = 'daily'`) counts. The task label is **New words or Random Practice** even though a
  repeat daily session also completes it.
- **Task 1's no-new-words condition:** the current topic has no new words left when every word in
  every live pack of the profile's current topic has a pack-introduction row for the user — the
  same fully-introduced rule as sequential pack unlock/Random Practice. A profile with no current
  topic, or a topic with any unintroduced live pack word, does not meet it. A Random Practice run
  completed while new words remain counts for XP, progress and history as usual, but does not tick
  task 1.
- A day is **complete** only when all three tasks are done.
- Completion is computed when read, not stored: today's card always reflects the current rows.

### Server read and Home card

- Add an owner-scoped read, e.g. `GET /v1/me/daily-tasks`, returning today's UTC+8 `day`, the
  three booleans (`newWords`, `dictation`, `challenge`), `completedCount`, `done` (all three) and
  `noNewWords` (the current topic has no new words left). The `newWords` boolean covers either
  task-1 path. The Worker computes `now`/the day, queries the existing activity tables (indexed by
  user + time where needed) plus `profiles.current_topic_id`, the current topic's live packs and
  `pack_words`, and the user's `pack_introductions` for the `noNewWords` check, and answers
  `no-store`. Archived packs are excluded. No migration, no new table, no change to the save
  payloads of sessions/dictations/challenges.
- **Home card:** a new card next to the existing Home content (below the hero/today's session area,
  above the feature cards) titled **Daily tasks** with the three rows:
  - each row has a task label, a done/not-done mark and a shortcut control to its activity:
    - New words or Random Practice → the daily session entry (same route as the Home Practice
      button) while new words remain; when `noNewWords` is true and the current topic has at least
      two live packs, the Random Practice landing (`#/session/free`) instead; a single-pack topic
      keeps the daily session entry (Random Practice is still locked there);
    - Dictation → `#/session/dictation`;
    - Timed challenge → `#/session/challenge`;
  - the card header shows progress (e.g. `1/3`) and a completed visual state when all three are
    done (e.g. a completed label/check), with no extra reward claim;
  - the card is fetched on Home mount and refreshed whenever Home is shown after returning from an
    activity (the route remount/refresh re-reads the endpoint);
  - loading/error states follow Home's existing patterns (a small loading placeholder; a retry
    affordance on failure without blocking the rest of Home).
- New copy in both locales: `dailyTasks.title`, task labels (New words or Random Practice /
  Dictation / Timed challenge), the completed label and the shortcut button labels.
- No changes to the Dictation or Challenge landing/summary flows; their existing disabled reasons
  still apply when a shortcut is opened.

## Acceptance criteria

- [x] The three tasks use a **UTC+8** calendar day computed from stored timestamps in the Worker;
      the client timezone/localDate does not affect completion.
- [x] New words or Random Practice counts a completed daily session (`kind = 'daily'`) or, when
      the current topic has no new words left (every live pack word introduced), a completed
      Random Practice run (`kind = 'free'`); a Random Practice run while new words remain and
      Monthly Review do not count.
- [x] Dictation counts a saved dictation record; abandoned runs do not, and a deleted record no
      longer counts.
- [x] Timed challenge counts a completed challenge with at least one answer; zero-answer timeouts
      do not.
- [x] A day is complete only with all three; the Home card shows the three states, x/3, shortcuts
      to each activity and a completed state, with no extra reward.
- [x] No new table or migration; existing activity payloads/APIs are unchanged apart from the new
      owner read.
- [x] Both locales cover the card copy.

## Test plan

- **Unit** — `shared/test/dailyTasks.test.ts`: `utc8DayKey` and day range around UTC+8 midnight
  (e.g. 15:59:59 UTC = 23:59:59 UTC+8 same day; 16:00 UTC = next day), month/year rollover, and
  task label/complete logic.
- **Model/Database** — no schema change; existing model tests stay green.
- **Host** — `GET /v1/me/daily-tasks` for a user with seeded rows: each task alone counts; a
  `kind = 'free'` run satisfies New words or Random Practice when all live pack words of the
  current topic are introduced (`noNewWords` true) and does not satisfy it while any current-topic
  word is still unintroduced; a `kind = 'monthly'` row never satisfies it; no topic leaves
  `noNewWords` false; zero-answer challenge does not satisfy Timed challenge; a deleted dictation
  stops counting; rows on the previous/next UTC+8 day do not count at the boundary; unauthenticated
  is 401 and another user's rows are never included.
- **Page** — no DOM renderer; `pnpm typecheck` guards the Home card and provider read; the manual
  check completes each activity and confirms the card updates on return, including completing all
  three.

## Documentation impact

- PRD [10-PRD-Home.md](../../../prd/10-PRD-Home.md) (Home card), [20-PRD-Practice.md](../../../prd/20-PRD-Practice.md)
  / [21-PRD-DailySession.md](../../../prd/21-PRD-DailySession.md), [22-PRD-Dictation.md](../../../prd/22-PRD-Dictation.md),
  [23-PRD-TimedChallenge.md](../../../prd/23-PRD-TimedChallenge.md) and
  [24-PRD-RandomPractice.md](../../../prd/24-PRD-RandomPractice.md) (the task definitions), plus the Appendix
  screen inventory.
- `docs/develop/page.md` (Home card) and `docs/develop/worker.md` (the derived endpoint, UTC+8
  rule, no new table); both locale files. No schema change.

## Risks

- **Day boundary.** UTC+8 is fixed by product decision; a child travelling far from UTC+8 sees
  their task day change at UTC+8 midnight. Tests must pin the boundary.
- **Deleting a dictation.** Deleting a record removes that day's dictation completion on the next
  read (and can undo a not-yet-streak day); this is the consequence of deriving without a table.
- **Freshness.** The Home card needs a fresh read on return; cached boot data could show a stale
  check until refresh.
- **Existing rows.** Because completion is derived, activities already stored for today (e.g. a
  dictation saved before release) show as done; this is intended.
- **No extra reward.** Children may expect a reward; the card and copy should present the streak
  as the outcome rather than inventing XP/Care Tokens.
- **No-new-words check.** The Worker's `noNewWords` join must read live packs and live pack words
  of the current topic plus the user's introductions; a stale boot value could let the earlier
  state persist until the Home card re-reads. A topic with a single completed pack has no daily new
  words and Random Practice is still locked (two completed packs required), so task 1 cannot be
  completed there until a second pack or more content exists.

## Out of scope

Storing daily-task rows in a new table; extra XP/Care Token rewards or badges for daily tasks;
reminders/notifications; making daily tasks editable or resetting them manually; changing the
three activity flows, their save payloads or the daily-session selection; counting a Random
Practice run while current-topic new words remain; changing the streak calculation (feature 60) or
the Home layout beyond adding the card.

## Verification

**Unit.** `src/shared/test/dailyTasks.test.ts` pins `utc8DayKey`/`utc8DayRange` around UTC+8
midnight (15:59:59 UTC same day, 16:00 UTC next day), month/year rollover, leap and non-leap
Februaries, half-open range boundaries under `TZ=America/New_York`, and the completion rule: daily
session counts, `kind = 'free'` counts only when `noNewWords`, each other task counts alone, a day
is complete only with all three, and `taskOneRoute` picks `session` or `session-free` from
`noNewWords` and live pack count.

**Provider and page.** `src/page/test/api/ApiProgressProvider.test.ts` checks `getDailyTasks()`
reads `GET /v1/me/daily-tasks`; `src/page/test/domain/dailyTasksCopy.test.ts` checks both locales
carry the title, task labels, `x/3` progress, done/to-do, shortcuts, completed label and error copy
with no reward claim; `src/page/test/i18n/keys.test.ts` keeps locale key/placeholder parity;
`src/worker/test/app.test.ts` includes the route in the 401 list. There is no DOM renderer:
`pnpm typecheck` guards `DailyTasksCard`, the Home placement and the provider wiring.

**Host.** `src/worker/test/dailyTasks.test.ts` (14 tests) runs against the real Worker, local D1
and RS256 tokens: 401 anonymous; 404 `profile_not_found` without a profile; empty state; daily
session counts; dictation save counts and API delete stops counting; challenge with answers counts
and a zero-answer timeout does not; monthly review never counts; Random Practice counts only after
every live current-topic pack word is introduced (archived pack/word and other-topic words are
ignored, adding the missing introduction flips it live); no current topic and another topic's
introductions do not satisfy task 1; all three complete the day; rows before/at the next UTC+8
boundary do not count while start and end−1 rows do; rows are owner-scoped; responses carry
`Cache-Control: no-store`.

**Commands.** `pnpm exec vitest run page/test shared/test` — 73 files, 889 tests passed;
`pnpm exec vitest run worker/test/dailyTasks.test.ts` — 14 tests passed; `pnpm typecheck` and
`pnpm build` passed. The full suite is left to GitHub Actions. The manual browser check (complete
each activity, return to Home, see the card update and all-three state) was not run in this
environment.
