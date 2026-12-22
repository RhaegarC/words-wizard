import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  utc8DayKey,
  utc8DayRange,
  type DailyTasks,
} from "../../shared/dailyTasks"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 59: the derived daily-task read on the real Worker,
 * local D1 and real RS256 tokens. Completion rows are seeded directly so each
 * rule can be isolated without changing the existing activity save routes.
 */

vi.setConfig({ testTimeout: 90_000 })

const NOW = Date.now()
const RANGE = utc8DayRange(NOW)

const WORDS = [
  ["dt-w1", "alpha"],
  ["dt-w2", "bravo"],
  ["dt-w3", "charlie"],
  ["dt-w-other", "delta"],
  ["dt-w-arch", "echo"],
  ["dt-w-dead", "foxtrot"],
] as const

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('dt-t1', 'Daily topic', '每日主题', 'DT', 'd', 'd', 1, 0, 0, NULL),
  ('dt-t2', 'Other topic', '其他主题', 'OT', 'd', 'd', 2, 0, 0, NULL),
  ('dt-t-arch', 'Archived topic', '已归档主题', 'AT', 'd', 'd', 3, 0, 0, 1);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('dt-p1', 'dt-t1', 'Pack 1', '包 1', 1, 0, 0, NULL),
  ('dt-p2', 'dt-t1', 'Pack 2', '包 2', 2, 0, 0, NULL),
  ('dt-p-arch', 'dt-t1', 'Archived pack', '已归档包', 3, 0, 0, 1),
  ('dt-p-other', 'dt-t2', 'Other pack', '其他包', 1, 0, 0, NULL),
  ('dt-p-topic-arch', 'dt-t-arch', 'Archived topic pack', '归档主题包', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
${WORDS.map(
  ([id, text]) =>
    `('${id}', '${text}', '/${text}/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"${text}","zh":"m"}]', NULL, NULL, 1, '[]', 0, 0, ${id === "dt-w-dead" ? 1 : "NULL"})`,
).join(",\n")};

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('dt-p1', 'dt-w1', 1),
  ('dt-p1', 'dt-w2', 2),
  ('dt-p1', 'dt-w-dead', 3),
  ('dt-p2', 'dt-w3', 1),
  ('dt-p-arch', 'dt-w-arch', 1),
  ('dt-p-other', 'dt-w-other', 1),
  ('dt-p-topic-arch', 'dt-w-arch', 1);
`

interface JwksServer {
  readonly url: string
  close(): Promise<void>
}

function startJwksServer(jwk: unknown): Promise<JwksServer> {
  return new Promise((resolve) => {
    const server: Server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" })
      response.end(JSON.stringify({ keys: [jwk] }))
    })

    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo

      resolve({
        url: `http://127.0.0.1:${address.port}/jwks`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done())
          }),
      })
    })
  })
}

let worker: RunningWorker
let jwks: JwksServer
let key: TestKey
const tokens = new Map<string, Promise<string>>()

function token(oid: string): Promise<string> {
  let cached = tokens.get(oid)
  if (cached === undefined) {
    cached = mintToken(key, { oid })
    tokens.set(oid, cached)
  }
  return cached
}

async function request(
  path: string,
  options: {
    token?: string
    method?: string
    body?: unknown
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = {}
  if (options.token !== undefined) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  const init = {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  }

  try {
    return await fetch(`${worker.baseUrl}${path}`, init)
  } catch {
    // This suite runs synchronous `wrangler d1 execute` commands between HTTP
    // calls; during that pause wrangler dev can close an idle keep-alive
    // socket, and the next fetch fails with SocketError before the request
    // reaches the Worker. Retry once on a fresh connection.
    return fetch(`${worker.baseUrl}${path}`, init)
  }
}

async function call(
  oid: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  return request(path, { ...options, token: await token(oid) })
}

async function createProfile(
  oid: string,
  topicId: string | null = "dt-t1",
): Promise<void> {
  const response = await call(oid, "/v1/me/profile", {
    method: "POST",
    body: {
      characterName: "Hero",
      avatar: "alex",
      currentTopicId: topicId,
      locale: "en",
      now: NOW,
    },
  })

  if (response.status !== 201) {
    throw new Error(`profile creation failed: ${await response.text()}`)
  }
}

async function tasksFor(oid: string): Promise<DailyTasks> {
  const response = await call(oid, "/v1/me/daily-tasks")

  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  return response.json() as Promise<DailyTasks>
}

function insertSession(
  oid: string,
  id: string,
  kind: "daily" | "monthly" | "free" | "challenge",
  finishedAt: number,
): void {
  worker.query(
    `INSERT INTO sessions (id, user_id, kind, local_date, content_version, xp_earned, finished_at, created_at)
     VALUES ('${id}', '${oid}', '${kind}', '2026-12-18', 'v1', 0, ${finishedAt}, ${finishedAt})`,
  )
}

function insertDictation(oid: string, id: string, createdAt: number): void {
  worker.query(
    `INSERT INTO dictation_sessions
       (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
     VALUES
       ('${id}', '${oid}', 'dt-t1', 'Daily topic', '每日主题', '[]', 'dictation/${id}/paper.png', 'image/png', 1, ${createdAt})`,
  )
}

function insertChallenge(
  oid: string,
  id: string,
  finishedAt: number,
  correctCount: number,
  incorrectCount: number,
): void {
  worker.query(
    `INSERT INTO challenge_sessions
       (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at)
     VALUES
       ('${id}', '${oid}', ${correctCount}, ${incorrectCount}, 60, ${finishedAt - 60_000}, ${finishedAt})`,
  )
}

function introduce(
  oid: string,
  packId: string,
  wordId: string,
): void {
  worker.query(
    `INSERT OR IGNORE INTO pack_introductions (user_id, pack_id, word_id, introduced_at)
     VALUES ('${oid}', '${packId}', '${wordId}', 0)`,
  )
}

/** Every live pack word of dt-t1; archived/other-topic words stay untouched. */
function introduceCurrentTopic(oid: string): void {
  introduce(oid, "dt-p1", "dt-w1")
  introduce(oid, "dt-p1", "dt-w2")
  introduce(oid, "dt-p2", "dt-w3")
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)

  try {
    worker = await startWorker(
      workerConfig,
      { ...TEST_ENV, JWKS_URL: jwks.url },
      { migrate: true, seed: SEED },
    )
  } catch (error) {
    await jwks.close()
    throw error
  }
}, 180_000)

afterAll(async () => {
  await worker?.stop()
  await jwks?.close()
})

describe("authorization", () => {
  it("answers 401 without a token", async () => {
    const response = await request("/v1/me/daily-tasks")
    const body = (await response.json()) as { error: { code: string } }

    expect(response.status).toBe(401)
    expect(body.error.code).toBe("unauthorized")
  })

  it("answers 404 profile_not_found when the caller has no profile", async () => {
    const response = await call("dt-ghost", "/v1/me/daily-tasks")
    const body = (await response.json()) as { error: { code: string } }

    expect(response.status).toBe(404)
    expect(body.error.code).toBe("profile_not_found")
  })
})

describe("task completion rules", () => {
  it("returns an empty state for a new day", async () => {
    const oid = "dt-empty"
    await createProfile(oid)

    const tasks = await tasksFor(oid)

    expect(tasks).toMatchObject({
      newWords: false,
      dictation: false,
      challenge: false,
      completedCount: 0,
      done: false,
      noNewWords: false,
    })
    expect(tasks.day).toBe(utc8DayKey(NOW))
  })

  it("counts a completed daily session as task one", async () => {
    const oid = "dt-daily"
    await createProfile(oid)
    insertSession(oid, "dt-daily-s", "daily", RANGE.start + 1_000)

    expect(await tasksFor(oid)).toMatchObject({
      newWords: true,
      completedCount: 1,
      done: false,
    })
  })

  it("counts a saved dictation and stops counting once it is deleted", async () => {
    const oid = "dt-dict"
    const id = "dt-dict-1"
    await createProfile(oid)
    insertDictation(oid, id, RANGE.start + 1_000)

    expect(await tasksFor(oid)).toMatchObject({
      dictation: true,
      completedCount: 1,
    })

    const deleted = await call(oid, `/v1/me/dictations/${id}`, {
      method: "DELETE",
    })
    expect(deleted.status).toBe(204)

    expect(await tasksFor(oid)).toMatchObject({
      dictation: false,
      completedCount: 0,
    })
  })

  it("counts a challenge only when it has at least one answer", async () => {
    const zero = "dt-chal-zero"
    await createProfile(zero)
    insertChallenge(zero, "dt-chal-0", RANGE.start + 1_000, 0, 0)

    expect(await tasksFor(zero)).toMatchObject({
      challenge: false,
      completedCount: 0,
    })

    const answered = "dt-chal-ok"
    await createProfile(answered)
    insertChallenge(answered, "dt-chal-1", RANGE.start + 1_000, 2, 1)

    expect(await tasksFor(answered)).toMatchObject({
      challenge: true,
      completedCount: 1,
    })
  })

  it("never counts a monthly review or Random Practice while new words remain", async () => {
    const monthly = "dt-monthly-open"
    await createProfile(monthly)
    insertSession(monthly, "dt-monthly-s", "monthly", RANGE.start + 1_000)

    expect(await tasksFor(monthly)).toMatchObject({
      newWords: false,
      completedCount: 0,
    })

    const free = "dt-free-open"
    await createProfile(free)
    insertSession(free, "dt-free-s", "free", RANGE.start + 1_000)

    expect(await tasksFor(free)).toMatchObject({
      newWords: false,
      noNewWords: false,
      completedCount: 0,
    })
  })

  it("counts Random Practice only once every current-topic live pack word is introduced", async () => {
    const oid = "dt-free-done"
    await createProfile(oid)
    introduceCurrentTopic(oid)
    insertSession(oid, "dt-free-done-s", "free", RANGE.start + 1_000)

    const done = await tasksFor(oid)

    expect(done).toMatchObject({
      newWords: true,
      noNewWords: true,
      completedCount: 1,
      done: false,
    })

    const partial = "dt-free-partial"
    await createProfile(partial)
    introduce(partial, "dt-p1", "dt-w1")
    introduce(partial, "dt-p1", "dt-w2")
    insertSession(partial, "dt-free-partial-s", "free", RANGE.start + 1_000)

    const before = await tasksFor(partial)

    expect(before).toMatchObject({
      newWords: false,
      noNewWords: false,
      completedCount: 0,
    })

    introduce(partial, "dt-p2", "dt-w3")

    expect(await tasksFor(partial)).toMatchObject({
      newWords: true,
      noNewWords: true,
      completedCount: 1,
    })
  })

  it("requires a current topic and ignores other topics' introductions", async () => {
    const noTopic = "dt-no-topic"
    await createProfile(noTopic, null)
    introduceCurrentTopic(noTopic)
    insertSession(noTopic, "dt-no-topic-s", "free", RANGE.start + 1_000)

    expect(await tasksFor(noTopic)).toMatchObject({
      newWords: false,
      noNewWords: false,
    })

    const otherTopic = "dt-other-topic"
    await createProfile(otherTopic, "dt-t2")
    // Introductions belong to dt-t1's packs, not to the current dt-t2 topic.
    introduceCurrentTopic(otherTopic)
    insertSession(otherTopic, "dt-other-topic-s", "free", RANGE.start + 1_000)

    expect(await tasksFor(otherTopic)).toMatchObject({
      newWords: false,
      noNewWords: false,
    })
  })

  it("still never counts monthly review when no new words remain", async () => {
    const oid = "dt-monthly-done"
    await createProfile(oid)
    introduceCurrentTopic(oid)
    insertSession(oid, "dt-monthly-done-s", "monthly", RANGE.start + 1_000)

    expect(await tasksFor(oid)).toMatchObject({
      newWords: false,
      noNewWords: true,
      completedCount: 0,
    })
  })

  it("completes the day only with all three tasks", async () => {
    const oid = "dt-all"
    await createProfile(oid)
    insertSession(oid, "dt-all-s", "daily", RANGE.start + 1_000)
    insertDictation(oid, "dt-all-d", RANGE.start + 1_000)
    insertChallenge(oid, "dt-all-c", RANGE.start + 1_000, 1, 0)

    expect(await tasksFor(oid)).toMatchObject({
      newWords: true,
      dictation: true,
      challenge: true,
      completedCount: 3,
      done: true,
    })
  })
})

describe("UTC+8 day boundary and ownership", () => {
  it("ignores rows before and at the next UTC+8 day boundary", async () => {
    const oid = "dt-bounds"
    await createProfile(oid)
    insertSession(oid, "dt-bounds-before", "daily", RANGE.start - 1)
    insertSession(oid, "dt-bounds-next", "daily", RANGE.end)
    insertDictation(oid, "dt-bounds-d-before", RANGE.start - 1)
    insertDictation(oid, "dt-bounds-d-next", RANGE.end)
    insertChallenge(oid, "dt-bounds-c-before", RANGE.start - 1, 1, 0)
    insertChallenge(oid, "dt-bounds-c-next", RANGE.end, 1, 0)

    expect(await tasksFor(oid)).toMatchObject({
      newWords: false,
      dictation: false,
      challenge: false,
      completedCount: 0,
      done: false,
    })
  })

  it("includes rows at the day's start and just before its end", async () => {
    const oid = "dt-edges"
    await createProfile(oid)
    insertSession(oid, "dt-edges-s", "daily", RANGE.start)
    insertDictation(oid, "dt-edges-d", RANGE.end - 1)
    insertChallenge(oid, "dt-edges-c", RANGE.start, 1, 0)

    expect(await tasksFor(oid)).toMatchObject({
      newWords: true,
      dictation: true,
      challenge: true,
      completedCount: 3,
      done: true,
    })
  })

  it("keeps every row scoped to its owner", async () => {
    const owner = "dt-owner"
    const caller = "dt-caller"
    await createProfile(owner)
    await createProfile(caller)
    introduceCurrentTopic(owner)
    insertSession(owner, "dt-owner-s", "daily", RANGE.start + 1_000)
    insertDictation(owner, "dt-owner-d", RANGE.start + 1_000)
    insertChallenge(owner, "dt-owner-c", RANGE.start + 1_000, 1, 0)
    insertSession(owner, "dt-owner-f", "free", RANGE.start + 1_000)

    expect(await tasksFor(caller)).toMatchObject({
      newWords: false,
      dictation: false,
      challenge: false,
      completedCount: 0,
      done: false,
      noNewWords: false,
    })

    expect(await tasksFor(owner)).toMatchObject({
      newWords: true,
      dictation: true,
      challenge: true,
      completedCount: 3,
      done: true,
      noNewWords: true,
    })
  })
})
