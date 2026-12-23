# Feature 72 — Shop and Prop Warehouse

> Priority: High · Mission 12 · **Status: Done — merged in [PR #218](https://github.com/RhaegarC/words-wizard/pull/218)**
> Depends on: 09 (XP/session accounting), 14 and 26 (Profile and account), 59–60 (daily tasks and
> their streak), 64 (Profile tabs/nav patterns), 71 (Profile polish); 28–31 for the admin portal
> and R2 image patterns.
> Blocks: none.
> Source of truth: [Mission 12 sprint](00-mission-12-sprint.md).

## Summary

Add a classroom reward shop. Children earn a separate **coin** currency — **1 coin for every
fully completed UTC+8 daily-task day** (all three sub-tasks) — and spend coins on admin-defined
**virtual cards** such as “No Homework Today” or “One Toy Gift”. Teachers/admins manage each
card's image, bilingual title and short description, coin price, stock count and active status.
Children buy as many cards as their coins and stock allow, then see every purchase as its own
entry in a **Prop Warehouse** tab and can press **Use** to permanently mark that card **Used**.

## User story

As a **child**, I want to earn coins by completing all three daily tasks and spend them in the
shop on real-world reward cards, then keep those cards in my Prop Warehouse and mark one Used
when I redeem it. As a **teacher/admin**, I want to create and stock reward cards with their
prices and pictures so the shop adapts to my classroom.

## Design

### Coin currency and earning

- Add a separate **coins** balance on the profile (not the XP wallet; no conversion):
  `profiles.coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0)`, exposed on the child profile
  and admin snapshot as needed. Existing children start at **0**; **no historical backfill**.
- Add a coin-award ledger table with a unique `(user_id, utc8_day)` key recording each awarded
  day, its amount (`1`), and timestamp. Awarding is idempotent: one completed UTC+8 day gives
  **1 coin once**.
- **When it is earned:** the existing daily-task completion check runs on the same server save
  paths that can complete the third task (daily/Random Practice session commit, dictation save,
  timed-challenge commit). When all three tasks become complete for the UTC+8 day — the same
  condition as the daily-task streak — insert the day's coin award (if absent) and increment
  `profiles.coins` in the same atomic D1 batch. Re-saving the day or completing tasks in another
  order never awards a second coin. Later deleting a record that makes the day incomplete does
  not claw back an already-awarded coin.
- Coin balance is read from the profile (`GET /v1/me` and shop endpoints); coins cannot be
  written by the client except through the server's purchase endpoint.
- Add migration **`0010_shop_coins`** containing the coin balance/check, coin-award ledger, shop
  items and owned-card tables. No change to the XP wallet, feeding, XP awards or streak rules.

### Shop item catalogue (admin-managed)

- New admin portal **Shop** section (teacher/admin only, same gate/role rules as the other
  sections) with a list of items and create/edit forms.
- **Shop item fields:**
  - `id` (stable generated id, derived from title with collision suffix or server-generated);
  - bilingual **title** (`titleEn`, `titleZh`) and **short description** (`descriptionEn`,
    `descriptionZh`) — both required, trimmed, within the portal's content text bounds;
  - **image** URL/key (uploaded/replaced/removed through the admin image route, stored in new R2
    bucket/binding **`SHOP_IMAGES`**; JPEG/PNG/WebP detected by magic bytes, max 2 MiB, public
    immutable serve route); an active item requires an image;
  - **price in coins**: non-negative whole number (integer coins; 0 allowed);
  - **stock**: non-negative whole number, editable at any time (restock/decrease); stock cannot
    be purchased below 0;
  - **active** flag (new items start inactive because an active item requires an uploaded image;
    admin activates after uploading; inactive items are hidden from children, existing owned
    cards are unaffected);
  - `created_at`/`updated_at` for ordering (newest or admin display order; active items listed in
    stable order).
- Admin can edit title/description/price/stock/image and toggle active at any time. There is no
  hard delete of an item that has been purchased (deactivate/archive instead); deleting an
  unpurchased item may be allowed only if it leaves no dangling references (prefer
  deactivate-only for simplicity).
- Admin responses/forms include current stock, active state, and all four text fields; writes
  are immediate (no content-version dependency for shop inventory). Image upload follows the
  existing word-image pattern (upload before row update, clean up orphan on failed write, delete
  replaced object best-effort).
- New R2 bucket/binding `SHOP_IMAGES`; add public image route with immutable caching and key
  validation; behavior/config docs updated. Operator must provision the bucket before uploads.

### Buying a card (child)

- Child **Shop** tab lists active shop items with image, localized title/description, price in
  coins, and stock state:
  - full price/stock available → **Buy** enabled;
  - `stock = 0` → **Sold out** disabled/marked;
  - insufficient coins → Buy disabled or marked with the shortfall (server still enforces);
  - inactive items are not listed.
- Clicking **Buy** shows a confirmation (“Buy {title} for {price} coins?”) and submits a
  purchase request; while pending, controls are busy and double submission is prevented.
- **Server purchase is atomic and owner-scoped** (`POST` under `/v1/me/...`): re-read current
  item/stock/coins, require item active, `stock > 0`, and `coins >= price`, then in one D1 batch
  deduct `price` from `profiles.coins`, decrement `items.stock` by 1 (conditional on stock > 0),
  and insert one owned-card row. Insufficient coins, sold out, inactive/missing item or a race
  that loses stock/balance returns a conflict/validation error and writes nothing. Coin deduction
  uses a conditional update so the balance can never go negative.
- **No per-child purchase limit:** a child may buy the same item repeatedly while coins and stock
  allow. Every purchase creates a distinct owned card instance.
- **Owned card snapshot:** the owned-card row stores its own copy of the purchased item's
  bilingual title/description and image URL (plus item id and purchase price/time), so later
  admin edits or deactivation do not change or hide a card the child already owns. The card has
  an optional `used_at` timestamp and a stable owned-card id.
- New APIs are authenticated owner routes (401/403/ownership rules), with `Cache-Control:
  no-store`, validation tests at boundary values (zero stock, exact-price coins, negative/zero
  price, race conditions). Purchase/use responses return updated coin balance/card state so the
  child UI updates without a full boot.

### Prop Warehouse (child)

- A second URL-synced tab in the Shop screen: `#/shop?tab=shop` (default) and
  `#/shop?tab=warehouse`; the **Shop** item in the main sidebar/mobile navigation is the entry.
  Switching tabs uses the existing hash-router patterns and keeps the shell/nav behavior.
- Prop Warehouse lists every owned card instance, newest purchase first (or available first then
  used, deterministic), each showing image, localized title/short description, and state:
  - **Available** with a **Use** button;
  - **Used** with a visible Used label and no Use button.
- Clicking **Use** asks a confirmation dialog; on confirm, `POST` to the server marks only that
  owned card's `used_at` (idempotent/only if still available; another child's card is 404). The
  card stays visible as **Used** permanently; there is no un-use and no staff approval flow.
  Errors preserve the card state and show an inline/error banner.
- Empty states: Shop with no active items (“No rewards in the shop yet.”), Prop Warehouse with
  no cards (“Your Prop Warehouse is empty.”).
- Coin balance is visible in the Shop and Prop Warehouse headers; no Home stat change is required.
- Both child locales (en/zh) carry shop/warehouse copy, labels (Shop, Prop Warehouse, Buy, Sold
  out, Use, Used, coins) and error/empty states with key parity.

### Data/API summary

- Migration `0010_shop_coins`: profile coin balance + check, coin-award ledger with unique
  `(user_id, utc8_day)`, shop items table, owned cards table (per-purchase snapshots + used_at);
  indexes/foreign keys (owned cards cascade with user; item reference protects history or keeps
  snapshot).
- Worker: coin award in daily-task completion paths; shop/owned-card APIs; admin item CRUD/image
  routes; public shop image route. Admin portal: Shop section/list/editor; Child app: Shop route,
  nav, tabs and client API calls/provider state; update `/v1/me` shape for coin balance and
  provider contracts/outbox as needed.
- No XP/Wallet, feeding, session accounting, badge, dictation or timed-challenge behavior changes.

## Acceptance criteria

- [x] A UTC+8 day with all three daily tasks completed awards exactly 1 coin once, in the same
      atomic path as daily-task completion; existing profiles start at 0 (no backfill); later
      task deletion does not remove an awarded coin; no coin is awarded for incomplete days or
      repeat saves.
- [x] Admin portal has a Shop section where teachers/admins upload/replace item images, edit
      bilingual titles/descriptions, coin price, stock and active state, and restock/deactivate
      items; inactive/zero-stock behavior and stock edits are reflected for children.
- [x] Children see active items with localized copy, price/stock, Buy confirms and atomically
      deducts coins + stock + creates one owned card instance; repeated purchases are allowed
      while coins and stock allow; insufficient coins, sold out, inactive and concurrency races
      fail safely with nothing written.
- [x] Prop Warehouse (`#/shop?tab=warehouse`) lists one entry per purchase with available/used
      state; Use confirms and permanently marks only that card Used; owned snapshots survive
      later item edits/deactivation; used cards stay visible; another child's cards are
      inaccessible.
- [x] Shop nav item and URL-synced Shop/Prop Warehouse tabs work in both locales; coin balance
      is visible; empty/error/loading states and accessibility labels are present.
- [x] Migration `0010_shop_coins` applies cleanly, preserves existing profiles/data, and no
      existing XP/feeding/daily-task/streak behavior changes; new bucket/config/docs/tests are
      updated.

## Test plan

- **Unit** — coin-award rule/timezone day boundary/idempotency/no-clawback pure helper if extracted;
  admin item payload validation (bilingual required, price/stock integers at 0/boundary, active);
  purchase state transitions (stock 0, exact coins, insufficient, inactive); Prop Warehouse
  state/copy helpers; locale parity.
- **Model** — schema/migration 0010 column types/defaults/checks (`coins >= 0`, unique award day,
  stock/price checks), snapshot/migration SQL assertions.
- **Database** — migration applies on a fresh database and existing rows remain; duplicate day
  award refuses/second insert is no-op; conditional purchase decrements stock/coins exactly once
  and refuses negative balance/stock; owned cards and used_at round-trip; cascade/ownership.
- **Host** — authenticated child shop/purchase/use routes: award coin on third task in each
  order, re-save no duplicate, incomplete day no coin, UTC+8 boundary; purchase success/repeat,
  sold out, insufficient coins, inactive item, concurrent race; Use marks only owned card and
  cannot be reused/un-used or accessed by another user; admin image upload/CRUD auth (401/403)
  and shop image serving; `/v1/me` coin balance.
- **Page/Portal** — typecheck/build guard Shop nav/tabs/forms/admin screen; manual check of
  admin item creation/image/stock/active, child purchase and confirmation, sold out/insufficient
  states, Prop Warehouse available/used cards, Use confirm/Used persistence, mobile layout and
  both locales; R2 emulator upload/serve.
- **Docs/ops** — scripts tests and links; provisioning notes for `SHOP_IMAGES`.

## Verification

- `cd src && pnpm exec vitest run shared/test/shop.test.ts` — 9 unit tests for payload parsing,
  purchase block precedence, owned-card availability, id derivation and localization.
- `cd src && pnpm exec vitest run worker/test/shop.test.ts` — 20 host tests on the real Worker,
  local D1 and R2: coin awards in every task order/repeat/incomplete/no-backfill, purchase/stock
  race, snapshots, ownership/use, admin CRUD/image upload/replace/remove and public image serving.
- `cd src && pnpm exec vitest run worker/test/schema.test.ts` — model/migration assertions for
  `profiles.coins`, `coin_awards`, `shop_items`, `owned_cards` and `0010_shop_coins`.
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "shop and coins"` and the
  `migration 0010 … scratch database` case — real local D1 checks for defaults, negative balance,
  unique award day, item checks, snapshots/`used_at`, FKs/cascades and upgrading existing profiles.
- `cd src && pnpm exec vitest run shared/test/shop.test.ts page/test/router/routes.test.ts page/test/domain/shellChrome.test.ts page/test/i18n/keys.test.ts page/test/api/ApiProgressProvider.test.ts portal/test/router.test.ts portal/test/api.test.ts worker/test/schema.test.ts worker/test/app.test.ts worker/test/adminWrite.test.ts worker/test/shopImage.test.ts` — 193 passed.
- `cd src && pnpm exec vitest run page/test/scripts` — 45 passed; `pnpm typecheck`, `pnpm build`
  and `pnpm build:portal` passed. Existing host suites for daily tasks, dictation, challenge and
  daily sessions (`dailyStreak`, `dictation`, `challenge`, `dailySession`) were rerun: 31 passed.

## Documentation impact

- PRD [50-PRD-Profile.md](../../../prd/50-PRD-Profile.md) (coins and shop section) and
  [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md) (Mission 12 phase and decision 42); PRD 00
  document map updated. Coins remain separate from XP in
  [40-PRD-MyBuddy.md](../../../prd/40-PRD-MyBuddy.md).
- `docs/Portal.md` (admin Shop section) and `docs/develop/portal.md`; `docs/develop/page.md`
  (Shop nav/tabs, coin balance, purchase/warehouse flow) and `docs/develop/worker.md` (migration
  0010, coin award, shop/purchase/use APIs, image routes, R2 binding); `docs/operations.md`
  (bucket provisioning/deploy).
- Both locale files; no content vocabulary changes.

## Risks

- **Award idempotency races.** Two task-completing requests could arrive together; the unique
  `(user, day)` award row plus conditional insert/increment inside the same atomic batch must
  prevent double coins.
- **Purchase races.** Concurrent purchases by the same child or competing children require
  conditional stock/balance updates (never read-modify-write outside the batch); verify exact
  boundaries and rollback behavior with local D1.
- **Coin economy.** 1 coin/day is slow; prices/stock are admin-controlled, but tests/docs should
  make earning rate explicit and not add hidden grants.
- **Historical entitlements.** Owned cards must retain purchased snapshot fields if admins edit
  or deactivate items; don't render through a live item join that can hide/alter cards.
- **R2 provisioning.** `SHOP_IMAGES` is a new bucket/binding; missing binding must fail cleanly
  like other image routes and be documented for operators.
- **Nav/layout.** A fifth main nav item and two-tab Shop screen must fit phone/tablet layouts;
  keep touch targets and URL/back behavior consistent.

## Out of scope

Non-card item types (the schema should be extensible but no other type is delivered now);
XP-to-coin conversion or coin transfers; retroactive coin backfill; refunds, cancellation,
expiry or grants by admins; purchase/reservation queues; per-child quantity limits; staff
redemption/approval or admin owned-card views; equipping/displaying cards on Profile or buddy;
changing daily task definitions, streak rules, XP/feeding rules or existing badges; item
ordering/recommendations beyond a stable active list; translations of admin portal UI.
