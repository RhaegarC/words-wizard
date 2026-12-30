# Mission 14 — Sprint Goal: "Repair the keyboard, rank the challenge and reward the streak"

> Status: **Mission 14 is specced.** Features 84–86 are planned; implementation follows in
> separate feature PRs.
> Depends on: [Mission 13](archive/mission-13/00-mission-13-sprint.md) (features 77–83) complete
> and archived; typed-spelling keyboard and input helpers (54, 58, 68, 69), timed challenge and
> score rules (53, 75), Home and profile surfaces (10, 14, 26, 76), XP/session accounting (09),
> daily tasks and streak (59–60), coins and shop boosts (72, 79, 81), dictation rewards (83), and
> the admin portal/content patterns (28–31).
> Source of truth: [docs/prd/00-PRD.md](../prd/00-PRD.md) as amended by this mission. Where
> this file and a later Mission 14 feature doc disagree, the feature doc wins once its design is
> locked.

## Goal

Fix the gaps that make typing real vocabulary awkward, make timed-challenge practice motivating
across the class, and let long-term daily-task streaks reward children more generously — all
configurable by teachers/admins.

- **84 Virtual Keyboard (backlog 01):** add one-shot Shift capitalization plus apostrophe and
  hyphen keys to the in-app spelling keyboard, preserve typed case in the answer field and keep
  matching case-insensitive.
- **85 Period Ranking (backlog 02):** add a recurring, configurable all-child ranking based on
  each child's highest single timed-challenge score in the current cycle, with a Home card and a
  dedicated top-10-plus-own-row leaderboard.
- **86 Streak Awards (backlog 03):** add three configurable streak reward tiers that multiply
  XP and daily coins based on the current effective streak, stack multiplicatively with shop
  boosts, and are explained dynamically in Profile → About.

## What already exists to build on

- **Typed spelling UI (54, 58, 68, 69):** `SpellingKeyboard` renders lowercase letters, Space,
  Backspace and submit/action keys; `useSpellingKeys` and `SpellingInput` serve session spelling,
  timed challenge and topic exam. `normaliseSpellingAnswer` already matches answers
  case-insensitively with whitespace collapsed, and headword rules already accept internal
  apostrophes and hyphens (feature 68).
- **Timed challenge (53, 75):** `challenge_sessions` stores correct/incorrect counts, duration
  and timestamps; `challengeResultScore` computes the existing score including the 1000-point
  time bonus; `challenge_sessions` history is owner-scoped.
- **Home and profile (10, 14, 26, 76):** Home has the top stats row and compact boost chips;
  Profile has five URL-synced tabs including About, with nickname/avatar identity available on
  the profile.
- **Economy and streaks (59–60, 72, 79, 81, 83):** `profiles.coin_cents`, daily coin awards,
  `profiles.daily_streak_count`/`daily_last_complete_date` and `effectiveDailyStreak`,
  `double_xp_*`/`double_coin_*` boost windows, session XP builders and dictation XP rewards.
- **Admin portal (28–31, 72–74):** a staff-gated Hono admin API, hash-routed portal screens,
  live-save forms and validation error patterns, and `content_version` rules for content writes.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Backlog items **01 Virtual Keyboard**, **02 Period Ranking** and **03 Streak Awards** → features **84–86**. |
| Virtual keyboard — capitals | Add a one-shot Shift key: it capitalizes the next letter and resets automatically. Typed case is preserved in the answer field across session spelling, timed challenge and topic exam; matching stays case-insensitive. Hardware Shift/Caps state preserves typed case too. |
| Virtual keyboard — punctuation | Add both apostrophe (`'`) and hyphen (`-`) keys and accept both from hardware keyboards, so `children's day`, `T-shirt` and similar headwords are typable. Existing Space, Backspace, Check and action keys remain. |
| Virtual keyboard — layout/copy | Localized Shift/apostrophe/hyphen labels in both locales with key parity; compact keyboard rows keep the existing one-screen layout comfortable on iPad and phone breakpoints. No schema/API change. |
| Ranking — metric | Each child's **highest single timed-challenge score** in the current cycle, computed from `challenge_sessions` using the existing `challengeResultScore` rule (including the 1000-point time bonus). Zero-answer runs are ineligible; no score column is stored. |
| Ranking — participants | Child accounts (`profiles.role = 'user'`) with at least one learned word (`progress` row); only those with an eligible challenge run in the cycle are ranked. Display rank, avatar, nickname and best score; never email, OID or uploaded photo keys. |
| Ranking — ties/order | Unique positions with no shared ranks; rank by best score descending, then earliest time that score was achieved, then user id for deterministic ordering. |
| Ranking — schedule | Admin sets a start date (UTC+8), period length in **N days** and lock time `HH:mm` UTC+8 on the last day. Cycles recur from the start date: cycle k starts 00:00 UTC+8 on `startDate + k*N days`, counts runs with `finished_at` in `[cycleStart, lockAt)`, and the next cycle starts 00:00 UTC+8 the following day. Scores reset each cycle; no stored ranking history. |
| Ranking — enable/disable | Disabling does not affect an already-running cycle; it finishes normally through its lock time and no subsequent cycle starts while disabled. If re-enabled before the running cycle ends, the stop is cancelled and the original anchor continues. If re-enabled when no cycle is running, the anchor resets to the enable UTC+8 date and a fresh cycle starts at 00:00 UTC+8 that day. When no cycle is active/upcoming/locked, the Home ranking card is hidden and the leaderboard route shows a closed/unavailable state. |
| Ranking — UI | A compact Home card/shortcut shows cycle status and deadline plus the signed-in child's rank/best score when ranked; it opens a dedicated leaderboard screen with a **top-10 podium/list plus the child's own row** (pinned if outside the top 10). Upcoming and locked states have localized copy; locked shows final standings. |
| Ranking — admin/API | New portal **Ranking** sidebar section (`#/ranking`) with enable toggle, start date, period days (integer 1–365) and lock time (`HH:mm`, `00:00–23:59`); `422` validation and live save. Migration **`0017_period_ranking`** adds a single-row `ranking_config` table (seeded disabled) and a challenge-window index. New Worker routes `GET/PUT /v1/admin/ranking` and owner-scoped `GET /v1/me/ranking`; no content-version bump. |
| Streak Awards — rules | Exactly **three fixed editable rules**, each with streak count and rating; defaults `7 → 1.2×`, `14 → 1.4×`, `28 → 1.6×`. Admin portal gets a **Streak Awards** sidebar section (`#/streak-awards`); saves require positive whole-day counts in strictly increasing order and ratings `1.00–10.00` with up to two decimals (`422` on invalid), stored as exact hundredths. Rules are enabled with defaults after migration. |
| Streak Awards — selection | Multiplier is the highest rule whose streak count is `<=` the child's **current effective daily-task streak** (Home's `streakCount`), evaluated before the activity/award. Completing the day that reaches 7 still earns 1× for that reward; the next reward after the streak is already 7 uses 1.2×; a broken streak returns to 1×. |
| Streak Awards — scope/stacking | Apply to all XP awards — session commits (daily, Random Practice, Monthly Review, timed challenge) and Feature 83 dictation XP — and to the daily-task coin award. Combine multiplicatively with shop boosts: XP uses two-decimal ratings and **floors** fractional XP downward once after `base XP × streak rating × (Double XP ? 2 : 1)`; coins are exact integer cents (`100 × streak rating × (Double Coins ? 2 : 1)`, e.g. 100×1.2=120, 200×1.2=240). Extend Double XP to dictation XP so both multipliers apply there. |
| Streak Awards — display/docs | Profile → About shows a localized dynamic **Streak rewards** instruction listing the current configured threshold/rating rows and noting XP/daily-coin use plus multiplicative Double XP/Double Coins stacking. Admin API `GET/PUT /v1/admin/streak-awards`; effective rules are delivered to client builders through `/v1/me` while Worker coin/dictation paths read D1 directly. No content-version bump. |
| Data / migrations | Feature 84 adds no migration. Feature 85 adds `0017_period_ranking`; Feature 86 adds `0018_streak_awards`. No new Worker vars, secrets, buckets or bindings; no new workflow. |

## Definition of Done

- [ ] Shift, apostrophe and hyphen work on the in-app keyboard and hardware keyboard across all
      typed-spelling screens; typed case is preserved while answer matching stays
      case-insensitive; key labels exist in both locales with key parity; the compact one-screen
      layout remains intact.
- [ ] Period Ranking computes each eligible child's highest single timed-challenge score per
      UTC+8 recurring cycle and ranks eligibility, ties and lock boundaries deterministically;
      admin enable/disable/date/days/lock-time config persists and validates; migration applies
      on fresh and existing databases.
- [ ] Home shows the ranking status/own-rank card only when a cycle is available; the dedicated
      leaderboard screen shows the top 10 podium/list plus the child's own row, handles upcoming,
      active, locked and unavailable states, and exposes no private contact/photo data.
- [ ] Streak Awards uses the current effective streak before each activity with the highest
      matching of three configurable tiers, applies to all XP awards and daily coins, floors XP
      once after multiplicative boost stacking, keeps coin cents exact and preserves idempotent
      credit rules.
- [ ] Admin Streak Awards config validates strict ordering/ranges and saves live; Profile → About
      shows the dynamic localized rules in both locales; migrations, tests and PRD/developer/
      portal/page docs are updated for all three features.
- [ ] Each feature has tests in its tier, fresh/existing migrations apply cleanly, and the docs
      PR remains docs-only without application code, migrations or locale changes.

## Features

Mission 13 ends at feature 83, so Mission 14 claims **84 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 84 | [Virtual Keyboard](84-virtual-keyboard.md) — one-shot Shift capitals plus apostrophe and hyphen keys on the in-app spelling keyboard | Specced | 54, 58, 68, 69 |
| 85 | [Period Ranking](85-period-ranking.md) — configurable recurring ranking by highest timed-challenge score, Home card and top-10 leaderboard | Specced | 10, 14, 26, 28–31, 53, 75, 76 |
| 86 | [Streak Awards](86-streak-awards.md) — configurable streak multipliers for all XP and daily coins, stacking with shop boosts and shown in About | Specced | 09, 23, 50, 59–60, 72, 79, 81, 83 |

## Sequencing caveats

- **84 is UI/shared only** and can land independently; it changes keyboard input helpers and
  typed-spelling consumers used by session, challenge and exam screens, so rerun their page and
  shared tests together.
- **85 and 86 are independent of each other.** Ranking reads challenge results and adds the
  ranking config/read paths; Streak Awards changes reward calculation. Their migrations must
  land in numeric order: `0017_period_ranking` then `0018_streak_awards`.
- **86 builds on already-merged 81 and 83.** It extends Double XP to dictation XP and combines
  streak tiers with both boost windows; implement against the current boost/dictation reward
  helpers rather than duplicating them.
- **No deployment workflow changes:** no new environment variables, R2 buckets, bindings or
  GitHub workflows are introduced.

## Out of scope

New keyboard languages or layouts, automatic capitalization, comma/other punctuation keys,
double-tap Caps Lock, IME or system-keyboard changes, and changing answer matching or headword
validation rules. Ranking history/archive, class/friend scopes, live push updates, prizes or
rewards for ranks, anti-cheat beyond server validation, and staff/teacher ranking views.
More or fewer than three streak rules, per-user overrides, negative or sub-1× ratings, retroactive
reward recalculation, changing streak/freeze rules, adding XP to exams, or rebalancing existing
XP/coin base values.
