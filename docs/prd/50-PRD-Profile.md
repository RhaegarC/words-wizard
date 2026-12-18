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
- **Surfaces:** the full catalogue lives on a dedicated Badges page, reached from the link beside
  the Profile title. Session and exam summaries show badges newly earned by that result; Home has
  no badge card.

## Profile screen (from §8.3)

The Profile screen edits `Profile.locale` and the topic, and can upload or remove the photo behind
`Profile.userAvatarKey` (JPEG/PNG/WebP, 2 MiB, stored in R2). Since feature 57 it no longer edits
`Profile.characterName` or `Profile.avatar`: the buddy collection is protected, so a buddy can only
be changed through reaching Legendary and selecting an uncollected avatar on My Buddy. `role` and
`email` are server-owned and are not displayed. Install-prompt dismissal is per-session UI state
and is not persisted.
