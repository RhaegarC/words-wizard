# Feature 78 — Care Token removal

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #231](https://github.com/RhaegarC/words-wizard/pull/231)**
> Depends on: 09 (session accounting), 14 and 26 (Profile/account), 23 (`/v1/me` routes),
> 57 (buddy collection), 59–60 (daily tasks and streak), 72 (coins/shop).
> Blocks: coordinates with 81 on Home stats, profile/streak state and system items.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Remove the Care Token and buddy dormancy layer. Children no longer earn or spend Care Tokens,
cannot freeze/wake a buddy, and see no sleep/sleepy/awake or vitality state. Drop the four
now-useless care/dormancy profile columns, keep `last_practice_at`, and replace Home's Care
Tokens top-right stat with the child's coin balance.

## User story

As a **child**, I want Home to show my coins in the top-right stat area, and I don't want my
buddy to fall asleep or need Care Tokens to wake up. As a **maintainer**, I want the obsolete
care-token API, UI, states and database columns removed so the profile and daily-task model stay
clean for the system items that follow.

## Design

### What is removed

- **Care Token economy:** token earning (`sessions_since_last_token` every five completed
  sessions, cap 3), spending, `config.careTokens`, `applyCareTokenGrant` and related fields on
  totals/progression.
- **Care actions:** `POST /v1/me/care`, `parseCareEvent`, `CARE_ACTIONS`, `CARE_EVENT_NAMES`,
  provider `applyCare`, `useCareAction`, Care Token buttons/hints and care event idempotency
  handling. Old care rows already written to `metric_events` remain historical data; no new
  care events are written.
- **Dormancy/sleep/vitality:** `src/shared/dormancy.ts` (`deriveEffectiveDaysIdle`,
  `deriveVitality`, `deriveCondition`), `config.dormancy`, `CharacterCondition`,
  `lastWakeAt`/`frozenDays`, Home and My Buddy sleep/sleepy/awake copy and vitality meters,
  the sleep mark on the buddy art, and `SleepOverlay`.
- **Recovery metric:** stop issuing the `revivalSession` metric for future sessions; existing
  stored metric rows remain readable/historical.
- **Types and payloads:** remove `lastWakeAt`, `frozenDays`, `careTokens`,
  `sessionsSinceLastToken` from `Profile`, `ServerProfile`, `SessionProfile`, session commit
  payload/validation, `SessionSummary`, Home view, legacy client mapping and provider payload
  mapping. Already-installed bundles that still send those retired fields on a session commit
  during rollout are tolerated and ignored (the Worker commit SQL has no such columns).
  `lastPracticeAt` remains for session history and ordinary profile timestamps.

### Database migration `0014_remove_care_tokens`

- Rebuild `profiles` (consistent with earlier SQLite-friendly profile migrations) with all
  current columns **except** `last_wake_at`, `frozen_days`, `care_tokens` and
  `sessions_since_last_token`.
- Copy every surviving column unchanged, including `xp`, `coins`/coin data, streak columns
  (`daily_streak_count`, `daily_best_streak`, `daily_last_complete_date`), `locale`, `role`,
  `user_avatar_key`, `nickname` and `character_name`; keep the existing checks on the retained
  columns and the cascade to `users(oid)`.
- No backfill/conversion of existing token balances or frozen days; they are discarded. No data
  change to other tables.
- Update `src/worker/db/schema.ts`, profile read/insert/update SQL, commit `profileCommitStatement`
  and migrations journal/tests to the trimmed shape.

### Home, My Buddy and session surfaces

- **Home top stats:** keep the same top stats row (Daily Tasks card, Streak, coin stat, Profile
  link) but replace the Care Tokens stat with a coin stat showing `profile.coins` (using the
  shared coin formatter after feature 79). It sits in the top-right stat group next to Profile
  link and updates when `onProfileUpdated`/shop state changes the coin balance.
- **Home hero:** remove the buddy awake/sleepy/sleeping status line, vitality meter and token
  hint. Keep stage name, growth bar, feeding, and existing quest/action cards.
- **My Buddy:** remove the sleep mark, state line, vitality card, Care Token stats, freeze/wake
  buttons and care hints. Keep buddy name/art/stage, feeding card, XP wallet, streak stats and
  the buddy collection.
- **Session Summary:** remove Care Token stats and token progress/full copy; keep XP, words,
  streak/badges and save states.
- **Legacy import:** keep accepting the old Mission 1 profile fields (`lastWakeAt`, `frozenDays`,
  `careTokens`, `sessionsSinceLastToken`) in the request parser/contract so old device exports
  are not rejected, but ignore them when mapping/merging (no target columns, no write). The
  client legacy payload builder may omit them; the server import remains tolerant of both.
- Remove dead bilingual copy keys for care tokens, sleep/wake/vitality/revival; add/keep the
  coin stat label in both locales with parity.

### Data/API summary

- Migration `0014_remove_care_tokens`: rebuild `profiles` without the four care/dormancy
  columns; preserve all surviving data.
- Worker: remove `/v1/me/care`, care event parsing/mapping, care fields from `/v1/me` and
  session payload validation/commit, care token progression and revival metric issuance. No
  new routes or settings.
- Page: remove SleepOverlay/useCareAction/dormancy display, replace Home top-right Care Token
  stat with coins, clean up types/progression/home/session summary/legacy client mapping and
  copy. No offline/outbox behavior changes.

## Acceptance criteria

- [x] Care Token earning/spending, `/v1/me/care`, care event constants/parser/client method,
      Care Token UI on Home/My Buddy/Session Summary, and Care Token copy are gone; old care
      metric rows remain historical and do not break reads.
- [x] Buddy sleep/sleepy/awake and vitality derivations/UI, SleepOverlay, sleep mark and
      dormancy config are gone; My Buddy/Home show no sleep/wake status and buddies never
      appear asleep or need waking.
- [x] Home's top-right top-stats group replaces Care Tokens with the child's coin balance
      (Daily Tasks, Streak, Coins, Profile link); it reflects profile/shop coin updates.
- [x] Migration `0014_remove_care_tokens` applies cleanly on fresh/existing databases, drops
      exactly `last_wake_at`, `frozen_days`, `care_tokens` and `sessions_since_last_token`,
      preserves all other profile columns/rows and constraints, and keeps `last_practice_at`.
- [x] Profile, `/v1/me`, session commit payloads/provider mapping and summary no longer carry
      care/dormancy fields; session commits and XP/streak/coin behavior otherwise work as before.
- [x] Legacy import still accepts old care/wake fields from Mission 1 exports without error and
      ignores them; both locales have parity with the new coin label and removed copy; tests and
      docs are updated.

## Test plan

- **Unit** — update `shared/test/character.test.ts`, `home.test.ts`, `progression.test.ts`,
  `sessionPayload` tests and `legacyImport` tests for the trimmed profile shape, no care grants,
  no dormancy state, no revival metric, legacy old-field tolerance, and `buildHomeView` coin
  stat; check field-withdrawal tests for the removed payload fields.
- **Model/database** — schema/check/column tests for profiles without the four columns and
  with all surviving columns/constraints; scratch-database test applying up to `0013`, inserting
  profiles with varied values (coins, nickname, streak, role, avatar key), applying
  `0014_remove_care_tokens`, asserting the four columns are gone and all other values/FKs remain.
- **Host** — remove/adjust `/v1/me/care` route tests; assert `/v1/me` and session commit reject
  or no longer expose care/dormancy fields per the chosen contract; cover profile create/read/
  patch streak/coins/nickname preservation and session commit without care fields; legacy
  import with old care fields still succeeds and ignores them.
- **Page/docs** — source/copy tests for Home coins stat, absence of SleepOverlay/care controls/
  sleep copy, locale parity, updated docs/PRDs and removed dead keys; existing Home/My Buddy/
  session summary tests stay green.

## Verification

- `cd src && pnpm exec vitest run shared/test page/test` — 89 files / 1016 tests passed,
  including Home coins/removed dormancy, progression/profile payload shape, legacy-import
  tolerance, config/metrics cleanup, provider mapping and the Feature 78 source/locale test.
- `cd src && pnpm exec vitest run worker/test/schema.test.ts worker/test/profileInput.test.ts worker/test/app.test.ts`
  — 80 tests passed.
- `cd src && pnpm exec vitest run worker/test/dailyStreak.test.ts worker/test/challenge.test.ts`
  — 20 host tests passed.
- `cd src && pnpm exec vitest run worker/test/shop.test.ts worker/test/buddy.test.ts worker/test/dictationReview.test.ts worker/test/dailySession.test.ts worker/test/clientSeam.test.ts worker/test/exam.test.ts worker/test/badges.test.ts`
  — 54 host tests passed.
- `cd src && pnpm exec vitest run worker/test/userData.test.ts` — 51 host tests passed
  (profile creation/read/patch, retired `/v1/me/care` 404, session commit validation and legacy
  import old-field tolerance).
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "migration 0014"` — 1 scratch
  database test passed (59 skipped), verifying the four columns are dropped and surviving data,
  FKs/checks and buddy rows stay intact; shared-DB related database tests passed (29).
- `pnpm typecheck`, `pnpm build` and `pnpm check:dist` passed.

## Documentation impact

- `docs/prd/00-PRD.md` (universal principles/summary remove Care Token decision), `docs/prd/10-PRD-Home.md`
  (top stats and hero), `docs/prd/40-PRD-MyBuddy.md` (no dormancy/sleep/vitality/care
  actions), `docs/prd/22-PRD-Dictation.md` privacy note if it mentions Care Tokens,
  `docs/prd/50-PRD-Profile.md` (coins/Home stat), `docs/prd/70-PRD-Platform.md` (profile fields/
  migrations), `docs/prd/80-PRD-Appendix.md` decision log/amended decision 9.
- `docs/develop/page.md` (Home/My Buddy/Session Summary, removed components), `docs/develop/worker.md`
  (migration 0014, removed route/fields), `docs/develop/profile.md` (profiles columns), both
  locale files, `docs/features/archive` note if care tokens were described as historical only.

## Risks

- **Lost data vs. cleanup.** Dropping care token/frozen-day/wake data is intentional and
  irreversible; no user conversion is promised. Migration tests must prove all other profile
  data (especially coins, nickname, streak, role/avatar key) survives.
- **Legacy import breakage.** Old exports contain care fields; reject only unknown/new invalid
  shapes while tolerating and ignoring the retired fields.
- **Stale references.** Care/dormancy types appear in progression, home view, session payload
  validation and tests; remove one source at a time and keep `pnpm typecheck` green.
- **Home stat refresh.** Replacing Care Tokens with coins must update after shop purchases and
  daily awards; reuse existing `onProfileUpdated`/snapshot flows rather than a one-time read.
- **Copy collapse.** Both locales must drop the dead care/sleep keys and keep accessibility
  labels for the new coin stat clear.

## Out of scope

Streak Freeze/system items (feature 81) and fractional coin formatting (feature 79). Deleting
historical `metric_events` rows or old metric names; removing `buddies.name`/`profiles.character_name`
compatibility fields or buddy collection/feeding rules. Changing XP, daily-task definitions,
streak rules or badge thresholds.
