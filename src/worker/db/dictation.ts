import type { DictationCursor, DictationProfile } from "../../shared/dictation"
import { dailyUpdateStatements, type DailyCompletion } from "./dailyStreak"
import type { D1Database } from "./d1"

export interface DictationRow {
  id: string
  user_id: string
  topic_id: string
  topic_title: string
  topic_title_zh: string
  words: string
  photo_key: string
  photo_type: string
  photo_bytes: number
  created_at: number
}

const COLUMNS = `id, user_id, topic_id, topic_title, topic_title_zh, words,
  photo_key, photo_type, photo_bytes, created_at`

export async function readDictation(
  db: D1Database,
  id: string,
): Promise<DictationRow | null> {
  return db
    .prepare(`SELECT ${COLUMNS} FROM dictation_sessions WHERE id = ?`)
    .bind(id)
    .first<DictationRow>()
}

/**
 * False when another request already inserted this id. A successful insert
 * carries the daily-task streak update in the same batch; `changes() = 1`
 * keeps a concurrent duplicate insert from advancing the streak.
 */
export async function insertDictation(
  db: D1Database,
  row: DictationRow,
  completion: DailyCompletion | null = null,
  xpEarned = 0,
): Promise<boolean> {
  const insert = db
    .prepare(
      `INSERT INTO dictation_sessions (${COLUMNS})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(
      row.id,
      row.user_id,
      row.topic_id,
      row.topic_title,
      row.topic_title_zh,
      row.words,
      row.photo_key,
      row.photo_type,
      row.photo_bytes,
      row.created_at,
    )

  const statements = [insert]

  if (xpEarned > 0) {
    // First statement after the insert: changes() is 1 only for a new record,
    // so a retry of the same id never credits the reward twice.
    statements.push(
      db
        .prepare(
          "UPDATE profiles SET xp = xp + ? WHERE user_id = ? AND changes() = 1",
        )
        .bind(xpEarned, row.user_id),
    )
  }

  if (completion !== null) {
    statements.push(
      ...dailyUpdateStatements(db, row.user_id, completion, row.created_at, {
        requirePreviousChange: true,
      }),
    )
  }

  if (statements.length === 1) {
    const result = await insert.run()
    return (result.meta?.changes ?? 0) === 1
  }

  const results = await db.batch(statements)
  return (results[0]?.meta?.changes ?? 0) === 1
}

export interface DictationListRow extends DictationRow {
  word_count: number
}

export interface DictationListResult {
  readonly rows: DictationListRow[]
  readonly nextCursor: DictationCursor | null
}

/**
 * The owner's records, newest first, one page. The cursor is the last row's
 * `(created_at, id)`; the query asks for one extra row to know whether another
 * page exists.
 */
export async function listDictations(
  db: D1Database,
  userId: string,
  limit: number,
  before: DictationCursor | null,
): Promise<DictationListResult> {
  const filter =
    before === null
      ? ""
      : "AND (created_at < ? OR (created_at = ? AND id < ?))"
  const statement = db
    .prepare(
      `SELECT ${COLUMNS}, json_array_length(words) AS word_count
         FROM dictation_sessions
        WHERE user_id = ? ${filter}
        ORDER BY created_at DESC, id DESC
        LIMIT ?`,
    )
    .bind(
      userId,
      ...(before === null ? [] : [before.createdAt, before.createdAt, before.id]),
      limit + 1,
    )
  const { results } = await statement.all<DictationListRow>()
  const rows = results.slice(0, limit)
  const last = rows[rows.length - 1]

  return {
    rows,
    nextCursor:
      results.length > limit && last !== undefined
        ? { createdAt: last.created_at, id: last.id }
        : null,
  }
}

export async function readDictationForUser(
  db: D1Database,
  userId: string,
  id: string,
): Promise<DictationRow | null> {
  return db
    .prepare(
      `SELECT ${COLUMNS} FROM dictation_sessions
        WHERE user_id = ? AND id = ?`,
    )
    .bind(userId, id)
    .first<DictationRow>()
}

/** Deletes the row first and returns its photo key for the best-effort delete. */
export async function deleteDictationForUser(
  db: D1Database,
  userId: string,
  id: string,
): Promise<string | null> {
  const row = await readDictationForUser(db, userId, id)

  if (row === null) return null

  const result = await db
    .prepare("DELETE FROM dictation_sessions WHERE user_id = ? AND id = ?")
    .bind(userId, id)
    .run()

  return (result.meta?.changes ?? 0) === 1 ? row.photo_key : null
}

/** Case-insensitive character-name search for the staff directory. */
export async function searchDictationProfiles(
  db: D1Database,
  query: string,
  limit: number,
): Promise<DictationProfile[]> {
  const escaped = query
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
  const { results } = await db
    .prepare(
      `SELECT p.user_id AS oid, p.character_name, p.created_at,
              u.last_seen_at
         FROM profiles p
         JOIN users u ON u.oid = p.user_id
        WHERE p.character_name LIKE ? ESCAPE '\\' COLLATE NOCASE
        ORDER BY p.character_name COLLATE NOCASE
        LIMIT ?`,
    )
    .bind(`%${escaped}%`, limit)
    .all<{
      oid: string
      character_name: string
      created_at: number
      last_seen_at: number
    }>()

  return results.map((row) => ({
    oid: row.oid,
    name: row.character_name,
    characterName: row.character_name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
  }))
}

/** The subset of `wordIds` that has a progress row for this identity. */
export async function learnedWordIds(
  db: D1Database,
  oid: string,
  wordIds: readonly string[],
): Promise<Set<string>> {
  if (wordIds.length === 0) {
    return new Set()
  }

  const placeholders = wordIds.map(() => "?").join(", ")
  const rows = await db
    .prepare(
      `SELECT word_id FROM progress
        WHERE user_id = ? AND word_id IN (${placeholders})`,
    )
    .bind(oid, ...wordIds)
    .all<{ word_id: string }>()

  return new Set(rows.results.map((row) => row.word_id))
}
