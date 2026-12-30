# Feature 86 — Streak Awards

> Priority: Medium · Mission 14 · **Status: Specced**
> Depends on: 09 (XP/session accounting), 23 (`/v1/me` profile reads), 50 (Profile/About),
> 59–60 (daily-task streak), 72 and 79 (coins/cents), 81 (Double XP and Double Coins boost
> windows), 83 (dictation level XP rewards).
> Blocks: none.
> Source of truth: [Mission 14 sprint](00-mission-14-sprint.md).

## Summary

Reward longer daily-task streaks with configurable multipliers: defaults **7 days → 1.2×**,
**14 days → 1.4×** and **28 days → 1.6×**, editable as three fixed rules in the admin portal.
The multiplier applies to **all XP awards** (session commits and dictation XP) and to the
**daily-task coin award**, using the current effective daily-task streak before the activity.
It stacks multiplicatively with shop **Double XP** and **Double Coins**; fractional XP is
floored after combining multipliers and coin cents stay exact integers. Profile → About explains
the currently configured rules in both locales.

## User story

As a **child**, I want my longer daily-task streak to earn more XP and coins so keeping my
routine going feels rewarding, and I want to understand the rules in Profile → About. As a
**teacher/admin**, I want to edit the three streak thresholds and multipliers without changing
the daily-task or boost mechanics.

## Design

### Shared rules and exact arithmetic

- Add a pure shared module (e.g. `src/shared/streakAwards.ts`) owning:
  - the default rules `[{ streakCount: 7, ratingHundredths: 120 }, { 14, 140 }, { 28, 160 }]`;
  - validation/parsing of exactly three rules: positive whole-day counts strictly increasing
    (for example `7 < 14 < 28`) and ratings from `1.00` to `10.00` with up to two decimal
    places, stored as integer `ratingHundredths` (`100..1000`) to avoid floating-point drift;
  - decimal display/format helpers for admin/About copy and API boundary parsing;
  - `streakRatingHundredths(rules, effectiveStreak)`: choose the highest rule whose
    `streakCount <= effectiveStreak`; return `100` (1.00×) when none matches;
  - `applyStreakXp(baseXp, ratingHundredths, doubleXpActive)`:
    `Math.floor(baseXp * ratingHundredths * (doubleXpActive ? 2 : 1) / 100)` — two-decimal
    ratings, **floor XP once** after all multipliers are combined;
  - `applyStreakCoinCents(baseCents, ratingHundredths, doubleCoinActive)`: exact integer cents
    (`100 × ratingHundredths / 100 × (doubleCoinActive ? 2 : 1)`, e.g. 100×1.2=120 and
    200×1.2=240; ratings up to `10.00` and two-decimal precision keep the result integral for
    the 100/200-cent base).
- **Effective streak before the activity/award:** use the same value Home shows as
  `streakCount` (`effectiveDailyStreak` from `src/shared/dailyStreak.ts`) evaluated before the
  activity is applied. For client session commits this is the profile's current effective
  `streakCount`; for Worker coin/dictation awards compute it from the stored daily streak state
  and the activity's UTC+8 day. Therefore:
  - completing the day that raises the streak to 7 still earns 1× for that reward;
  - the next XP/coin reward when the effective streak is already 7 uses 1.2×;
  - a broken streak resets the multiplier to 1×, and Streak Freeze–repaired counts follow the
    normal effective streak.
- No new streak rules/state are introduced beyond the three rule rows; daily-task definitions,
  streak advancement/repair and existing badge thresholds stay unchanged.

### XP awards

- **Session commits** (`src/shared/progression.ts` `buildSessionCommit`): keep `awardXp` as the
  base answer + completion + mastery total, then apply the combined streak × Double XP rule
  with one floor. The adjusted total is used for `summary.xpEarned`, payload `xpEarned`,
  metric `xp.earned`, profile wallet `xp`, mastery/profile patches and all XP-awarding session
  kinds — daily, Random Practice, Monthly Review and timed challenge. Challenge result/history
  XP reflects the same adjusted session total.
- **Dictation XP** (`src/worker/me.ts` / `dictationXp`): apply the same combined multiplier to
  the Feature 83 fixed reward (`20/40/60` base) using the profile’s Double XP window and
  effective streak before the save; add the adjusted amount to `profiles.xp` once per saved
  record in the existing atomic batch and return/display the adjusted XP. This extends Feature
  81’s Double XP scope to dictation XP as well as adding the streak multiplier.
- **Daily-task coin award** (`src/worker/db/queries.ts`, `dailyStreak.ts`, `me.ts`): compute the
  award cents with the streak rating for the effective streak before completion multiplied by
  Double Coins (`100` base cents, `200` with double boost; then rating), write the exact integer
  `coin_awards.amount_cents` and add the same cents to `profiles.coin_cents` in the existing
  atomic/idempotent batch. Incomplete days, rejected saves and duplicate completions are
  unchanged.
- **Unchanged paths:** exams still award no XP; no-answer challenges/dictations and failed
  session validations write nothing; existing idempotency guards stay authoritative.

### Rules delivery and admin API

- **Migration `0018_streak_awards`:** add `streak_award_rules` with exactly three fixed slots
  (`slot` primary key/check 1–3), `streak_count` positive check and `rating_hundredths` check
  `100..1000`; seed defaults `7→120`, `14→140`, `28→160`. No content-version state or schema
  changes elsewhere.
- **Admin routes** (staff gate, no-store, live save, no content-version bump):
  - `GET /v1/admin/streak-awards` → `{ rules: [{ streakCount, rating }, ...] }` with decimal
    rating values ordered ascending.
  - `PUT /v1/admin/streak-awards` → validate exactly three rules (integer positive strictly
    increasing counts, two-decimal ratings `1.00..10.00`, exact hundredths; reject malformed
    payloads/unknown fields with `422`), update the three rows atomically, return the saved
    rules. Failed validation preserves existing rows/portal form values.
- **Client delivery:** expose the effective rules in `/v1/me` (top-level `streakAwards`, ordered
  `[{ streakCount, rating }]`) and retain them in the `ApiProgressProvider` snapshot alongside
  the profile so session builders, About and provider refresh use the same server
  configuration; Worker coin/dictation paths read the D1 rules directly. Admin changes apply
  to subsequent `/v1/me` refresh/load and subsequent awards.
- Reuse the shared parser/formatter so admin validation, API payloads and client math agree
  exactly.

### Profile → About instruction

- Add a localized **Streak rewards** section to the Profile About tab (`SettingsScreen` using
  the shared rules from the snapshot/provider):
  - list each configured rule in ascending order, e.g. “7-day streak: 1.2× XP and coins”
    with localized Chinese equivalents;
  - explain that streak rewards apply to all XP and daily coins based on the child's current
    effective streak and multiply with shop Double XP/Double Coins;
  - use dynamic values from the active config (not hard-coded defaults) and update on the next
    profile/snapshot refresh; handle missing/loading snapshot gracefully.
- Both `en.json` and `zh.json` carry the new strings with key parity and plural/placeholder
  consistency.

### Admin portal UI

- Add a **Streak Awards** sidebar section and `#/streak-awards` route: one live-save form with
  three rule rows, each showing a streak-count number input (positive whole days) and a rating
  number/decimal input (`min=1`, `step=0.01`, max `10.00`), prefilled from the API. Validate
  client-side for ordering/ranges and surface server `422` issues inline; keep entered values
  on failure and refresh the saved rules on success. Explain that rules apply to all XP awards
  and daily coins and multiply with shop boosts; rules are always active with the seeded
  defaults (no enable toggle).

### Data/API summary

- Migration **`0018_streak_awards`** adds `streak_award_rules` (three seeded fixed slots);
  shared `streakAwards.ts` owns exact hundredths validation, effective-streak selection,
  floor-XP multiplication and integer-cent coin multiplication.
- Worker adds `GET/PUT /v1/admin/streak-awards`, exposes rules through `/v1/me`, and applies
  them in session/dictation XP and daily coin awards; page adds About rules section; portal adds
  Streak Awards section; both locales updated. No content-version bump or new Worker
  vars/buckets/workflows.

## Acceptance criteria

- [ ] `0018_streak_awards` applies cleanly on fresh and existing databases and seeds exactly
      three rules `7→1.2×`, `14→1.4×`, `28→1.6×`; checks enforce fixed slots/counts/rating
      hundredths and existing data is preserved.
- [ ] Admin portal Streak Awards section and `GET/PUT /v1/admin/streak-awards` save/validate
      live rules; positive strictly increasing whole-day counts and two-decimal ratings
      `1.00–10.00` are enforced with `422` on invalid payloads, preserving existing rules on
      failure.
- [ ] Multiplier selection uses the current effective daily-task streak **before** the
      activity/award and the highest matching threshold; reaching 7/14/28 on a completion still
      uses the previous multiplier for that reward, the next reward uses the new one, and a
      broken streak returns to 1×.
- [ ] Session commits (daily, Random Practice, Monthly Review, timed challenge) and dictation
      XP use `floor(base XP × streak rating × Double XP factor)` once, with summary/history/
      metrics/wallet/returned XP reflecting the result; daily-task coins use exact integer cents
      (`100 × rating × Double Coin factor`), preserving idempotent credit and no-answer/invalid
      behavior.
- [ ] Profile → About shows the dynamic localized streak-reward instruction with current
      configured rules in both locales with key parity; tests and docs cover all award paths and
      config behavior with no content-version change.

## Test plan

- **Unit** — `shared/test/streakAwards.test.ts`: defaults/validation boundaries (three rules,
  counts 0/1/increasing, ratings 1.00/10.00/2-decimal/3-decimal), exact hundreds conversion,
  multiplier selection at thresholds and gaps/break, `floor` XP with/without Double XP and
  fractional results, exact coin cents with/without Double Coins; existing progression,
  challenge, dictation and boost tests updated for combined multipliers.
- **Model/database** — schema/check tests for `streak_award_rules`; scratch migration test
  applying through `0017`, applying `0018_streak_awards`, asserting three seeded rows/checks and
  preserved existing data.
- **Host/Worker** — admin streak-award GET/PUT auth/staff gate, validation `422`, atomic save;
  `/v1/me` rules delivery; session/dictation/daily-coin host cases for threshold timing,
  effective-streak break, floor XP, Double XP/Double Coins stacking, metrics/history/wallet
  consistency, idempotent duplicate saves and no-answer/invalid behavior; existing shop/daily
  tests remain green.
- **Page/portal** — Profile About source/render/copy tests for dynamic rules and both locales,
  key parity; portal Streak Awards form/API/router source tests for three rows, `min/step`
  inputs, validation and save behavior; provider snapshot rules mapping tests.
- **Docs** — update PRD 50 Profile (and timed-challenge/dictation/Home references as needed),
  developer worker/page/profile/portal docs, `docs/Portal.md`, Mission 14 sprint/feature docs
  and both locale files.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (About instruction, streak rewards on XP/coins, boost stacking),
  `docs/prd/23-PRD-TimedChallenge.md` / `docs/prd/22-PRD-Dictation.md` (XP multiplier effects),
  `docs/prd/10-PRD-Home.md` if the streak award explanation/link is surfaced.
- `docs/develop/worker.md` (migration 0018, admin rules API, XP/coin calculation, `/v1/me`
  rules), `docs/develop/page.md` (About rules, provider delivery, session builder),
  `docs/develop/profile.md` and `docs/develop/portal.md` / `docs/Portal.md` (rules table and
  Streak Awards form).
- Both locale files, Mission 14 sprint/feature docs; no Worker deployment setting or operations
  change.

## Risks

- **Off-by-one streak timing.** Using the post-completion streak would boost the threshold day
  inconsistently between client session XP and server coin/dictation; always evaluate the
  effective streak before the activity and reuse `effectiveDailyStreak` semantics.
- **Client/server divergence.** Client-computed session XP and Worker-computed dictation/coin
  awards must use identical rules delivered from the server and the same hundredths math; stale
  client rules are refreshed with `/v1/me` and documented.
- **Floating-point drift.** Never multiply decimals as floats; parse to exact hundredths and
  floor XP once, keep coin cents integer and check odd/even/base-200 combinations.
- **Idempotency regressions.** Repeated dictation ids, duplicate daily completions and replayed
  commits must not multiply/credit a second award; keep the existing guarded batch patterns.
- **About/admin copy drift.** The About list must reflect saved runtime values and both locales
  must keep key parity; portal validation must match server `422` boundaries exactly.

## Out of scope

Adding/removing rule rows, per-user or per-class overrides, ratings below `1.00` or above `10.00`,
negative ratings, retroactive recalculation of past XP/coins, changing streak advancement,
Streak Freeze, badges or daily-task definitions, adding XP to exams, and changing base XP/coin
values beyond applying the multipliers.
