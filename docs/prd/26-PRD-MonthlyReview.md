# 26 — Monthly Review

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.4, §9 (Monthly Review builder).

## 7.4 Monthly Review

**Purpose:** a scheduled, comprehensive review of learned words, separate from the
daily spaced-repetition queue.

- **Trigger:** due when **at least 28 days** have passed since `lastMonthlyReviewAt`
  **and** at least 5 words are learned. If no review has ever run, the clock starts at
  the `firstSeenAt` of the **fifth learned word**, derived from `Progress` (no extra
  stored field). Not blocking; offered as a prominent card on Home.
- **Scope:** up to **20** learned words. If 5–19 words are learned, review all.
  If ≥20, select:
  1. Lowest `strength` first.
  2. Then oldest `lastSeenAt`.
  3. Add up to 3 high-strength confirmations (strength ≥ 0.8) not already selected.
  4. Fill any remainder from the oldest `lastSeenAt`.
- **Format:** reuses the five practice modes. Same encouraging tone.
- **Outcome:**
  - Each word's `strength` is updated using SM-2-lite (§9).
  - Words dropping below `strength < 0.5` are demoted (§7.6).
  - Words passing cleanly have `nextReviewAt` pushed out.
  - Summary: "You reviewed 20 words. 16 still strong, 4 want another visit."
- **Storage:** `lastMonthlyReviewAt`.
- **Session accounting:** completing a Monthly Review counts as a completed session — the same
  answer XP rules and the +5 completion bonus apply, and it updates `lastPracticeAt`, the streak,
  and the Care Token cadence. Abandoning it commits nothing.
- **Tone guardrail:** never say "you forgot X words." Use "X words want another visit."

## Monthly Review builder (from §9)

Separate from the daily builder: up to 20 learned words, selected per §7.4.
