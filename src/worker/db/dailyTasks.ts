import {
  buildDailyTasks,
  utc8DayRange,
  type DailyTasks,
} from "../../shared/dailyTasks"
import type { D1Database } from "./d1"

/**
 * Feature 59. Read today's derived daily tasks for one owner from the existing
 * activity rows. Nothing is stored; a fresh read always reflects the current
 * rows on the fixed UTC+8 day.
 */
export interface DayFacts {
  hasDailySession: boolean
  hasFreeSession: boolean
  hasDictation: boolean
  hasChallenge: boolean
  noNewWords: boolean
}

/** The existing rows of one UTC+8 day, before the pure completion rule. */
export async function readDayFacts(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  timestamp: number,
): Promise<DayFacts> {
  const { start, end } = utc8DayRange(timestamp)

  const [sessions, dictation, challenge] = await Promise.all([
    db
      .prepare(
        `SELECT DISTINCT kind FROM sessions
          WHERE user_id = ? AND kind IN ('daily', 'free')
            AND finished_at >= ? AND finished_at < ?`,
      )
      .bind(oid, start, end)
      .all<{ kind: string }>(),
    db
      .prepare(
        `SELECT 1 AS present FROM dictation_sessions
          WHERE user_id = ? AND created_at >= ? AND created_at < ?
          LIMIT 1`,
      )
      .bind(oid, start, end)
      .first<{ present: number }>(),
    db
      .prepare(
        `SELECT 1 AS present FROM challenge_sessions
          WHERE user_id = ? AND finished_at >= ? AND finished_at < ?
            AND correct_count + incorrect_count > 0
          LIMIT 1`,
      )
      .bind(oid, start, end)
      .first<{ present: number }>(),
  ])

  const kinds = new Set(sessions.results.map((row) => row.kind))
  let noNewWords = false

  if (currentTopicId !== null) {
    // Same fully-introduced rule as pack completion, restricted to the live
    // packs and live words of the current topic. A missing row here is an
    // unintroduced word, so no row means there are no new words left.
    const missing = await db
      .prepare(
        `SELECT 1 AS present
           FROM packs p
           JOIN topics t ON t.id = p.topic_id
           JOIN pack_words pw ON pw.pack_id = p.id
           JOIN words w ON w.id = pw.word_id
          WHERE p.topic_id = ?
            AND t.archived_at IS NULL
            AND p.archived_at IS NULL
            AND w.archived_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM pack_introductions pi
               WHERE pi.user_id = ?
                 AND pi.pack_id = pw.pack_id
                 AND pi.word_id = pw.word_id
            )
          LIMIT 1`,
      )
      .bind(currentTopicId, oid)
      .first<{ present: number }>()

    noNewWords = missing === null
  }

  return {
    hasDailySession: kinds.has("daily"),
    hasFreeSession: kinds.has("free"),
    noNewWords,
    hasDictation: dictation !== null,
    hasChallenge: challenge !== null,
  }
}

export async function readDailyTasks(
  db: D1Database,
  oid: string,
  currentTopicId: string | null,
  now: number,
): Promise<DailyTasks> {
  const facts = await readDayFacts(db, oid, currentTopicId, now)

  return buildDailyTasks({ now, ...facts })
}
