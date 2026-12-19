/**
 * Feature 59. Today's daily tasks are derived from stored activity rows on a
 * fixed UTC+8 calendar day (no DST). The client and Worker share this pure
 * day math and completion rule; nothing here reads storage or the clock.
 */

const DAY_MS = 86_400_000
/** Fixed UTC+8 offset used for every daily-task day. */
const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000

export const DAILY_TASK_IDS = ["newWords", "dictation", "challenge"] as const
export type DailyTaskId = typeof DAILY_TASK_IDS[number]

export interface DailyTasks {
  /** The UTC+8 calendar day, `YYYY-MM-DD`. */
  day: string
  /** Task 1: a daily session, or Random Practice when no new words remain. */
  newWords: boolean
  dictation: boolean
  challenge: boolean
  completedCount: number
  done: boolean
  /** True when every live pack word of the current topic is introduced. */
  noNewWords: boolean
}

export interface DailyTaskFacts {
  now: number
  hasDailySession: boolean
  hasFreeSession: boolean
  hasDictation: boolean
  hasChallenge: boolean
  noNewWords: boolean
}

/** The UTC+8 calendar day key (`YYYY-MM-DD`) for one timestamp. */
export function utc8DayKey(timestamp: number): string {
  const shifted = new Date(timestamp + UTC8_OFFSET_MS)
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const day = String(shifted.getUTCDate()).padStart(2, "0")

  return `${shifted.getUTCFullYear()}-${month}-${day}`
}

/** The UTC millisecond range `[start, end)` of the timestamp's UTC+8 day. */
export function utc8DayRange(timestamp: number): {
  start: number
  end: number
} {
  const shifted = timestamp + UTC8_OFFSET_MS
  const dayStart = Math.floor(shifted / DAY_MS) * DAY_MS
  const start = dayStart - UTC8_OFFSET_MS

  return { start, end: start + DAY_MS }
}

export function buildDailyTasks(facts: DailyTaskFacts): DailyTasks {
  const newWords =
    facts.hasDailySession || (facts.hasFreeSession && facts.noNewWords)
  const states: Record<DailyTaskId, boolean> = {
    newWords,
    dictation: facts.hasDictation,
    challenge: facts.hasChallenge,
  }
  const completedCount = DAILY_TASK_IDS.filter((id) => states[id]).length

  return {
    day: utc8DayKey(facts.now),
    ...states,
    completedCount,
    done: completedCount === DAILY_TASK_IDS.length,
    noNewWords: facts.noNewWords,
  }
}

/**
 * Where task 1's shortcut goes: Random Practice once the current topic is out
 * of new words and has at least two live packs (its unlock), otherwise the
 * daily session entry.
 */
export function taskOneRoute(input: {
  noNewWords: boolean
  livePackCount: number
}): "session" | "session-free" {
  return input.noNewWords && input.livePackCount >= 2
    ? "session-free"
    : "session"
}
