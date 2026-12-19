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

function previousDayKey(day: string): string {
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
    state.lastDate !== null && state.lastDate === previousDayKey(completedDay)
      ? state.count + 1
      : 1

  return {
    count,
    best: Math.max(state.best, count),
    lastDate: completedDay,
  }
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
      state.lastDate === previousDayKey(todayKey))
      ? Math.max(0, state.count)
      : 0

  return {
    streakCount: current,
    bestStreak: Math.max(0, state.best),
  }
}
