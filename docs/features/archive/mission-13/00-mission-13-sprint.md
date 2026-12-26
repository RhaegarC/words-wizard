# Mission 13 — Sprint Goal: "Faster images, decimal coins and a richer shop"

> Status: **Mission 13 is complete.** Features 77–83 are done and archived beside this index.
> Depends on: Mission 12 (features 72–76) complete; the store/shop and owned cards (72), buddy
> catalogue and collection/feeding (57, 73), Profile and user identity (14, 26, 38, 76), daily
> tasks and streak (59–60), the Workbox PWA shell (15, 16) and the counts/coins surfaces (59,
> 72).
> Source of truth: [docs/prd/00-PRD.md](../../../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 13 feature doc disagree, the feature doc wins once its design is
> locked.

## Goal

Make the returning-child experience faster and the classroom economy more flexible: cache
public images and daily-task reads, retire the Care Token/dormancy layer in favour of coins,
support fractional coins in the shop, show remaining stock on cards, add built-in system items
with real effects (Double XP, Double Coins, per-buddy eggs and Streak Freeze), and let new-topic
imports include existing shared words in the new topic.

- **77 Caching (backlog 01):** extend the service worker to cache shop/buddy/badge images and
  uploaded avatars, cache private dictation photos in memory, and cache Home's daily-task read
  per profile and UTC+8 day with mutation-based invalidation.
- **78 Care Token removal (backlog 02):** remove Care Tokens, freeze/quick-wake actions, buddy
  sleep/vitality status, and the related profile columns; Home's top-right stat shows coins
  instead.
- **79 Coin Cent (backlog 03):** store coins as integer cents while keeping decimal coin fields
  in the API/UI, supporting values such as 1.5 and 2.75 coins; migrate existing integer values to
  cents.
- **80 Shop inventory (backlog 04):** show remaining stock on child Shop cards.
- **81 System Items (backlog 05):** add built-in Double XP, Double Coins, per-buddy eggs and
  Streak Freeze items, with admin configuration, Prop Warehouse Use effects, active-boost
  status, duplicate buddy instances and one-missed-yesterday streak repair.
- **82 Import existing words (sprint addition):** include existing headwords in a new topic's
  imported packs by reusing their shared word rows instead of skipping them, so a 100-word
  import with 20 existing words yields 100 words in 20 packs at the default 5 per pack.
- **83 Dictation level rewards (sprint addition):** give each dictation level its own per-word
  writing window (Beginner 15s, Intermediate 10s, Expert 5s) and a fixed XP reward per saved
  dictation (20/40/60 XP), credited once per saved record.

## What already exists to build on

- **PWA and content caching (15, 16):** `src/vite.config.ts` registers Workbox with a shell-only
  precache and runtime `CacheFirst` rules for `/art/` and word images (`/v1/images/`, legacy R2
  URLs). The page stores no learner progress offline (PRD decision 20).
- **Shop and coins (72):** `profiles.coins`, `coin_awards`, `shop_items` and `owned_cards`;
  server-side coin award on daily-task completion; atomic purchase and Use; Prop Warehouse tabs;
  admin Shop section with image upload via `SHOP_IMAGES`.
- **Buddy catalogue and collection (57, 73):** catalogue-managed buddy names/art, active-only
  pickers, the `buddies` table keyed `(user_id, avatar_id)`, Legendary-gated selection and the
  view-only collection. Feature 73 left legacy `buddies.name` values cleared.
- **Daily tasks and streak (59–60):** three tasks per fixed UTC+8 day, strict daily-task streak
  with `daily_streak_count`, `daily_best_streak`, `daily_last_complete_date`, and effective
  streak reads. Care Tokens no longer protect the streak.
- **Profile and session accounting (09, 14, 26, 59, 67, 76):** `profiles`, `/v1/me`,
  `ServerProfile`, session commit payloads, `buildSessionCommit`, challenge/dictation save paths,
  and the in-memory history cache pattern (`src/page/api/historyCache.ts`).
- **My Buddy and Home:** current buddy hero/feeding, collection list, SleepOverlay and Care Token
  controls on Home/My Buddy/Session Summary, and Home's top stats row (Daily Tasks, Streak, Care
  Tokens, Profile link).
- **i18n parity and route records**, so every new string goes in both locales and every new
  state in the route records.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Backlog items **01 Caching**, **02 Care Token**, **03 Coin Cent**, **04 Inventory** and **05 System Items** → features **77–81**, plus the sprint additions **82 Import existing words** and **83 Dictation level rewards**. |
| New-topic import existing words | Existing headwords are no longer skipped: the preview includes all valid unique imported headwords (new + existing) in first-appearance order and builds packs from all of them. New headwords create draft rows; existing headwords reuse their shared `words` rows and get only `pack_words` memberships in the new topic. The 200-headword cap counts all accepted imported headwords (new + existing); input duplicates and invalid tokens remain excluded. |
| Caching — public images | Extend Workbox `CacheFirst` to `/v1/shop-images/`, `/v1/buddy-images/`, `/v1/badge-images/` and uploaded avatar paths (`/v1/avatars/` and `/avatars/`); bounded entries and 30-day expiry like existing caches. |
| Caching — private photos | Dictation photos are cached in memory only, keyed by profile id + dictation id; cleared on delete/profile change/sign-out/provider replacement. Never persisted to disk/CacheStorage. |
| Caching — daily tasks | `/v1/me/daily-tasks` cached in memory per profile id + UTC+8 day; no refetch on normal Home re-entry; invalidated by successful session/challenge/dictation mutations (including deletes), sign-out/profile change and explicit Retry; no persistence across reload. |
| Care Token scope | Full removal: earning/spending, freeze/quick-wake API and UI, sleep/sleepy/awake and vitality derivations/UI, SleepOverlay, care event names, and the `last_wake_at`, `frozen_days`, `care_tokens`, `sessions_since_last_token` columns. Keep `last_practice_at`. Existing token balances are discarded, not converted. |
| Care Token home stat | Home top stats replaces the Care Tokens slot with the user's coin count (Daily Tasks, Streak, Coins, Profile link). |
| Legacy care import | Legacy import continues to accept old Mission 1 care/wake fields but ignores them; old exports still import. |
| Coin Cent storage | All DB balances/prices/awards are integer cents (`profiles.coin_cents`, `coin_awards.amount_cents`, `shop_items.price_cents`, `owned_cards.price_cents`); existing integer values migrate ×100. |
| Coin Cent API/UI | API and UI keep decimal coin fields (`coins`, `priceCoins`) with at most 2 decimal places; shared helpers convert/parse/format exact cents and all arithmetic stays integer. Display trims trailing zeros (`1`, `1.5`, `2.75` coins). Daily award = 100 cents. |
| Inventory | Child-facing Shop cards show remaining stock (e.g. “12 left” / “剩 12 个”) near price/Buy; zero shows Sold out. Admin Shop and Prop Warehouse snapshots unchanged. |
| System item management | Built-in `shop_items` kinds: `double_xp`, `double_coin`, `streak_freeze`, `buddy_egg`; fixed/derived copy (eggs derive from the buddy catalogue name and use the buddy egg-stage art by default); admin edits price/stock/active/image only and cannot delete or change kind/effect/copy. |
| System item seed state | The three global items and every generated egg start inactive with price 0 and stock 0. Creating a buddy automatically creates its egg item; archiving a buddy deactivates its egg item. Existing buddies get egg items in the migration. |
| System item purchase/use | Purchases go to Prop Warehouse as owned cards with kind/avatar snapshot columns. **Use** applies the effect immediately; rejected uses write nothing and leave the card Available. |
| Double XP | Use activates 2× XP for 7 UTC+8 calendar days including today (ends at the end of the 7th day); applies to all XP-awarding session commits (daily, Random Practice, Monthly Review, timed challenge). Another Double XP while active is rejected. |
| Double Coin | Same 7 UTC+8 day window and no-stack rule; doubles coin awards recorded while active (daily-task award 100 → 200 cents). |
| Active boosts UI | Active Double XP / Double Coin status with expiry appears on Home and in Shop/Warehouse; Use of a second card of the same kind is disabled/rejected. The two different boosts may be active together. |
| Buddy eggs | One egg item per buddy. Buying is allowed any time (stock/coins permitting); **using** requires the current buddy to be Legendary. Use switches to a fresh Egg-stage instance of that avatar; duplicates are allowed and previous buddies remain owned. Remove the free “Select new buddy” picker/route. |
| My Buddy list | Group all owned buddy instances by avatar in catalogue order with a `×count` badge (including non-Legendary, current and archived owned avatars); display-only, no switching from the list. |
| Streak Freeze | Repairs one missed **yesterday** (UTC+8) only. Use is allowed any time on the day after the miss, before or after today's tasks are complete, provided the last complete day before the miss was the day before yesterday (one-day gap). Before today's completion the count is preserved; if today already reset the streak, the pre-break count is restored and today is the next day. Longer gaps/no prior streak are rejected; no stacking. |
| Data / migrations | Feature 77, 80, 82 and 83 add no migration. Feature 78 adds `0014_remove_care_tokens`; feature 79 adds `0015_coin_cents`; feature 81 adds `0016_system_items` (shop item kinds/seeds, boost + streak-repair state, duplicate buddy instances/current-buddy reference). |
| Dictation level rewards | The chosen difficulty sets the per-word writing window (Beginner 15s, Intermediate 10s, Expert 5s) and a fixed XP reward per saved dictation (20/40/60 XP). The save carries an optional `difficulty` field (missing defaults to Beginner; invalid returns `422`), and XP is credited once per saved record id with no schema change. |

## Definition of Done

- [x] Public image routes are cached cache-first by the service worker with bounded storage and
      expiry; private dictation photos and daily tasks use in-memory caches with the agreed
      invalidation rules; no private data is persisted or sent offline.
- [x] Care Tokens, freeze/wake actions, dormancy/vitality/sleep UI and API are removed; the four
      care columns are dropped by `0014_remove_care_tokens` with all other profile data preserved;
      Home shows the coin balance in the top-right stat slot; legacy imports still work.
- [x] All coin balances/prices/awards/snapshots are stored as integer cents and existing data
      migrates ×100; decimal API/UI fields accept 1.5/2.75-style values up to 2 decimals, format
      correctly in both locales and use integer arithmetic everywhere.
- [x] Child Shop cards show remaining stock and Sold out at zero without changing admin or
      warehouse behavior.
- [x] Built-in Double XP, Double Coins, per-buddy eggs and Streak Freeze are seeded/created as
      system items with fixed/derived copy, admin price/stock/active/image controls, purchase and
      Use effects with the agreed week/egg/streak rules, active-boost display on Home and
      Shop/Warehouse, duplicate buddy instances and grouped My Buddy counts with the old free
      picker removed.
- [x] New-topic import includes existing headwords by reusing shared word rows and adding new
      topic pack memberships (no duplicate rows/content edits), with the 200-headword total cap,
      pack preview/lifecycle preservation and a 100-word/20-existing example producing 20 packs.
- [x] Each feature has tests in its tier, migrations apply cleanly on fresh and existing
      databases, both locales carry the new copy with key parity, and PRD/developer/operations
      docs are updated.

## Features

Mission 12 ends at feature 76, so Mission 13 claims **77 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 77 | [Caching](77-caching.md) — cache public images, private dictation photos in memory and daily-task reads per profile/day | Done — [PR #229](https://github.com/RhaegarC/words-wizard/pull/229) merged | 15–16, 31, 42–43, 59, 70, 72–76 |
| 78 | [Care Token removal](78-care-token-removal.md) — remove Care Tokens, freeze/wake, sleep/vitality, care columns; Home coin stat | Done — [PR #231](https://github.com/RhaegarC/words-wizard/pull/231) merged | 09, 14, 23, 26, 57, 59–60, 72 |
| 79 | [Coin Cent](79-coin-cent.md) — integer-cent storage with decimal coin API/UI and migration ×100 | Done — [PR #233](https://github.com/RhaegarC/words-wizard/pull/233) merged | 59–60, 72 |
| 80 | [Shop inventory](80-shop-inventory.md) — show remaining stock on child Shop cards | Done — [PR #234](https://github.com/RhaegarC/words-wizard/pull/234) merged | 72, 79 |
| 81 | [System Items](81-system-items.md) — Double XP, Double Coins, per-buddy eggs, Streak Freeze; admin config, Use effects, duplicate buddy instances | Done — [PR #236](https://github.com/RhaegarC/words-wizard/pull/236) merged | 10, 14, 40, 50, 57, 59–60, 72–73, 76, 78–80 |
| 82 | [Import existing words](82-import-existing-words.md) — include existing headwords in new-topic import by reusing shared word rows and pack memberships | Done — [PR #235](https://github.com/RhaegarC/words-wizard/pull/235) merged | 30–31, 61, 63, 68 |
| 83 | [Dictation level rewards](83-dictation-level-rewards.md) — per-difficulty writing windows (15/10/5s per word) and fixed XP (20/40/60) per saved dictation | Done — [PR #237](https://github.com/RhaegarC/words-wizard/pull/237) merged | 42, 51–52, 59–60, 79 |

## Sequencing caveats

- **77 Caching is independent** of the schema changes and can land first; daily-task cache
  invalidation touches the session/challenge/dictation provider methods used by later features.
  Feature 77 is done in [PR #229](https://github.com/RhaegarC/words-wizard/pull/229).
- **78 before 81.** Care Token removal frees the Home top-stats coin slot, removes dormancy
  fields from profile/session payloads, and leaves the streak repair behavior clear for the
  Streak Freeze system item. Land 78 before 81 touches streak state and Home stats.
- **79 before 80 and 81.** Coin Cent changes every coin column, price field and coin formatter;
  80 displays prices/stock beside formatted coins, and 81 stores system item prices and coin
  awards in cents (including 200-cent Double Coin awards). Land 79 before either.
- **80 is UI-only** and can follow 79; it depends on formatted price display for the card
  footer but adds no schema.
- **81 is the largest migration** and coordinates buddy instances, current-buddy references,
  shop item kinds/seed rows, profile boost/streak-repair state and the new Use effects. Land it
  last, after 78/79, so its schema assumes the care columns are gone and all coin values are
  cents.
- **82 is independent and docs/portal/Worker-import only.** It changes the existing New-topic
  import preview/create flow with no schema migration or child-app change; land it any time
  after 68 without waiting for 78–81.
- **Migrations 0014 → 0016** run in order. Features 77, 80 and 82 own no migration. No deployment
  workflow is added.

## Out of scope

Offline practice or cached learner progress/outbox changes; persisting private dictation photos
or daily-task responses across reloads; caching admin portal responses. Refunding/converting
Care Tokens or deleting historical care metric rows; removing `buddies.name`/`character_name`
compatibility columns. More than two coin decimals, negative balances, coin↔XP exchange or
multi-currency. Low-stock warnings, stock reservations, carts or unlimited stock. User-created
or admin-created system item kinds, new artwork generation, selling/refunding/transferring
system items, boost stacking, multi-day or armed Streak Freeze protection, or re-enabling a free
buddy picker. Creating duplicate word rows for existing headwords, overwriting shared word
content, or changing child-app i18n for the admin-only import preview.
