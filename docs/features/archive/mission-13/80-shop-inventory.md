# Feature 80 — Shop inventory stock display

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #234](https://github.com/RhaegarC/words-wizard/pull/234)**
> Depends on: 72 (Shop/Prop Warehouse and admin stock), 79 (formatted price/coin footer).
> Blocks: none.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Show each reward card's remaining stock in the child-facing Shop tab. Children see how many of
a card are left near the price/Buy control; zero remains the existing Sold out state. Admin Shop
already shows stock and Prop Warehouse snapshots stay unchanged.

## User story

As a **child**, I want to see how many of a reward card are still available before I spend my
coins, so I understand limited rewards and sold-out items.

## Design

- In the child **Shop** tab (`src/page/screens/ShopScreen.tsx`), each active card's footer
  shows remaining stock when `item.stock > 0` (for example `12 left` / `剩 12 个`) near the
  formatted price and Buy button. Use a localized copy key with the stock count, in both
  locales with key parity.
- When `item.stock === 0`, keep the existing **Sold out** state/button label and blocked
  purchase; do not show a misleading positive count. The existing `purchaseBlockReason`
  (`sold-out`, `insufficient-coins`) behavior and server enforcement remain authoritative.
- Stock values are the `ShopItem.stock` integer already returned by `GET /v1/me/shop`,
  `purchaseShopItem` and `useOwnedCard`. After a successful purchase the returned `ShopState`
  updates the card's stock immediately in the Shop list; a failed purchase preserves the state.
- The admin portal **Shop** list/detail already displays editable stock; no admin-only changes
  are required. Prop Warehouse owned-card snapshots do not store stock (they represent a
  purchase, not availability) and stay unchanged.
- Price and coin labels in the card footer use the feature 79 coin formatter so decimal prices
  and stock read cleanly together. The stock label/accessibility text must not be ambiguous for
  screen readers (e.g. include the card title or associated label context).
- No API, database, or Worker change: stock is already server-owned, decremented atomically on
  purchase, and included in shop responses.

## Acceptance criteria

- [x] Child Shop cards with stock > 0 display the remaining stock near the price/Buy footer
      in both locales, updating from the purchase response immediately.
- [x] Cards with stock = 0 show the existing Sold out state with purchase disabled; no positive
      stock count is shown; existing insufficient-coins handling remains.
- [x] Admin Shop stock display and edit remain unchanged; Prop Warehouse snapshots are
      unaffected.
- [x] Stock copy added to both locales with key parity and accessible labeling; no API/schema
      change; tests and docs cover the display.

## Test plan

- **Unit/page** — source/copy test asserting the Shop card footer renders the stock label for
  positive stock and keeps Sold out at zero; locale key parity test for the new stock copy;
  existing `shop.test.ts` purchase-block tests remain green.
- **Host** — existing shop host tests already cover stock decrement/zero/sold-out and remain
  unchanged.
- **Docs** — update `docs/develop/page.md` (Shop card stock display) and PRD 50 shop section;
  no Worker/portal API docs beyond a mention that stock is shown to children.

## Verification

- `cd src && pnpm typecheck` — passed.
- `cd src && pnpm exec vitest run shared/test page/test` — 92 files / 1026 tests passed,
  including the Feature 80 Shop footer source test, localized stock copy/accessibility checks
  and locale key/placeholder parity; existing purchase-block tests remain green.
- `cd src && pnpm exec vitest run worker/test/shop.test.ts` — 21 host tests passed (existing
  stock decrement, zero-stock sold-out and auth/ownership behavior unchanged).
- `cd src && pnpm build && pnpm build:portal && pnpm check:dist` — passed.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (Shop card shows remaining stock).
- `docs/develop/page.md` (child Shop card stock footer behavior).
- Both locale files; no schema/operations changes.

## Risks

- **Noisy large numbers.** Showing very large stock could crowd the card footer; keep the
  label compact and let the existing layout wrap cleanly on small screens without hiding the
  price or Buy button. Exact stock is shown (no low-stock-only rule in this feature).
- **Stale stock.** Display relies on the latest `ShopState`; after a successful purchase always
  apply the server response, and existing error paths leave the previous values intact.
- **Accessibility.** Ensure the stock count is readable in context rather than an unexplained
  number; keep button disabled states consistent.

## Out of scope

Low-stock warnings, stock reservations/carts, per-child purchase limits, unlimited stock,
restocking UI changes, showing stock in Prop Warehouse, or changing admin Shop stock behavior.
