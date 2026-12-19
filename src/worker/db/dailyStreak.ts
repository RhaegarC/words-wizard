import type { DailyStreakState } from "../../shared/dailyStreak"
import { advanceDailyStreak } from "../../shared/dailyStreak"
import { buildDailyTasks } from "../../shared/dailyTasks"

import { readDayFacts } from "./dailyTasks"
import type { D1Database, D1PreparedStatement } from "./d1"

/**
 * Feature 60. When an activity is saved, check only that activity's own UTC+8
 * day (including the row being saved) for all three daily tasks. If the day
 * is complete, compute the next streak with the pure helper; the caller puts
 * the returned update statement in the same D1 batch as the activity write.
 */
export interface ActivityContribution {
  daily?: boolean
  free?: boolean
  dictation?: boolean
  challenge?: boolean
}

export async function streakUpdateForActivity(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  current: DailyStreakState,
  activityAt: number,
  activity: ActivityContribution,
): Promise<DailyStreakState | null> {
  const facts = await readDayFacts(db, oid, currentTopicId, activityAt)
  const tasks = buildDailyTasks({
    now: activityAt,
    hasDailySession: facts.hasDailySession || activity.daily === true,
    hasFreeSession: facts.hasFreeSession || activity.free === true,
    hasDictation: facts.hasDictation || activity.dictation === true,
    hasChallenge: facts.hasChallenge || activity.challenge === true,
    noNewWords: facts.noNewWords,
  })

  if (!tasks.done) return null

  const next = advanceDailyStreak(current, tasks.day)

  return next.count === current.count &&
    next.best === current.best &&
    next.lastDate === current.lastDate
    ? null
    : next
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
