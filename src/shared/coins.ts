/**
 * Feature 79: coin amounts are stored as integer cents. Decimal coin numbers
 * exist only at the API/UI boundary; all arithmetic and comparisons use cents.
 */

export const COIN_CENTS = 100
export const MAX_COIN_PRICE_COINS = 1_000_000
const MAX_COIN_PRICE_CENTS = MAX_COIN_PRICE_COINS * COIN_CENTS
const DECIMAL_COINS = /^\d+(?:\.\d{1,2})?$/

/**
 * Parse a non-negative coin amount (number or decimal string) with at most
 * two decimal places into exact integer cents, or null when invalid.
 */
function parseDecimalCents(raw: unknown, maxCents: number): number | null {
  let text: string

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null
    text = String(raw)
  } else if (typeof raw === "string") {
    text = raw.trim()
  } else {
    return null
  }

  if (!DECIMAL_COINS.test(text)) return null

  const [wholeText, fractionText = ""] = text.split(".")
  const whole = Number(wholeText)

  if (!Number.isSafeInteger(whole)) return null

  const fraction = Number(fractionText.padEnd(2, "0"))
  const cents = whole * COIN_CENTS + fraction

  if (!Number.isSafeInteger(cents) || cents > maxCents) return null

  return cents
}

export function parseCoinCents(raw: unknown): number | null {
  return parseDecimalCents(raw, MAX_COIN_PRICE_CENTS)
}

/**
 * Parse a balance/display coin amount without the item-price ceiling; the
 * schema allows balances above the maximum shop price.
 */
export function parseCoinAmountCents(raw: unknown): number | null {
  return parseDecimalCents(raw, Number.MAX_SAFE_INTEGER)
}

/** Format integer cents as a trimmed decimal coin string (no trailing zeros). */
export function formatCoinCents(cents: number): string {
  const value = Math.trunc(cents)
  const sign = value < 0 ? "-" : ""
  const abs = Math.abs(value)
  const whole = Math.floor(abs / COIN_CENTS)
  const fraction = abs % COIN_CENTS

  if (fraction === 0) return `${sign}${whole}`

  const fractionText = String(fraction).padStart(2, "0").replace(/0+$/, "")

  return `${sign}${whole}.${fractionText}`
}

/** Convert API/UI decimal coins to the integer cents stored in D1. */
export function coinsToCents(coins: number): number | null {
  return parseCoinCents(coins)
}

/** Convert stored integer cents to the decimal coin number exposed by the API. */
export function centsToCoins(cents: number): number {
  return Number(formatCoinCents(cents))
}

/** Format a decimal API/UI coin number for display. */
export function formatCoins(coins: number): string {
  const cents = parseCoinAmountCents(coins)
  return cents === null ? String(coins) : formatCoinCents(cents)
}
