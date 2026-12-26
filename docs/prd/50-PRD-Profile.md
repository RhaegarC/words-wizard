# 50 — Profile

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.9, §8.3 (Profile screen paragraph).

## 7.9 Badges and Achievements

- **Twenty-three badges**, built on the progression facts the app already records. There is no
  badge currency, no second level system, and no `achievements` table.
- **Eighteen medals**: four categories use bronze / silver / gold tiers, and the streak category
  has six ordered tiers (feature 60):
  - Collection: 10 / 50 / 100 words learned (cumulative `word.learned`).
  - Mastery: 1 / 10 / 50 words mastered (cumulative `word.mastered`).
  - Streak: 7 / 14 / 30 / 90 / 180 / 365 best daily-task streak days (`streak.week1`, `streak.week2`,
    `streak.month1`, `streak.month3`, `streak.month6`, `streak.year1`).
  - Sessions: 10 / 50 / 100 completed sessions.
  - Reviews: 1 / 5 / 12 completed Monthly Reviews.
- **Five trophies**, one per current topic, earned when that topic is Completed. A future topic
  adds a trophy; it never re-locks an earned one. A completed topic keeps its trophy if the topic
  is later archived.
- **Derived, not stored.** A pure evaluator reads monotonic facts; no earned dates or seen state
  are kept, so a badge cannot un-earn. "Latest" is a presentation choice (highest unlocked tier,
  with the six streak tiers ordered week1 → year1), not a chronology.
- **Surfaces:** the Profile **Badges** tab (features 64 and 71) shows only earned badges — medal
  categories with at least one earned medal and trophies for completed topics — under non-empty
  category headings, with no header and a short empty state when none are earned. Session and exam
  summaries show badges newly earned by that result; Home has no badge card.
- **Admin-managed content (feature 74):** teachers/admins can edit any existing badge's bilingual
  name and short description and upload/replace/remove an image in the portal's **Badges**
  section (`badge_content`, migration `0012_badge_content`; images in `BADGE_IMAGES`). Overrides
  replace the default copy/image only and are delivered through `/v1/content`; badge ids,
  categories, thresholds, facts, derivation, earned state and automatic topic trophies stay fixed.
  Badges without overrides keep the default i18n copy and 🏅/🏆 emoji mark. There is no create,
  delete, manual award or threshold editing.

## Coins and Shop (feature 72)

- **Coins** are a separate reward currency stored as integer **cents** on the profile
  (`profiles.coin_cents`, default 0, never negative; 1 coin = 100 cents) and are not XP and cannot
  be converted to or from XP. Public API/UI fields (`Profile.coins`, `ShopState.coins`,
  `ShopItem.priceCoins`, `OwnedCard.priceCoins`) remain decimal coin numbers with at most two
  decimal places. A child earns **1.00 coin (100 cents)** for each fully completed **UTC+8
  daily-task day** (all three daily tasks), awarded once per day in the same atomic save path as
  the daily-task streak and tracked in `coin_awards.amount_cents` (100). There is no historical
  backfill and no clawback when a task record is later removed; re-saving a completed day never
  awards another coin. Home's top-right top-stats row shows this coin balance in the slot formerly
  occupied by Care Tokens (feature 78), formatted without trailing zeros (`1`, `1.5`, `2.75`).
- **Shop cards** are admin-managed in the portal's **Shop** section: bilingual title and short
  description, uploaded card image (JPEG/PNG/WebP, ≤2 MiB, public immutable route backed by the
  `SHOP_IMAGES` R2 bucket), coin price (decimal coins, 0–1,000,000 with up to 2 decimal places,
  stored as integer `price_cents`), stock and active flag. New cards start inactive because an
  active card requires an image; cards can be edited, restocked or deactivated but not deleted.
  Only active cards are listed to children. In the child Shop tab, an active card with positive
  stock shows its remaining integer stock in the card footer near the formatted price and Buy
  control; at zero stock the count is hidden and the existing **Sold out** state applies. A
  successful purchase updates the displayed stock from the returned `ShopState`.
- **Buying** (`POST /v1/me/shop/purchase`) atomically deducts cents (`coin_cents`), decrements
  stock and creates one owned-card snapshot (item id, titles, descriptions, image, purchase price
  stored as integer `price_cents`, time); a child may buy the same card repeatedly while coins and
  stock allow, and sold-out, inactive or insufficient-coin purchases fail with nothing written.
  Comparisons use integer cents so fractional prices such as 0.01, 1.5 and 2.75 never drift.
- **Prop Warehouse** (`#/shop?tab=warehouse`) lists every owned card purchase, newest first, with
  **Available** or **Used** state. **Use** confirms and permanently sets `used_at` on that one
  owned card; there is no un-use, and another child cannot access the card. Owned snapshots
  survive later item edits or deactivation.
- **Migration `0015_coin_cents`** converts existing balances, awards, card prices and owned-card
  snapshots ×100 into those integer-cents columns while preserving all other profile/shop data,
  checks, indexes and foreign keys; migration `0010_shop_coins` introduced the original integer
  coin columns.
- **System items (feature 81, migration `0016_system_items`):** `shop_items.kind` is `card`,
  `double_xp`, `double_coin`, `streak_freeze` or `buddy_egg` (existing rows default `card`), with
  nullable `buddy_avatar_id` for eggs. Three global items (Double XP / 双倍经验, Double Coins /
  双倍金币, Streak Freeze / 连胜冻结) and one egg item per buddy catalogue avatar are seeded
  inactive at price 0/stock 0. System item copy, kind and effect are fixed/derived (egg name and
  description come from the catalogue avatar; default art is its egg stage); admins can edit only
  price, stock, active and image, cannot delete, and archiving a buddy deactivates its egg until
  restored while creating a buddy creates its egg. Purchases snapshot `kind` and `buddy_avatar_id`
  on `owned_cards`.
- **System item effects:** **Double XP** activates for seven UTC+8 calendar days including today
  (`profiles.double_xp_from`/`double_xp_until`, no stacking) and doubles answer + completion +
  mastery XP for sessions completed inside the window (summary, session/history, wallet and
  `xp.earned` metric); **Double Coins** uses the same window (`double_coin_from`/`double_coin_until`)
  and doubles the 100-cent daily-task award to 200 cents for awards recorded inside it. Both may
  run together and are shown with expiry on Home, Shop and Prop Warehouse; an active boost blocks
  using another card of that kind. **Use Buddy Egg** requires the current buddy to be Legendary and
  switches to a fresh Egg-stage instance of the target avatar (`profiles.current_buddy_id`,
  duplicate `buddies` rows with a stable instance `id`; old free buddy selection is removed).
  **Use Streak Freeze** repairs exactly one missed yesterday when the previous complete day was the
  day before yesterday, before or after today's completion (restoring the pre-break count after an
  exact one-day reset), with `profiles.daily_repair_count`/`daily_repair_day` capturing that reset;
  longer gaps or no prior streak reject without consuming the card. Use validates first, applies
  the effect and marks `used_at` in one atomic batch, and returns updated `ShopState` including the
  profile snapshot.

## Profile screen (from §8.3)

The Profile screen (`#/settings`) is organized into five URL-synced tabs in this order —
**User Info**, **Dictations**, **Challenges**, **Badges** and **About** — addressed as
`#/settings?tab=user|dictations|challenges|badges|about` (the default is `user`; an unknown tab
falls back to `user`). Old `#/dictations`, `#/challenges` and `#/badges` hashes redirect to the
matching tab. There is no visible “Your profile” eyebrow or “Profile” heading on the page
(feature 76); the shell's visually hidden `common.screen.settings` `h1` remains for accessibility
and document title. `UpdateStatusSlot` and the tab strip stay pinned at the top inside
`.settings-sticky` while the active tab panel scrolls (feature 71), so the tabs sit at the top
with no blank title gap. The shell identity chip stays hidden on every tab and on dictation
detail.

The **User Info** tab is one two-column table of five rows — **Nickname**, **Profile photo**,
**Language**, **Topic** and **Account** — stacking label above value on narrow screens.
Left-column labels are right-aligned (`text-align: right; justify-content: flex-end`) in the
two-column layout and return to left alignment when stacked (feature 76). The **Nickname** row
(feature 76) is the child's own editable account display name, separate from admin-managed buddy
names: it holds an inline text input and **Save** button (disabled while unchanged, busy or
invalid), validates with the same rule as `validateCharacterName` (trimmed, 1–16 Unicode code
points, no control/line-break characters), saves through `PATCH /v1/me/profile { nickname }`,
and updates `Profile.name`/`Profile.nickname` through `onProfileUpdated` so Home greeting, sidebar
mini-profile, shell profile chip and avatar initials all refresh immediately. A successful save
shows a brief `Nickname saved.` status; local validation or server errors remain inline and keep
the entered value. The input resets when the profile identity changes or the screen signs out.
The column is `profiles.nickname` (migration `0013_profile_nickname`, non-empty CHECK), backfilled
for existing profiles from their previous displayed name (`character_name`); new profiles capture
the signed-in account display name at creation and fall back to `Friend` (English) / `朋友`
(Chinese), and nicknames are not globally unique. `GET /v1/me` returns it as both
`profile.name` and explicit `profile.nickname`.

The other rows edit `Profile.locale` and the topic, upload or remove the photo behind
`Profile.userAvatarKey` (JPEG/PNG/WebP, 2 MiB, stored in R2) automatically on
Choose/Change/Remove with no separate Save button, and hold the **Account** row. The Account row
continues to show the Microsoft account sign-in name (`auth.displayName`), privacy notice/link
and Sign out with the pending-commit warning; it is not replaced by the nickname. The current
topic line and its inline **Change** button share the first line. Photo saving/removing stays on
User Info with the updated avatar; helper hints, errors and disabled states are unchanged. Since
feature 57 Profile no longer edits `Profile.characterName` or `Profile.avatar`: the buddy
collection is protected, so a buddy can only be changed through reaching Legendary and selecting
an uncollected avatar on My Buddy. `role` and `email` are server-owned and are not displayed.
Install-prompt dismissal is per-session UI state and is not persisted.

The **Dictations** and **Challenges** tabs embed the owner's history lists directly with no
visible header: newest first, **5 records per page** (`limit=5`), loading the first page only when
the tab becomes active and the next page on **Load more** (no request while the tab is inactive).
Loaded pages are cached in memory for the signed-in app session keyed by profile identity and
list kind, so switching tabs reuses them without a request; saving a dictation or challenge,
deleting a dictation, changing profile identity or signing out invalidates the relevant list, and
a full reload starts empty. Load-more errors keep the cached rows for retry. Dictation cards open
`#/dictations/:id`, whose top-left back button returns to the Dictations tab and which hides the
shell avatar/name chip. The **Badges** tab shows only earned badges under non-empty categories
with the `No badges yet.` empty state and no header (the standalone `#/badges` page and the link
beside the Profile title are removed). The **About** tab holds the About copy, app/content
versions, licence link and the Older progress legacy-import card.
