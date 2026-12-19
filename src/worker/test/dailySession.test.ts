import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { MeResponse } from "../../shared/me"
import { METRIC_NAMES } from "../../shared/metrics"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier: a whole-pack daily session commit (feature 67) through the real
 * Worker and local D1. The 320-word pack proves both the raised row bound and
 * the raised session body cap.
 */

const NOW = Date.now()
const DAY = 24 * 60 * 60 * 1000
const PACK_SIZE = 320

vi.setConfig({ testTimeout: 90_000 })

function seedSql(): string {
  const lines = [
    `INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES ('ds-t1', 'Daily pack topic', '每日单词包主题', 'DP', 'd', 'd', 1, 0, 0, NULL);`,
    `INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES ('ds-p1', 'ds-t1', 'Whole pack', '完整包', 1, 0, 0, NULL);`,
  ]

  for (let index = 1; index <= PACK_SIZE; index += 1) {
    const id = `ds-w${index}`
    lines.push(
      `INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES ('${id}', '${id}', '/${id}/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see ${id}.","zh":"我看到 ${id}。"}]', NULL, NULL, 1, '[]', 0, 0, NULL);`,
      `INSERT INTO pack_words (pack_id, word_id, position) VALUES ('ds-p1', '${id}', ${index});`,
    )
  }

  return lines.join("\n")
}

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
let tokenValue: string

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
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

function wordIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `ds-w${index + 1}`)
}

function commitPayload(
  sessionId: string,
  count: number,
  xp: number,
): Record<string, unknown> {
  const ids = wordIds(count)

  return {
    session: {
      id: sessionId,
      kind: "daily",
      localDate: "2026-12-19",
      contentVersion: "0.3.0",
      xpEarned: xp,
      finishedAt: NOW,
    },
    now: NOW,
    profile: {
      xp,
      lastPracticeAt: NOW,
      lastWakeAt: null,
      frozenDays: 0,
      careTokens: 0,
      sessionsSinceLastToken: 1,
      completedSessions: 1,
      lastMonthlyReviewAt: null,
    },
    progress: ids.map((wordId) => ({
      wordId,
      status: "learning",
      strength: 0.4,
      nextReviewAt: NOW + DAY,
      correctCount: 1,
      wrongCount: 0,
      firstSeenAt: NOW,
      lastSeenAt: NOW,
      masteryXpAwarded: false,
    })),
    introductions: ids.map((wordId) => ({
      packId: "ds-p1",
      wordId,
      introducedAt: NOW,
    })),
    metrics: {
      [METRIC_NAMES.sessionCompleted]: 1,
      [METRIC_NAMES.xpEarned]: xp,
    },
  }
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)
  tokenValue = await mintToken(key, { oid: "ds-user" })

  try {
    worker = await startWorker(
      workerConfig,
      { ...TEST_ENV, JWKS_URL: jwks.url },
      { migrate: true, seed: seedSql() },
    )
  } catch (error) {
    await jwks.close()
    throw error
  }

  const profile = await call("/v1/me/profile", {
    token: tokenValue,
    method: "POST",
    body: {
      characterName: "Hero",
      avatar: "alex",
      currentTopicId: "ds-t1",
      locale: "en",
      now: Date.now(),
    },
  })

  if (profile.status !== 201) {
    throw new Error(`profile creation failed: ${await profile.text()}`)
  }
}, 180_000)

afterAll(async () => {
  await worker?.stop()
  await jwks?.close()
})

describe("whole-pack daily session commit", () => {
  it("commits a 60-word pack with every introduction and progress row", async () => {
    const payload = commitPayload("ds-session-60", 60, 125)
    const response = await call("/v1/me/sessions", {
      token: tokenValue,
      method: "POST",
      body: payload,
    })
    const me = (await response.json()) as MeResponse

    expect(response.status).toBe(200)
    expect(me.profile?.xp).toBe(125)
    expect(me.progress).toHaveLength(60)
    expect(me.introductions).toHaveLength(60)

    const rowCount = (table: string, where: string) =>
      worker.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`,
      )[0]?.n ?? 0

    expect(rowCount("progress", "user_id = 'ds-user'")).toBe(60)
    expect(rowCount("pack_introductions", "user_id = 'ds-user'")).toBe(60)

    const replay = await call("/v1/me/sessions", {
      token: tokenValue,
      method: "POST",
      body: payload,
    })

    expect(replay.status).toBe(200)
    expect(rowCount("progress", "user_id = 'ds-user'")).toBe(60)
    expect(rowCount("pack_introductions", "user_id = 'ds-user'")).toBe(60)
  })

  it("accepts a whole-pack payload larger than the 64 KiB default body cap", async () => {
    const payload = commitPayload("ds-session-320", PACK_SIZE, 645)
    const bytes = JSON.stringify(payload).length

    expect(bytes).toBeGreaterThan(64 * 1024)

    const response = await call("/v1/me/sessions", {
      token: tokenValue,
      method: "POST",
      body: payload,
    })

    expect(response.status).toBe(200)

    const rowCount = (table: string, where: string) =>
      worker.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`,
      )[0]?.n ?? 0

    expect(rowCount("progress", "user_id = 'ds-user'")).toBe(PACK_SIZE)
    expect(
      rowCount("pack_introductions", "user_id = 'ds-user'"),
    ).toBe(PACK_SIZE)
  })
})
