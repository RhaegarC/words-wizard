import { describe, expect, it } from "vitest"

import {
  COIN_CENTS,
  MAX_COIN_PRICE_COINS,
  centsToCoins,
  formatCoinCents,
  formatCoins,
  parseCoinAmountCents,
  parseCoinCents,
} from "../coins"

describe("coin cents", () => {
  it("parses decimals and strings with up to two decimal places exactly", () => {
    expect(COIN_CENTS).toBe(100)
    expect(MAX_COIN_PRICE_COINS).toBe(1_000_000)
    expect(parseCoinCents(0)).toBe(0)
    expect(parseCoinCents(0.01)).toBe(1)
    expect(parseCoinCents(1)).toBe(100)
    expect(parseCoinCents(1.5)).toBe(150)
    expect(parseCoinCents(2.75)).toBe(275)
    expect(parseCoinCents("1.50")).toBe(150)
    expect(parseCoinCents(" 2.75 ")).toBe(275)
    expect(parseCoinCents(MAX_COIN_PRICE_COINS)).toBe(100_000_000)
  })

  it("rejects negatives, non-finite values, over-precision and over-max values", () => {
    for (const value of [
      -1,
      -0.01,
      1.234,
      "1.234",
      "1e3",
      1e-7,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      MAX_COIN_PRICE_COINS + 0.01,
      "1000000.01",
      "",
      " ",
      "abc",
      null,
      undefined,
      {},
      [],
      true,
    ]) {
      expect(parseCoinCents(value), JSON.stringify(value)).toBeNull()
    }
  })

  it("formats cents as trimmed decimal coin amounts", () => {
    expect(formatCoinCents(0)).toBe("0")
    expect(formatCoinCents(1)).toBe("0.01")
    expect(formatCoinCents(100)).toBe("1")
    expect(formatCoinCents(110)).toBe("1.1")
    expect(formatCoinCents(150)).toBe("1.5")
    expect(formatCoinCents(275)).toBe("2.75")
    expect(formatCoinCents(105)).toBe("1.05")
    expect(formatCoinCents(100_000_000)).toBe("1000000")
    expect(formatCoins(1.5)).toBe("1.5")
    expect(formatCoins(2.75)).toBe("2.75")
    expect(formatCoins(1)).toBe("1")
    expect(formatCoins(1_000_000.01)).toBe("1000000.01")
    expect(parseCoinAmountCents(1_000_000.01)).toBe(100_000_001)
    expect(parseCoinAmountCents(1.234)).toBeNull()
    expect(centsToCoins(275)).toBe(2.75)
    expect(centsToCoins(100)).toBe(1)
  })
})
