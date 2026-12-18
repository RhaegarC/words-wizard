import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { MeResponse } from "../../shared/me"
import { utc8DayKey } from "../../shared/dailyTasks"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 60: the real Worker and local D1 advance the
 * daily-task streak when the third task of a UTC+8 day is saved, expose the
 * effective streak through `/v1/me`, and keep Care Token freezes off it.
 */

vi.setConfig({ testTimeout: 90_000 })

const NOW = Date.now()
const DAY = 86_400_000
const TODAY = utc8DayKey(NOW)
const YESTERDAY = utc8DayKey(NOW - DAY)
const TWO_DAYS_AGO = utc8DayKey(NOW - 2 * DAY)

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
])

interface SeedProfile {
  oid: string
  topicId?: string
  count?: number
  best?: number
  lastDate?: string | null
  careTokens?: number
  lastPracticeAt?: number
}

const PROFILES: SeedProfile[] = [
  { oid: "st-eff-today", count: 4, best: 9, lastDate: TODAY },
  { oid: "st-eff-yesterday", count: 4, best: 9, lastDate: YESTERDAY },
  { oid: "st-eff-old", count: 4, best: 9, lastDate: TWO_DAYS_AGO },
  { oid: "st-eff-null" },
  { oid: "st-order-1" },
  { oid: "st-order-2" },
  { oid: "st-order-3" },
  { oid: "st-gap", count: 5, best: 9, lastDate: TWO_DAYS_AGO },
  { oid: "st-consecutive", count: 5, best: 9, lastDate: YESTERDAY },
  { oid: "st-history" },
  { oid: "st-failed" },
  { oid: "st-free", topicId: "sf-t1" },
  {
    oid: "st-care",
    count: 4,
    best: 9,
    lastDate: YESTERDAY,
    careTokens: 1,
    lastPracticeAt: NOW - 3 * DAY,
  },
  { oid: "st-reject" },
]

function profileSeedSql(profile: SeedProfile): string {
  const topic = profile.topicId ?? "st-t1"
  const count = profile.count ?? 0
  const best = profile.best ?? 0
  const last = profile.lastDate === null || profile.lastDate === undefined
    ? "NULL"
    : `'${profile.lastDate}'`
  const lastPractice = profile.lastPracticeAt ?? NOW

  return `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('${profile.oid}', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale)
VALUES ('${profile.oid}', 'Hero', 'alex', '${topic}', 0, ${NOW - 10 * DAY}, ${lastPractice}, NULL, 0, ${profile.careTokens ?? 0}, 0, 0, ${count}, ${best}, ${last}, NULL, 'en');
INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded)
VALUES ('${profile.oid}', 's-w1', 'learning', 0.4, 0, 1, 0, 0, 0, 0);`
}

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('st-t1', 'Streak topic', '连续主题', 'ST', 'd', 'd', 1, 0, 0, NULL),
  ('sf-t1', 'Free topic', '随机主题', 'FT', 'd', 'd', 2, 0, 0, NULL);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('st-p1', 'st-t1', 'Streak pack', '连续包', 1, 0, 0, NULL),
  ('sf-p1', 'sf-t1', 'Free pack', '随机包', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('s-w1', 'alpha', '/alpha/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"alpha","zh":"m"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('sf-w1', 'bravo', '/bravo/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"bravo","zh":"m"}]', NULL, NULL, 1, '[]', 0, 0, NULL);

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('st-p1', 's-w1', 1),
  ('sf-p1', 'sf-w1', 1);

${PROFILES.map(profileSeedSql).join("\n")}
INSERT INTO pack_introductions (user_id, pack_id, word_id, introduced_at) VALUES
  ('st-free', 'sf-p1', 'sf-w1', 0);
INSERT INTO sessions (id, user_id, kind, local_date, content_version, xp_earned, finished_at, created_at) VALUES
  ('st-history-old-daily', 'st-history', 'daily', '${YESTERDAY}', 'v1', 0, ${NOW - DAY}, ${NOW - DAY}),
  ('st-history-old-challenge', 'st-history', 'challenge', '${YESTERDAY}', 'v1', 0, ${NOW - DAY}, ${NOW - DAY});
INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at) VALUES
  ('11111111-1111-4111-8111-000000000900', 'st-history', 'st-t1', 'Streak topic', '连续主题', '[]', 'dictation/old.png', 'image/png', 1, ${NOW - DAY});
INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at) VALUES
  ('st-history-old-challenge', 'st-history', 1, 0, 60, ${NOW - DAY - 60_000}, ${NOW - DAY});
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
  oid: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${await token(oid)}`,
  }

  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function me(oid: string): Promise<MeResponse> {
  const response = await call(oid, "/v1/me")
  expect(response.status).toBe(200)
  return response.json() as Promise<MeResponse>
}

function commitProfile() {
  return {
    xp: 0,
    lastPracticeAt: NOW,
    frozenDays: 0,
    careTokens: 0,
    sessionsSinceLastToken: 0,
    completedSessions: 0,
    lastMonthlyReviewAt: null,
  }
}

async function completeDaily(oid: string, suffix: string): Promise<void> {
  const response = await call(oid, "/v1/me/sessions", {
    method: "POST",
    body: {
      session: {
        id: `st-${oid}-daily-${suffix}`,
        kind: "daily",
        localDate: TODAY,
        contentVersion: "v1",
        xpEarned: 0,
        finishedAt: NOW,
      },
      now: NOW,
      profile: commitProfile(),
      progress: [],
      introductions: [],
      metrics: {},
    },
  })

  expect(response.status).toBe(200)
}

async function completeChallenge(oid: string, suffix: string): Promise<void> {
  const response = await call(oid, "/v1/me/challenges", {
    method: "POST",
    body: {
      session: {
        id: `st-${oid}-challenge-${suffix}`,
        kind: "challenge",
        localDate: TODAY,
        contentVersion: "v1",
        xpEarned: 1,
        finishedAt: NOW,
      },
      now: NOW,
      profile: commitProfile(),
      progress: [],
      introductions: [],
      metrics: {},
      challenge: {
        correctCount: 1,
        incorrectCount: 0,
        durationSeconds: 60,
        startedAt: NOW - 60_000,
      },
    },
  })

  expect(response.status).toBe(200)
}

let dictationCounter = 0

async function completeDictation(oid: string): Promise<void> {
  dictationCounter += 1
  const id = `11111111-1111-4111-8111-${String(dictationCounter).padStart(12, "0")}`
  const form = new FormData()
  form.append("id", id)
  form.append("topicId", "st-t1")
  form.append("words", JSON.stringify(["s-w1"]))
  form.append("file", new Blob([PNG], { type: "image/png" }), "paper.png")

  const response = await fetch(`${worker.baseUrl}/v1/me/dictations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await token(oid)}` },
    body: form,
  })

  expect(response.status).toBe(201)
}

type Task = "daily" | "dictation" | "challenge"

async function completeTask(
  oid: string,
  task: Task,
  suffix: string,
): Promise<void> {
  if (task === "daily") await completeDaily(oid, suffix)
  else if (task === "dictation") await completeDictation(oid)
  else await completeChallenge(oid, suffix)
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

describe("effective streak on /v1/me", () => {
  it("shows the count when the last complete day is today or yesterday, else zero", async () => {
    expect((await me("st-eff-today")).profile).toMatchObject({
      streakCount: 4,
      bestStreak: 9,
    })
    expect((await me("st-eff-yesterday")).profile).toMatchObject({
      streakCount: 4,
      bestStreak: 9,
    })
    expect((await me("st-eff-old")).profile).toMatchObject({
      streakCount: 0,
      bestStreak: 9,
    })
    expect((await me("st-eff-null")).profile).toMatchObject({
      streakCount: 0,
      bestStreak: 0,
    })
    expect((await me("st-eff-today")).profile).not.toHaveProperty(
      "lastStreakDate",
    )
  })
})

describe("advancing on the third task", () => {
  const ORDERS: readonly Task[][] = [
    ["daily", "dictation", "challenge"],
    ["dictation", "challenge", "daily"],
    ["challenge", "daily", "dictation"],
  ]

  for (const [index, order] of ORDERS.entries()) {
    it(`advances once when the third task is ${order[2]}`, async () => {
      const oid = `st-order-${index + 1}`

      await completeTask(oid, order[0], "one")
      expect((await me(oid)).profile?.streakCount).toBe(0)

      await completeTask(oid, order[1], "two")
      expect((await me(oid)).profile?.streakCount).toBe(0)

      await completeTask(oid, order[2], "three")
      const finished = (await me(oid)).profile

      expect(finished?.streakCount).toBe(1)
      expect(finished?.bestStreak).toBe(1)
    })
  }

  it("does not increment again when another task is saved the same day", async () => {
    const oid = "st-order-1"
    const before = (await me(oid)).profile

    await completeDaily(oid, "extra")
    await completeChallenge(oid, "extra")

    const after = (await me(oid)).profile
    expect(after?.streakCount).toBe(before?.streakCount)
    expect(after?.bestStreak).toBe(before?.bestStreak)
  })

  it("increments a consecutive run and preserves the best streak", async () => {
    const oid = "st-consecutive"
    expect((await me(oid)).profile?.streakCount).toBe(5)

    await completeTask(oid, "daily", "consecutive")
    await completeTask(oid, "dictation", "consecutive")
    await completeTask(oid, "challenge", "consecutive")

    expect((await me(oid)).profile).toMatchObject({
      streakCount: 6,
      bestStreak: 9,
    })
  })

  it("resets to one after a gap", async () => {
    const oid = "st-gap"
    expect((await me(oid)).profile?.streakCount).toBe(0)

    await completeTask(oid, "daily", "gap")
    await completeTask(oid, "dictation", "gap")
    await completeTask(oid, "challenge", "gap")

    expect((await me(oid)).profile).toMatchObject({
      streakCount: 1,
      bestStreak: 9,
    })
  })

  it("counts a Random Practice run as task one only when the topic has no new words", async () => {
    const oid = "st-free"

    await completeTask(oid, "dictation", "free")
    await completeTask(oid, "challenge", "free")

    const response = await call(oid, "/v1/me/sessions", {
      method: "POST",
      body: {
        session: {
          id: "st-free-session",
          kind: "free",
          localDate: TODAY,
          contentVersion: "v1",
          xpEarned: 0,
          finishedAt: NOW,
        },
        now: NOW,
        profile: commitProfile(),
        progress: [],
        introductions: [],
        metrics: {},
      },
    })

    expect(response.status).toBe(200)
    expect((await me(oid)).profile).toMatchObject({
      streakCount: 1,
      bestStreak: 1,
    })
  })

  it("does not backfill from activities recorded before the release", async () => {
    const oid = "st-history"

    expect((await me(oid)).profile).toMatchObject({
      streakCount: 0,
      bestStreak: 0,
    })

    await completeTask(oid, "daily", "history")
    await completeTask(oid, "dictation", "history")
    await completeTask(oid, "challenge", "history")

    expect((await me(oid)).profile).toMatchObject({
      streakCount: 1,
      bestStreak: 1,
    })
  })

  it("does not advance when the third task save fails validation", async () => {
    const oid = "st-failed"

    await completeTask(oid, "daily", "failed")
    await completeTask(oid, "dictation", "failed")

    const response = await call(oid, "/v1/me/challenges", {
      method: "POST",
      body: {
        session: {
          id: "st-failed-invalid",
          kind: "challenge",
          localDate: TODAY,
          contentVersion: "v1",
          xpEarned: 1,
          finishedAt: NOW,
        },
        now: NOW,
        profile: commitProfile(),
        progress: [],
        introductions: [],
        metrics: {},
        challenge: {
          correctCount: -1,
          incorrectCount: 0,
          durationSeconds: 60,
          startedAt: NOW - 60_000,
        },
      },
    })

    expect(response.status).toBe(422)
    expect((await me(oid)).profile).toMatchObject({
      streakCount: 0,
      bestStreak: 0,
    })
  })
})

describe("Care Token freeze and removed commit fields", () => {
  it("freezes dormancy only and leaves the daily-task streak untouched", async () => {
    const response = await call("st-care", "/v1/me/care", {
      method: "POST",
      body: { action: "freeze", eventId: "st-care-1" },
    })
    const body = (await response.json()) as {
      profile: MeResponse["profile"]
    }

    expect(response.status).toBe(200)
    expect(body.profile).toMatchObject({
      careTokens: 0,
      frozenDays: 1,
      streakCount: 4,
      bestStreak: 9,
    })
  })

  it("rejects a session commit that still carries streak fields", async () => {
    const oid = "st-reject"
    const response = await call(oid, "/v1/me/sessions", {
      method: "POST",
      body: {
        session: {
          id: "st-reject-session",
          kind: "daily",
          localDate: TODAY,
          contentVersion: "v1",
          xpEarned: 0,
          finishedAt: NOW,
        },
        now: NOW,
        profile: {
          ...commitProfile(),
          streakCount: 3,
          bestStreak: 9,
          lastStreakDate: TODAY,
        },
        progress: [],
        introductions: [],
        metrics: {},
      },
    })
    const body = (await response.json()) as { error: { code: string } }

    expect(response.status).toBe(422)
    expect(body.error.code).toBe("validation_failed")
    expect((await me(oid)).profile).toMatchObject({
      streakCount: 0,
      bestStreak: 0,
    })
  })
})
