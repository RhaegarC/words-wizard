import { COIN_CENTS } from "./coins"
import { utc8DayKey, utc8DayRange } from "./dailyTasks"

/** Feature 81: boost windows are seven UTC+8 calendar days including today. */
export const BOOST_DAYS = 7
const DAY_MS = 86_400_000

export interface BoostWindowFields {
  readonly doubleXpFrom?: number | null
  readonly doubleXpUntil?: number | null
  readonly doubleCoinFrom?: number | null
  readonly doubleCoinUntil?: number | null
}

export interface BoostWindow {
  readonly from: number
  readonly until: number
}

/** The window activated at `now`: from now through the end of the seventh day. */
export function boostWindowFor(now: number): BoostWindow {
  return {
    from: now,
    until: utc8DayRange(now).end + (BOOST_DAYS - 1) * DAY_MS,
  }
}

export function isBoostActive(
  from: number | null | undefined,
  until: number | null | undefined,
  at: number,
): boolean {
  return (
    typeof from === "number" &&
    typeof until === "number" &&
    at >= from &&
    at < until
  )
}

export function isDoubleXpActive(
  profile: Pick<BoostWindowFields, "doubleXpFrom" | "doubleXpUntil">,
  at: number,
): boolean {
  return isBoostActive(profile.doubleXpFrom, profile.doubleXpUntil, at)
}

export function isDoubleCoinActive(
  profile: Pick<BoostWindowFields, "doubleCoinFrom" | "doubleCoinUntil">,
  at: number,
): boolean {
  return isBoostActive(profile.doubleCoinFrom, profile.doubleCoinUntil, at)
}

/** Double XP applies to the total answer + completion + mastery XP. */
export function doubleXpAmount(
  xp: number,
  profile: Pick<BoostWindowFields, "doubleXpFrom" | "doubleXpUntil">,
  at: number,
): number {
  return isDoubleXpActive(profile, at) ? xp * 2 : xp
}

/** A completed daily-task day awards 100 cents, or 200 while Double Coins is active. */
export function coinAwardCents(
  profile: Pick<BoostWindowFields, "doubleCoinFrom" | "doubleCoinUntil">,
  at: number,
): number {
  return isDoubleCoinActive(profile, at) ? COIN_CENTS * 2 : COIN_CENTS
}

/** The last UTC+8 day the boost is active, `YYYY-MM-DD`. */
export function boostExpiryDay(until: number): string {
  return utc8DayKey(until - 1)
}
