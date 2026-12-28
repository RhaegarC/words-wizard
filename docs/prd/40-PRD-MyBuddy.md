# 40 — My Buddy

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.2, §7.5, §7.1 (streaks and customization).

## 7.2 Virtual Character

**Purpose:** the character grows stronger with word practice and is the emotional anchor of the
product. Feature 78 removed buddy dormancy, sleep/wake states and vitality: the buddy is always
present and never needs waking.

**Derived state:** the visible progression is the stage from the current buddy's fed XP with the
unchanged thresholds (`Egg 0 → Hatchling 50 → Juvenile 300 → Adult 900 → Legendary 2000`). There
is no stored `characterStage` or `vitality`, and no idle/sleep derivation.

**Stored facts on the profile:**

```
characterName
avatar                   // the current buddy's avatar id
xp                       // the child's unspent wallet
createdAt
lastPracticeAt
completedSessions
dailyStreakCount         // consecutive complete daily-task days
dailyBestStreak          // longest run ever, never decreases
dailyLastCompleteDate    // UTC+8 day key, e.g. '2026-12-18' | null
lastMonthlyReviewAt      // timestamp | null
currentTopicId
locale                   // 'en' | 'zh'
```

`buddies` holds one row per buddy the child has started: `(user_id, avatar_id)` key,
legacy `name` (always null after feature 73; catalogue names are authoritative), `fed_xp`,
`created_at` and `legendary_at`.

**Growth model: XP feeds the buddy; stage is the visible growth.**

- Practice XP is earned into the child's **wallet** (`xp`). It is not applied to the
  buddy automatically.
- Each buddy has its own **fed XP**. Stage and progress derive from the current
  buddy's fed XP with the unchanged thresholds: `Egg (0) → Hatchling (50) → Juvenile
  (300) → Adult (900) → Legendary (2000)`.
- On My Buddy, the child sees a progress bar `fed XP / current stage target` (Egg x/50,
  Hatchling x/300, Juvenile x/900, Adult x/2000, Legendary 2000/2000), the wallet and a
  **Feed** button. One click moves `min(target − fed XP, wallet)` from the wallet to the
  buddy and never crosses the current stage boundary; it is disabled at 0 wallet or
  Legendary.
- Reaching 2,000 fed XP marks the buddy **Legendary** and records `legendary_at`.
- No separate level system. Between stages, the child sees a filling progress bar.
- The chosen avatar is the character's identity; stage is a growth layer on top of it.
  Each of the five stages resolves its own admin-managed image (feature 73), falling back to
  the bundled path or a coloured initial tile when an image is missing or fails.

**Buddy catalogue (feature 73):**

- Teachers/admins own the buddy catalogue in the portal's **Buddies** section: create, edit,
  reorder and archive/unarchive buddies, with bilingual names, `color`/`pale` presentation
  colours and five independent stage images (`egg`, `hatchling`, `juvenile`, `adult`,
  `legendary`) uploaded to the `BUDDY_IMAGES` R2 bucket. Migration `0011_buddy_catalogue` adds
  `avatars.archived_at` and clears legacy custom buddy names.
- New buddies start archived/inactive until all five stage images exist; an active buddy
  requires all five. Archived buddies stay in `/v1/content` so existing owners render their
  name/art, but Character Creation and Legendary selection offer only active buddies. At least
  one active buddy is required.
- The catalogue's localized name (`name`/`nameZh`) is the only buddy name; per-child custom names
  no longer override it, and child screens do not edit buddy names. `profiles.character_name` no
  longer drives buddy display; feature 76 stores the child's own editable name separately in
  `profiles.nickname` and leaves buddy data unchanged.

**Collection and selection (feature 57):**

- Feature 81 rebuilds `buddies` with a stable instance `id` primary key so duplicate avatars are
  allowed, and adds `profiles.current_buddy_id` pointing at the current instance (`profiles.avatar`
  stays as the current avatar id). Migration `0016_system_items` assigns existing rows ids and
  points current references; feeding targets the instance by `current_buddy_id`.
- The free **Select new buddy** picker and `POST /v1/me/buddy/select` are removed. New buddies come
  from **Buddy Eggs** in the Prop Warehouse: buying is ungated, while **Use** requires the current
  buddy to be Legendary and switches to a fresh Egg-stage instance (`fed_xp = 0`) of any existing
  avatar (including archived owned targets); duplicates are allowed and previous buddies stay
  owned.
- My Buddy lists all owned instances grouped by avatar in catalogue order with a `×count` badge
  when more than one is owned, including non-Legendary, current and archived-owned avatars. The
  list is display-only; only feeding the current instance is writable.
- Character Creation chooses an active avatar only and asks for no buddy name; Profile no
  longer edits the buddy avatar or name.

**XP sources (quality over frequency):**

| Action | XP | Rationale |
|---|---|---|
| Correct answer, first try | +2 | Rewards getting it right, not tapping |
| Correct after a hint/retry | +1 | Still progress, less reward |
| Word reaches `mastered` (first time only) | +10 | The real milestone |
| Completing a session | +5 | Keeps short sessions worthwhile |
| Opening the app / browsing / changing profile settings | 0 | Prevents idle farming |

Wrong answers cost nothing. Re-mastering a demoted word does not award the +10 again;
`Progress.masteryXpAwarded` prevents farming.

**Removed care/dormancy layer (feature 78):**

- Buddy sleep/sleepy/awake states, vitality, the SleepOverlay, freeze/quick-wake actions and
  Care Token earning/spending are removed. `POST /v1/me/care`, `config.dormancy`,
  `config.careTokens`, `lastWakeAt`, `frozenDays`, `careTokens` and `sessionsSinceLastToken`
  are gone; migration `0014_remove_care_tokens` drops the four profile columns.
- Completing a session still updates `lastPracticeAt` and session accounting. No notification,
  sleep or revival state exists.
- Legacy Mission 1 imports may still include old care/wake fields; they are accepted and ignored.

## 7.5 Coins and removed Care Tokens

Care Tokens are retired (feature 78); existing balances are discarded with no conversion. The
classroom-reward **coin** currency, shop and Prop Warehouse are defined in
[50 Profile](50-PRD-Profile.md#coins-and-shop-feature-72). Home's top-right stat shows coins in the
slot previously used for Care Tokens.

## Streaks and customization (from §7.1)

- **Daily-task streak (feature 60):** a streak day is a fixed **UTC+8** calendar day on which
  all three daily tasks of feature 59 are complete (new words or Random Practice, dictation and
  timed challenge). **Strict:** there is no 7-day grace and no freeze covers a missed streak day.
  - **Current streak:** consecutive complete UTC+8 days ending today, or ending yesterday while
    today is still in progress; if the most recent complete day is older, the effective current
    streak is 0. The stored count catches up at the next complete day.
  - **Best streak:** the longest consecutive run since the release of feature 60; it never
    decreases.
  - The Worker advances the streak atomically when the day's third task is saved (daily session
    commit, dictation save or challenge commit), using `advanceDailyStreak` for that activity's
    own day only; past days are never scanned. Migration `0008_daily_task_streak` drops the old
    streak columns/data and starts every profile at 0 / 0 / null. Session commits no longer carry
    streak fields; `/v1/me` returns `streakCount` (effective current) and `bestStreak`.
  - Six streak medals unlock at 7 / 14 / 30 / 90 / 180 / 365 best-streak days, replacing the old
    3 / 7 / 30 medals (see [50 Profile](50-PRD-Profile.md)).
- **Character customization:** the first buddy is created with an avatar and name;
  changing buddy is only possible after reaching Legendary (feature 57), and Profile no
  longer offers buddy avatar or name editing. The stage name and progress bar are the
  growth layer; the buddy portrait does not change per stage.
