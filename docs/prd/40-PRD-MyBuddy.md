# 40 — My Buddy

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.2, §7.5, §7.1 (streaks and customization).

## 7.2 Virtual Character

**Purpose:** the character grows stronger with word practice; inactivity makes it
sleep. This is the emotional anchor of the product.

**Derived state (not stored):**

```js
// Day counts are local calendar days, matching the streak (§8.5).
const daysSince = (from, now) => {
  const a = startOfLocalDay(from);
  const b = startOfLocalDay(now);
  return Math.round((b - a) / 86_400_000); // Math.round absorbs DST shifts
};

const anchor = Math.max(createdAt, lastPracticeAt, lastWakeAt ?? 0);
const effectiveDaysIdle = Math.max(0, daysSince(anchor, Date.now()) - frozenDays);
const vitality = clamp(100 - 15 * effectiveDaysIdle, 0, 100);
const state =
  effectiveDaysIdle >= 7 ? 'sleeping' :
  effectiveDaysIdle >= 4 ? 'sleepy'   : 'awake';
const stage = stageForXp(currentBuddy.fedXp); // thresholds in config (§12)
```

Using elapsed 24-hour periods instead would make a child who practices at 23:00 and
returns at 08:00 two days later look one day idle, while the streak counted two. Both
use local calendar days.

**Stored facts on the profile:**

```
characterName
avatar                   // the current buddy's avatar id
xp                       // the child's unspent wallet
createdAt
lastPracticeAt
lastWakeAt
frozenDays
careTokens
sessionsSinceLastToken   // 0–5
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

No stored `characterStage` or `vitality`.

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

- Every Legendary buddy joins a view-only **collection** (portrait and catalogue name; archived
  buddies already owned stay visible).
- Once the current buddy is Legendary and an uncollected active avatar remains, **Select new
  buddy** offers only active avatars with no buddy row for the child; archived buddies are never
  newly selectable. Choosing one starts a fresh awake Egg buddy (`fed_xp = 0`, a new dormancy
  clock, the catalogue name) and makes it current without changing the user profile name; the
  previous Legendary buddy stays in the collection.
- Collected avatars cannot be re-selected. When every active buddy is collected the collection
  is complete; the last buddy stays current.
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

**Sleep rules (computed on app open, no server job):**

- The dormancy clock is anchored at `createdAt`, `lastPracticeAt`, or `lastWakeAt`,
  whichever is latest, minus any frozen days.
- **Activity means completing a session.** Opening the app, browsing, or changing
  profile changes do not reset `lastPracticeAt` or earn XP.
- Completing a session resets `lastPracticeAt`, restores vitality, and clears `frozenDays`.
  The daily-task streak is separate: the Worker advances it when the day's third task is saved
  (§7.1, feature 60).
- Day 4–5: the character shows a **sleepy** warning in-app.
- Day 7+: the character is **asleep / hibernating** (never dead).
- It can be revived by completing one short practice session (free) or by spending
  1 Care Token on a quick wake.
- No notifications; warnings are in-app only.

## 7.5 Care Tokens

One token type, one currency, two spend options.

> **Care Tokens.**
>
> **Earning:** +1 Care Token per **5 completed sessions**. Cap: **3** held at any time.
> `sessionsSinceLastToken` counts 0–5. If the child is at the cap, the counter holds at
> 5 and grants the token as soon as one is spent.
>
> **Spending (two uses, same currency):**
> 1. **Freeze** — spend 1 while `state === 'awake' || 'sleepy'`. Covers **one day of
>    dormancy only**: `frozenDays += 1`, extending the dormancy clock by one day. It never
>    covers, extends or resets the daily-task streak (feature 60). Not usable while sleeping;
>    that is quick-wake's job.
> 2. **Quick wake** — spend 1 while sleeping. Sets `lastWakeAt = now` and clears
>    `frozenDays`. It does **not** change `lastPracticeAt`, XP, streak, session count,
>    monthly-review clock, or `completedSessions`.
>
> **Free revival:** completing one short practice session always revives a sleeping
> character at no token cost. Quick wake is a convenience, not a requirement.
>
> **Rationale:** both actions are "caring for the character." One currency, two choices,
> no double bookkeeping. The child learns a single resource.

## Streaks and customization (from §7.1)

- **Daily-task streak (feature 60):** a streak day is a fixed **UTC+8** calendar day on which
  all three daily tasks of feature 59 are complete (new words or Random Practice, dictation and
  timed challenge). **Strict:** there is no 7-day grace and a Care Token freeze does not cover a
  missed streak day.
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
