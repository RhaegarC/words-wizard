# Feature 85 — Period Ranking

> Priority: Medium · Mission 14 · **Status: Specced**
> Depends on: 10 (Home), 14 and 26 (profile/identity), 28–31 (admin portal patterns), 53
> (timed challenge and history), 75 (timed-challenge score/time-bonus rule), 76 (nickname and
> avatar identity).
> Blocks: none.
> Source of truth: [Mission 14 sprint](00-mission-14-sprint.md).

## Summary

Add a recurring, all-child **Period Ranking** based on each child's **highest single
timed-challenge score** in the current cycle. Teachers/admins configure an enable/disable
schedule with a start date, N-day period and lock time on the last day; cycles repeat
automatically from the start date and scores reset each cycle. Children see a compact Home
ranking card with the cycle status and their own rank, opening a leaderboard screen with a
top-10 podium/list plus their own row.

## User story

As a **child**, I want to see how my best timed-challenge score compares with other children in
the current period and how much time is left, so practice feels like a fair recurring challenge.
As a **teacher/admin**, I want to configure when a ranking period runs, when scores lock, and
pause future periods without interrupting the current one.

## Design

### Shared ranking rules and schedule

- Add a pure shared module (e.g. `src/shared/ranking.ts`) owning the UTC+8 schedule, config
  validation, eligibility/score selection, tie ordering and top-list construction. Nothing there
  reads storage.
- **Config shape:** `{ enabled, startDate, periodDays, lockTime }` plus an internal
  `disabledAt` timestamp used to finish the already-running cycle. `startDate` is a UTC+8
  `YYYY-MM-DD` calendar date; `periodDays` is a whole number `1..365`; `lockTime` is `HH:mm`
  `00:00..23:59` UTC+8. Validation is shared by the admin route and portal form; invalid values
  reject with `422` and preserve the form values.
- **Recurring cycles:** cycle index `k >= 0` starts at `startDate` + `k × periodDays` days at
  00:00 UTC+8. Its lock instant is `lockTime` on its last day (`startDate + (k+1)×N − 1` days);
  its next cycle starts at 00:00 UTC+8 the following day. A cycle counts challenge runs whose
  `finished_at` is in `[cycleStart, lockAt)` — the zero-answer rows are excluded, and the gap
  between lock time and the next cycle start is locked. Scores reset for every cycle and no
  ranking history table/snapshot is stored.
- **Enable/disable semantics:**
  - Disabling does **not** affect an already-running cycle; it finishes normally through its
    lock time. No subsequent cycle starts while disabled. If the admin re-enables before that
    running cycle ends, the stop is cancelled and the original schedule anchor continues.
  - If re-enabled when no cycle is running, the schedule anchor resets to the re-enable UTC+8
    date and a fresh cycle starts at 00:00 UTC+8 on that date, then continues every N days.
  - When disabled and no cycle is active/upcoming/locked, status is unavailable/hidden: the
    Home card is not shown and the leaderboard route shows a closed/unavailable state.
  - Store the disable boundary (`disabled_at`/equivalent) on the config row so the current
    cycle can finish without allowing the next one until a re-enable anchor is set.
- **Cycle status:** expose `upcoming` (before the first/next start), `active`, `locked`, or
  `hidden` (disabled with no running/available cycle) with cycle boundaries so Home/leaderboard
  copy can show start or lock deadlines. The schedule is computed live from the UTC+8 clock, so
  client and server agree without a background job.

### Score and ranking calculation

- For each eligible challenge run in the window, compute the score with the existing
  `challengeResultScore(correctCount, incorrectCount, durationSeconds)` from
  `src/shared/challenge.ts` (Feature 75 rule, including the time bonus after 1000). Runs with
  `correctCount + incorrectCount === 0` are not eligible and never produce a rank.
- **Eligibility:** include only `profiles.role = 'user'` (child accounts) with at least one
  `progress` row (learned word); users with no eligible scoring run in the cycle are not
  ranked/listed. Do not expose email, OID or uploaded-photo object keys. Leaderboard rows use
  the display nickname and catalogue avatar identity (avatar art fallback) needed by the UI.
- Each child's best run is the highest score; its achieved-at time is the earliest
  `finished_at` among runs with that best score. Sort by best score descending, then achieved-at
  ascending, then user id ascending; assign unique positions `1..N` with no shared ranks.
- Build the leaderboard response with the **top 10** ranked children plus the caller's own row
  when they are ranked outside the top 10; if the caller is inside the top 10, no duplicate
  pinned row is needed. Unranked children see an explicit no-score/own-rank state.
- Compute from `challenge_sessions` on read (no stored score/rank column); add a migration
  index on `challenge_sessions(finished_at)` to keep the window scan bounded.

### Worker and admin API

- **Migration `0017_period_ranking`:**
  - `ranking_config` single-row table (`id` constrained to `1`) with `enabled` boolean check,
    `start_date`, `period_days` check `1..365`, `lock_time`, `disabled_at` nullable and
    `updated_at`; seed one disabled config with sensible defaults (`7` days, `20:00` lock time).
  - Add the challenge-window index if not already present; no challenge score column.
- **Admin routes** (staff gate, no-store, live save, no content-version bump):
  - `GET /v1/admin/ranking` → current config plus computed cycle/status summary for the portal.
  - `PUT /v1/admin/ranking` → validate and save `{ enabled, startDate, periodDays, lockTime }`;
    apply the disable/re-enable anchor semantics above; return the saved config/status.
- **Child route** (authenticated, owner-scoped, no-store):
  - `GET /v1/me/ranking` → current cycle status/boundaries, the top-10 ranking rows and the
    signed-in child's own rank/best score/achieved-at when ranked. Return a closed/unavailable
    shape when hidden; never return private contact fields.
- No new Worker bindings, variables, buckets or workflows.

### Child UI

- **Home card/shortcut:** fetch `/v1/me/ranking` and render a compact ranking card only when a
  cycle is upcoming/active/locked (hidden when disabled/unavailable). Show the cycle status and
  deadline plus the child's own rank and best score when ranked; tapping opens the dedicated
  leaderboard screen. Provide loading/error/retry states without blocking the rest of Home.
- **Leaderboard screen:** add a dedicated hash route (e.g. `#/ranking`) with a back action. Show
  **top-10 podium/list** entries (rank, avatar, nickname, best score) plus the pinned own row
  when outside the top 10. Upcoming shows the start time; active shows the lock time; locked
  shows final standings and no new-score language; unavailable shows the closed state.
- Localize all ranking copy in both locales with key parity; keep the Home card compact and
  responsive alongside the existing top stats/boost chips.

### Admin portal UI

- Add a **Ranking** sidebar section and `#/ranking` route with one live-save form: enable
  checkbox, start date input, period-days number input (`1..365`), lock time input (`HH:mm`) and
  Save. Show inline validation/issue messages from `422` responses, preserve entered values on
  failure, and show the computed current cycle/status/deadline preview plus any pending stop.
- Portal writes are immediate and do not use `If-Match`/content-version checks; a saved config
  refreshes the form from the server.

### Data/API summary

- Migration **`0017_period_ranking`** adds `ranking_config` and the challenge-window lookup
  index; no stored scores or ranking snapshots.
- Shared ranking helpers own config validation, UTC+8 recurring-cycle/status calculation,
  eligible run scoring via `challengeResultScore`, tie ordering and top-10/own-row assembly.
- Worker adds admin ranking config routes and `GET /v1/me/ranking`; child app adds Home card and
  leaderboard route/screen; portal adds Ranking section; both locales updated; no content-version
  bump.

## Acceptance criteria

- [ ] `0017_period_ranking` applies cleanly on fresh and existing databases, seeds one disabled
      ranking configuration, and adds the challenge window lookup index with no stored score or
      ranking history table.
- [ ] Shared helpers validate UTC+8 start date, period days `1..365`, lock time `00:00..23:59`,
      compute recurring N-day cycle boundaries/lock instant/status, exclude zero-answer runs and
      score eligible runs with the existing `challengeResultScore` rule.
- [ ] Ranking includes only `role = 'user'` children with at least one learned word and an
      eligible run in the current cycle; unique ranks sort by best score descending, earliest
      achievement of that score, then user id; no email/OID/private photo data is returned.
- [ ] Admin Ranking section and `GET/PUT /v1/admin/ranking` save/validate live config and honor
      disable/re-enable semantics: current cycle finishes normally, no next cycle starts while
      disabled, re-enable before the running cycle ends cancels the stop, and re-enable with no
      running cycle resets the anchor to the enable UTC+8 date.
- [ ] Home shows the status/deadline/own-rank card only when a cycle is available; the dedicated
      leaderboard shows top-10 plus pinned own row, handles upcoming/active/locked/unavailable
      states and localizes all copy in both locales with key parity.
- [ ] Tests and docs cover schedule/tie/eligibility boundaries, auth, migration, UI/copy and
      portal form behavior; no Worker vars/buckets/workflows or content-version changes.

## Test plan

- **Unit** — `shared/test/ranking.test.ts`: date/time parsing and validation boundaries
  (`periodDays` 1/365, invalid 0/366/non-integer, lock time 00:00/23:59/invalid), cycle
  start/lock/next-start calculation across UTC+8 days and month/DST-free boundaries, upcoming/
  active/locked/hidden statuses, disable/re-enable anchor semantics, score selection
  (zero-answer exclusion, time bonus, ties/earliest/user-id, eligibility filtering), top-10 +
  own-row assembly.
- **Model/database** — `worker/test/schema.test.ts` assertions for `ranking_config` columns,
  checks and challenge index; scratch migration test applying through `0016`, seeding challenge
  rows/config, applying `0017_period_ranking` and asserting seed/config/index and preserved
  data.
- **Host/Worker** — admin ranking endpoints auth/staff gate, validation `422`, live save,
  disable/re-enable behavior, hidden/upcoming/active/locked responses around lock boundaries,
  only role-user/learned-word users ranked, excluded zero-answer runs, tie ordering, top-10 plus
  own row and privacy fields; existing challenge tests remain green.
- **Page/portal** — Home ranking card source/state/copy tests (hidden when unavailable, own
  rank/deadline), dedicated leaderboard screen route/render/copy tests (top-10, pinned own row,
  states), locale key/parity assertions, `page/test/router` route additions, portal Ranking form
  source/validation tests and portal router/API tests.
- **Docs** — update PRD Home/Timed Challenge, developer page/worker/portal/profile docs,
  `docs/Portal.md`/`docs/develop/portal.md`, Mission 14 sprint/feature docs and README as
  needed; no child/admin copy omitted in either locale.

## Documentation impact

- `docs/prd/10-PRD-Home.md` (Home ranking card), `docs/prd/23-PRD-TimedChallenge.md` (ranking
  score eligibility/metric), `docs/prd/50-PRD-Profile.md` (public child ranking identity if
  relevant).
- `docs/develop/page.md` (Home card, `#/ranking` screen, leaderboard states/copy),
  `docs/develop/worker.md` (migration 0017, ranking config/read routes and UTC+8 calculation),
  `docs/develop/profile.md` (profiles used for eligibility/identity and ranking_config table),
  `docs/develop/portal.md`/`docs/Portal.md` (new Ranking section and form validation).
- Both locale files, Mission 14 sprint/feature docs; no Worker deployment setting or
  operations change.

## Risks

- **UTC+8 boundaries.** Remaining a calendar-day cycle plus lock-time cutoff must use the same
  UTC+8 conversion as daily tasks; test lock instant exactly (`< lockAt`) and the locked gap
  before the next 00:00 cycle start.
- **Disable/re-enable ambiguity.** Preserve the running cycle while preventing future cycles;
  retain enough state (`disabled_at`/anchor) so re-enable-before-end vs re-enable-after-gap
  follows the locked behavior without retroactive rank changes.
- **Tie determinism and privacy.** Earliest achievement and user-id fallback must be stable;
  expose only nickname/catalogue avatar/score, never email/OID/uploaded-photo keys.
- **Query cost/large history.** Computing scores over all eligible challenge rows can grow;
  index `finished_at`, filter by window/role/learned-word existence and aggregate best score per
  child efficiently.
- **Stale UI/config.** Home/leaderboard should fetch current status on mount/retry and show
  loading/error states; never show old standings when hidden or upcoming.

## Out of scope

Ranking history/archive across cycles, class/group/friend scopes, prizes or rewards for ranks,
real-time push/web sockets, anti-cheat beyond server validation, staff/teacher ranking views,
custom scoring formulas beyond the existing timed-challenge rule, and editable lock defaults
outside the admin ranking form.
