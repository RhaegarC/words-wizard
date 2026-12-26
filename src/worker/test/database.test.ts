import { spawnSync, type SpawnSyncReturns } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { afterAll, beforeAll, describe, expect, it } from "vitest"

/**
 * Database tier: the real local D1 engine behind `wrangler d1`.
 *
 * The migration set is applied once for the run and every assertion is
 * row-scoped to ids this file writes. Skip-vs-fail is not a distinction here:
 * the engine is local and always reachable, so a migration that will not apply
 * or a constraint that does not fire is a failure.
 */

const srcRoot = fileURLToPath(new URL("../..", import.meta.url))
const wranglerBin = join(
  srcRoot,
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
)
const workerConfig = join(srcRoot, "worker", "wrangler.jsonc")

const TIMEOUT = 60_000

let persistDir: string

function wrangler(args: readonly string[]): SpawnSyncReturns<string> {
  return spawnSync(
    process.execPath,
    [
      wranglerBin,
      ...args,
      "--local",
      "--persist-to",
      persistDir,
      "--config",
      workerConfig,
    ],
    {
      cwd: srcRoot,
      env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
      encoding: "utf8",
    },
  )
}

function migrate(): SpawnSyncReturns<string> {
  return wrangler(["d1", "migrations", "apply", "DB"])
}

function execute(sql: string): SpawnSyncReturns<string> {
  return wrangler(["d1", "execute", "DB", "--command", sql, "--json"])
}

function output(result: SpawnSyncReturns<string>): string {
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`
}

function query<T>(sql: string): T[] {
  const result = execute(sql)

  if (result.status !== 0) {
    throw new Error(`d1 execute failed\n${output(result)}`)
  }

  const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
  const parsed = JSON.parse(json) as Array<{ results: T[] }>

  return parsed[0]?.results ?? []
}

/**
 * A refused write. Wrangler versions differ on whether a constraint violation
 * exits non-zero, so the claim is the one that matters: the engine reports a
 * constraint failure and the row is not there.
 */
function expectRefused(sql: string, rowCheck: string): void {
  const result = execute(sql)
  const text = output(result)

  expect(`${result.status === 0 ? "ok" : "failed"} ${text}`).toMatch(
    /constraint failed/i,
  )
  expect(query<{ present: number }>(rowCheck)[0]?.present).toBe(0)
}

function topicInsert(id: string, sortOrder = 1): string {
  return `INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at) VALUES ('${id}', 'T', 'T', '🔤', 'd', 'd', ${sortOrder}, 0, 0);`
}

function packInsert(id: string, topicId: string, sortOrder = 1): string {
  return `INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at) VALUES ('${id}', '${topicId}', 'P', 'P', ${sortOrder}, 0, 0);`
}

function wordInsert(
  id: string,
  overrides: Partial<{
    text: string
    level: number
    examples: string
    tags: string
    archivedAt: number | null
  }> = {},
): string {
  const text = overrides.text ?? id
  const level = overrides.level ?? 1
  const examples = overrides.examples ?? '[{"en":"It works.","zh":"它有用。"}]'
  const tags = overrides.tags ?? "[]"
  const archivedAt =
    overrides.archivedAt === undefined || overrides.archivedAt === null
      ? "NULL"
      : String(overrides.archivedAt)

  return `INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES ('${id}', '${text}', '/x/', 'noun', 'm', 'm', 'd', 'd', '${examples}', NULL, NULL, ${level}, '${tags}', 0, 0, ${archivedAt});`
}

beforeAll(() => {
  persistDir = mkdtempSync(join(tmpdir(), "words-wizard-d1-"))

  const result = migrate()

  if (result.status !== 0) {
    throw new Error(`migrations apply failed\n${output(result)}`)
  }
}, 120_000)

afterAll(() => {
  rmSync(persistDir, { recursive: true, force: true })
})

describe("migrations", () => {
  it(
    "creates the content tables and the indexes the model declares",
    () => {
      const tables = query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      ).map((row) => row.name)

      for (const table of [
        "avatar_stages",
        "avatars",
        "content_meta",
        "pack_words",
        "packs",
        "topics",
        "words",
      ]) {
        expect(tables).toContain(table)
      }

      expect(tables).not.toContain("word_topics")
      expect(tables).not.toContain("word_examples")
      expect(tables).not.toContain("artwork")

      const indexes = query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index'",
      ).map((row) => row.name)

      expect(indexes).toEqual(
        expect.arrayContaining([
          "words_text_nocase",
          "packs_topic",
          "pack_words_pack_word",
          "pack_words_word",
        ]),
      )
    },
    TIMEOUT,
  )

  it(
    "seeds content_meta, eight avatars, and five stages each",
    () => {
      const meta = query<{
        schema_version: number
        dataset: string
        content_version: string
      }>("SELECT schema_version, dataset, content_version FROM content_meta")

      expect(meta).toEqual([
        { schema_version: 1, dataset: "dev", content_version: "0.3.0" },
      ])

      expect(
        query<{ count: number }>("SELECT COUNT(*) AS count FROM avatars")[0]
          ?.count,
      ).toBe(8)
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM avatar_stages",
        )[0]?.count,
      ).toBe(40)
    },
    TIMEOUT,
  )

  it(
    "re-applies the set as a no-op",
    () => {
      const result = migrate()

      expect(result.status).toBe(0)
      expect(output(result)).toMatch(/no migrations to apply/i)
      expect(
        query<{ count: number }>("SELECT COUNT(*) AS count FROM avatars")[0]
          ?.count,
      ).toBe(8)
    },
    TIMEOUT,
  )
})

describe("content_meta", () => {
  it(
    "refuses a second meta row",
    () => {
      expectRefused(
        "INSERT INTO content_meta (id, schema_version, dataset, content_version) VALUES (2, 1, 'dev', 'extra');",
        "SELECT COUNT(*) AS present FROM content_meta WHERE id = 2",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a dataset outside dev and final",
    () => {
      expectRefused(
        "UPDATE content_meta SET dataset = 'staging' WHERE id = 1;",
        "SELECT COUNT(*) AS present FROM content_meta WHERE dataset = 'staging'",
      )
    },
    TIMEOUT,
  )
})

describe("words", () => {
  it(
    "round-trips a row and re-reads it in a fresh command",
    () => {
      execute(wordInsert("db-word-roundtrip", { text: "roundtrip" }))

      expect(
        query<{ id: string; text: string; level: number }>(
          "SELECT id, text, level FROM words WHERE id = 'db-word-roundtrip'",
        ),
      ).toEqual([{ id: "db-word-roundtrip", text: "roundtrip", level: 1 }])
    },
    TIMEOUT,
  )

  it(
    "refuses a level outside 1, 2, or 3",
    () => {
      expectRefused(
        wordInsert("db-word-level", { level: 4 }),
        "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-level'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses examples that are not JSON",
    () => {
      expectRefused(
        wordInsert("db-word-examples", { examples: "not json" }),
        "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-examples'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses tags that are not JSON",
    () => {
      expectRefused(
        wordInsert("db-word-tags", { tags: "{" }),
        "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-tags'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a headword that differs only in case",
    () => {
      execute(wordInsert("db-word-case-a", { text: "Alpha" }))

      expectRefused(
        wordInsert("db-word-case-b", { text: "alpha" }),
        "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-case-b'",
      )
    },
    TIMEOUT,
  )

  it(
    "keeps an archived word as a row",
    () => {
      execute(wordInsert("db-word-archived", { archivedAt: 1 }))

      expect(
        query<{ archived_at: number }>(
          "SELECT archived_at FROM words WHERE id = 'db-word-archived'",
        ),
      ).toEqual([{ archived_at: 1 }])
    },
    TIMEOUT,
  )
})

function userInsert(oid: string): string {
  return `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('${oid}', 0, 0);`
}

function profileInsert(
  oid: string,
  overrides: Partial<{
    locale: string
    xp: number
    currentTopicId: string | null
  }> = {},
): string {
  const locale = overrides.locale ?? "en"
  const xp = overrides.xp ?? 0
  const topic = overrides.currentTopicId ?? null

  return `INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale)
VALUES ('${oid}', 'Hero', 'alex', ${
    topic === null ? "NULL" : `'${topic}'`
  }, ${xp}, 0, 0, 0, 0, 0, NULL, NULL, '${locale}');`
}

function progressInsert(
  oid: string,
  wordId: string,
  overrides: Partial<{ status: string; strength: number }> = {},
): string {
  const status = overrides.status ?? "learning"
  const strength = overrides.strength ?? 0.5

  return `INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded)
VALUES ('${oid}', '${wordId}', '${status}', ${strength}, 0, 0, 0, 0, 0, 0);`
}

function sessionInsert(oid: string, id: string, kind = "daily"): string {
  return `INSERT INTO sessions (id, user_id, kind, local_date, content_version, xp_earned, finished_at, created_at)
VALUES ('${id}', '${oid}', '${kind}', '2026-10-30', '0.3.0', 0, 0, 0);`
}

describe("user tables", () => {
  it(
    "creates the thirteen user tables",
    () => {
      const tables = query<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      ).map((row) => row.name)

      for (const table of [
        "buddies",
        "challenge_sessions",
        "dictation_sessions",
        "exam_attempts",
        "metric_events",
        "metrics",
        "pack_introductions",
        "profiles",
        "progress",
        "session_metrics",
        "sessions",
        "topic_exam_progress",
        "users",
      ]) {
        expect(tables).toContain(table)
      }
    },
    TIMEOUT,
  )

  it(
    "defaults daily-task streak columns and drops the old streak columns",
    () => {
      execute(userInsert("db-user-streak-default"))
      execute(
        `INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, last_monthly_review_at, locale)
VALUES ('db-user-streak-default', 'Hero', 'alex', NULL, 0, 0, 0, 0, NULL, 'en');`,
      )

      const row = query<{
        daily_streak_count: number
        daily_best_streak: number
        daily_last_complete_date: string | null
      }>(
        "SELECT daily_streak_count, daily_best_streak, daily_last_complete_date FROM profiles WHERE user_id = 'db-user-streak-default'",
      )[0]
      expect(row).toEqual({
        daily_streak_count: 0,
        daily_best_streak: 0,
        daily_last_complete_date: null,
      })

      const columns = query<{ name: string }>(
        "PRAGMA table_info(profiles)",
      ).map((column) => column.name)
      expect(columns).not.toContain("streak_count")
      expect(columns).not.toContain("best_streak")
      expect(columns).not.toContain("last_streak_date")
      expect(columns).toContain("daily_streak_count")
      expect(columns).toContain("daily_best_streak")
      expect(columns).toContain("daily_last_complete_date")
    },
    TIMEOUT,
  )

  it(
    "defaults topic status to active and stores draft words with nullable fields",
    () => {
      execute(topicInsert("db-draft-topic"))
      expect(
        query<{ status: string }>(
          "SELECT status FROM topics WHERE id = 'db-draft-topic'",
        )[0]?.status,
      ).toBe("active")

      execute(
        "UPDATE topics SET status = 'draft' WHERE id = 'db-draft-topic'",
      )
      expect(
        query<{ status: string }>(
          "SELECT status FROM topics WHERE id = 'db-draft-topic'",
        )[0]?.status,
      ).toBe("draft")

      const bad = execute(
        "UPDATE topics SET status = 'bogus' WHERE id = 'db-draft-topic'",
      )
      expect(output(bad)).toMatch(/constraint failed/i)
      expect(
        query<{ status: string }>(
          "SELECT status FROM topics WHERE id = 'db-draft-topic'",
        )[0]?.status,
      ).toBe("draft")

      execute(
        "INSERT INTO words (id, text, created_at, updated_at) VALUES ('db-draft-word', 'draftword', 0, 0);",
      )
      expect(
        query<{
          level: number
          phonetic: string | null
          examples: string | null
          tags: string | null
          emoji: string | null
        }>(
          "SELECT level, phonetic, examples, tags, emoji FROM words WHERE id = 'db-draft-word'",
        )[0],
      ).toEqual({
        level: 1,
        phonetic: null,
        examples: null,
        tags: null,
        emoji: null,
      })
    },
    TIMEOUT,
  )

  it(
    "allows duplicate buddy avatars, refuses a negative fed XP and cascades buddies",
    () => {
      execute(userInsert("db-user-buddy"))
      execute(profileInsert("db-user-buddy"))
      execute(
        "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('db-buddy-1', 'db-user-buddy', 'alex', 'Hero', 0, 0, NULL);",
      )
      execute(
        "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('db-buddy-2', 'db-user-buddy', 'alex', 'Hero', 0, 1, NULL);",
      )

      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM buddies WHERE user_id = 'db-user-buddy' AND avatar_id = 'alex'",
        )[0]?.present,
      ).toBe(2)
      expectRefused(
        "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('db-buddy-3', 'db-user-buddy', 'cody', NULL, -1, 0, NULL);",
        "SELECT COUNT(*) AS present FROM buddies WHERE id = 'db-buddy-3'",
      )

      execute("DELETE FROM users WHERE oid = 'db-user-buddy';")

      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM buddies WHERE user_id = 'db-user-buddy'",
        )[0]?.present,
      ).toBe(0)
    },
    TIMEOUT,
  )

  it(
    "refuses a profile with no user row",
    () => {
      expectRefused(
        profileInsert("db-orphan-profile"),
        "SELECT COUNT(*) AS present FROM profiles WHERE user_id = 'db-orphan-profile'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a locale outside en and zh",
    () => {
      execute(userInsert("db-user-locale"))

      expectRefused(
        profileInsert("db-user-locale", { locale: "fr" }),
        "SELECT COUNT(*) AS present FROM profiles WHERE user_id = 'db-user-locale'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a progress status or strength outside the declared range",
    () => {
      execute(userInsert("db-user-progress"))
      execute(wordInsert("db-word-progress"))

      expectRefused(
        progressInsert("db-user-progress", "db-word-progress", {
          status: "started",
        }),
        "SELECT COUNT(*) AS present FROM progress WHERE user_id = 'db-user-progress' AND status = 'started'",
      )
      expectRefused(
        progressInsert("db-user-progress", "db-word-progress", {
          strength: 1.1,
        }),
        "SELECT COUNT(*) AS present FROM progress WHERE user_id = 'db-user-progress' AND strength > 1",
      )
      expectRefused(
        progressInsert("db-user-progress", "db-word-progress", {
          strength: -0.1,
        }),
        "SELECT COUNT(*) AS present FROM progress WHERE user_id = 'db-user-progress' AND strength < 0",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses progress whose word does not exist",
    () => {
      execute(userInsert("db-user-word-fk"))

      expectRefused(
        progressInsert("db-user-word-fk", "db-word-missing"),
        "SELECT COUNT(*) AS present FROM progress WHERE user_id = 'db-user-word-fk'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a session kind outside daily, monthly and free",
    () => {
      execute(userInsert("db-user-kind"))
      execute(sessionInsert("db-user-kind", "db-session-ok"))
      execute(sessionInsert("db-user-kind", "db-session-free", "free"))

      expectRefused(
        sessionInsert("db-user-kind", "db-session-bad", "weekly"),
        "SELECT COUNT(*) AS present FROM sessions WHERE id = 'db-session-bad'",
      )
    },
    TIMEOUT,
  )

  it(
    "accepts the exam tables and enforces their checks",
    () => {
      execute(userInsert("db-user-exam"))
      execute(topicInsert("db-topic-exam"))
      execute(topicInsert("db-topic-exam-bad"))

      execute(
        `INSERT INTO topic_exam_progress (user_id, topic_id, passed_parts, part_count, content_version, attempts, last_attempt_at, completed_at, updated_at)
         VALUES ('db-user-exam', 'db-topic-exam', 1, 2, 'v', 1, 0, NULL, 0);`,
      )

      expectRefused(
        `INSERT INTO topic_exam_progress (user_id, topic_id, passed_parts, part_count, content_version, attempts, last_attempt_at, completed_at, updated_at)
         VALUES ('db-user-exam', 'db-topic-exam-bad', 3, 2, 'v', 1, 0, NULL, 0);`,
        "SELECT COUNT(*) AS present FROM topic_exam_progress WHERE topic_id = 'db-topic-exam-bad'",
      )
      expectRefused(
        `INSERT INTO topic_exam_progress (user_id, topic_id, passed_parts, part_count, content_version, attempts, last_attempt_at, completed_at, updated_at)
         VALUES ('db-user-exam', 'db-topic-exam-bad', 0, 0, 'v', 1, 0, NULL, 0);`,
        "SELECT COUNT(*) AS present FROM topic_exam_progress WHERE topic_id = 'db-topic-exam-bad'",
      )

      execute(
        `INSERT INTO exam_attempts (user_id, attempt_id, topic_id, part_index, passed, missed_word_id, at)
         VALUES ('db-user-exam', 'db-attempt-ok', 'db-topic-exam', 0, 1, NULL, 0);`,
      )
      expectRefused(
        `INSERT INTO exam_attempts (user_id, attempt_id, topic_id, part_index, passed, missed_word_id, at)
         VALUES ('db-user-exam', 'db-attempt-bad', 'db-topic-exam', 0, 2, NULL, 0);`,
        "SELECT COUNT(*) AS present FROM exam_attempts WHERE attempt_id = 'db-attempt-bad'",
      )
    },
    TIMEOUT,
  )

  it(
    "cascades exam rows from the user",
    () => {
      execute(userInsert("db-user-exam-cascade"))
      execute(topicInsert("db-topic-exam-cascade"))
      execute(
        `INSERT INTO topic_exam_progress (user_id, topic_id, passed_parts, part_count, content_version, attempts, last_attempt_at, completed_at, updated_at)
         VALUES ('db-user-exam-cascade', 'db-topic-exam-cascade', 0, 1, 'v', 1, 0, NULL, 0);`,
      )
      execute(
        `INSERT INTO exam_attempts (user_id, attempt_id, topic_id, part_index, passed, missed_word_id, at)
         VALUES ('db-user-exam-cascade', 'db-attempt-cascade', 'db-topic-exam-cascade', 0, 0, NULL, 0);`,
      )
      execute("DELETE FROM users WHERE oid = 'db-user-exam-cascade';")

      expect(
        query<{ n: number }>(
          "SELECT COUNT(*) AS n FROM topic_exam_progress WHERE user_id = 'db-user-exam-cascade'",
        )[0]?.n,
      ).toBe(0)
      expect(
        query<{ n: number }>(
          "SELECT COUNT(*) AS n FROM exam_attempts WHERE user_id = 'db-user-exam-cascade'",
        )[0]?.n,
      ).toBe(0)
    },
    TIMEOUT,
  )

  it(
    "refuses session_metrics without the composite session key",
    () => {
      execute(userInsert("db-user-session-metric"))

      expectRefused(
        "INSERT INTO session_metrics (user_id, session_id, name, delta) VALUES ('db-user-session-metric', 'db-session-missing', 'session.completed', 1);",
        "SELECT COUNT(*) AS present FROM session_metrics WHERE user_id = 'db-user-session-metric'",
      )
    },
    TIMEOUT,
  )

  it(
    "accepts dictation rows and enforces their checks",
    () => {
      execute(userInsert("db-user-dictation"))
      execute(
        `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
         VALUES ('db-dictation-ok', 'db-user-dictation', 't', 'T', 'T', '[]', 'dictation/db-user-dictation/db-dictation-ok', 'image/png', 1, 0);`,
      )
      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM dictation_sessions WHERE id = 'db-dictation-ok'",
        )[0]?.present,
      ).toBe(1)

      expectRefused(
        `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
         VALUES ('db-dictation-type', 'db-user-dictation', 't', 'T', 'T', '[]', 'dictation/db-user-dictation/db-dictation-type', 'image/gif', 1, 0);`,
        "SELECT COUNT(*) AS present FROM dictation_sessions WHERE id = 'db-dictation-type'",
      )
      expectRefused(
        `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
         VALUES ('db-dictation-empty', 'db-user-dictation', 't', 'T', 'T', '[]', 'dictation/db-user-dictation/db-dictation-empty', 'image/png', 0, 0);`,
        "SELECT COUNT(*) AS present FROM dictation_sessions WHERE id = 'db-dictation-empty'",
      )
    },
    TIMEOUT,
  )

  it(
    "accepts the challenge session kind and enforces challenge checks",
    () => {
      execute(userInsert("db-user-challenge"))
      execute(sessionInsert("db-user-challenge", "db-challenge-ok", "challenge"))
      execute(
        `INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
         VALUES ('db-challenge-ok', 'db-user-challenge', 2, 1, 60, 0, 60000);`,
      )
      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM challenge_sessions WHERE id = 'db-challenge-ok'",
        )[0]?.present,
      ).toBe(1)

      expectRefused(
        `INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
         VALUES ('db-challenge-correct', 'db-user-challenge', -1, 0, 60, 0, 60000);`,
        "SELECT COUNT(*) AS present FROM challenge_sessions WHERE id = 'db-challenge-correct'",
      )
      expectRefused(
        `INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
         VALUES ('db-challenge-incorrect', 'db-user-challenge', 0, -1, 60, 0, 60000);`,
        "SELECT COUNT(*) AS present FROM challenge_sessions WHERE id = 'db-challenge-incorrect'",
      )
      expectRefused(
        `INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
         VALUES ('db-challenge-duration', 'db-user-challenge', 0, 0, -1, 0, 60000);`,
        "SELECT COUNT(*) AS present FROM challenge_sessions WHERE id = 'db-challenge-duration'",
      )
      expectRefused(
        sessionInsert("db-user-challenge", "db-challenge-bad-kind", "weekly"),
        "SELECT COUNT(*) AS present FROM sessions WHERE id = 'db-challenge-bad-kind'",
      )
    },
    TIMEOUT,
  )

  it(
    "cascades every user-owned row when the user is deleted",
    () => {
      execute(userInsert("db-user-cascade"))
      execute(wordInsert("db-word-cascade"))
      execute(topicInsert("db-topic-cascade"))
      execute(packInsert("db-pack-cascade", "db-topic-cascade"))
      execute(profileInsert("db-user-cascade"))
      execute(progressInsert("db-user-cascade", "db-word-cascade"))
      execute(sessionInsert("db-user-cascade", "db-session-cascade"))
      execute(
        "INSERT INTO session_metrics (user_id, session_id, name, delta) VALUES ('db-user-cascade', 'db-session-cascade', 'session.completed', 1);",
      )
      execute(
        "INSERT INTO pack_introductions (user_id, pack_id, word_id, introduced_at) VALUES ('db-user-cascade', 'db-pack-cascade', 'db-word-cascade', 0);",
      )
      execute(
        "INSERT INTO metrics (user_id, name, value, updated_at) VALUES ('db-user-cascade', 'session.completed', 1, 0);",
      )
      execute(
        "INSERT INTO metric_events (user_id, event_id, name, delta, created_at) VALUES ('db-user-cascade', 'event-1', 'care.freeze', 1, 0);",
      )
      execute(
        `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
         VALUES ('db-dictation-cascade', 'db-user-cascade', 't', 'T', 'T', '[]', 'dictation/db-user-cascade/db-dictation-cascade', 'image/png', 1, 0);`,
      )
      execute(
        `INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
         VALUES ('db-challenge-cascade', 'db-user-cascade', 1, 0, 60, 0, 60000);`,
      )
      execute(
        "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('db-buddy-cascade', 'db-user-cascade', 'alex', 'Hero', 0, 0, NULL);",
      )

      execute("DELETE FROM users WHERE oid = 'db-user-cascade';")

      for (const table of [
        "buddies",
        "challenge_sessions",
        "dictation_sessions",
        "profiles",
        "progress",
        "pack_introductions",
        "metrics",
        "sessions",
        "session_metrics",
        "metric_events",
      ]) {
        expect(
          query<{ present: number }>(
            `SELECT COUNT(*) AS present FROM ${table} WHERE user_id = 'db-user-cascade'`,
          )[0]?.present,
          table,
        ).toBe(0)
      }

      // Content is untouched: an introduction's word and pack survive.
      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-cascade'",
        )[0]?.present,
      ).toBe(1)
    },
    TIMEOUT,
  )

  it(
    "refuses deleting a word that a user's progress still references",
    () => {
      execute(userInsert("db-user-word-delete"))
      execute(wordInsert("db-word-delete"))
      execute(progressInsert("db-user-word-delete", "db-word-delete"))

      // Content never cascades: the word survives and the delete is refused.
      const result = execute("DELETE FROM words WHERE id = 'db-word-delete';")

      expect(output(result)).toMatch(/constraint failed/i)
      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-delete'",
        )[0]?.present,
      ).toBe(1)
    },
    TIMEOUT,
  )
})
describe("identity columns", () => {
  interface ColumnInfo {
    name: string
    type: string
    notnull: number
    dflt_value: string | null
  }
  function columns(table: string): ColumnInfo[] {
    return query<ColumnInfo>(`PRAGMA table_info(${table})`)
  }
  it(
    "adds a nullable email to users",
    () => {
      const email = columns("users").find((column) => column.name === "email")
      expect(email).toMatchObject({ type: "TEXT", notnull: 0 })
      expect(email?.dflt_value).toBeNull()
    },
    TIMEOUT,
  )
  it(
    "defaults a new profile to the user role with no avatar key",
    () => {
      execute(userInsert("db-user-identity"))
      execute(profileInsert("db-user-identity"))
      const row = query<{
        role: string
        user_avatar_key: string | null
      }>(
        "SELECT role, user_avatar_key FROM profiles WHERE user_id = 'db-user-identity'",
      )[0]
      expect(row).toEqual({ role: "user", user_avatar_key: null })
    },
    TIMEOUT,
  )
  it(
    "refuses a role outside the three allowed values",
    () => {
      execute(userInsert("db-user-bad-role"))
      expectRefused(
        `INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('db-user-bad-role', 'Hero', 'alex', NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'owner');`,
        "SELECT COUNT(*) AS present FROM profiles WHERE user_id = 'db-user-bad-role'",
      )
    },
    TIMEOUT,
  )
  it(
    "accepts each of the three roles",
    () => {
      for (const [index, role] of ["user", "teacher", "admin"].entries()) {
        const oid = `db-user-role-${index}`
        execute(userInsert(oid))
        execute(
          `INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('${oid}', 'Hero', 'alex', NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', '${role}');`,
        )
        expect(
          query<{ role: string }>(
            `SELECT role FROM profiles WHERE user_id = '${oid}'`,
          )[0]?.role,
        ).toBe(role)
      }
    },
    TIMEOUT,
  )
  it("re-applies the whole set as a no-op", () => {
    const result = migrate()
    expect(result.status).toBe(0)
    expect(output(result)).toMatch(/No migrations to apply/i)
  })
})

describe("packs and pack_words", () => {
  it(
    "refuses a pack whose topic does not exist",
    () => {
      expectRefused(
        packInsert("db-pack-orphan", "db-topic-missing"),
        "SELECT COUNT(*) AS present FROM packs WHERE id = 'db-pack-orphan'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a membership whose word does not exist",
    () => {
      execute(topicInsert("db-topic-words"))
      execute(packInsert("db-pack-words", "db-topic-words"))

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-words', 'db-word-missing', 1);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-words'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a position below one",
    () => {
      execute(topicInsert("db-topic-position"))
      execute(packInsert("db-pack-position", "db-topic-position"))
      execute(wordInsert("db-word-position"))

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-position', 'db-word-position', 0);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-position' AND position = 0",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses the same word twice in one pack",
    () => {
      execute(topicInsert("db-topic-dupe"))
      execute(packInsert("db-pack-dupe", "db-topic-dupe"))
      execute(wordInsert("db-word-dupe"))
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-dupe', 'db-word-dupe', 1);",
      )

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-dupe', 'db-word-dupe', 2);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-dupe' AND position = 2",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses two words at the same position in one pack",
    () => {
      execute(topicInsert("db-topic-slot"))
      execute(packInsert("db-pack-slot", "db-topic-slot"))
      execute(wordInsert("db-word-slot-a"))
      execute(wordInsert("db-word-slot-b"))
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-slot', 'db-word-slot-a', 1);",
      )

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-slot', 'db-word-slot-b', 1);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-slot' AND word_id = 'db-word-slot-b'",
      )
    },
    TIMEOUT,
  )
})

describe("ordering and soft delete, as executed", () => {
  it(
    "renumbers packs in place and reads them back in the new order",
    () => {
      execute(topicInsert("db-topic-order"))
      execute(packInsert("db-pack-order-a", "db-topic-order", 1))
      execute(packInsert("db-pack-order-b", "db-topic-order", 2))
      execute(packInsert("db-pack-order-c", "db-topic-order", 3))

      // No unique index on sort_order, so a swap needs no temporary slot.
      execute(
        "UPDATE packs SET sort_order = 2, updated_at = 5 WHERE id = 'db-pack-order-a';",
      )
      execute(
        "UPDATE packs SET sort_order = 1, updated_at = 5 WHERE id = 'db-pack-order-b';",
      )

      expect(
        query<{ id: string; sort_order: number; updated_at: number }>(
          "SELECT id, sort_order, updated_at FROM packs WHERE topic_id = 'db-topic-order' ORDER BY sort_order",
        ),
      ).toEqual([
        { id: "db-pack-order-b", sort_order: 1, updated_at: 5 },
        { id: "db-pack-order-a", sort_order: 2, updated_at: 5 },
        { id: "db-pack-order-c", sort_order: 3, updated_at: 0 },
      ])
    },
    TIMEOUT,
  )

  it(
    "keeps an archived row and excludes it only through the read filter",
    () => {
      execute(topicInsert("db-topic-soft"))
      execute(packInsert("db-pack-soft", "db-topic-soft", 1))
      execute(wordInsert("db-word-soft"))
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-soft', 'db-word-soft', 1);",
      )
      execute(
        "UPDATE packs SET archived_at = 7 WHERE id = 'db-pack-soft';",
      )

      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM packs WHERE id = 'db-pack-soft'",
        )[0]?.present,
      ).toBe(1)

      expect(
        query<{ id: string }>(
          "SELECT id FROM packs WHERE topic_id = 'db-topic-soft' AND archived_at IS NULL",
        ),
      ).toEqual([])

      // Soft delete touches no child row: the membership survives.
      expect(
        query<{ present: number }>(
          "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-soft'",
        )[0]?.present,
      ).toBe(1)
    },
    TIMEOUT,
  )

  it(
    "leaves a pack's archived_at null when its topic is archived",
    () => {
      execute(topicInsert("db-topic-ancestor"))
      execute(packInsert("db-pack-ancestor", "db-topic-ancestor", 1))
      execute(
        "UPDATE topics SET archived_at = 9 WHERE id = 'db-topic-ancestor';",
      )

      // The row is hidden by its ancestor, so the read model must join the
      // filter; the engine deliberately does not cascade the archive.
      expect(
        query<{ archived_at: number | null }>(
          "SELECT archived_at FROM packs WHERE id = 'db-pack-ancestor'",
        ),
      ).toEqual([{ archived_at: null }])
    },
    TIMEOUT,
  )
})

describe("word membership, as executed", () => {
  it(
    "replaces a membership by delete then insert and reads it back in order",
    () => {
      execute(topicInsert("db-topic-member"))
      execute(packInsert("db-pack-member", "db-topic-member", 1))
      execute(wordInsert("db-word-member-1"))
      execute(wordInsert("db-word-member-2"))
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-member', 'db-word-member-1', 1), ('db-pack-member', 'db-word-member-2', 2);",
      )

      // The `(pack_id, position)` primary key makes an in-place renumber
      // impossible; the write path deletes and re-inserts instead.
      execute("DELETE FROM pack_words WHERE pack_id = 'db-pack-member';")
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-member', 'db-word-member-2', 1), ('db-pack-member', 'db-word-member-1', 2);",
      )

      expect(
        query<{ word_id: string }>(
          "SELECT word_id FROM pack_words WHERE pack_id = 'db-pack-member' ORDER BY position",
        ),
      ).toEqual([{ word_id: "db-word-member-2" }, { word_id: "db-word-member-1" }])
    },
    TIMEOUT,
  )

  it(
    "refuses the same word twice in a pack, at any position",
    () => {
      execute(topicInsert("db-topic-member-dup"))
      execute(packInsert("db-pack-member-dup", "db-topic-member-dup", 1))
      execute(wordInsert("db-word-member-dup"))
      execute(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-member-dup', 'db-word-member-dup', 1);",
      )

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-member-dup', 'db-word-member-dup', 2);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-member-dup' AND position = 2",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a membership position below 1",
    () => {
      execute(topicInsert("db-topic-member-zero"))
      execute(packInsert("db-pack-member-zero", "db-topic-member-zero", 1))
      execute(wordInsert("db-word-member-zero"))

      expectRefused(
        "INSERT INTO pack_words (pack_id, word_id, position) VALUES ('db-pack-member-zero', 'db-word-member-zero', 0);",
        "SELECT COUNT(*) AS present FROM pack_words WHERE pack_id = 'db-pack-member-zero'",
      )
    },
    TIMEOUT,
  )

  it(
    "refuses a headword that differs only by case",
    () => {
      execute(wordInsert("db-word-case", { text: "Brave" }))

      expectRefused(
        wordInsert("db-word-case-dup", { text: "brave" }),
        "SELECT COUNT(*) AS present FROM words WHERE id = 'db-word-case-dup'",
      )
    },
    TIMEOUT,
  )
})

describe("migration 0007 buddy backfill on a fresh scratch database", () => {
  const BEFORE_0007 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])

    if (result.status !== 0) {
      throw new Error(`scratch query failed\n${output(result)}`)
    }

    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>

    return parsed[0]?.results ?? []
  }

  it(
    "backfills a buddy per existing profile and resets the wallet",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-backfill-"))

      try {
        for (const file of BEFORE_0007) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])

          if (result.status !== 0) {
            throw new Error(`${file} failed\n${output(result)}`)
          }
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('bk-legend', 0, 0), ('bk-egg', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, streak_count, best_streak, last_streak_date, last_monthly_review_at, locale)
VALUES ('bk-legend', 'Lumi', 'cody', NULL, 2500, 1000, 2000, NULL, 0, 0, 0, 3, 1, 1, NULL, NULL, 'en'),
       ('bk-egg', 'Eggo', 'may', NULL, 120, 1000, 2000, NULL, 0, 0, 0, 1, 0, 0, NULL, NULL, 'zh');`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0007_buddy_collection.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{
            user_id: string
            avatar_id: string
            name: string
            fed_xp: number
            legendary_at: number | null
          }>(
            dir,
            "SELECT user_id, avatar_id, name, fed_xp, legendary_at FROM buddies ORDER BY user_id",
          ),
        ).toEqual([
          {
            user_id: "bk-egg",
            avatar_id: "may",
            name: "Eggo",
            fed_xp: 120,
            legendary_at: null,
          },
          {
            user_id: "bk-legend",
            avatar_id: "cody",
            name: "Lumi",
            fed_xp: 2_500,
            legendary_at: 1_000,
          },
        ])
        expect(
          scratchQuery<{ user_id: string; xp: number }>(
            dir,
            "SELECT user_id, xp FROM profiles ORDER BY user_id",
          ),
        ).toEqual([
          { user_id: "bk-egg", xp: 0 },
          { user_id: "bk-legend", xp: 0 },
        ])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    180_000,
  )
})

describe("migration 0008 daily-task streak on a fresh scratch database", () => {
  const BEFORE_0008 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])

    if (result.status !== 0) {
      throw new Error(`scratch query failed\n${output(result)}`)
    }

    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>

    return parsed[0]?.results ?? []
  }

  it(
    "drops old streak data, preserves other fields, and leaves new columns at 0/0/null",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-streak-"))

      try {
        for (const file of BEFORE_0008) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])

          if (result.status !== 0) {
            throw new Error(`${file} failed\n${output(result)}`)
          }
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('st-old', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, streak_count, best_streak, last_streak_date, last_monthly_review_at, locale, role)
VALUES ('st-old', 'Lumi', 'cody', NULL, 120, 1000, 2000, NULL, 2, 3, 1, 7, 9, 12, '2026-12-18', NULL, 'zh', 'teacher');`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0008_daily_task_streak.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        const columns = scratchQuery<{ name: string }>(
          dir,
          "PRAGMA table_info(profiles)",
        ).map((column) => column.name)

        expect(columns).not.toContain("streak_count")
        expect(columns).not.toContain("best_streak")
        expect(columns).not.toContain("last_streak_date")
        expect(columns).toEqual(
          expect.arrayContaining([
            "daily_streak_count",
            "daily_best_streak",
            "daily_last_complete_date",
          ]),
        )

        expect(
          scratchQuery<{
            character_name: string
            avatar: string
            xp: number
            frozen_days: number
            care_tokens: number
            completed_sessions: number
            locale: string
            role: string
            daily_streak_count: number
            daily_best_streak: number
            daily_last_complete_date: string | null
          }>(
            dir,
            "SELECT character_name, avatar, xp, frozen_days, care_tokens, completed_sessions, locale, role, daily_streak_count, daily_best_streak, daily_last_complete_date FROM profiles WHERE user_id = 'st-old'",
          ),
        ).toEqual([
          {
            character_name: "Lumi",
            avatar: "cody",
            xp: 120,
            frozen_days: 2,
            care_tokens: 3,
            completed_sessions: 7,
            locale: "zh",
            role: "teacher",
            daily_streak_count: 0,
            daily_best_streak: 0,
            daily_last_complete_date: null,
          },
        ])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    180_000,
  )
})

describe("migration 0009 topic drafts on a fresh scratch database", () => {
  const BEFORE_0009 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])

    if (result.status !== 0) {
      throw new Error(`scratch query failed\n${output(result)}`)
    }

    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>

    return parsed[0]?.results ?? []
  }

  it(
    "keeps existing topics active and words/child rows intact while allowing draft nulls",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-drafts-"))

      try {
        for (const file of BEFORE_0009) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])

          if (result.status !== 0) {
            throw new Error(`${file} failed\n${output(result)}`)
          }
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('dr-user', 0, 0);
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at)
VALUES ('dr-topic', 'T', 'T', 'T', 'd', 'd', 1, 0, 0, NULL);
INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at)
VALUES ('dr-pack', 'dr-topic', 'P', 'P', 1, 0, 0, NULL);
INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, emoji, level, tags, created_at, updated_at)
VALUES ('dr-word', 'apple', '/a/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see an apple.","zh":"我看到苹果。"}]', '🍎', 2, '["abstract"]', 0, 0);
INSERT INTO pack_words (pack_id, word_id, position) VALUES ('dr-pack', 'dr-word', 1);
INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded)
VALUES ('dr-user', 'dr-word', 'learning', 0.4, 0, 1, 0, 0, 0, 0);
INSERT INTO pack_introductions (user_id, pack_id, word_id, introduced_at) VALUES ('dr-user', 'dr-pack', 'dr-word', 0);
INSERT INTO exam_attempts (user_id, attempt_id, topic_id, part_index, passed, missed_word_id, at)
VALUES ('dr-user', 'dr-attempt', 'dr-topic', 0, 0, 'dr-word', 0);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0009_topic_drafts.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{ status: string }>(
            dir,
            "SELECT status FROM topics WHERE id = 'dr-topic'",
          )[0]?.status,
        ).toBe("active")
        expect(
          scratchQuery<{
            phonetic: string
            level: number
            emoji: string | null
            tags: string
          }>(
            dir,
            "SELECT phonetic, level, emoji, tags FROM words WHERE id = 'dr-word'",
          )[0],
        ).toEqual({
          phonetic: "/a/",
          level: 2,
          emoji: "🍎",
          tags: '["abstract"]',
        })
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM pack_words WHERE word_id = 'dr-word'",
          )[0]?.count,
        ).toBe(1)
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM progress WHERE word_id = 'dr-word'",
          )[0]?.count,
        ).toBe(1)
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM exam_attempts WHERE missed_word_id = 'dr-word'",
          )[0]?.count,
        ).toBe(1)

        const draft = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, status)
VALUES ('dr-draft', 'D', 'D', 'D', 'd', 'd', 2, 0, 0, 'draft');
INSERT INTO words (id, text, created_at, updated_at) VALUES ('dr-draft-word', 'draftword', 0, 0);`,
        ])
        if (draft.status !== 0) throw new Error(output(draft))
        expect(
          scratchQuery<{ status: string }>(
            dir,
            "SELECT status FROM topics WHERE id = 'dr-draft'",
          )[0]?.status,
        ).toBe("draft")
        expect(
          scratchQuery<{ level: number; phonetic: string | null }>(
            dir,
            "SELECT level, phonetic FROM words WHERE id = 'dr-draft-word'",
          )[0],
        ).toEqual({ level: 1, phonetic: null })
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    240_000,
  )
})

describe("shop and coins, as executed", () => {
  it(
    "defaults profile coins to zero and refuses a negative balance",
    () => {
      execute(userInsert("db-shop-coins"))
      execute(profileInsert("db-shop-coins"))

      expect(
        query<{ coin_cents: number }>(
          "SELECT coin_cents FROM profiles WHERE user_id = 'db-shop-coins'",
        ),
      ).toEqual([{ coin_cents: 0 }])

      execute(
        "UPDATE profiles SET coin_cents = 500 WHERE user_id = 'db-shop-coins'",
      )
      expectRefused(
        "UPDATE profiles SET coin_cents = -1 WHERE user_id = 'db-shop-coins';",
        "SELECT COUNT(*) AS present FROM profiles WHERE user_id = 'db-shop-coins' AND coin_cents < 0",
      )
      expect(
        query<{ coin_cents: number }>(
          "SELECT coin_cents FROM profiles WHERE user_id = 'db-shop-coins'",
        ),
      ).toEqual([{ coin_cents: 500 }])
    },
    TIMEOUT,
  )

  it(
    "keeps one coin award per user and day with a positive cents amount",
    () => {
      execute(userInsert("db-shop-award"))
      execute(profileInsert("db-shop-award"))

      execute(
        "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-award', '2026-12-21', 100, 10);",
      )
      const ignored = execute(
        "INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-award', '2026-12-21', 100, 20);",
      )
      expect(ignored.status).toBe(0)
      expect(
        query<{ day: string; amount_cents: number; awarded_at: number }>(
          "SELECT day, amount_cents, awarded_at FROM coin_awards WHERE user_id = 'db-shop-award'",
        ),
      ).toEqual([{ day: "2026-12-21", amount_cents: 100, awarded_at: 10 }])

      expectRefused(
        "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-award', '2026-12-21', 100, 30);",
        "SELECT COUNT(*) AS present FROM coin_awards WHERE user_id = 'db-shop-award' AND awarded_at = 30",
      )
      expectRefused(
        "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-award', '2026-12-22', 0, 30);",
        "SELECT COUNT(*) AS present FROM coin_awards WHERE user_id = 'db-shop-award' AND day = '2026-12-22'",
      )

      execute(
        "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-award', '2026-12-22', 200, 30);",
      )
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM coin_awards WHERE user_id = 'db-shop-award'",
        ),
      ).toEqual([{ count: 2 }])
    },
    TIMEOUT,
  )

  it(
    "constrains shop item price, stock and active values and defaults active on",
    () => {
      execute(
        `INSERT INTO shop_items (id, title_en, title_zh, description_en, description_zh, price_cents, stock, created_at, updated_at)
VALUES ('db-item-ok', 'Card', '卡片', 'd', 'd', 0, 0, 0, 0);`,
      )
      expect(
        query<{ active: number; image_url: string | null }>(
          "SELECT active, image_url FROM shop_items WHERE id = 'db-item-ok'",
        ),
      ).toEqual([{ active: 1, image_url: null }])

      for (const [id, price, stock, active] of [
        ["db-item-price", -1, 0, 1],
        ["db-item-stock", 0, -1, 1],
        ["db-item-active", 0, 0, 2],
      ] as const) {
        expectRefused(
          `INSERT INTO shop_items (id, title_en, title_zh, description_en, description_zh, price_cents, stock, active, created_at, updated_at)
VALUES ('${id}', 'Card', '卡片', 'd', 'd', ${price}, ${stock}, ${active}, 0, 0);`,
          `SELECT COUNT(*) AS present FROM shop_items WHERE id = '${id}'`,
        )
      }
    },
    TIMEOUT,
  )

  it(
    "round-trips owned-card snapshots and used_at and protects item history",
    () => {
      execute(userInsert("db-shop-owned"))
      execute(profileInsert("db-shop-owned"))
      execute(
        `INSERT INTO shop_items (id, title_en, title_zh, description_en, description_zh, image_url, price_cents, stock, active, created_at, updated_at)
VALUES ('db-owned-item', 'Gift', '礼物', 'A gift', '一份礼物', 'https://example.test/a.png', 300, 1, 1, 0, 0);`,
      )
      execute(
        `INSERT INTO owned_cards (id, user_id, item_id, title_en, title_zh, description_en, description_zh, image_url, price_cents, purchased_at)
VALUES ('db-owned-card', 'db-shop-owned', 'db-owned-item', 'Gift', '礼物', 'A gift', '一份礼物', 'https://example.test/a.png', 300, 100);`,
      )

      expect(
        query<{
          title_en: string
          image_url: string | null
          price_cents: number
          used_at: number | null
        }>(
          "SELECT title_en, image_url, price_cents, used_at FROM owned_cards WHERE id = 'db-owned-card'",
        ),
      ).toEqual([
        {
          title_en: "Gift",
          image_url: "https://example.test/a.png",
          price_cents: 300,
          used_at: null,
        },
      ])

      execute("UPDATE owned_cards SET used_at = 200 WHERE id = 'db-owned-card'")
      expect(
        query<{ used_at: number | null }>(
          "SELECT used_at FROM owned_cards WHERE id = 'db-owned-card'",
        ),
      ).toEqual([{ used_at: 200 }])

      expectRefused(
        "UPDATE owned_cards SET price_cents = -1 WHERE id = 'db-owned-card';",
        "SELECT COUNT(*) AS present FROM owned_cards WHERE id = 'db-owned-card' AND price_cents < 0",
      )

      const deleted = execute("DELETE FROM shop_items WHERE id = 'db-owned-item';")
      expect(output(deleted)).toMatch(/constraint failed/i)
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM shop_items WHERE id = 'db-owned-item'",
        ),
      ).toEqual([{ count: 1 }])

      execute(
        "INSERT INTO owned_cards (id, user_id, item_id, title_en, title_zh, description_en, description_zh, price_cents, purchased_at) VALUES ('db-owned-orphan', 'db-shop-missing', 'db-owned-item', 'Gift', '礼物', 'd', 'd', 300, 0);",
      )
      // The insert above must have been refused by the user foreign key; the
      // previous command returns non-zero, so assert no orphan exists.
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM owned_cards WHERE id = 'db-owned-orphan'",
        ),
      ).toEqual([{ count: 0 }])
    },
    TIMEOUT,
  )

  it(
    "cascades coin awards and owned cards when a user is deleted",
    () => {
      execute(userInsert("db-shop-cascade"))
      execute(profileInsert("db-shop-cascade"))
      execute(
        "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('db-shop-cascade', '2026-12-21', 100, 0);",
      )
      execute(
        `INSERT INTO owned_cards (id, user_id, item_id, title_en, title_zh, description_en, description_zh, price_cents, purchased_at)
VALUES ('db-cascade-card', 'db-shop-cascade', 'db-owned-item', 'Gift', '礼物', 'd', 'd', 300, 0);`,
      )

      execute("DELETE FROM users WHERE oid = 'db-shop-cascade'")

      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM coin_awards WHERE user_id = 'db-shop-cascade'",
        ),
      ).toEqual([{ count: 0 }])
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM owned_cards WHERE user_id = 'db-shop-cascade'",
        ),
      ).toEqual([{ count: 0 }])
    },
    TIMEOUT,
  )
})

describe("migration 0010 shop and coins on a fresh scratch database", () => {
  const BEFORE_0010 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "preserves existing profiles with zero coins and creates the shop tables",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-shop-"))

      try {
        for (const file of BEFORE_0010) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('shop-old', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('shop-old', 'Lumi', 'cody', NULL, 120, 1000, 2000, NULL, 2, 3, 1, 7, 3, 5, '2026-12-20', NULL, 'zh', 'teacher');`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0010_shop_coins.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{
            character_name: string
            xp: number
            coins: number
            locale: string
          }>(
            dir,
            "SELECT character_name, xp, coins, locale FROM profiles WHERE user_id = 'shop-old'",
          ),
        ).toEqual([
          { character_name: "Lumi", xp: 120, coins: 0, locale: "zh" },
        ])

        const tables = scratchQuery<{ name: string }>(
          dir,
          "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
        ).map((row) => row.name)
        expect(tables).toEqual(
          expect.arrayContaining(["coin_awards", "shop_items", "owned_cards"]),
        )
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM coin_awards",
          ),
        ).toEqual([{ count: 0 }])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    240_000,
  )
})

describe("buddy catalogue, as executed", () => {
  it(
    "defaults avatars active, round-trips archived_at, and keeps one row per stage",
    () => {
      execute(
        `INSERT INTO avatars (id, name, name_zh, color, pale, sort_order)
VALUES ('db-buddy', 'Buddy', '伙伴', '#7059dc', '#eeeafd', 99);`,
      )
      expect(
        query<{ archived_at: number | null }>(
          "SELECT archived_at FROM avatars WHERE id = 'db-buddy'",
        ),
      ).toEqual([{ archived_at: null }])

      execute("UPDATE avatars SET archived_at = 77 WHERE id = 'db-buddy'")
      expect(
        query<{ archived_at: number | null }>(
          "SELECT archived_at FROM avatars WHERE id = 'db-buddy'",
        ),
      ).toEqual([{ archived_at: 77 }])

      execute(
        "INSERT INTO avatar_stages (avatar_id, stage, file) VALUES ('db-buddy', 'egg', 'https://example.test/egg.png');",
      )
      expectRefused(
        "INSERT INTO avatar_stages (avatar_id, stage, file) VALUES ('db-buddy', 'egg', 'https://example.test/second.png');",
        "SELECT COUNT(*) AS present FROM avatar_stages WHERE avatar_id = 'db-buddy' AND stage = 'egg' AND file LIKE '%second%'",
      )
      expect(
        query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM avatar_stages WHERE avatar_id = 'db-buddy' AND stage = 'egg'",
        ),
      ).toEqual([{ count: 1 }])
    },
    TIMEOUT,
  )

  it(
    "refuses a stage row for an unknown avatar",
    () => {
      expectRefused(
        "INSERT INTO avatar_stages (avatar_id, stage, file) VALUES ('db-buddy-missing', 'egg', 'x.png');",
        "SELECT COUNT(*) AS present FROM avatar_stages WHERE avatar_id = 'db-buddy-missing'",
      )
    },
    TIMEOUT,
  )
})

describe("migration 0011 buddy catalogue on a fresh scratch database", () => {
  const BEFORE_0011 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "preserves avatars, stages and buddy assignments while clearing legacy custom names",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-buddies-"))

      try {
        for (const file of BEFORE_0011) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('buddy-old', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('buddy-old', 'Lumi', 'alex', NULL, 0, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user');
INSERT INTO buddies (user_id, avatar_id, name, fed_xp, created_at, legendary_at)
VALUES ('buddy-old', 'alex', 'My Custom Buddy', 120, 500, NULL);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0011_buddy_catalogue.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM avatars",
          ),
        ).toEqual([{ count: 8 }])
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM avatars WHERE archived_at IS NULL",
          ),
        ).toEqual([{ count: 8 }])
        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM avatar_stages",
          ),
        ).toEqual([{ count: 40 }])
        expect(
          scratchQuery<{ name: string | null; avatar_id: string; fed_xp: number }>(
            dir,
            "SELECT name, avatar_id, fed_xp FROM buddies WHERE user_id = 'buddy-old'",
          ),
        ).toEqual([{ name: null, avatar_id: "alex", fed_xp: 120 }])
        expect(
          scratchQuery<{ avatar: string; character_name: string }>(
            dir,
            "SELECT avatar, character_name FROM profiles WHERE user_id = 'buddy-old'",
          ),
        ).toEqual([{ avatar: "alex", character_name: "Lumi" }])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    240_000,
  )
})

describe("migration 0013 profile nickname on a fresh scratch database", () => {
  const BEFORE_0013 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
    "0011_buddy_catalogue.sql",
    "0012_badge_content.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "backfills existing profiles, defaults new profiles and rejects a blank nickname",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-nickname-"))

      try {
        for (const file of BEFORE_0013) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('nick-old', 0, 0), ('nick-old-zh', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('nick-old', 'Lumi', 'alex', NULL, 42, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user'),
       ('nick-old-zh', '小明', 'alex', NULL, 7, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'zh', 'user');
INSERT INTO buddies (user_id, avatar_id, name, fed_xp, created_at, legendary_at)
VALUES ('nick-old', 'alex', NULL, 120, 500, NULL);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0013_profile_nickname.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{
            nickname: string
            character_name: string
            avatar: string
            xp: number
          }>(
            dir,
            "SELECT nickname, character_name, avatar, xp FROM profiles ORDER BY user_id",
          ),
        ).toEqual([
          {
            nickname: "Lumi",
            character_name: "Lumi",
            avatar: "alex",
            xp: 42,
          },
          {
            nickname: "小明",
            character_name: "小明",
            avatar: "alex",
            xp: 7,
          },
        ])
        expect(
          scratchQuery<{ avatar_id: string; name: string | null; fed_xp: number }>(
            dir,
            "SELECT avatar_id, name, fed_xp FROM buddies WHERE user_id = 'nick-old'",
          ),
        ).toEqual([{ avatar_id: "alex", name: null, fed_xp: 120 }])

        const insert = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('nick-new', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('nick-new', 'Hero', 'alex', NULL, 0, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user');`,
        ])
        if (insert.status !== 0) throw new Error(output(insert))

        expect(
          scratchQuery<{ nickname: string }>(
            dir,
            "SELECT nickname FROM profiles WHERE user_id = 'nick-new'",
          ),
        ).toEqual([{ nickname: "Friend" }])

        const blank = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE profiles SET nickname = '   ' WHERE user_id = 'nick-old'",
        ])
        expect(blank.status).not.toBe(0)
        expect(
          scratchQuery<{ nickname: string }>(
            dir,
            "SELECT nickname FROM profiles WHERE user_id = 'nick-old'",
          ),
        ).toEqual([{ nickname: "Lumi" }])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    240_000,
  )
})

describe("migration 0014 care token removal on a fresh scratch database", () => {
  const BEFORE_0014 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
    "0011_buddy_catalogue.sql",
    "0012_badge_content.sql",
    "0013_profile_nickname.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "drops the four care/dormancy columns and preserves every surviving profile value",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-care-"))

      try {
        for (const file of BEFORE_0014) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('care-old', 0, 0);
INSERT INTO profiles (user_id, character_name, nickname, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role, user_avatar_key, coins)
VALUES ('care-old', 'Lumi', 'Mira', 'alex', NULL, 120, 1000, 2000, 2500, 3, 2, 4, 7, 4, 9, '2026-12-20', 3000, 'zh', 'teacher', 'avatars/care-old/a.png', 250);
INSERT INTO buddies (user_id, avatar_id, name, fed_xp, created_at, legendary_at)
VALUES ('care-old', 'alex', NULL, 120, 500, NULL);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0014_remove_care_tokens.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        const columns = scratchQuery<{ name: string }>(
          dir,
          "PRAGMA table_info(profiles)",
        ).map((column) => column.name)
        for (const removed of [
          "last_wake_at",
          "frozen_days",
          "care_tokens",
          "sessions_since_last_token",
        ]) {
          expect(columns).not.toContain(removed)
        }
        for (const kept of [
          "last_practice_at",
          "character_name",
          "nickname",
          "coins",
          "daily_streak_count",
          "daily_best_streak",
          "daily_last_complete_date",
          "locale",
          "role",
          "user_avatar_key",
        ]) {
          expect(columns).toContain(kept)
        }

        expect(
          scratchQuery<Record<string, unknown>>(
            dir,
            "SELECT character_name, nickname, avatar, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role, user_avatar_key, coins FROM profiles WHERE user_id = 'care-old'",
          ),
        ).toEqual([
          {
            character_name: "Lumi",
            nickname: "Mira",
            avatar: "alex",
            xp: 120,
            created_at: 1000,
            last_practice_at: 2000,
            completed_sessions: 7,
            daily_streak_count: 4,
            daily_best_streak: 9,
            daily_last_complete_date: "2026-12-20",
            last_monthly_review_at: 3000,
            locale: "zh",
            role: "teacher",
            user_avatar_key: "avatars/care-old/a.png",
            coins: 250,
          },
        ])
        expect(
          scratchQuery<{ fed_xp: number; avatar_id: string }>(
            dir,
            "SELECT avatar_id, fed_xp FROM buddies WHERE user_id = 'care-old'",
          ),
        ).toEqual([{ avatar_id: "alex", fed_xp: 120 }])

        const badRole = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE profiles SET role = 'owner' WHERE user_id = 'care-old'",
        ])
        expect(badRole.status).not.toBe(0)
        const badCoins = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE profiles SET coins = -1 WHERE user_id = 'care-old'",
        ])
        expect(badCoins.status).not.toBe(0)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    300_000,
  )
})

describe("migration 0015 coin cents on a fresh scratch database", () => {
  const BEFORE_0015 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
    "0011_buddy_catalogue.sql",
    "0012_badge_content.sql",
    "0013_profile_nickname.sql",
    "0014_remove_care_tokens.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "converts profile, award, item and snapshot coin values to integer cents and keeps the rest",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-cents-"))

      try {
        for (const file of BEFORE_0015) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('cents-old', 0, 0);
INSERT INTO profiles (user_id, character_name, nickname, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role, user_avatar_key, coins)
VALUES ('cents-old', 'Lumi', 'Mira', 'alex', NULL, 120, 1000, 2000, 7, 4, 9, '2026-12-20', 3000, 'zh', 'teacher', 'avatars/cents-old/a.png', 250);
INSERT INTO coin_awards (user_id, day, amount, awarded_at) VALUES ('cents-old', '2026-12-20', 1, 100);
INSERT INTO shop_items (id, title_en, title_zh, description_en, description_zh, image_url, price_coins, stock, active, created_at, updated_at)
VALUES ('cents-item', 'Gift', '礼物', 'A gift', '一份礼物', NULL, 3, 2, 1, 10, 20);
INSERT INTO owned_cards (id, user_id, item_id, title_en, title_zh, description_en, description_zh, image_url, price_coins, purchased_at, used_at)
VALUES ('cents-card', 'cents-old', 'cents-item', 'Gift', '礼物', 'A gift', '一份礼物', NULL, 3, 30, 40);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0015_coin_cents.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        const typeOf = (table: string, column: string) =>
          scratchQuery<{ name: string; type: string }>(
            dir,
            `PRAGMA table_info(${table})`,
          ).find((row) => row.name === column)?.type

        expect(typeOf("profiles", "coin_cents")).toBe("INTEGER")
        expect(typeOf("coin_awards", "amount_cents")).toBe("INTEGER")
        expect(typeOf("shop_items", "price_cents")).toBe("INTEGER")
        expect(typeOf("owned_cards", "price_cents")).toBe("INTEGER")
        expect(
          scratchQuery<{ name: string }>(
            dir,
            "PRAGMA table_info(profiles)",
          ).map((row) => row.name),
        ).toEqual(expect.arrayContaining(["coin_cents"]))
        expect(
          scratchQuery<{ coin_cents: number; nickname: string; xp: number; role: string }>(
            dir,
            "SELECT coin_cents, nickname, xp, role FROM profiles WHERE user_id = 'cents-old'",
          ),
        ).toEqual([
          { coin_cents: 25000, nickname: "Mira", xp: 120, role: "teacher" },
        ])
        expect(
          scratchQuery<{ amount_cents: number; day: string }>(
            dir,
            "SELECT day, amount_cents FROM coin_awards WHERE user_id = 'cents-old'",
          ),
        ).toEqual([{ day: "2026-12-20", amount_cents: 100 }])
        expect(
          scratchQuery<{ price_cents: number; stock: number; active: number }>(
            dir,
            "SELECT price_cents, stock, active FROM shop_items WHERE id = 'cents-item'",
          ),
        ).toEqual([{ price_cents: 300, stock: 2, active: 1 }])
        expect(
          scratchQuery<{ price_cents: number; used_at: number | null }>(
            dir,
            "SELECT price_cents, used_at FROM owned_cards WHERE id = 'cents-card'",
          ),
        ).toEqual([{ price_cents: 300, used_at: 40 }])

        const badBalance = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE profiles SET coin_cents = -1 WHERE user_id = 'cents-old'",
        ])
        expect(badBalance.status).not.toBe(0)
        const badPrice = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE shop_items SET price_cents = -1 WHERE id = 'cents-item'",
        ])
        expect(badPrice.status).not.toBe(0)
        const badAward = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "INSERT INTO coin_awards (user_id, day, amount_cents, awarded_at) VALUES ('cents-old', '2026-12-21', 0, 1)",
        ])
        expect(badAward.status).not.toBe(0)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    300_000,
  )
})

describe("badge content overrides, as executed", () => {
  it(
    "round-trips copy and image overrides and enforces complete bilingual copy",
    () => {
      execute(
        `INSERT INTO badge_content (badge_id, name_en, name_zh, description_en, description_zh, updated_at)
VALUES ('db.badge.copy', 'Star Reader', '阅读之星', 'Read 10 words.', '读 10 个单词。', 10);`,
      )
      execute(
        "UPDATE badge_content SET name_en = 'Star Reader 2', updated_at = 20 WHERE badge_id = 'db.badge.copy'",
      )
      expect(
        query<{
          name_en: string
          name_zh: string
          description_en: string
          description_zh: string
          updated_at: number
        }>(
          "SELECT name_en, name_zh, description_en, description_zh, updated_at FROM badge_content WHERE badge_id = 'db.badge.copy'",
        ),
      ).toEqual([
        {
          name_en: "Star Reader 2",
          name_zh: "阅读之星",
          description_en: "Read 10 words.",
          description_zh: "读 10 个单词。",
          updated_at: 20,
        },
      ])

      execute(
        "INSERT INTO badge_content (badge_id, image_url, updated_at) VALUES ('db.badge.image', 'https://example.test/a.png', 30);",
      )
      expect(
        query<{ image_url: string; name_en: string | null }>(
          "SELECT image_url, name_en FROM badge_content WHERE badge_id = 'db.badge.image'",
        ),
      ).toEqual([{ image_url: "https://example.test/a.png", name_en: null }])

      expectRefused(
        "INSERT INTO badge_content (badge_id, name_en, updated_at) VALUES ('db.badge.partial', 'Only English', 1);",
        "SELECT COUNT(*) AS present FROM badge_content WHERE badge_id = 'db.badge.partial'",
      )
      expectRefused(
        "INSERT INTO badge_content (badge_id, name_en, name_zh, description_en, description_zh, updated_at) VALUES ('db.badge.blank', ' ', '甲', 'd', 'd', 1);",
        "SELECT COUNT(*) AS present FROM badge_content WHERE badge_id = 'db.badge.blank'",
      )
      expectRefused(
        "INSERT INTO badge_content (badge_id, name_en, updated_at) VALUES ('db.badge.copy', 'Dup', 1);",
        "SELECT COUNT(*) AS present FROM badge_content WHERE badge_id = 'db.badge.copy' AND name_en = 'Dup'",
      )
    },
    TIMEOUT,
  )
})

describe("migration 0012 badge content on a fresh scratch database", () => {
  const BEFORE_0012 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
    "0011_buddy_catalogue.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "creates badge_content on an existing database without disturbing topics or profiles",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-badges-"))

      try {
        for (const file of BEFORE_0012) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('badge-old', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role)
VALUES ('badge-old', 'Lumi', 'alex', NULL, 0, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user');
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at)
VALUES ('badge-topic', 'Forest', '森林', '🌲', 'd', 'd', 1, 0, 0);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0012_badge_content.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        expect(
          scratchQuery<{ count: number }>(
            dir,
            "SELECT COUNT(*) AS count FROM badge_content",
          ),
        ).toEqual([{ count: 0 }])
        expect(
          scratchQuery<{ title: string }>(
            dir,
            "SELECT title FROM topics WHERE id = 'badge-topic'",
          ),
        ).toEqual([{ title: "Forest" }])
        expect(
          scratchQuery<{ character_name: string }>(
            dir,
            "SELECT character_name FROM profiles WHERE user_id = 'badge-old'",
          ),
        ).toEqual([{ character_name: "Lumi" }])

        const insert = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO badge_content (badge_id, name_en, name_zh, description_en, description_zh, updated_at)
VALUES ('topic.badge-topic', 'Forest Champion', '森林冠军', 'Complete the forest.', '完成森林。', 1);`,
        ])
        if (insert.status !== 0) throw new Error(output(insert))
        expect(
          scratchQuery<{ name_en: string }>(
            dir,
            "SELECT name_en FROM badge_content WHERE badge_id = 'topic.badge-topic'",
          ),
        ).toEqual([{ name_en: "Forest Champion" }])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    240_000,
  )
})

describe("migration 0016 system items on a fresh scratch database", () => {
  const BEFORE_0016 = [
    "0000_content_schema.sql",
    "0001_seed_avatars.sql",
    "0002_user_schema.sql",
    "0003_rapid_lily_hollister.sql",
    "0004_bizarre_synch.sql",
    "0005_dictation_sessions.sql",
    "0006_timed_challenge.sql",
    "0007_buddy_collection.sql",
    "0008_daily_task_streak.sql",
    "0009_topic_drafts.sql",
    "0010_shop_coins.sql",
    "0011_buddy_catalogue.sql",
    "0012_badge_content.sql",
    "0013_profile_nickname.sql",
    "0014_remove_care_tokens.sql",
    "0015_coin_cents.sql",
  ]

  function scratch(dir: string, args: readonly string[]): SpawnSyncReturns<string> {
    return spawnSync(
      process.execPath,
      [
        wranglerBin,
        ...args,
        "--local",
        "--persist-to",
        dir,
        "--config",
        workerConfig,
      ],
      {
        cwd: srcRoot,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        encoding: "utf8",
      },
    )
  }

  function scratchQuery<T>(dir: string, sql: string): T[] {
    const result = scratch(dir, ["d1", "execute", "DB", "--command", sql, "--json"])
    if (result.status !== 0) throw new Error(`scratch query failed\n${output(result)}`)
    const json = (result.stdout ?? "").slice(result.stdout.indexOf("["))
    const parsed = JSON.parse(json) as Array<{ results: T[] }>
    return parsed[0]?.results ?? []
  }

  it(
    "seeds system items and eggs, preserves buddies/data and points current buddy",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "words-wizard-d1-system-"))

      try {
        for (const file of BEFORE_0016) {
          const result = scratch(dir, [
            "d1",
            "execute",
            "DB",
            "--file",
            join(srcRoot, "worker", "drizzle", file),
          ])
          if (result.status !== 0) throw new Error(`${file} failed\n${output(result)}`)
        }

        const setup = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('sys-old', 0, 0);
INSERT INTO profiles (user_id, character_name, nickname, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role, user_avatar_key, coin_cents)
VALUES ('sys-old', 'Lumi', 'Mira', 'alex', NULL, 120, 1000, 2000, 7, 4, 9, '2026-12-20', 3000, 'zh', 'teacher', 'avatars/sys-old/a.png', 25000);
INSERT INTO buddies (user_id, avatar_id, name, fed_xp, created_at, legendary_at)
VALUES ('sys-old', 'alex', NULL, 2000, 111, 222), ('sys-old', 'cody', NULL, 10, 333, NULL);
INSERT INTO shop_items (id, title_en, title_zh, description_en, description_zh, image_url, price_cents, stock, active, created_at, updated_at)
VALUES ('card-old', 'Gift', '礼物', 'A gift', '一份礼物', NULL, 300, 2, 1, 10, 20);
INSERT INTO owned_cards (id, user_id, item_id, title_en, title_zh, description_en, description_zh, image_url, price_cents, purchased_at, used_at)
VALUES ('card-owned-old', 'sys-old', 'card-old', 'Gift', '礼物', 'A gift', '一份礼物', NULL, 300, 30, NULL);`,
        ])
        if (setup.status !== 0) throw new Error(output(setup))

        const migrate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--file",
          join(srcRoot, "worker", "drizzle", "0016_system_items.sql"),
        ])
        if (migrate.status !== 0) throw new Error(output(migrate))

        const profile = scratchQuery<{
          current_buddy_id: string | null
          xp: number
          daily_streak_count: number
          daily_repair_count: number | null
          double_xp_until: number | null
        }>(
          dir,
          "SELECT current_buddy_id, xp, daily_streak_count, daily_repair_count, double_xp_until FROM profiles WHERE user_id = 'sys-old'",
        )
        expect(profile).toEqual([
          {
            current_buddy_id: "buddy:sys-old:alex",
            xp: 120,
            daily_streak_count: 4,
            daily_repair_count: null,
            double_xp_until: null,
          },
        ])
        expect(
          scratchQuery<{ id: string; avatar_id: string; fed_xp: number; legendary_at: number | null }>(
            dir,
            "SELECT id, avatar_id, fed_xp, legendary_at FROM buddies WHERE user_id = 'sys-old' ORDER BY id",
          ),
        ).toEqual([
          { id: "buddy:sys-old:alex", avatar_id: "alex", fed_xp: 2000, legendary_at: 222 },
          { id: "buddy:sys-old:cody", avatar_id: "cody", fed_xp: 10, legendary_at: null },
        ])

        // Duplicate avatar instances are now allowed; negative fed XP still refused.
        const duplicate = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('buddy:sys-old:alex:2', 'sys-old', 'alex', NULL, 0, 444, NULL);",
        ])
        expect(duplicate.status).toBe(0)
        const negative = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "INSERT INTO buddies (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at) VALUES ('buddy:bad', 'sys-old', 'alex', NULL, -1, 0, NULL);",
        ])
        expect(negative.status).not.toBe(0)

        expect(
          scratchQuery<{ id: string; kind: string; active: number; price_cents: number; stock: number }>(
            dir,
            "SELECT id, kind, active, price_cents, stock FROM shop_items WHERE id IN ('system-double-xp', 'system-double-coin', 'system-streak-freeze') ORDER BY id",
          ),
        ).toEqual([
          { id: "system-double-coin", kind: "double_coin", active: 0, price_cents: 0, stock: 0 },
          { id: "system-double-xp", kind: "double_xp", active: 0, price_cents: 0, stock: 0 },
          { id: "system-streak-freeze", kind: "streak_freeze", active: 0, price_cents: 0, stock: 0 },
        ])
        const eggs = scratchQuery<{
          id: string
          kind: string
          buddy_avatar_id: string
          title_en: string
          active: number
        }>(
          dir,
          "SELECT id, kind, buddy_avatar_id, title_en, active FROM shop_items WHERE kind = 'buddy_egg' ORDER BY buddy_avatar_id",
        )
        expect(eggs).toHaveLength(8)
        expect(eggs[0]).toMatchObject({
          id: "egg-alex",
          kind: "buddy_egg",
          buddy_avatar_id: "alex",
          title_en: "Alex Egg",
          active: 0,
        })
        expect(
          scratchQuery<{ kind: string; buddy_avatar_id: string | null }>(
            dir,
            "SELECT kind, buddy_avatar_id FROM shop_items WHERE id = 'card-old'",
          ),
        ).toEqual([{ kind: "card", buddy_avatar_id: null }])
        expect(
          scratchQuery<{ kind: string; buddy_avatar_id: string | null }>(
            dir,
            "SELECT kind, buddy_avatar_id FROM owned_cards WHERE id = 'card-owned-old'",
          ),
        ).toEqual([{ kind: "card", buddy_avatar_id: null }])

        const badKind = scratch(dir, [
          "d1",
          "execute",
          "DB",
          "--command",
          "UPDATE shop_items SET kind = 'bogus' WHERE id = 'card-old';",
        ])
        expect(badKind.status).not.toBe(0)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    300_000,
  )
})
