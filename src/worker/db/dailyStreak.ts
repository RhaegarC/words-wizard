import type { DailyStreakState } from "../../shared/dailyStreak"
import { advanceDailyStreak } from "../../shared/dailyStreak"
import { buildDailyTasks } from "../../shared/dailyTasks"

import { readDayFacts } from "./dailyTasks"
import { COIN_CENTS } from "../../shared/coins"
import type { D1Database, D1PreparedStatement } from "./d1"

/**
 * Feature 60/72. When an activity is saved, check only that activity's own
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
}

export async function dailyCompletionForActivity(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  current: DailyStreakState,
  activityAt: number,
  activity: ActivityContribution,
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

  if (!tasks.done) return { streakNext: null, awardDay: null }

  const next = advanceDailyStreak(current, tasks.day)
  const changed =
    next.count !== current.count ||
    next.best !== current.best ||
    next.lastDate !== current.lastDate

  return {
    streakNext: changed ? next : null,
    awardDay: tasks.day,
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
  options: { requirePreviousChange?: boolean } = {},
): D1PreparedStatement {
  const guard = options.requirePreviousChange ? " AND changes() = 1" : ""

  return db
    .prepare(
      `UPDATE profiles
          SET daily_streak_count = ?, daily_best_streak = ?,
              daily_last_complete_date = ?
        WHERE user_id = ?${guard}`,
    )
    .bind(next.count, next.best, next.lastDate, oid)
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
  options: { requirePreviousChange?: boolean } = {},
): D1PreparedStatement[] {
  const insert = options.requirePreviousChange
    ? db
        .prepare(
          `INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at)
           SELECT ?, ?, ?, ? WHERE changes() = 1`,
        )
        .bind(oid, day, COIN_CENTS, now)
    : db
        .prepare(
          `INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(oid, day, COIN_CENTS, now)

  return [
    insert,
    db
      .prepare(
        `UPDATE profiles SET coin_cents = coin_cents + ?
          WHERE user_id = ? AND changes() = 1`,
      )
      .bind(COIN_CENTS, oid),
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
      streakUpdateStatement(db, oid, completion.streakNext, options),
    )
  }
  if (completion.awardDay !== null) {
    statements.push(
      ...coinAwardStatements(
        db,
        oid,
        completion.awardDay,
        now,
        options,
      ),
    )
  }

  return statements
}
