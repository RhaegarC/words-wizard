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
- **Surfaces:** the full catalogue lives on the Profile **Badges** tab (feature 64). Session and
  exam summaries show badges newly earned by that result; Home has no badge card.

## Profile screen (from §8.3)

The Profile screen (`#/settings`) is organized into five URL-synced tabs in this order —
**User Info**, **Dictations**, **Challenges**, **Badges** and **About** — addressed as
`#/settings?tab=user|dictations|challenges|badges|about` (the default is `user`; an unknown tab
falls back to `user`). Old `#/dictations`, `#/challenges` and `#/badges` hashes redirect to the
matching tab. The PWA update-status slot sits above the tabs and the shell identity chip stays
hidden on every tab.

The **User Info** tab edits `Profile.locale` and the topic, uploads or removes the photo behind
`Profile.userAvatarKey` (JPEG/PNG/WebP, 2 MiB, stored in R2), and holds the Account section
(privacy notice/link and Sign out with the pending-commit warning). Saving or removing the photo
stays on User Info with the updated avatar. Since feature 57 Profile no longer edits
`Profile.characterName` or `Profile.avatar`: the buddy collection is protected, so a buddy can
only be changed through reaching Legendary and selecting an uncollected avatar on My Buddy.
`role` and `email` are server-owned and are not displayed. Install-prompt dismissal is per-session
UI state and is not persisted.

The **Dictations** and **Challenges** tabs embed the owner's history lists directly: newest first,
10 records per page, loading the first page only when the tab becomes active and the next page on
**Load more** (no request while the tab is inactive). Dictation cards open `#/dictations/:id`,
whose back action returns to the Dictations tab. The **Badges** tab renders the badge catalogue
(the standalone `#/badges` page and the link beside the Profile title are removed). The **About**
tab holds the About copy, app/content versions, licence link and the Older progress legacy-import
card.
