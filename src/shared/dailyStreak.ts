/**
 * Feature 60. The daily-task streak is counted on fixed UTC+8 calendar days.
 * `advanceDailyStreak` is the pure day-advance rule the Worker uses when a
 * day's third task is saved; `effectiveDailyStreak` is the read rule behind
 * the existing `streakCount`/`bestStreak` profile fields.
 */

const DAY_MS = 86_400_000

export interface DailyStreakState {
  /** Consecutive complete days ending at `lastDate`. */
  count: number
  /** Longest run ever recorded; never decreases. */
  best: number
  /** Last UTC+8 complete day key (`YYYY-MM-DD`), or null. */
  lastDate: string | null
}

export interface EffectiveDailyStreak {
  streakCount: number
  bestStreak: number
}

export function previousUtc8Day(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  const previous = new Date(Date.UTC(year, month - 1, date) - DAY_MS)
  const keyMonth = String(previous.getUTCMonth() + 1).padStart(2, "0")
  const keyDay = String(previous.getUTCDate()).padStart(2, "0")

  return `${previous.getUTCFullYear()}-${keyMonth}-${keyDay}`
}

/**
 * Advance the streak with one newly completed UTC+8 day.
 *
 * - Same day or an earlier/future stored day: unchanged.
 * - The immediately previous calendar day: +1.
 * - No previous day or a gap: a new run at 1.
 * `best` is the maximum and never decreases.
 */
export function advanceDailyStreak(
  state: DailyStreakState,
  completedDay: string,
): DailyStreakState {
  if (state.lastDate !== null && state.lastDate >= completedDay) {
    return state
  }

  const count =
    state.lastDate !== null && state.lastDate === previousUtc8Day(completedDay)
      ? state.count + 1
      : 1

  return {
    count,
    best: Math.max(state.best, count),
    lastDate: completedDay,
  }
}

export interface StreakCompletion {
  readonly next: DailyStreakState
  /** Feature 81: pre-break count kept for a same-day Streak Freeze. */
  readonly repairCount: number | null
  readonly repairDay: string | null
}

/**
 * Advance one day and capture the pre-break count when the completion resets
 * across an exact one-day gap (last complete day = two days before today).
 */
export function advanceDailyStreakWithRepair(
  state: DailyStreakState,
  completedDay: string,
): StreakCompletion {
  const next = advanceDailyStreak(state, completedDay)
  const changed =
    next.count !== state.count ||
    next.best !== state.best ||
    next.lastDate !== state.lastDate

  if (!changed) {
    return { next, repairCount: null, repairDay: null }
  }

  const exactOneDayGap =
    state.count > 0 &&
    state.lastDate !== null &&
    state.lastDate ===
      previousUtc8Day(previousUtc8Day(completedDay))

  return {
    next,
    repairCount: exactOneDayGap ? state.count : null,
    repairDay: exactOneDayGap ? completedDay : null,
  }
}

export interface StreakRepairInput extends DailyStreakState {
  readonly repairCount?: number | null
  readonly repairDay?: string | null
}

export type StreakRepairOutcome =
  | {
      readonly ok: true
      readonly next: DailyStreakState
      readonly repairCount: null
      readonly repairDay: null
    }
  | { readonly ok: false; readonly reason: "no-repair-available" }

/**
 * Feature 81: repair exactly one missed yesterday (UTC+8), either before
 * today's tasks are complete or after today's completion reset the streak.
 */
export function repairDailyStreak(
  state: StreakRepairInput,
  todayKey: string,
): StreakRepairOutcome {
  const yesterday = previousUtc8Day(todayKey)
  const twoDaysBack = previousUtc8Day(yesterday)

  if (
    state.lastDate === todayKey &&
    state.repairDay === todayKey &&
    (state.repairCount ?? 0) > 0
  ) {
    const restored = state.repairCount! + 1
    return {
      ok: true,
      next: {
        count: restored,
        best: Math.max(state.best, restored),
        lastDate: todayKey,
      },
      repairCount: null,
      repairDay: null,
    }
  }

  if (state.lastDate === twoDaysBack && state.count > 0) {
    return {
      ok: true,
      next: {
        count: state.count,
        best: state.best,
        lastDate: yesterday,
      },
      repairCount: null,
      repairDay: null,
    }
  }

  return { ok: false, reason: "no-repair-available" }
}

/**
 * The effective current streak shown by `/v1/me`: the stored count while the
 * last complete day is today or yesterday (today may still be in progress),
 * otherwise 0. The best streak is always the stored monotonic maximum.
 */
export function effectiveDailyStreak(
  state: DailyStreakState,
  todayKey: string,
): EffectiveDailyStreak {
  const current =
    state.lastDate !== null &&
    (state.lastDate === todayKey ||
      state.lastDate === previousUtc8Day(todayKey))
      ? Math.max(0, state.count)
      : 0

  return {
    streakCount: current,
    bestStreak: Math.max(0, state.best),
  }
}
