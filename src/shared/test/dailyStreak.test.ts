import { describe, expect, it } from "vitest"

import {
  advanceDailyStreak,
  effectiveDailyStreak,
  type DailyStreakState,
} from "../dailyStreak"

function state(
  count: number,
  best: number,
  lastDate: string | null,
): DailyStreakState {
  return { count, best, lastDate }
}

describe("advanceDailyStreak", () => {
  it("starts a run at one when there is no previous complete day", () => {
    expect(advanceDailyStreak(state(0, 0, null), "2026-12-18")).toEqual({
      count: 1,
      best: 1,
      lastDate: "2026-12-18",
    })
  })

  it("adds one for the next UTC+8 calendar day", () => {
    expect(
      advanceDailyStreak(state(3, 5, "2026-12-17"), "2026-12-18"),
    ).toEqual({ count: 4, best: 5, lastDate: "2026-12-18" })
  })

  it("handles month, leap-year and year boundaries as consecutive days", () => {
    expect(
      advanceDailyStreak(state(2, 2, "2026-02-28"), "2026-03-01"),
    ).toMatchObject({ count: 3 })
    expect(
      advanceDailyStreak(state(2, 2, "2028-02-28"), "2028-02-29"),
    ).toMatchObject({ count: 3 })
    expect(
      advanceDailyStreak(state(2, 2, "2028-02-29"), "2028-03-01"),
    ).toMatchObject({ count: 3 })
    expect(
      advanceDailyStreak(state(2, 2, "2025-12-31"), "2026-01-01"),
    ).toMatchObject({ count: 3 })
  })

  it("is idempotent for the same completed day", () => {
    const current = state(4, 6, "2026-12-18")

    expect(advanceDailyStreak(current, "2026-12-18")).toEqual(current)
  })

  it("never rewinds when an earlier day arrives", () => {
    const current = state(4, 6, "2026-12-18")

    expect(advanceDailyStreak(current, "2026-12-17")).toEqual(current)
    expect(advanceDailyStreak(current, "2026-12-10")).toEqual(current)
  })

  it("ignores a completed day earlier than the stored future date", () => {
    const current = state(2, 4, "2026-12-20")

    expect(advanceDailyStreak(current, "2026-12-18")).toEqual(current)
  })

  it("resets to one after a gap and keeps the best streak", () => {
    expect(
      advanceDailyStreak(state(9, 12, "2026-12-15"), "2026-12-18"),
    ).toEqual({ count: 1, best: 12, lastDate: "2026-12-18" })
  })

  it("raises the best streak only when the current count exceeds it", () => {
    expect(
      advanceDailyStreak(state(5, 5, "2026-12-17"), "2026-12-18"),
    ).toEqual({ count: 6, best: 6, lastDate: "2026-12-18" })
    expect(
      advanceDailyStreak(state(5, 9, "2026-12-17"), "2026-12-18"),
    ).toEqual({ count: 6, best: 9, lastDate: "2026-12-18" })
  })
})

describe("effectiveDailyStreak", () => {
  it("shows the current count when the last complete day is today", () => {
    expect(
      effectiveDailyStreak(state(4, 9, "2026-12-18"), "2026-12-18"),
    ).toEqual({ streakCount: 4, bestStreak: 9 })
  })

  it("shows the current count while today is still in progress after yesterday", () => {
    expect(
      effectiveDailyStreak(state(4, 9, "2026-12-17"), "2026-12-18"),
    ).toEqual({ streakCount: 4, bestStreak: 9 })
  })

  it("shows zero current once the last complete day is older than yesterday", () => {
    expect(
      effectiveDailyStreak(state(4, 9, "2026-12-16"), "2026-12-18"),
    ).toEqual({ streakCount: 0, bestStreak: 9 })
  })

  it("shows zero current with no complete day or a future stored date", () => {
    expect(effectiveDailyStreak(state(0, 0, null), "2026-12-18")).toEqual({
      streakCount: 0,
      bestStreak: 0,
    })
    expect(
      effectiveDailyStreak(state(4, 9, "2026-12-19"), "2026-12-18"),
    ).toEqual({ streakCount: 0, bestStreak: 9 })
  })

  it("recognises yesterday across a month and year boundary", () => {
    expect(
      effectiveDailyStreak(state(2, 2, "2025-12-31"), "2026-01-01"),
    ).toEqual({ streakCount: 2, bestStreak: 2 })
    expect(
      effectiveDailyStreak(state(2, 2, "2026-02-28"), "2026-03-01"),
    ).toEqual({ streakCount: 2, bestStreak: 2 })
  })
})
