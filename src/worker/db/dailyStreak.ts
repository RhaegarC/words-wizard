import type { DailyStreakState } from "../../shared/dailyStreak"
import { advanceDailyStreakWithRepair } from "../../shared/dailyStreak"
import { buildDailyTasks } from "../../shared/dailyTasks"

import { readDayFacts } from "./dailyTasks"
import { COIN_CENTS } from "../../shared/coins"
import type { D1Database, D1PreparedStatement } from "./d1"

/**
 * Feature 60/72/81. When an activity is saved, check only that activity's own
 * UTC+8 day (including the row being saved) for all three daily tasks. If the
 * day is complete, compute the next streak and the coin-award day; callers put
 * the returned statements in the same D1 batch as the activity write.
 */
export interface ActivityContribution {
  daily?: boolean
  free?: boolean
  dictation?: boolean
  challenge?: boolean
}

export interface DailyCompletion {
  readonly streakNext: DailyStreakState | null
  /** Set when the day is fully complete; the unique ledger makes it one coin. */
  readonly awardDay: string | null
  readonly awardCents: number
  /** Feature 81: pre-break streak retained for a same-day Streak Freeze. */
  readonly repairCount: number | null
  readonly repairDay: string | null
}

export async function dailyCompletionForActivity(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  current: DailyStreakState,
  activityAt: number,
  activity: ActivityContribution,
  awardCents: number = COIN_CENTS,
): Promise<DailyCompletion> {
  const facts = await readDayFacts(db, oid, currentTopicId, activityAt)
  const tasks = buildDailyTasks({
    now: activityAt,
    hasDailySession: facts.hasDailySession || activity.daily === true,
    hasFreeSession: facts.hasFreeSession || activity.free === true,
    hasDictation: facts.hasDictation || activity.dictation === true,
    hasChallenge: facts.hasChallenge || activity.challenge === true,
    noNewWords: facts.noNewWords,
  })

  if (!tasks.done) {
    return {
      streakNext: null,
      awardDay: null,
      awardCents,
      repairCount: null,
      repairDay: null,
    }
  }

  const completion = advanceDailyStreakWithRepair(current, tasks.day)
  const next = completion.next
  const changed =
    next.count !== current.count ||
    next.best !== current.best ||
    next.lastDate !== current.lastDate

  return {
    streakNext: changed ? next : null,
    awardDay: tasks.day,
    awardCents,
    repairCount: changed ? completion.repairCount : null,
    repairDay: changed ? completion.repairDay : null,
  }
}

/** Feature 60 compatibility wrapper for callers that only need the streak. */
export async function streakUpdateForActivity(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  current: DailyStreakState,
  activityAt: number,
  activity: ActivityContribution,
): Promise<DailyStreakState | null> {
  return (
    await dailyCompletionForActivity(
      db,
      oid,
      currentTopicId,
      current,
      activityAt,
      activity,
    )
  ).streakNext
}

export function streakUpdateStatement(
  db: D1Database,
  oid: string,
  next: DailyStreakState,
  options: {
    requirePreviousChange?: boolean
    repairCount?: number | null
    repairDay?: string | null
  } = {},
): D1PreparedStatement {
  const guard = options.requirePreviousChange ? " AND changes() = 1" : ""

  return db
    .prepare(
      `UPDATE profiles
          SET daily_streak_count = ?, daily_best_streak = ?,
              daily_last_complete_date = ?, daily_repair_count = ?,
              daily_repair_day = ?
        WHERE user_id = ?${guard}`,
    )
    .bind(
      next.count,
      next.best,
      next.lastDate,
      options.repairCount ?? null,
      options.repairDay ?? null,
      oid,
    )
}

/**
 * The unique `(user_id, day)` ledger insert makes the earning idempotent; the
 * guarded profile increment runs only when that insert actually added a row.
 */
export function coinAwardStatements(
  db: D1Database,
  oid: string,
  day: string,
  now: number,
  options: { requirePreviousChange?: boolean; amountCents?: number } = {},
): D1PreparedStatement[] {
  const amountCents = options.amountCents ?? COIN_CENTS
  const insert = options.requirePreviousChange
    ? db
        .prepare(
          `INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at)
           SELECT ?, ?, ?, ? WHERE changes() = 1`,
        )
        .bind(oid, day, amountCents, now)
    : db
        .prepare(
          `INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(oid, day, amountCents, now)

  return [
    insert,
    db
      .prepare(
        `UPDATE profiles SET coin_cents = coin_cents + ?
          WHERE user_id = ? AND changes() = 1`,
      )
      .bind(amountCents, oid),
  ]
}

export function dailyUpdateStatements(
  db: D1Database,
  oid: string,
  completion: DailyCompletion,
  now: number,
  options: { requirePreviousChange?: boolean } = {},
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = []

  if (completion.streakNext !== null) {
    statements.push(
      streakUpdateStatement(db, oid, completion.streakNext, {
        ...options,
        repairCount: completion.repairCount,
        repairDay: completion.repairDay,
      }),
    )
  }
  if (completion.awardDay !== null) {
    statements.push(
      ...coinAwardStatements(db, oid, completion.awardDay, now, {
        ...options,
        amountCents: completion.awardCents,
      }),
    )
  }

  return statements
}
