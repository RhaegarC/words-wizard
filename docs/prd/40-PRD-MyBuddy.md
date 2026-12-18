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
streakCount
bestStreak
lastStreakDate           // local date key, e.g. '2026-10-21'
lastMonthlyReviewAt      // timestamp | null
currentTopicId
locale                   // 'en' | 'zh'
```

`buddies` holds one row per buddy the child has started: `(user_id, avatar_id)` key,
optional custom `name` (null = the avatar's built-in name), `fed_xp`, `created_at` and
`legendary_at`.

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
  Each stage currently shows the same bundled portrait because no stage art exists.

**Collection and selection (feature 57):**

- Every Legendary buddy joins a view-only **collection** (portrait and name, out of the
  eight bundled avatars).
- Once the current buddy is Legendary and an uncollected avatar remains, **Select new
  buddy** offers only avatars with no buddy row for the child. Choosing one starts a
  fresh awake Egg buddy (`fed_xp = 0`, a new dormancy clock, the avatar's built-in name)
  and makes it current; the previous Legendary buddy stays in the collection.
- Collected avatars cannot be re-selected. When all eight are collected the collection
  is complete; the last buddy stays current.
- Initial Character Creation still chooses an avatar and gives the first buddy a name;
  Profile no longer edits the buddy avatar or name.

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
- Completing a session resets `lastPracticeAt`, restores vitality, clears `frozenDays`,
  and updates the streak.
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
>    both** dormancy and streak:
>    - `frozenDays += 1`, extending the dormancy clock by one day.
>    - If the covered day is a missed day within the 7-day grace window,
>      `streakCount += 1` and `lastStreakDate` is set to the covered day.
>    - Not usable while sleeping; that is quick-wake's job.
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

- **Streaks:** a gentle counter.
  - A missed day pauses the streak.
  - Return within **7 days** and it continues.
  - After 7 days, the current streak ends and a new one starts; `bestStreak` is kept.
  - A Care Token can cover one missed day (§7.5).
- **Character customization:** the first buddy is created with an avatar and name;
  changing buddy is only possible after reaching Legendary (feature 57), and Profile no
  longer offers buddy avatar or name editing. The stage name and progress bar are the
  growth layer; the buddy portrait does not change per stage.
