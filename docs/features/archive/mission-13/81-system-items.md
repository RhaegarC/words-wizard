# Feature 81 — System Items

> Priority: High · Mission 13 · **Status: Done — merged in [PR #236](https://github.com/RhaegarC/words-wizard/pull/236)**
> Depends on: 10 (Home), 14 and 26 (Profile), 40 (My Buddy collection/feeding), 50 (Profile/Shop),
> 57 (buddy collection), 59–60 (daily tasks/streak), 72 (Shop/Prop Warehouse), 73 (buddy
> catalogue), 76 (Profile schema), 78 (Care Token removal/Home coin slot), 79 (Coin Cent),
> 80 (Shop stock display).
> Blocks: none.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Add built-in **system items** to the shop: **Double XP**, **Double Coins**, per-buddy
**Buddy Eggs**, and **Streak Freeze**. Admins configure their price, stock, active state and
image (copy/effect are fixed); children buy them like cards, receive them in Prop Warehouse and
press **Use** to apply their effects. Buddy eggs introduce duplicate buddy instances and replace
free buddy selection; active boost status appears on Home and Shop/Warehouse; Streak Freeze
repairs one missed yesterday (UTC+8).

## User story

As a **child**, I want to spend my coins on useful boosts, a new buddy egg to hatch and raise,
or a streak freeze when I miss one day, and see when my boosts are active. As a **teacher/admin**,
I want to price, stock, activate and image these built-in items in the Shop section without
being able to break their effects.

## Design

### Item kinds, copy and admin management

- Extend `shop_items` with:
  - `kind` (`card`, `double_xp`, `double_coin`, `streak_freeze`, `buddy_egg`; existing rows
    default to `card`);
  - `buddy_avatar_id` (nullable, set for `buddy_egg` items; identifies the catalogue avatar).
- **Global system items:** seed one inactive row each for:
  - `double_xp` — 2× XP for one week including today;
  - `double_coin` — 2× coin rewards for one week including today;
  - `streak_freeze` — repairs one missed yesterday.
  Start with price 0, stock 0, active false. Use stable server-generated ids and fixed bilingual
  copy/descriptions from i18n (for example “Double XP” / “双倍经验”, “Double Coins” /
  “双倍金币”, “Streak Freeze” / “连胜冻结”), with a default icon/emoji mark when no image is
  uploaded.
- **Buddy eggs:** create one `buddy_egg` row for every existing avatar in the migration and
  automatically when an admin creates a new buddy. Each starts inactive with price 0 and stock
  0. Its derived bilingual name comes from the buddy catalogue name in the active locale (for
  example “{name} Egg” / “{nameZh} 蛋”) with a localized description, and its default image is
  the buddy's `egg` stage art resolved through existing `assetSrc`/catalogue art; an uploaded
  image overrides it. Archiving a buddy automatically deactivates its egg item; an egg for an
  archived buddy cannot be activated until the buddy is restored/active. Creating a buddy adds
  its egg automatically (no manual step).
- **Admin Shop:** the existing Shop list includes system items with a kind label. The edit form
  hides/replaces title/description/kind controls with read-only derived copy/kind, and allows
  editing **price (coins, step 0.01 from feature 79), stock, active** and uploading/replacing/
  removing the optional image through the existing `SHOP_IMAGES` route. System items cannot be
  deleted or have their kind/effect/copy changed; the server rejects title/description/kind
  edits for system items. Custom `card` behavior (create/edit/activate/restock/image) is
  unchanged.
- Admin Shop/API responses expose `kind`, optional `buddyAvatarId`, derived effective
  title/description/image fields and configurable price/stock/active. Existing shop item
  ownership/purchase rules apply.

### Buying and using system items

- System items are bought exactly like cards through the existing atomic purchase flow: active,
  `stock > 0`, enough coin cents; deduct price, decrement stock, insert an owned card snapshot
  that now also stores `kind` and `buddy_avatar_id` (existing owned cards migrate as `card`).
  Repeats are allowed while stock/coins allow; purchase is not gated by buddy stage.
- Prop Warehouse shows system cards with localized derived title/description/image and kind-
  specific context. **Use** calls the existing owner-scoped use endpoint extended for system
  kinds. Validate the effect first; on success apply the effect and set `used_at` in one atomic
  batch and return updated shop state plus the updated profile snapshot (so Home/Shop/Warehouse
  status and current buddy refresh). On rejection, write nothing and keep the card Available;
  already-used cards remain Used (no un-use). Other users' cards remain 404.

### Double XP (one week including today)

- Add profile boost window columns `double_xp_from` and `double_xp_until` (UTC epoch ms, nullable).
- **Use:** reject while a Double XP window is active (`now < double_xp_until`); otherwise set
  `double_xp_from = now` and `double_xp_until` = end of the current UTC+8 calendar day + 6 more
  UTC+8 days (7 calendar days including today; expiry is the start of the day after the 7th).
  Double XP and Double Coin windows may be active simultaneously.
- **Effect:** while a session's completion time is in `[double_xp_from, double_xp_until)`, the
  total XP awarded by every XP-awarding session commit (daily, Random Practice, Monthly Review
  and timed challenge) is **2×** answer + completion + mastery XP; summary `xpEarned`, session
  `xpEarned`, metrics `xpEarned`, profile wallet `xp` and challenge history `xpEarned` all show
  the doubled amount. Topic exam/dictation behavior is unchanged (no XP). A shared helper owns
  the active-window/doubling rule so session/challenge paths and host tests agree; `GET /v1/me`
  returns the boost fields for client rendering.

### Double Coins (one week including today)

- Add profile boost window columns `double_coin_from` and `double_coin_until` (UTC epoch ms,
  nullable) with the same 7 UTC+8 calendar day including today window and no-stacking rule.
- **Use:** reject while `now < double_coin_until`; otherwise set the window from now through
  the end of the 7th UTC+8 day.
- **Effect:** coin awards recorded while active (activity timestamp within
  `[double_coin_from, double_coin_until)`) are doubled: the daily-task completion award is
  **200 cents** instead of 100 cents, recorded in `coin_awards.amount_cents` and added to
  `profiles.coin_cents` in the same atomic daily-completion batch. Awards outside the window
  stay 100 cents; activating the boost never retroactively changes earlier awards.

### Active boost status

- Home shows compact active **Double XP** / **Double Coins** indicators with their expiry
  UTC+8 day near the top stats/hero, visible only while active.
- Shop header and Prop Warehouse show active boost status/expiry; Prop Warehouse disables
  **Use** (with an explanatory state) for a card of a kind whose boost is active, and the
  server rejects duplicate activation with a validation/conflict response. The two different
  boosts may run concurrently.
- Both locales carry copy for item names/descriptions, active status/expiry, use errors and
  egg/streak messages with key parity.

### Buddy Eggs and duplicate buddy instances

- Rebuild `buddies` to allow duplicate avatar instances: add a stable `id` primary key while
  keeping `user_id`, `avatar_id`, `fed_xp`, `created_at`, `legendary_at` (and the nullable
  legacy `name` if retained); remove the old `(user_id, avatar_id)` uniqueness so the same
  avatar can be owned multiple times.
- Add `profiles.current_buddy_id` (the current buddy instance) alongside the existing
  `profiles.avatar` (current avatar id for API compatibility). Migration assigns each existing
  buddy row an id and points `current_buddy_id` at the row matching the profile's current avatar;
  `profiles.buddyFedXp` and feeding target the current instance by `current_buddy_id`.
- **Use Buddy Egg:** require the current buddy to be Legendary (same `isBuddyLegendary(fed_xp)`
  rule as the old selection path) and the target avatar to exist in the catalogue (archived
  owned targets remain usable). Buying is allowed at any time regardless of current buddy stage.
  On success, insert a new `buddies` instance for that avatar with `fed_xp = 0`, `created_at =
  now`, `legendary_at = NULL`; switch `current_buddy_id` and `profiles.avatar` to it; clear any
  old dormancy fields already removed by feature 78; mark the egg card Used. Duplicates are
  allowed, including an avatar already owned/current/collected.
- Remove the old free **Select new buddy** picker on My Buddy (`canSelectNewBuddy`/
  `uncollectedAvatarIds`, `POST /v1/me/buddy/select`, provider `selectBuddy`, related copy/tests);
  buddy eggs are the way to start a new buddy. Reaching Legendary still has meaning: it unlocks
  using an owned egg.
- **My Buddy list:** display all owned buddy instances grouped by avatar in catalogue order
  with a `×count` badge when more than one of an avatar is owned; include non-Legendary,
  current and archived-owned avatars. Display-only: no switching from the list. Existing feeding
  card and stage/progress continue to use the current instance.

### Streak Freeze (repair one missed yesterday)

- **Use rule:** evaluate in UTC+8 on day `D` (today). It is a valid repair when yesterday
  `D-1` was missed (not all three daily tasks complete), the previous streak's last complete day
  was `D-2`, and the stored streak count before the miss was greater than 0. This is allowed at
  any time on day `D` (before or after today's tasks are completed); a longer gap, no prior
  streak, or using on a day where yesterday was not the immediately preceding missed day is
  rejected. No stacking/armed state: one card fixes one missed yesterday and is consumed on use.
- **Before today's tasks are complete:** the profile still has `daily_last_complete_date = D-2`
  and count `N`; using the card advances `daily_last_complete_date` to `D-1` while keeping
  `daily_streak_count = N` and `daily_best_streak` unchanged. Today's later completion then
  advances normally to `N + 1`.
- **After today's tasks are complete:** when a completion resets the streak across an exact
  one-day gap (`last complete = D-2`, completing today `D`), retain the pre-break count for that
  day (`daily_repair_count`/`daily_repair_day` or equivalent profile state). Using the card on
  day `D` restores `daily_streak_count = N + 1` (today counts as the next day) and
  `daily_best_streak = max(best, N + 1)` and clears the repair state. If the gap was longer or
  no prior count exists, reject. Repair state expires after day `D`; no retroactive repair on
  later days.
- Using the card atomically updates the streak fields and marks the owned card Used; rejected
  use leaves streak/card untouched. The best streak remains monotonic.

### Data/API summary

- Migration **`0016_system_items`**:
  - `shop_items`: add `kind` (default `card`, check) and `buddy_avatar_id`; seed the three
    global system items inactive with price 0/stock 0 and one inactive egg item per existing
    avatar.
  - `owned_cards`: add snapshot `kind` (default `card`) and nullable `buddy_avatar_id` copied on
    purchase, so effect resolution and display survive later item edits/deactivation.
  - `profiles`: add boost window columns (`double_xp_from`, `double_xp_until`,
    `double_coin_from`, `double_coin_until`), streak-repair state columns, and
    `current_buddy_id`.
  - Rebuild `buddies` with an instance primary key and no unique `(user_id, avatar_id)` so
    duplicate avatars are allowed; preserve existing rows/XP/legendary timestamps and set
    current references.
- Worker: shop item read/update validation and portal routes handle kinds; admin buddy create
  inserts the egg item and archive deactivates it; purchase snapshots copy kind/avatar; use
  endpoint runs kind-specific atomic effects (boosts, streak repair, egg hatch); remove
  `/v1/me/buddy/select`; profile reads/feeds use `current_buddy_id`; session/challenge/dictation
  daily award and session commit read boost windows; `/v1/me` exposes active boost windows and
  buddy instances. Use/purchase responses include updated shop state and profile snapshot for
  immediate UI updates.
- Page/portal: admin Shop system-item list/form; child Shop/Warehouse kind rendering, active
  boost status, Use blocking/errors; Home active boost indicators; My Buddy grouped counts and
  remove picker/care remnants; provider APIs/cache updates; both locale files.
- Existing custom card, feeding/stage thresholds, XP base values, streak rules (outside freeze
  repair), daily-task definitions and admin content-version behavior stay unchanged.

## Acceptance criteria

- [x] `0016_system_items` applies cleanly on fresh/existing databases: seeds the three global
      system items and one egg item per existing avatar inactive with price/stock 0, adds item
      kind/avatar and owned-card snapshot fields, adds boost/streak-repair/current-buddy columns,
      and rebuilds `buddies` for duplicates preserving existing rows/XP/legendary data and
      current buddy references.
- [x] Admin Shop lists system items with kind/derived copy read-only; admins can edit price,
      stock, active and image only and cannot delete or change kind/effect/copy. Creating a
      buddy automatically creates its egg item; archiving deactivates it; system copy/images
      resolve in both locales and default egg art uses the buddy egg stage.
- [x] System items purchase atomically into Prop Warehouse snapshots with kind/avatar and can be
      bought repeatedly while stock/coins allow; Use validates first, applies the effect and
      marks the card Used in one batch, returns updated state, and rejects without writing on
      invalid use/duplicate boost/other-user cards.
- [x] Double XP and Double Coins activate for exactly 7 UTC+8 calendar days including today,
      reject a second activation while active, allow both kinds together, show active status and
      expiry on Home and Shop/Warehouse, double all XP-awarding session totals/history while
      active, and award 200 cents for daily-task coin completions within the Double Coin window
      (100 outside).
- [x] Buddy egg Use requires a Legendary current buddy and switches to a fresh Egg-stage
      instance of any existing avatar (duplicates allowed, purchase ungated); the free
      Select-new-buddy picker/route is removed; My Buddy shows all owned instances grouped by
      avatar with `×count` including non-Legendary/current/archived and stays display-only.
- [x] Streak Freeze repairs exactly one missed yesterday when the prior complete day was the
      day before yesterday, works before or after today's completion (restoring the pre-break
      count after a reset), rejects longer gaps/no prior streak, and leaves best streak
      monotonic; rejected uses preserve the card; all copy/tests/docs updated.

## Test plan

- **Unit** — shared helpers for boost windows (7 UTC+8 days incl today, expiry boundary,
  no-stack), XP doubling (session totals/metrics/wallet/challenge history), coin award 100 vs
  200 in-window/out-of-window; streak repair transitions before/after today's completion and
  rejection cases; system item kind/copy derivation and validation; buddy grouped counts;
  migration schema/migration assertions.
- **Model/database** — schema columns/checks/indexes/seed rows; scratch migration through
  `0015` with existing buddies/shop items/profiles verifying preserved data, duplicate buddy
  insertion allowed, current buddy reference, egg rows for every avatar, global seeds inactive.
- **Host** — admin Shop create/update restrictions for system items (copy/kind rejected, price
  in cents, stock/active/image updates), buddy create/archive egg lifecycle, purchase + Use
  atomic behavior for each kind, boost expiry/no-stack, Double XP session/challenge XP and
  Double Coin daily awards (200 vs 100 cents), egg hatch requires Legendary/duplicates/fresh
  instance/removed old select route/feeding current instance, Streak Freeze all-day repair and
  rejections, ownership/auth/idempotency.
- **Page/docs** — source/copy tests for admin form read-only copy, child kind rendering, Home
  boost indicators, Shop/Warehouse status and Use blocking, My Buddy ×counts/no picker, locale
  parity; update PRDs/developer/operations/Portal docs and archive-consistent references.

## Verification

2026-12-26 — `pnpm test`: 139 files passed, 1 skipped; 1693 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and
`pnpm check:dist` passed.

New coverage: `shared/test/boosts.test.ts` (7-day UTC+8 windows, boundaries, XP/coin helpers),
`shared/test/systemItems.test.ts` (kinds, stable ids, bilingual copy, egg derivation, emoji),
`shared/test/dailyStreak.test.ts` (repair before/after completion and rejections),
`shared/test/progression.test.ts` (Double XP totals/wallet/metrics and window edges),
`shared/test/home.test.ts` (active boost indicators), `shared/test/buddy.test.ts` (instance
selection and grouped counts), `worker/test/schema.test.ts` (0016 schema/checks),
`worker/test/database.test.ts` (migration 0016 on a scratch database with existing buddies/shop/
profile data), `worker/test/systemItems.test.ts` (admin restrictions/egg lifecycle, purchases,
boost windows/no-stack/Double XP/Double Coins, egg hatching/duplicates/archived target, streak
repair and rejections), and `page/test/scripts/systemItemsUi.test.ts` (locale copy and UI source
contracts). All existing suites stayed green after updating buddy ids, profile boost fields and
ShopState snapshots.

**Verification-only:** the page tier has no DOM renderer, so visual layout/interactions for the
Home/Shop/Warehouse/My Buddy/portal system item surfaces remain manual browser checks; the
behavioural contracts are covered by the shared/host/database tests and source/copy tests.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (system item catalogue, Use effects, active boosts, Prop
  Warehouse), `docs/prd/40-PRD-MyBuddy.md` (duplicate instances, eggs, grouped collection, no
  free picker), `docs/prd/10-PRD-Home.md` (active boost status/coin stat), `docs/prd/70-PRD-Platform.md`
  (migrations/columns), `docs/prd/80-PRD-Appendix.md` decision log; both locale files.
- `docs/develop/worker.md` (migration 0016, system item/admin/use/egg effects/boost/streak
  repair queries), `docs/develop/profile.md` (schema columns), `docs/develop/page.md`
  (Shop/Home/My Buddy/boost UI, cache invalidation updates), `docs/Portal.md` and
  `docs/develop/portal.md` (Shop system items and buddy egg creation), `docs/operations.md` if
  new migration/bucket notes apply.

## Risks

- **Large migration/rebuild.** Rebuilding `buddies` for duplicate instances and adding profile
  boost/repair columns risks data loss or broken current-buddy references; test with existing
  multi-buddy profiles and scratch DB before host tests.
- **XP consistency.** Double XP changes displayed/committed XP; use one shared rule across
  session/free/monthly/challenge builders, metrics, wallet and summaries, and verify outbox
  replay does not double or lose the multiplier.
- **Timezone/window boundaries.** Boost validity and Streak Freeze must use UTC+8 day keys and
  clear start/until comparisons, including edge times at midnight/end of 7th day and outbox
  commits completed before activation.
- **Streak repair lost state.** The already-reset-today case needs preserved pre-break count;
  ensure repair state is captured only for an exact one-day gap, cleared after use/expiry and
  cannot apply to longer gaps or other days.
- **Egg/collection compatibility.** Keep current buddy feeding/stage/API behavior working with
  duplicate instances, archived avatars and existing collection tests; old select route removal
  must update clients/tests coherently.
- **Admin/system copy.** Derived copy/images must stay localized and update when a buddy is
  renamed/archived; prevent admin edits from creating inconsistent system item effects/copy.

## Out of scope

Admin/user-created system item kinds or effect scripting; new artwork generation (only
optional uploads over defaults); selling, refunding, gifting or transferring system items;
stacking multiple boosts of the same kind or extending active windows; multi-day/armed Streak
Freeze or restoring older missed days; reviving the free buddy picker; changing feeding/stage
thresholds, XP base values, daily-task definitions, badge rules or shop purchase pricing beyond
cents.
