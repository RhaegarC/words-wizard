import { describe, expect, it } from "vitest"

import {
  DAILY_TASK_IDS,
  buildDailyTasks,
  taskOneRoute,
  utc8DayKey,
  utc8DayRange,
} from "../dailyTasks"

const HOUR = 3_600_000

describe("UTC+8 day math", () => {
  it("keys a timestamp by its fixed UTC+8 calendar day", () => {
    // 2026-01-05 15:59:59 UTC is 2026-01-05 23:59:59 UTC+8.
    expect(utc8DayKey(Date.UTC(2026, 0, 5, 15, 59, 59))).toBe("2026-01-05")
    // 16:00 UTC is midnight UTC+8 on the next day.
    expect(utc8DayKey(Date.UTC(2026, 0, 5, 16, 0, 0))).toBe("2026-01-06")
  })

  it("rolls over months and years at UTC+8 midnight", () => {
    expect(utc8DayKey(Date.UTC(2026, 0, 31, 15, 59, 59))).toBe("2026-01-31")
    expect(utc8DayKey(Date.UTC(2026, 0, 31, 16, 0, 0))).toBe("2026-02-01")
    expect(utc8DayKey(Date.UTC(2025, 11, 31, 16, 0, 0))).toBe("2026-01-01")
  })

  it("handles leap and non-leap Februaries", () => {
    expect(utc8DayKey(Date.UTC(2028, 1, 28, 16, 0, 0))).toBe("2028-02-29")
    expect(utc8DayKey(Date.UTC(2027, 1, 28, 16, 0, 0))).toBe("2027-03-01")
  })

  it("returns a half-open UTC millisecond range for the day", () => {
    const range = utc8DayRange(Date.UTC(2026, 0, 5, 12, 0, 0))

    expect(range).toEqual({
      start: Date.UTC(2026, 0, 4, 16, 0, 0),
      end: Date.UTC(2026, 0, 5, 16, 0, 0),
    })
    expect(utc8DayKey(range.start)).toBe("2026-01-05")
    expect(utc8DayKey(range.end - 1)).toBe("2026-01-05")
    expect(utc8DayKey(range.end)).toBe("2026-01-06")
    expect(utc8DayRange(range.start)).toEqual(range)
  })

  it("places the boundary timestamps in the right day range", () => {
    const late = Date.UTC(2026, 0, 5, 15, 59, 59, 999)
    const next = Date.UTC(2026, 0, 5, 16, 0, 0)

    expect(utc8DayKey(late)).toBe("2026-01-05")
    expect(utc8DayKey(next)).toBe("2026-01-06")

    const beforeMidnight = utc8DayRange(late)
    const atMidnight = utc8DayRange(next)

    expect(late).toBeGreaterThanOrEqual(beforeMidnight.start)
    expect(late).toBeLessThan(beforeMidnight.end)
    expect(atMidnight.start).toBe(beforeMidnight.end)
  })

  it("is independent of the machine's local timezone", () => {
    // The suite runs with TZ=America/New_York; the key is still UTC+8.
    const timestamp = Date.UTC(2026, 6, 15, 3, 0, 0)

    expect(utc8DayKey(timestamp)).toBe("2026-07-15")
    expect(timestamp + 8 * HOUR).toBeGreaterThan(Date.UTC(2026, 6, 15, 0, 0))
  })
})

describe("daily task completion", () => {
  const NOW = new Date(2026, 9, 21, 12, 0, 0).getTime()
  const base = {
    now: NOW,
    hasDailySession: false,
    hasFreeSession: false,
    hasDictation: false,
    hasChallenge: false,
    noNewWords: false,
  }

  it("lists the three tasks in order", () => {
    expect(DAILY_TASK_IDS).toEqual(["newWords", "dictation", "challenge"])
  })

  it("counts a daily session as task one even while new words remain", () => {
    const tasks = buildDailyTasks({ ...base, hasDailySession: true })

    expect(tasks).toMatchObject({
      day: utc8DayKey(NOW),
      newWords: true,
      dictation: false,
      challenge: false,
      completedCount: 1,
      done: false,
      noNewWords: false,
    })
  })

  it("counts a Random Practice run only when no new words remain", () => {
    const whileOpen = buildDailyTasks({
      ...base,
      hasFreeSession: true,
      noNewWords: false,
    })
    const whenComplete = buildDailyTasks({
      ...base,
      hasFreeSession: true,
      noNewWords: true,
    })

    expect(whileOpen).toMatchObject({
      newWords: false,
      completedCount: 0,
      done: false,
      noNewWords: false,
    })
    expect(whenComplete).toMatchObject({
      newWords: true,
      completedCount: 1,
      done: false,
      noNewWords: true,
    })
  })

  it("counts each other task alone and only completes the day with all three", () => {
    expect(buildDailyTasks({ ...base, hasDictation: true })).toMatchObject({
      dictation: true,
      completedCount: 1,
      done: false,
    })
    expect(buildDailyTasks({ ...base, hasChallenge: true })).toMatchObject({
      challenge: true,
      completedCount: 1,
      done: false,
    })

    const two = buildDailyTasks({
      ...base,
      hasDailySession: true,
      hasDictation: true,
    })

    expect(two.completedCount).toBe(2)
    expect(two.done).toBe(false)

    const all = buildDailyTasks({
      ...base,
      hasDailySession: true,
      hasDictation: true,
      hasChallenge: true,
    })

    expect(all).toMatchObject({
      newWords: true,
      dictation: true,
      challenge: true,
      completedCount: 3,
      done: true,
    })
  })

  it("chooses task one's shortcut route from completion and live pack count", () => {
    expect(taskOneRoute({ noNewWords: false, livePackCount: 3 })).toBe(
      "session",
    )
    expect(taskOneRoute({ noNewWords: false, livePackCount: 1 })).toBe(
      "session",
    )
    expect(taskOneRoute({ noNewWords: true, livePackCount: 1 })).toBe(
      "session",
    )
    expect(taskOneRoute({ noNewWords: true, livePackCount: 0 })).toBe(
      "session",
    )
    expect(taskOneRoute({ noNewWords: true, livePackCount: 2 })).toBe(
      "session-free",
    )
    expect(taskOneRoute({ noNewWords: true, livePackCount: 5 })).toBe(
      "session-free",
    )
  })
})
