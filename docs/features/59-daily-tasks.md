# Feature 59 — Daily tasks

> Priority: Medium · Mission 9 · **Status: Specced**
> Depends on: 42 (dictation), 53 (timed challenge), 21–23 (the user API and D1 reads).
> Blocks: 60 (the daily-task streak reads this completion rule).
> Source of truth: [Mission 9 sprint](00-mission-9-sprint.md).

## Summary

Every UTC+8 calendar day has three tasks for the child:

1. **New words** — complete a daily session.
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
| **New words** | `sessions` has a row for the user with `kind = 'daily'` and `finished_at ∈ [start, end)` | Free Practice (`kind = 'free'`), Monthly Review (`kind = 'monthly'`), abandoned sessions |
| **Dictation** | `dictation_sessions` has a row for the user with `created_at ∈ [start, end)` (photo uploaded, record saved) | abandoned dictations; a deleted dictation record stops counting |
| **Timed challenge** | `challenge_sessions` has a row for the user with `finished_at ∈ [start, end)` and `correct_count + incorrect_count > 0` | zero-answer timeouts; abandoned runs |

- A daily session is only committed when a run completed; a repeat-practice daily session
  (`kind = 'daily'`) counts. The task label is **New words** even though a repeat daily session
  also completes it.
- A day is **complete** only when all three tasks are done.
- Completion is computed when read, not stored: today's card always reflects the current rows.

### Server read and Home card

- Add an owner-scoped read, e.g. `GET /v1/me/daily-tasks`, returning today's UTC+8 `day` and the
  three booleans (`newWords`, `dictation`, `challenge`), `completedCount` and `done` (all three).
  The Worker computes `now`/the day, queries the three existing tables (indexed by user + time
  where needed) and answers `no-store`. No migration, no new table, no change to the save payloads
  of sessions/dictations/challenges.
- **Home card:** a new card next to the existing Home content (below the hero/today's session area,
  above the feature cards) titled **Daily tasks** with the three rows:
  - each row has a task label, a done/not-done mark and a shortcut control to its activity:
    - New words → the daily session entry (same route as the Home Practice button);
    - Dictation → `#/session/dictation`;
    - Timed challenge → `#/session/challenge`;
  - the card header shows progress (e.g. `1/3`) and a completed visual state when all three are
    done (e.g. a completed label/check), with no extra reward claim;
  - the card is fetched on Home mount and refreshed whenever Home is shown after returning from an
    activity (the route remount/refresh re-reads the endpoint);
  - loading/error states follow Home's existing patterns (a small loading placeholder; a retry
    affordance on failure without blocking the rest of Home).
- New copy in both locales: `dailyTasks.title`, task labels (New words / Dictation / Timed
  challenge), the completed label and the shortcut button labels.
- No changes to the Dictation or Challenge landing/summary flows; their existing disabled reasons
  still apply when a shortcut is opened.

## Acceptance criteria

- [ ] The three tasks use a **UTC+8** calendar day computed from stored timestamps in the Worker;
      the client timezone/localDate does not affect completion.
- [ ] New words counts a completed daily session (`kind = 'daily'`); Free Practice and Monthly
      Review do not count.
- [ ] Dictation counts a saved dictation record; abandoned runs do not, and a deleted record no
      longer counts.
- [ ] Timed challenge counts a completed challenge with at least one answer; zero-answer timeouts
      do not.
- [ ] A day is complete only with all three; the Home card shows the three states, x/3, shortcuts
      to each activity and a completed state, with no extra reward.
- [ ] No new table or migration; existing activity payloads/APIs are unchanged apart from the new
      owner read.
- [ ] Both locales cover the card copy.

## Test plan

- **Unit** — `shared/test/dailyTasks.test.ts`: `utc8DayKey` and day range around UTC+8 midnight
  (e.g. 15:59:59 UTC = 23:59:59 UTC+8 same day; 16:00 UTC = next day), month/year rollover, and
  task label/complete logic.
- **Model/Database** — no schema change; existing model tests stay green.
- **Host** — `GET /v1/me/daily-tasks` for a user with seeded rows: each task alone counts; Free
  Practice/Monthly Review rows do not satisfy New words; zero-answer challenge does not satisfy
  Timed challenge; a deleted dictation stops counting; rows on the previous/next UTC+8 day do not
  count at the boundary; unauthenticated is 401 and another user's rows are never included.
- **Page** — no DOM renderer; `pnpm typecheck` guards the Home card and provider read; the manual
  check completes each activity and confirms the card updates on return, including completing all
  three.

## Documentation impact

- PRD [10-PRD-Home.md](../prd/10-PRD-Home.md) (Home card), [20-PRD-Practice.md](../prd/20-PRD-Practice.md)
  / [21-PRD-DailySession.md](../prd/21-PRD-DailySession.md), [22-PRD-Dictation.md](../prd/22-PRD-Dictation.md)
  and [23-PRD-TimedChallenge.md](../prd/23-PRD-TimedChallenge.md) (the task definitions), plus the
  Appendix screen inventory.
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

## Out of scope

Storing daily-task rows in a new table; extra XP/Care Token rewards or badges for daily tasks;
reminders/notifications; making daily tasks editable or resetting them manually; changing the
three activity flows, their save payloads or the daily-session selection; changing the streak
calculation (feature 60) or the Home layout beyond adding the card.
