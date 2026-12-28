# 10 — Home

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: screen 4 in the screen inventory.

Home is the signed-in hub reached after setup or boot and after a session summary. It is the
entry point to practice, the buddy, My Words, the topic picker and Profile.

## What Home shows

- **Today's practice:** the one-tap daily Practice button opens the daily session
  ([21 Daily Session](21-PRD-DailySession.md)).
- **Daily tasks card:** in the top stats row immediately left of **Streak** (row order: Daily
  tasks, Streak, Coins, Profile link — feature 78 replaces Care Tokens with the child's coin
  balance), a compact clickable card shows today's completed
  count as `x/3` on the Worker's fixed **UTC+8** day. The card shows a loading state until the
  first read resolves and an error state if the read fails; at `3/3` it gets a completed accent
  while still reading `3/3`. Clicking the card opens an anchored dropdown listing the three tasks
  in order:
  1. **New words or Random Practice** — a completed daily session, or a completed Random Practice
     run when the current topic has no new words left (every live pack word introduced);
  2. **Dictation** — a saved dictation record;
  3. **Timed challenge** — a completed challenge with at least one answer.
  Each row shows a done/not-done mark and a shortcut to its activity; all three done shows the
  all-complete message inside the dropdown with no extra reward claim. The dropdown closes on
  outside click, Escape or choosing a shortcut, and carries loading or a read error with Retry
  without blocking the rest of Home. Completion is derived from existing rows on every read
  (`GET /v1/me/daily-tasks`), with no new table. See
  [24 Random Practice](24-PRD-RandomPractice.md) for task 1's alternative path. The old Daily
  tasks list below the today's-practice area is removed.
- **Active boosts (feature 81):** compact **Double XP** and/or **Double Coins** indicators appear
  near the top stats/hero while their 7-day UTC+8 window is active, showing the expiry UTC+8 day;
  both may run together and hidden when inactive.
- **The buddy:** stage/progress from the current buddy's fed XP and the **daily-task streak**
  ([40 My Buddy](40-PRD-MyBuddy.md)). The buddy has no sleep/wake or vitality state (feature 78).
  The streak stat is the server's effective current streak: consecutive UTC+8 days with all three
  daily tasks complete, ending today or yesterday, otherwise 0; `bestStreak` is the longest run.
- **Monthly Review card:** shown when a review is due
  ([26 Monthly Review](26-PRD-MonthlyReview.md)).
- **My Words:** the entry to Collection and Word Book
  ([30 My Words](30-PRD-MyWords.md)).
- **Top-right profile link:** the photo or initial opens Profile; it replaced the settings gear
  ([50 Profile](50-PRD-Profile.md)).
- **No badge card:** badges live on the Profile **Badges** tab and in session and exam summaries
  ([50 Profile](50-PRD-Profile.md)).

## Navigation

Home is the root of the hash-route navigation; the full route diagram is in
[Appendix A.2](80-PRD-Appendix.md#a2-navigation-model).
