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

- **Coins** are a separate reward currency on the profile (`profiles.coins`, default 0, never
  negative) and are not XP and cannot be converted to or from XP. A child earns **1 coin** for
  each fully completed **UTC+8 daily-task day** (all three daily tasks), awarded once per day in
  the same atomic save path as the daily-task streak and tracked in `coin_awards`. There is no
  historical backfill and no clawback when a task record is later removed; re-saving a completed
  day never awards another coin.
- **Shop cards** are admin-managed in the portal's **Shop** section: bilingual title and short
  description, uploaded card image (JPEG/PNG/WebP, ≤2 MiB, public immutable route backed by the
  `SHOP_IMAGES` R2 bucket), coin price, stock and active flag. New cards start inactive because
  an active card requires an image; cards can be edited, restocked or deactivated but not deleted.
  Only active cards are listed to children.
- **Buying** (`POST /v1/me/shop/purchase`) atomically deducts coins, decrements stock and creates
  one owned-card snapshot (item id, titles, descriptions, image, purchase price, time); a child
  may buy the same card repeatedly while coins and stock allow, and sold-out, inactive or
  insufficient-coin purchases fail with nothing written.
- **Prop Warehouse** (`#/shop?tab=warehouse`) lists every owned card purchase, newest first, with
  **Available** or **Used** state. **Use** confirms and permanently sets `used_at` on that one
  owned card; there is no un-use, and another child cannot access the card. Owned snapshots
  survive later item edits or deactivation.

## Profile screen (from §8.3)

The Profile screen (`#/settings`) is organized into five URL-synced tabs in this order —
**User Info**, **Dictations**, **Challenges**, **Badges** and **About** — addressed as
`#/settings?tab=user|dictations|challenges|badges|about` (the default is `user`; an unknown tab
falls back to `user`). Old `#/dictations`, `#/challenges` and `#/badges` hashes redirect to the
matching tab. The Profile title block, `UpdateStatusSlot` and tab strip stay pinned at the top
while the active tab panel scrolls (feature 71); the PWA update status remains above the title
inside the pinned region when present. The shell identity chip stays hidden on every tab and on
dictation detail.

The **User Info** tab is one two-column table of four rows — **Profile photo**, **Language**,
**Topic** and **Account** — stacking label above value on narrow screens. It edits
`Profile.locale` and the topic, uploads or removes the photo behind `Profile.userAvatarKey`
(JPEG/PNG/WebP, 2 MiB, stored in R2) automatically on Choose/Change/Remove with no separate Save
button, and holds the Account row (signed-in name, privacy notice/link and Sign out with the
pending-commit warning). The current topic line and its inline **Change** button share the first
line. Photo saving/removing stays on User Info with the updated avatar; helper hints, errors and
disabled states are unchanged. Since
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
