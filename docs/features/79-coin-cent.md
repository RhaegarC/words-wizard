# Feature 79 — Coin Cent

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #233](https://github.com/RhaegarC/words-wizard/pull/233)**
> Depends on: 59–60 (daily tasks/streak), 72 (coins/shop).
> Blocks: 80 (formatted coin/price display) and 81 (system item prices and doubled coin
> awards in cents).
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Support fractional coin values such as **1.5** and **2.75** coins. Store every balance, price,
award and purchase snapshot as integer **cents** (1 coin = 100 cents), migrate existing integer
data ×100, and expose decimal coin values (up to 2 decimal places) in the API and UI through
shared exact conversion/formatting helpers.

## User story

As a **teacher/admin**, I want to price shop items below one coin or at values like 1.5 and
2.75 coins so rewards can be finely tuned. As a **child**, I want my coin balance and prices to
show clean decimal values without rounding errors.

## Design

### Shared cents rules

- Add a pure shared coins module (e.g. `src/shared/coins.ts`) owning constants and conversion:
  - `COIN_CENTS = 100`.
  - `MAX_COIN_PRICE_COINS = 1_000_000` (100,000,000 cents; preserve existing price ceiling).
  - Parse a decimal coin number (or decimal string from an admin input) into exact integer
    cents, accepting `0`, integers and up to 2 decimal places (`1`, `1.5`, `2.75`, `0.01`);
    reject negative, non-finite, more than 2 decimal places (e.g. `1.234`) and over-max values
    with an `invalid-price`/boundary issue. Conversions must not accumulate floating-point
    error; convert via decimal string/exact rounding checks into integer cents.
  - Format cents to a trimmed decimal coin string (`100` → `1`, `150` → `1.5`, `275` → `2.75`,
    `0` → `0`) for both locales.
- All monetary arithmetic, comparisons, stock/price checks, balance updates, awards and
  snapshots use integer cents internally. Only API/UI boundaries convert to/from decimal coin
  numbers.

### Database migration `0015_coin_cents`

- Rebuild/migrate the coin columns as integer cents while keeping existing rows and constraints:
  - `profiles.coins` → `profiles.coin_cents INTEGER NOT NULL DEFAULT 0 CHECK (coin_cents >= 0)`;
    migrate each existing value with `coins * 100`.
  - `coin_awards.amount` → `coin_awards.amount_cents INTEGER NOT NULL` with positive/cents check
    (existing `1` rows migrate to `100`); the unique `(user_id, day)` day key is preserved.
  - `shop_items.price_coins` → `shop_items.price_cents INTEGER NOT NULL CHECK (price_cents >= 0)`;
    migrate `price_coins * 100`.
  - `owned_cards.price_coins` → `owned_cards.price_cents INTEGER NOT NULL CHECK (price_cents >= 0)`;
    migrate existing snapshot prices ×100.
- Preserve all other columns, FKs, indexes and data (including `profiles.nickname`, coin-award
  ledger rows, shop item images/active flags, owned-card used timestamps).
- Update `src/worker/db/schema.ts`, queries and migration journal/tests to the cents columns.
- New profile creation/default coin balance is `0` cents; daily-task completion award is
  **100 cents** in `coin_awards.amount_cents` and `profiles.coin_cents`.

### API and UI boundaries

- Keep existing decimal field names in shared/API contracts:
  - `Profile.coins` / `ServerProfile.coins` / `ShopState.coins` are decimal coin numbers
    (e.g. `1.5`), derived from integer cents at the response boundary.
  - `ShopItem.priceCoins` / `OwnedCard.priceCoins` are decimal coin numbers derived from
    `price_cents`; purchase snapshots copy the cents value and expose the decimal value.
  - `ShopItemInput.priceCoins` / admin payload validation accepts decimal coin values with max 2
    decimals and converts to cents; server responses expose decimal values.
- Worker purchase/coin-award code compares/updates `coin_cents` directly; conditional balance
  updates prevent negative balances and preserve existing idempotent purchase behavior.
- Admin Shop form price input: number input with `min=0`, `step=0.01`, label showing coins;
  accepts/display decimals (`1.5`, `2.75`) and blocks invalid values through the existing issue
  display. Admin list shows formatted coin prices.
- Child Shop/Prop Warehouse/Home coin displays use the shared coin formatter (trimmed trailing
  zeros) with localized coin labels. English/Chinese copy handles singular/plural or templating
  cleanly (e.g. `1 coin` / `1.5 coins`, `1 金币` / `1.5 金币`) with key parity.
- Any place that currently prints raw `profile.coins`, `item.priceCoins` or purchase prices
  (Shop header, price labels, buy confirmation, Home stat after feature 78, admin list/detail)
  must go through the formatter.

### Data/API summary

- Migration `0015_coin_cents` changes coin columns to integer cents and multiplies existing
  integer values by 100.
- Shared `src/shared/coins.ts` owns exact decimal↔cents parsing/formatting and limits.
- Worker queries/routes and admin validation switch internals to cents while API fields remain
  decimal `coins`/`priceCoins`; page/portal format and submit decimal values.
- No new routes, buckets or settings; no change to XP or non-coin rules.

## Acceptance criteria

- [x] `0015_coin_cents` applies cleanly on fresh and existing databases; existing profile
      balances, coin awards, shop item prices and owned-card prices migrate ×100 into integer
      cents with all other data/FKs/checks preserved; no coin value is stored as a SQLite REAL.
- [x] Daily-task completion awards 100 cents once per UTC+8 day; purchases compare/deduct
      integer cents atomically and snapshots keep the cents price; rounding/accumulation errors
      do not occur.
- [x] Shared coin helpers accept `1`, `1.5`, `2.75`, `0.01` and reject negative, non-finite,
      >2-decimal and over-max values; API round-trips exact cents through decimal `coins` /
      `priceCoins`.
- [x] Admin Shop price input supports step 0.01 and saves/display decimals; all child/Home/shop
      coin and price displays format `1`, `1.5`, `2.75` correctly in both locales with key
      parity; Home coin stat shows the formatted balance.
- [x] Existing shop purchase/use/warehouse/daily-award behavior and auth/ownership tests remain
      green with cents; tests and docs are updated.

## Test plan

- **Unit** — shared coins tests for exact parsing/formatting boundaries (`0`, `0.01`, `1`,
  `1.5`, `2.75`, max, 2-decimal limit, 3-decimal rejection, negative/NaN/Infinity), integer
  arithmetic helpers; update shop payload/domain tests for decimal inputs and cents checks.
- **Model/database** — schema/column/check tests for the four cents columns; scratch-database
  test applying through `0014`, inserting integer coin/price/award/snapshot rows, applying
  `0015_coin_cents`, asserting ×100 conversion, preserved rows/constraints/FKs and fresh schema
  checks.
- **Host** — Worker host tests for daily award 100 cents, exact-decimal purchase boundaries
  (e.g. price 1.5 with 1.49/1.50/2.75 balances), admin create/patch accepting/rejecting
  decimals, snapshots retaining cents, profile `/v1/me` exposing decimal `coins`; existing shop
  purchase/use/auth tests updated.
- **Page/docs** — provider mapping/round-trip tests for decimal coins; admin form source/input
  tests for step/min/formatting; Shop/Home/warehouse/copy/localization tests; both locale
  dictionaries parity; docs/PRD updates.

## Verification

- `cd src && pnpm typecheck` — passed (page, portal, test and worker projects).
- `cd src && pnpm exec vitest run shared/test page/test worker/test/schema.test.ts` — 92 files /
  1063 tests passed, including exact cents parsing/formatting, fractional shop validation and
  purchase blocking, provider decimal round-trip, Home/Shop/portal formatter source assertions,
  localized coin plural copy and schema column/check/type tests.
- `cd src && pnpm exec vitest run worker/test/shop.test.ts worker/test/dailyStreak.test.ts worker/test/dailyTasks.test.ts`
  — 3 files / 47 host tests passed, including daily award 100 cents, exact fractional balance
  checks (1.49 insufficient; 1.5 and 2.75 purchases), decimal `/v1/me` and shop snapshots,
  admin decimal create/patch validation and existing shop auth/ownership behavior.
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "shop and coins, as executed|migration 0015"`
  — 6 passed, 55 skipped; scratch migration 0015 verifies ×100 conversion, preserved
  profile/award/item/snapshot data and SQLite INTEGER column types, plus check constraints.
- `cd src && pnpm exec vitest run portal/test` — 9 files / 93 tests passed.
- `cd src && pnpm build && pnpm build:portal && pnpm check:dist` — passed.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (coins definition, decimals, daily award 1.00 coin, shop price
  range), `docs/prd/70-PRD-Platform.md` (coin columns in cents), `docs/prd/80-PRD-Appendix.md`
  decision log amendment.
- `docs/develop/worker.md` (migration 0015, cents storage and API decimal mapping),
  `docs/develop/profile.md` (column reference), `docs/develop/page.md` (formatter and admin
  price input), `docs/Portal.md` / `docs/develop/portal.md` (Shop price field decimals), both
  locale files.

## Risks

- **Floating-point drift.** Never add/multiply decimal coin numbers for balances or purchase
  checks; convert once and keep integer cents. Test values like 0.1/0.3/2.75 boundaries.
- **Migration loss.** Rebuilding four columns/tables must preserve all related rows, constraints
  and foreign keys; use scratch-database tests plus fresh-schema checks.
- **API representation.** Keep decimal field names for compatibility but ensure server and
  client agree on rounding/formatting, especially JSON numbers like `1.5` and `2.75` and
  avoiding `toFixed(2)`-only display that hides trailing-zero trimming.
- **Admin validation mismatch.** The portal input step 0.01 and server parser must agree;
  reject 3+ decimal values at the boundary rather than silently rounding.

## Out of scope

More than two decimal places or fractional cents; negative balances or prices; coin↔XP
conversion or refunds; multi-currency; adding extra coin sources beyond the existing daily
completion (system item effects are feature 81); changing historical coin-award ledger
semantics beyond cents conversion.
