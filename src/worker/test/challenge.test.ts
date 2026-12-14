import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { ChallengePage } from "../../shared/challenge"
import type { MeResponse } from "../../shared/me"
import { METRIC_NAMES } from "../../shared/metrics"
import type { ChallengeCommitResult } from "../../shared/provider"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier: the timed-challenge routes on the real Worker, the real local D1
 * and real RS256 tokens. Every assertion is scoped to the identity it wrote.
 */

const NOW = Date.now()
const DAY = 24 * 60 * 60 * 1000

vi.setConfig({ testTimeout: 90_000 })

const CHALLENGE_SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('c-t1', 'Challenge topic', '挑战主题', 'CT', 'd', 'd', 1, 0, 0, NULL);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('c-p1', 'c-t1', 'Challenge pack', '挑战包', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('c-w1', 'apple', '/apple/', 'noun', 'm', '苹果', 'd', 'd', '[{"en":"I see an apple.","zh":"我看到一个苹果。"}]', NULL, '🍎', 1, '[]', 0, 0, NULL),
  ('c-w2', 'banana', '/banana/', 'noun', 'm', '香蕉', 'd', 'd', '[{"en":"I see a banana.","zh":"我看到一个香蕉。"}]', NULL, '🍌', 1, '[]', 0, 0, NULL),
  ('c-w3', 'cherry', '/cherry/', 'noun', 'm', '樱桃', 'd', 'd', '[{"en":"I see a cherry.","zh":"我看到一个樱桃。"}]', NULL, '🍒', 1, '[]', 0, 0, NULL);

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('c-p1', 'c-w1', 1),
  ('c-p1', 'c-w2', 2),
  ('c-p1', 'c-w3', 3);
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

async function call(
  path: string,
  options: { token?: string; method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = {}

  if (options.token !== undefined) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json"
  }

  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T
}

function count(table: string, where: string): number {
  return (
    worker.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`,
    )[0]?.n ?? 0
  )
}

async function createProfile(oid: string): Promise<MeResponse["profile"]> {
  const response = await call("/v1/me/profile", {
    token: await token(oid),
    method: "POST",
    body: {
      characterName: "Hero",
      avatar: "alex",
      currentTopicId: "c-t1",
      locale: "en",
      now: Date.now(),
    },
  })

  if (response.status !== 201) {
    throw new Error(`profile creation failed: ${await response.text()}`)
  }

  return json<MeResponse["profile"]>(response)
}

interface ProfileRow {
  xp: number
  completed_sessions: number
  streak_count: number
  best_streak: number
  last_streak_date: string | null
  care_tokens: number
  sessions_since_last_token: number
  last_practice_at: number
  frozen_days: number
}

function profileRow(oid: string): ProfileRow {
  const row = worker.query<ProfileRow>(
    `SELECT xp, completed_sessions, streak_count, best_streak,
            last_streak_date, care_tokens, sessions_since_last_token,
            last_practice_at, frozen_days
       FROM profiles WHERE user_id = '${oid}'`,
  )[0]

  if (row === undefined) throw new Error(`no profile for ${oid}`)
  return row
}

function commitPayload(
  overrides: {
    id?: string
    kind?: string
    correctCount?: number
    incorrectCount?: number
    durationSeconds?: number
    startedAt?: number
    finishedAt?: number
    words?: string[]
    xp?: number
    profile?: Record<string, unknown>
    metrics?: Record<string, number>
    includeChallenge?: boolean
  } = {},
) {
  const xp = overrides.xp ?? 7
  const finishedAt = overrides.finishedAt ?? NOW
  const words = overrides.words ?? ["c-w1", "c-w2"]
  const value: Record<string, unknown> = {
    session: {
      id: overrides.id ?? "c-session-1",
      kind: overrides.kind ?? "challenge",
      localDate: "2026-12-14",
      contentVersion: "0.3.0",
      xpEarned: xp,
      finishedAt,
    },
    now: NOW,
    profile: {
      xp,
      lastPracticeAt: finishedAt,
      lastWakeAt: null,
      frozenDays: 0,
      careTokens: 0,
      sessionsSinceLastToken: 1,
      completedSessions: 1,
      streakCount: 1,
      bestStreak: 1,
      lastStreakDate: "2026-12-14",
      lastMonthlyReviewAt: null,
      ...overrides.profile,
    },
    progress: words.map((wordId) => ({
      wordId,
      status: "learning",
      strength: 0.4,
      nextReviewAt: finishedAt + DAY,
      correctCount: 1,
      wrongCount: 0,
      firstSeenAt: finishedAt,
      lastSeenAt: finishedAt,
      masteryXpAwarded: false,
    })),
    introductions: [],
    metrics: overrides.metrics ?? {
      [METRIC_NAMES.sessionCompleted]: 1,
      [METRIC_NAMES.xpEarned]: xp,
    },
  }

  if (overrides.includeChallenge !== false) {
    value.challenge = {
      correctCount: overrides.correctCount ?? 2,
      incorrectCount: overrides.incorrectCount ?? 1,
      durationSeconds: overrides.durationSeconds ?? 60,
      startedAt: overrides.startedAt ?? finishedAt - 60_000,
    }
  }

  return value
}

function zeroAnswerPayload(id: string, finishedAt: number, current: ProfileRow) {
  return {
    session: {
      id,
      kind: "challenge",
      localDate: "2026-12-14",
      contentVersion: "0.3.0",
      xpEarned: 0,
      finishedAt,
    },
    now: NOW,
    profile: {
      xp: current.xp,
      lastPracticeAt: finishedAt,
      lastWakeAt: null,
      frozenDays: current.frozen_days,
      careTokens: current.care_tokens,
      sessionsSinceLastToken: current.sessions_since_last_token,
      completedSessions: current.completed_sessions,
      streakCount: current.streak_count,
      bestStreak: current.best_streak,
      lastStreakDate: current.last_streak_date,
      lastMonthlyReviewAt: null,
    },
    progress: [],
    introductions: [],
    metrics: {},
    challenge: {
      correctCount: 0,
      incorrectCount: 0,
      durationSeconds: 60,
      startedAt: finishedAt - 60_000,
    },
  }
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)

  try {
    worker = await startWorker(
      workerConfig,
      { ...TEST_ENV, JWKS_URL: jwks.url },
      { migrate: true, seed: CHALLENGE_SEED },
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
  it("answers 401 to the challenge routes without a token", async () => {
    for (const [method, path] of [
      ["GET", "/v1/me/challenges"],
      ["POST", "/v1/me/challenges"],
    ] as const) {
      const response = await call(path, {
        method,
        body: method === "POST" ? {} : undefined,
      })

      expect(response.status, `${method} ${path}`).toBe(401)
    }
  })
})

describe("challenge commit", () => {
  it("writes the session, history, profile, progress and metrics in one batch", async () => {
    const oid = "c-user"
    await createProfile(oid)

    const response = await call("/v1/me/challenges", {
      token: await token(oid),
      method: "POST",
      body: commitPayload(),
    })
    const result = await json<ChallengeCommitResult>(response)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(result.challenge).toEqual({
      id: "c-session-1",
      finishedAt: NOW,
      correctCount: 2,
      incorrectCount: 1,
      durationSeconds: 60,
      xpEarned: 7,
    })
    expect(result.me.profile?.xp).toBe(7)
    expect(result.me.profile?.completedSessions).toBe(1)
    expect(result.me.progress.map((row) => row.wordId).sort()).toEqual([
      "c-w1",
      "c-w2",
    ])

    expect(
      worker.query<{ kind: string; xp_earned: number }>(
        "SELECT kind, xp_earned FROM sessions WHERE user_id = 'c-user' AND id = 'c-session-1'",
      )[0],
    ).toEqual({ kind: "challenge", xp_earned: 7 })
    expect(
      worker.query<{
        correct_count: number
        incorrect_count: number
        duration_seconds: number
        started_at: number
        finished_at: number
      }>(
        `SELECT correct_count, incorrect_count, duration_seconds, started_at, finished_at
           FROM challenge_sessions WHERE id = 'c-session-1'`,
      )[0],
    ).toEqual({
      correct_count: 2,
      incorrect_count: 1,
      duration_seconds: 60,
      started_at: NOW - 60_000,
      finished_at: NOW,
    })
    expect(
      worker.query<{ value: number }>(
        "SELECT value FROM metrics WHERE user_id = 'c-user' AND name = 'session.completed'",
      )[0]?.value,
    ).toBe(1)
  })

  it("returns the stored result on a replay without applying progress twice", async () => {
    const response = await call("/v1/me/challenges", {
      token: await token("c-user"),
      method: "POST",
      body: commitPayload(),
    })
    const result = await json<ChallengeCommitResult>(response)

    expect(response.status).toBe(200)
    expect(result.challenge.id).toBe("c-session-1")
    expect(result.challenge.xpEarned).toBe(7)
    expect(count("challenge_sessions", "id = 'c-session-1'")).toBe(1)
    expect(count("sessions", "user_id = 'c-user' AND id = 'c-session-1'")).toBe(1)
    expect(
      worker.query<{ value: number }>(
        "SELECT value FROM metrics WHERE user_id = 'c-user' AND name = 'session.completed'",
      )[0]?.value,
    ).toBe(1)
  })

  it("answers 404 when another user reuses the id", async () => {
    await createProfile("c-other")

    const response = await call("/v1/me/challenges", {
      token: await token("c-other"),
      method: "POST",
      body: commitPayload({ id: "c-session-1" }),
    })

    expect(response.status).toBe(404)
    expect(
      count("challenge_sessions", "id = 'c-session-1' AND user_id = 'c-other'"),
    ).toBe(0)
  })

  it("saves a zero-answer timeout as history only", async () => {
    const oid = "c-zero"
    await createProfile(oid)
    const before = profileRow(oid)

    const response = await call("/v1/me/challenges", {
      token: await token(oid),
      method: "POST",
      body: zeroAnswerPayload("c-zero-1", NOW, before),
    })
    const result = await json<ChallengeCommitResult>(response)

    expect(response.status).toBe(200)
    expect(result.challenge).toEqual({
      id: "c-zero-1",
      finishedAt: NOW,
      correctCount: 0,
      incorrectCount: 0,
      durationSeconds: 60,
      xpEarned: 0,
    })
    expect(
      worker.query<{ kind: string; xp_earned: number }>(
        "SELECT kind, xp_earned FROM sessions WHERE user_id = 'c-zero' AND id = 'c-zero-1'",
      )[0],
    ).toEqual({ kind: "challenge", xp_earned: 0 })
    expect(count("challenge_sessions", "id = 'c-zero-1'")).toBe(1)
    expect(profileRow(oid)).toEqual(before)
    expect(
      worker.query<{ value: number }>(
        "SELECT value FROM metrics WHERE user_id = 'c-zero' AND name = 'session.completed'",
      )[0]?.value,
    ).toBe(0)
    expect(count("progress", "user_id = 'c-zero'")).toBe(0)
  })

  it("refuses a non-challenge kind and malformed challenge blocks", async () => {
    for (const body of [
      commitPayload({ id: "c-bad-kind", kind: "daily" }),
      commitPayload({ id: "c-bad-count", correctCount: -1 }),
      commitPayload({ id: "c-bad-missing", includeChallenge: false }),
    ]) {
      const response = await call("/v1/me/challenges", {
        token: await token("c-user"),
        method: "POST",
        body,
      })

      expect(response.status).toBe(422)
    }

    expect(
      count(
        "challenge_sessions",
        "id IN ('c-bad-kind', 'c-bad-count', 'c-bad-missing')",
      ),
    ).toBe(0)
  })
})

describe("challenge history", () => {
  it("pages the caller's runs newest first and excludes other users", async () => {
    const oid = "c-history"
    await createProfile(oid)
    const current = profileRow(oid)

    await call("/v1/me/challenges", {
      token: await token(oid),
      method: "POST",
      body: zeroAnswerPayload("c-h1", NOW, current),
    })
    await call("/v1/me/challenges", {
      token: await token(oid),
      method: "POST",
      body: zeroAnswerPayload("c-h2", NOW - 1_000, current),
    })
    await call("/v1/me/challenges", {
      token: await token(oid),
      method: "POST",
      body: zeroAnswerPayload("c-h3", NOW - 2_000, current),
    })
    await call("/v1/me/challenges", {
      token: await token("c-other"),
      method: "POST",
      body: zeroAnswerPayload("c-other-h1", NOW, profileRow("c-other")),
    })

    const first = await call("/v1/me/challenges?limit=2", {
      token: await token(oid),
    })
    const page = await json<ChallengePage>(first)

    expect(first.status).toBe(200)
    expect(page.items.map((item) => item.id)).toEqual(["c-h1", "c-h2"])
    expect(page.items[0]).toEqual({
      id: "c-h1",
      finishedAt: NOW,
      correctCount: 0,
      incorrectCount: 0,
      durationSeconds: 60,
      xpEarned: 0,
    })
    expect(page.nextCursor).not.toBeNull()

    const second = await call(
      `/v1/me/challenges?limit=2&before=${encodeURIComponent(page.nextCursor!)}`,
      { token: await token(oid) },
    )
    const rest = await json<ChallengePage>(second)

    expect(rest.items.map((item) => item.id)).toEqual(["c-h3"])
    expect(rest.nextCursor).toBeNull()
    expect(rest.items.some((item) => item.id === "c-other-h1")).toBe(false)
  })

  it("refuses a malformed cursor and limit", async () => {
    for (const query of ["?before=not-a-cursor", "?limit=0", "?limit=abc"]) {
      const response = await call(`/v1/me/challenges${query}`, {
        token: await token("c-history"),
      })

      expect(response.status, query).toBe(422)
    }
  })
})
