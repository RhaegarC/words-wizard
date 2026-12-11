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

/** False when another request already inserted this id. */
export async function insertDictation(
  db: D1Database,
  row: DictationRow,
): Promise<boolean> {
  const result = await db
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
    .run()

  return (result.meta?.changes ?? 0) === 1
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
