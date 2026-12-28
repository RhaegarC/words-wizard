import { describe, expect, it } from "vitest"

import {
  BOOST_DAYS,
  boostExpiryDay,
  boostWindowFor,
  coinAwardCents,
  doubleXpAmount,
  isDoubleCoinActive,
  isDoubleXpActive,
} from "../boosts"

const HOUR = 3_600_000
const DAY = 86_400_000

describe("boost windows", () => {
  it("opens now and lasts seven UTC+8 calendar days including today", () => {
    // 2026-12-19 08:00 UTC+8.
    const now = Date.UTC(2026, 11, 19, 0, 0, 0)
    const window = boostWindowFor(now)

    expect(BOOST_DAYS).toBe(7)
    expect(window.from).toBe(now)
    // End of 2026-12-19 UTC+8 is 16:00 UTC; plus six days.
    expect(window.until).toBe(Date.UTC(2026, 11, 25, 16, 0, 0))
    expect(boostExpiryDay(window.until)).toBe("2026-12-25")
  })

  it("treats the until boundary as expired and the from boundary as active", () => {
    const from = 1_000
    const until = 10_000
    const profile = { doubleXpFrom: from, doubleXpUntil: until }

    expect(isDoubleXpActive(profile, from)).toBe(true)
    expect(isDoubleXpActive(profile, until - 1)).toBe(true)
    expect(isDoubleXpActive(profile, until)).toBe(false)
    expect(isDoubleXpActive(profile, from - 1)).toBe(false)
    expect(isDoubleCoinActive({ doubleCoinFrom: 0, doubleCoinUntil: until }, 5)).toBe(
      true,
    )
  })

  it("doubles total XP and daily coin awards only inside their windows", () => {
    const now = Date.UTC(2026, 11, 19, 0, 0, 0)
    const window = boostWindowFor(now)
    const profile = {
      doubleXpFrom: window.from,
      doubleXpUntil: window.until,
      doubleCoinFrom: window.from,
      doubleCoinUntil: window.until,
    }

    expect(doubleXpAmount(7, profile, now)).toBe(14)
    expect(doubleXpAmount(7, profile, window.until)).toBe(7)
    expect(coinAwardCents(profile, now)).toBe(200)
    expect(coinAwardCents(profile, window.until + HOUR)).toBe(100)
    expect(coinAwardCents({}, now)).toBe(100)
    expect(boostWindowFor(now + DAY).from).toBe(now + DAY)
  })
})
