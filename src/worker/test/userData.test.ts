import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { METRIC_NAMES } from "../../shared/metrics"
import type { MeResponse } from "../../shared/me"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier: the six `/v1/me` routes on the real Worker, the real local D1,
 * and real RS256 tokens verified against a local JWKS endpoint. The engine is
 * row-scoped per identity, so every user in this file has its own `oid` and
 * no assertion counts a table as a whole.
 */

/**
 * One commit timestamp for the whole file, so replaying a payload is an exact
 * byte-for-byte replay. It is well inside the server's ±24-hour window.
 */
const NOW = Date.now()
const DAY = 24 * 60 * 60 * 1000

// Every database assertion shells out to wrangler; the CLI cost, not the code
// under test, dominates a test's duration.
vi.setConfig({ testTimeout: 60_000 })

/**
 * Content the user routes need. Ids are prefixed so they cannot collide with
 * another host-tier file's fixtures, and the avatars come from the seed.
 */
const USER_SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('u-t1', 'User topic', '用户主题', '🔤', 'd', 'd', 1, 0, 0, NULL),
  ('u-t2', 'Second topic', '第二主题', '🔤', 'd', 'd', 2, 0, 0, NULL);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('u-p1', 'u-t1', 'Pack 1', '包 1', 1, 0, 0, NULL),
  ('u-p2', 'u-t1', 'Pack 2', '包 2', 2, 0, 0, NULL),
  ('u-p3', 'u-t2', 'Pack 3', '包 3', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('u-w1', 'u-w1', '/w1/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see u-w1.","zh":"我看到 u-w1。"}]', NULL, NULL, 1, '["abstract"]', 0, 0, NULL),
  ('u-w2', 'u-w2', '/w2/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see u-w2.","zh":"我看到 u-w2。"}]', NULL, NULL, 1, '["abstract"]', 0, 0, NULL),
  ('u-w3', 'u-w3', '/w3/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see u-w3.","zh":"我看到 u-w3。"}]', NULL, NULL, 1, '["abstract"]', 0, 0, NULL);

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('u-p1', 'u-w1', 1),
  ('u-p1', 'u-w2', 2),
  ('u-p2', 'u-w3', 1),
  ('u-p3', 'u-w1', 1);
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

/** A token with identity claims, minted fresh so a later call can differ. */
function identityToken(
  oid: string,
  claims: Record<string, unknown>,
): Promise<string> {
  return mintToken(key, { oid, ...claims })
}
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
])
async function uploadAvatar(
  tokenValue: string,
  bytes: Uint8Array = PNG,
  options: { name?: string; type?: string; field?: string } = {},
): Promise<Response> {
  const form = new FormData()
  form.set(
    options.field ?? "file",
    new File([new Uint8Array(bytes)], options.name ?? "avatar.png", {
      type: options.type ?? "image/png",
    }),
  )
  return fetch(`${worker.baseUrl}/v1/me/avatar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokenValue}` },
    body: form,
  })
}
function profileAvatarKey(oid: string): string | null {
  return (
    worker.query<{ user_avatar_key: string | null }>(
      `SELECT user_avatar_key FROM profiles WHERE user_id = '${oid}'`,
    )[0]?.user_avatar_key ?? null
  )
}
interface Call {
  readonly token?: string
  readonly method?: string
  readonly body?: unknown
  readonly rawBody?: string
  readonly headers?: Record<string, string>
}

async function call(path: string, options: Call = {}): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers }

  if (options.token !== undefined) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.body !== undefined || options.rawBody !== undefined) {
    headers["Content-Type"] = "application/json"
  }

  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.rawBody ??
      (options.body === undefined ? undefined : JSON.stringify(options.body)),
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

async function createProfile(
  oid: string,
  overrides: Record<string, unknown> = {},
): Promise<MeResponse["profile"]> {
  const response = await call("/v1/me/profile", {
    token: await token(oid),
    method: "POST",
    body: {
      characterName: "Hero",
      nickname: "Hero",
      avatar: "alex",
      currentTopicId: "u-t1",
      locale: "en",
      now: Date.now(),
      ...overrides,
    },
  })

  if (response.status !== 201) {
    throw new Error(`profile creation failed: ${await response.text()}`)
  }

  return json<MeResponse["profile"]>(response)
}

function commitPayload(
  overrides: {
    sessionId?: string
    kind?: string
    words?: string[]
    introductions?: Array<{
      packId: string
      wordId: string
      introducedAt?: number
    }>
    profile?: Record<string, unknown>
    metrics?: Record<string, number>
  } = {},
) {
  const now = NOW
  const words = overrides.words ?? ["u-w1"]

  return {
    session: {
      id: overrides.sessionId ?? "session-default",
      kind: overrides.kind ?? "daily",
      localDate: "2026-10-30",
      contentVersion: "0.3.0",
      xpEarned: 7,
      finishedAt: now,
    },
    now,
    profile: {
      xp: 7,
      lastPracticeAt: now,
      lastWakeAt: null,
      frozenDays: 0,
      careTokens: 0,
      sessionsSinceLastToken: 1,
      completedSessions: 1,
      lastMonthlyReviewAt: null,
      ...overrides.profile,
    },
    progress: words.map((wordId) => ({
      wordId,
      status: "learning",
      strength: 0.4,
      nextReviewAt: now + DAY,
      correctCount: 1,
      wrongCount: 0,
      firstSeenAt: now,
      lastSeenAt: now,
      masteryXpAwarded: false,
    })),
    introductions: (
      overrides.introductions ??
      words.map((wordId) => ({ packId: "u-p1", wordId, introducedAt: now }))
    )
      .map((row) => ({ ...row, introducedAt: row.introducedAt ?? now })),
    metrics: overrides.metrics ?? { [METRIC_NAMES.sessionCompleted]: 1 },
  }
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)

  try {
    worker = await startWorker(
      workerConfig,
      { ...TEST_ENV, JWKS_URL: jwks.url },
      { migrate: true, seed: USER_SEED },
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
  it("answers 401 to every /v1/me route without a token", async () => {
    const routes: Array<[string, string]> = [
      ["GET", "/v1/me"],
      ["POST", "/v1/me/profile"],
      ["PATCH", "/v1/me/profile"],
      ["POST", "/v1/me/sessions"],
      ["POST", "/v1/me/metrics"],
      ["POST", "/v1/me/care"],
      ["POST", "/v1/me/import"],
      ["POST", "/v1/me/avatar"],
      ["DELETE", "/v1/me/avatar"],
    ]

    for (const [method, path] of routes) {
      const response = await call(path, {
        method,
        body: method === "GET" || method === "DELETE" ? undefined : {},
      })
      const body = await json<{ error: { code: string } }>(response)

      expect(response.status, path).toBe(401)
      expect(body.error.code).toBe("unauthorized")
      expect(response.headers.get("www-authenticate")).toBe("Bearer")
    }
  })

  it("answers 200 to GET /v1/me for a freshly minted identity", async () => {
    const response = await call("/v1/me", { token: await token("user-fresh") })
    const body = await json<MeResponse>(response)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body).toEqual({
      email: null,
      profile: null,
      progress: [],
      metrics: [],
      introductions: [],
    })
    expect(count("users", "oid = 'user-fresh'")).toBe(1)
  })
})

describe("profile creation", () => {
  it("creates the profile with every Mission 1 default and seeds metrics", async () => {
    const oid = "user-create"
    const now = Date.now()
    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "POST",
      body: {
        characterName: "  Mila  ",
        avatar: "alex",
        locale: "zh",
        now,
      },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(201)
    expect(profile).toMatchObject({
      name: "朋友",
      nickname: "朋友",
      characterName: "Mila",
      avatar: "alex",
      currentTopicId: null,
      xp: 0,
      createdAt: now,
      lastPracticeAt: now,
      lastWakeAt: null,
      frozenDays: 0,
      careTokens: 0,
      sessionsSinceLastToken: 0,
      completedSessions: 0,
      streakCount: 0,
      bestStreak: 0,
      lastMonthlyReviewAt: null,
      locale: "zh",
    })

    expect(count("profiles", "user_id = 'user-create'")).toBe(1)
    expect(count("metrics", "user_id = 'user-create'")).toBe(17)
  })

  it("captures an initial nickname and keeps the buddy name separate", async () => {
    const oid = "user-create-nickname"
    const now = Date.now()
    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "POST",
      body: {
        characterName: "Hero",
        nickname: "  Mia  ",
        avatar: "alex",
        locale: "en",
        now,
      },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(201)
    expect(profile).toMatchObject({
      name: "Mia",
      nickname: "Mia",
      characterName: "Hero",
      avatar: "alex",
    })
    expect(profile).not.toHaveProperty("buddyName")
  })

  it("uses the Chinese fallback nickname when none is supplied", async () => {
    const oid = "user-create-nickname-zh"
    const now = Date.now()
    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "POST",
      body: {
        characterName: "Hero",
        avatar: "alex",
        locale: "zh",
        now,
      },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(201)
    expect(profile).toMatchObject({ name: "朋友", nickname: "朋友" })
  })

  it("allows two users to choose the same nickname", async () => {
    for (const oid of ["user-nickname-a", "user-nickname-b"]) {
      const created = await createProfile(oid, {
        nickname: "Same",
        locale: "en",
      })
      expect(created).toMatchObject({ name: "Same", nickname: "Same" })
    }
  })

  it("returns the existing profile and applies nothing on a second create", async () => {
    const oid = "user-create"
    const first = await call("/v1/me", { token: await token(oid) })
    const before = await json<MeResponse>(first)

    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "POST",
      body: {
        characterName: "Someone else",
        avatar: "cody",
        locale: "en",
        now: Date.now(),
      },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(200)
    expect(profile).toEqual(before.profile)
    expect(count("profiles", "user_id = 'user-create'")).toBe(1)
  })

  it("refuses an invalid name, an unknown avatar, and an unknown topic", async () => {
    const tokenValue = await token("user-invalid")

    for (const body of [
      { characterName: "", avatar: "alex", locale: "en" },
      { characterName: "Mila", avatar: "no-such-avatar", locale: "en" },
      {
        characterName: "Mila",
        avatar: "alex",
        currentTopicId: "no-such-topic",
        locale: "en",
      },
      { characterName: "Mila", avatar: "alex", locale: "fr" },
      {
        characterName: "Mila",
        avatar: "alex",
        locale: "en",
        nickname: "Mia\nMila",
      },
      {
        characterName: "Mila",
        avatar: "alex",
        locale: "en",
        nickname: "😀".repeat(17),
      },
      {
        characterName: "Mila",
        avatar: "alex",
        locale: "en",
        nickname: 42,
      },
    ]) {
      const response = await call("/v1/me/profile", {
        token: tokenValue,
        method: "POST",
        body: { ...body, now: Date.now() },
      })
      const error = await json<{ error: { code: string } }>(response)

      expect(response.status).toBe(422)
      expect(error.error.code).toBe("validation_failed")
    }

    expect(count("profiles", "user_id = 'user-invalid'")).toBe(0)
  })

  it("refuses a body that names another identity", async () => {
    const response = await call("/v1/me/profile", {
      token: await token("user-smuggle"),
      method: "POST",
      body: {
        characterName: "Mila",
        avatar: "alex",
        locale: "en",
        now: Date.now(),
        oid: "user-victim",
      },
    })

    expect(response.status).toBe(422)
    expect(count("profiles", "user_id = 'user-smuggle'")).toBe(0)
    expect(count("profiles", "user_id = 'user-victim'")).toBe(0)
  })
})

describe("profile patch", () => {
  it("answers 404 before a profile exists", async () => {
    const response = await call("/v1/me/profile", {
      token: await token("user-no-profile"),
      method: "PATCH",
      body: { locale: "en" },
    })

    expect(response.status).toBe(404)
    expect(await json<{ error: { code: string } }>(response)).toMatchObject({
      error: { code: "profile_not_found" },
    })
  })

  it("updates only the allowed fields", async () => {
    const oid = "user-patch"
    await createProfile(oid)

    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "PATCH",
      body: {
        currentTopicId: null,
        locale: "zh",
      },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(200)
    expect(profile).toMatchObject({
      name: "Hero",
      characterName: "Hero",
      avatar: "alex",
      currentTopicId: null,
      locale: "zh",
    })
  })

  it("updates the user's own nickname and reflects it on later reads", async () => {
    const oid = "user-patch-nickname"
    await createProfile(oid, { nickname: "Hero", locale: "en" })
    const buddiesBefore = count("buddies", `user_id = '${oid}'`)

    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "PATCH",
      body: { nickname: "  Mia  " },
    })
    const profile = await json<MeResponse["profile"]>(response)

    expect(response.status).toBe(200)
    expect(profile).toMatchObject({
      name: "Mia",
      nickname: "Mia",
      characterName: "Hero",
      avatar: "alex",
    })

    const reread = await json<MeResponse>(
      await call("/v1/me", { token: await token(oid) }),
    )
    expect(reread.profile).toMatchObject({
      name: "Mia",
      nickname: "Mia",
      characterName: "Hero",
      avatar: "alex",
    })
    expect(
      count(
        "profiles",
        "user_id = 'user-patch-nickname' AND nickname = 'Mia'",
      ),
    ).toBe(1)
    expect(count("buddies", `user_id = '${oid}'`)).toBe(buddiesBefore)
  })

  it("refuses an invalid nickname and leaves the stored one unchanged", async () => {
    const oid = "user-patch-nickname-invalid"
    await createProfile(oid, { nickname: "Hero", locale: "en" })

    for (const nickname of [
      "",
      "   ",
      "😀".repeat(17),
      "Mia\nMila",
      "Mia\u0001Mila",
      "Mia\u2028Mila",
      null,
      42,
    ]) {
      const response = await call("/v1/me/profile", {
        token: await token(oid),
        method: "PATCH",
        body: { nickname },
      })

      expect(response.status).toBe(422)
      expect(await json<{ error: { code: string } }>(response)).toMatchObject({
        error: { code: "validation_failed" },
      })
    }

    expect(
      count("profiles", "user_id = 'user-patch-nickname-invalid' AND nickname = 'Hero'"),
    ).toBe(1)
  })

  it("keeps the nickname when selecting a new buddy", async () => {
    const oid = "user-nickname-buddy"
    await createProfile(oid, { nickname: "Mia", locale: "en" })
    worker.query(
      `UPDATE buddies SET fed_xp = 2000, legendary_at = 1000 WHERE user_id = '${oid}'`,
    )

    const response = await call("/v1/me/buddy/select", {
      token: await token(oid),
      method: "POST",
      body: { avatarId: "cody" },
    })
    const me = await json<MeResponse>(response)

    expect(response.status).toBe(200)
    expect(me.profile).toMatchObject({
      name: "Mia",
      nickname: "Mia",
      avatar: "cody",
    })
    expect(
      count("buddies", `user_id = '${oid}' AND avatar_id = 'cody' AND name IS NULL`),
    ).toBe(1)
    expect(
      count(
        "profiles",
        `user_id = '${oid}' AND nickname = 'Mia' AND character_name = 'Hero'`,
      ),
    ).toBe(1)
  })

  it("does not let a nickname patch touch another user's profile", async () => {
    await createProfile("user-nickname-owner", {
      nickname: "Owner",
      locale: "en",
    })
    await createProfile("user-nickname-other", {
      nickname: "Other",
      locale: "en",
    })

    const response = await call("/v1/me/profile", {
      token: await token("user-nickname-owner"),
      method: "PATCH",
      body: { nickname: "Changed", oid: "user-nickname-other" },
    })

    expect(response.status).toBe(422)
    expect(
      count("profiles", "user_id = 'user-nickname-owner' AND nickname = 'Owner'"),
    ).toBe(1)
    expect(
      count("profiles", "user_id = 'user-nickname-other' AND nickname = 'Other'"),
    ).toBe(1)

    await call("/v1/me/profile", {
      token: await token("user-nickname-owner"),
      method: "PATCH",
      body: { nickname: "Changed" },
    })
    expect(
      count("profiles", "user_id = 'user-nickname-owner' AND nickname = 'Changed'"),
    ).toBe(1)
    expect(
      count("profiles", "user_id = 'user-nickname-other' AND nickname = 'Other'"),
    ).toBe(1)
  })

  it("refuses a server-owned field and changes nothing", async () => {
    const oid = "user-patch-guard"
    const created = await createProfile(oid)

    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "PATCH",
      body: { xp: 999 },
    })

    expect(response.status).toBe(422)
    expect(count("profiles", "user_id = 'user-patch-guard' AND xp = 999")).toBe(
      0,
    )
    expect(
      count("profiles", `user_id = 'user-patch-guard' AND xp = ${created?.xp}`),
    ).toBe(1)
  })

  it("rejects buddy changes now that the collection is protected", async () => {
    const oid = "user-patch-avatar"
    await createProfile(oid)

    for (const body of [{ avatar: "cody" }, { characterName: "Someone" }]) {
      const response = await call("/v1/me/profile", {
        token: await token(oid),
        method: "PATCH",
        body,
      })

      expect(response.status).toBe(422)
    }

    expect(
      count(
        "profiles",
        "user_id = 'user-patch-avatar' AND avatar = 'alex' AND character_name = 'Hero'",
      ),
    ).toBe(1)
  })
})

describe("session commit", () => {
  it("answers 404 before the profile exists", async () => {
    const response = await call("/v1/me/sessions", {
      token: await token("user-session-noprofile"),
      method: "POST",
      body: commitPayload(),
    })

    expect(response.status).toBe(404)
    expect(
      count("sessions", "user_id = 'user-session-noprofile'"),
    ).toBe(0)
  })

  it("writes the session, profile, progress, introductions, and counters in one batch", async () => {
    const oid = "user-session"
    await createProfile(oid)
    const payload = commitPayload({
      sessionId: "session-first",
      words: ["u-w1", "u-w2"],
      metrics: {
        [METRIC_NAMES.sessionCompleted]: 1,
        [METRIC_NAMES.xpEarned]: 7,
      },
    })

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: payload,
    })
    const me = await json<MeResponse>(response)

    expect(response.status).toBe(200)
    expect(me.profile?.xp).toBe(7)
    expect(me.profile?.completedSessions).toBe(1)
    expect(me.progress.map((row) => row.wordId)).toEqual(["u-w1", "u-w2"])
    expect(me.introductions).toHaveLength(2)
    expect(
      me.metrics.find((metric) => metric.name === METRIC_NAMES.sessionCompleted)
        ?.value,
    ).toBe(1)
    expect(
      me.metrics.find((metric) => metric.name === METRIC_NAMES.xpEarned)?.value,
    ).toBe(7)

    expect(
      count("sessions", "user_id = 'user-session' AND id = 'session-first'"),
    ).toBe(1)
    expect(
      count(
        "session_metrics",
        "user_id = 'user-session' AND session_id = 'session-first'",
      ),
    ).toBe(2)
  })

  it("stores a free session with no introductions", async () => {
    const oid = "user-session-free"
    await createProfile(oid)

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "session-free",
        kind: "free",
        introductions: [],
        metrics: {
          [METRIC_NAMES.sessionCompleted]: 1,
          [METRIC_NAMES.xpEarned]: 7,
        },
      }),
    })

    expect(response.status).toBe(200)
    expect(
      count(
        "sessions",
        "user_id = 'user-session-free' AND id = 'session-free' AND kind = 'free'",
      ),
    ).toBe(1)
    expect(count("pack_introductions", "user_id = 'user-session-free'")).toBe(0)
  })

  it("replays the identical payload without counting anything twice", async () => {
    const oid = "user-session"
    const payload = commitPayload({
      sessionId: "session-first",
      words: ["u-w1", "u-w2"],
      metrics: {
        [METRIC_NAMES.sessionCompleted]: 1,
        [METRIC_NAMES.xpEarned]: 7,
      },
    })

    const before = await json<MeResponse>(
      await call("/v1/me", { token: await token(oid) }),
    )

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: payload,
    })
    const after = await json<MeResponse>(response)

    expect(response.status).toBe(200)
    expect(after).toEqual(before)
    expect(count("sessions", "user_id = 'user-session'")).toBe(1)
    expect(
      count("pack_introductions", "user_id = 'user-session'"),
    ).toBe(2)
  })

  it("refuses an unknown word before writing the session", async () => {
    const oid = "user-session-unknown-word"
    await createProfile(oid)

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "session-unknown-word",
        words: ["u-missing"],
      }),
    })

    expect(response.status).toBe(422)
    expect(await json<{ error: { code: string } }>(response)).toMatchObject({
      error: { code: "unknown_word" },
    })
    expect(
      count(
        "sessions",
        "user_id = 'user-session-unknown-word' AND id = 'session-unknown-word'",
      ),
    ).toBe(0)
  })

  it("refuses a pack-word pair that is not in pack_words", async () => {
    const oid = "user-session-unknown-pair"
    await createProfile(oid)

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "session-unknown-pair",
        words: ["u-w3"],
        introductions: [{ packId: "u-p1", wordId: "u-w3" }],
      }),
    })

    const text = await response.clone().text()
    expect(response.status, text).toBe(422)
    expect(
      await json<{ error: { code: string } }>(response),
      text,
    ).toMatchObject({
      error: { code: "unknown_pack_word" },
    })
    expect(
      count(
        "sessions",
        "user_id = 'user-session-unknown-pair' AND id = 'session-unknown-pair'",
      ),
    ).toBe(0)
  })

  it("refuses a clock outside the 24-hour window", async () => {
    const oid = "user-session-clock"
    await createProfile(oid)
    const payload = commitPayload({ sessionId: "session-clock" })
    payload.now = Date.now() + 2 * DAY
    payload.session.finishedAt = payload.now

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: payload,
    })

    expect(response.status).toBe(422)
    expect(await json<{ error: { code: string } }>(response)).toMatchObject({
      error: { code: "clock_out_of_range" },
    })
    expect(
      count("sessions", "user_id = 'user-session-clock'"),
    ).toBe(0)
  })

  it("records one word introduced in two packs as two introductions and one progress row", async () => {
    const oid = "user-session-two-packs"
    await createProfile(oid)

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "session-two-packs",
        words: ["u-w1"],
        introductions: [
          { packId: "u-p1", wordId: "u-w1" },
          { packId: "u-p3", wordId: "u-w1" },
        ],
      }),
    })
    const text = await response.clone().text()
    const me = await json<MeResponse>(response)

    expect(response.status, text).toBe(200)
    expect(me.introductions.map((row) => row.packId).sort()).toEqual([
      "u-p1",
      "u-p3",
    ])
    expect(count("progress", "user_id = 'user-session-two-packs'")).toBe(1)
  })

  it("writes to the token's identity even when the body names another", async () => {
    const oid = "user-session-owner"
    await createProfile(oid)

    const response = await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: {
        ...commitPayload({ sessionId: "session-owner" }),
        oid: "user-victim",
        profileId: 42,
      },
    })

    expect(response.status).toBe(200)
    expect(
      count(
        "sessions",
        "user_id = 'user-session-owner' AND id = 'session-owner'",
      ),
    ).toBe(1)
    expect(
      count("sessions", "user_id = 'user-victim'"),
    ).toBe(0)
  })

  it("rolls the whole batch back when one statement fails", async () => {
    const oid = "user-session-atomic"
    const created = await createProfile(oid)

    worker.query(
      `CREATE TRIGGER u_fail_progress BEFORE INSERT ON progress
         WHEN NEW.user_id = 'user-session-atomic' AND NEW.word_id = 'u-w2'
         BEGIN SELECT RAISE(ABORT, 'forced failure'); END;`,
    )

    try {
      const response = await call("/v1/me/sessions", {
        token: await token(oid),
        method: "POST",
        body: commitPayload({
          sessionId: "session-atomic",
          words: ["u-w1", "u-w2"],
          introductions: [{ packId: "u-p1", wordId: "u-w1" }],
          metrics: { [METRIC_NAMES.sessionCompleted]: 1 },
        }),
      })

      expect(response.status).toBe(500)

      expect(
        count(
          "sessions",
          "user_id = 'user-session-atomic' AND id = 'session-atomic'",
        ),
      ).toBe(0)
      expect(count("progress", "user_id = 'user-session-atomic'")).toBe(0)
      expect(
        count("pack_introductions", "user_id = 'user-session-atomic'"),
      ).toBe(0)
      expect(
        count("session_metrics", "user_id = 'user-session-atomic'"),
      ).toBe(0)
      expect(
        count(
          "profiles",
          `user_id = 'user-session-atomic' AND xp = ${created?.xp}`,
        ),
      ).toBe(1)
      expect(
        count(
          "metrics",
          `user_id = 'user-session-atomic' AND name = '${METRIC_NAMES.sessionCompleted}' AND value = 0`,
        ),
      ).toBe(1)
    } finally {
      worker.query("DROP TRIGGER IF EXISTS u_fail_progress")
    }
  }, 60_000)
})

describe("metric writes", () => {
  it("adds the delta once and returns the current value on replay", async () => {
    const oid = "user-metric"
    await createProfile(oid)
    const body = {
      name: METRIC_NAMES.collectionOpened,
      delta: 2,
      eventId: "metric-event-1",
    }

    const first = await call("/v1/me/metrics", {
      token: await token(oid),
      method: "POST",
      body,
    })
    expect(first.status).toBe(200)
    expect(await json(first)).toMatchObject({
      name: METRIC_NAMES.collectionOpened,
      value: 2,
    })

    const replay = await call("/v1/me/metrics", {
      token: await token(oid),
      method: "POST",
      body,
    })
    expect(replay.status).toBe(200)
    expect(await json(replay)).toMatchObject({ value: 2 })
    expect(count("metric_events", "user_id = 'user-metric'")).toBe(1)
  })

  it("refuses an unknown metric and a negative unsigned delta", async () => {
    const oid = "user-metric-invalid"
    await createProfile(oid)

    for (const body of [
      { name: "made.up", delta: 1, eventId: "bad-1" },
      { name: METRIC_NAMES.wordLearned, delta: -1, eventId: "bad-2" },
    ]) {
      const response = await call("/v1/me/metrics", {
        token: await token(oid),
        method: "POST",
        body,
      })

      expect(response.status).toBe(422)
    }

    expect(count("metric_events", "user_id = 'user-metric-invalid'")).toBe(0)
  })
})

describe("care writes", () => {
  it("answers 404 before a profile exists", async () => {
    const response = await call("/v1/me/care", {
      token: await token("user-care-noprofile"),
      method: "POST",
      body: { action: "freeze", eventId: "care-1" },
    })

    expect(response.status).toBe(404)
  })

  it("refuses care that cannot be afforded before writing anything", async () => {
    const oid = "user-care-empty"
    await createProfile(oid)

    const response = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body: { action: "freeze", eventId: "care-empty-1" },
    })

    expect(response.status).toBe(409)
    expect(await json<{ error: { code: string } }>(response)).toMatchObject({
      error: { code: "care_unavailable" },
    })
    expect(count("metric_events", "user_id = 'user-care-empty'")).toBe(0)
    expect(
      count("profiles", "user_id = 'user-care-empty' AND frozen_days = 0"),
    ).toBe(1)
  })

  it("spends exactly one token on freeze and does not spend again on replay", async () => {
    const oid = "user-care-freeze"
    await createProfile(oid)
    worker.query(
      "UPDATE profiles SET care_tokens = 1 WHERE user_id = 'user-care-freeze'",
    )

    const body = { action: "freeze", eventId: "care-freeze-1" }
    const first = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body,
    })
    const profile = await json<{ profile: MeResponse["profile"] }>(first)

    expect(first.status).toBe(200)
    expect(profile.profile?.careTokens).toBe(0)
    expect(profile.profile?.frozenDays).toBe(1)

    const replay = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body,
    })
    const replayed = await json<{ profile: MeResponse["profile"] }>(replay)

    expect(replay.status).toBe(200)
    expect(replayed.profile?.careTokens).toBe(0)
    expect(replayed.profile?.frozenDays).toBe(1)
    expect(count("metric_events", "user_id = 'user-care-freeze'")).toBe(1)
  })

  it("quick-wakes a sleeping character and counts the revival metric once", async () => {
    const oid = "user-care-wake"
    await createProfile(oid)
    const tenDaysAgo = Date.now() - 10 * DAY
    worker.query(
      `UPDATE profiles
          SET care_tokens = 1, created_at = ${tenDaysAgo},
              last_practice_at = ${tenDaysAgo}, last_wake_at = NULL
        WHERE user_id = 'user-care-wake'`,
    )

    const body = { action: "quickWake", eventId: "care-wake-1" }
    const first = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body,
    })
    const profile = await json<{ profile: MeResponse["profile"] }>(first)

    expect(first.status).toBe(200)
    expect(profile.profile?.careTokens).toBe(0)
    expect(profile.profile?.lastWakeAt).toBeGreaterThan(tenDaysAgo)
    expect(profile.profile?.frozenDays).toBe(0)
    expect(
      count(
        "metrics",
        `user_id = 'user-care-wake' AND name = '${METRIC_NAMES.revivalQuickWake}' AND value = 1`,
      ),
    ).toBe(1)

    const replay = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body,
    })

    expect(replay.status).toBe(200)
    expect(
      count(
        "metrics",
        `user_id = 'user-care-wake' AND name = '${METRIC_NAMES.revivalQuickWake}' AND value = 1`,
      ),
    ).toBe(1)
  })

  it("refuses a quick wake while the character is awake", async () => {
    const oid = "user-care-awake"
    await createProfile(oid)
    worker.query(
      "UPDATE profiles SET care_tokens = 1 WHERE user_id = 'user-care-awake'",
    )

    const response = await call("/v1/me/care", {
      token: await token(oid),
      method: "POST",
      body: { action: "quickWake", eventId: "care-awake-1" },
    })

    expect(response.status).toBe(409)
    expect(count("metric_events", "user_id = 'user-care-awake'")).toBe(0)
  })
})

describe("cross-user isolation", () => {
  it("never returns another identity's rows", async () => {
    const owner = "user-owner"
    const stranger = "user-stranger"
    await createProfile(owner)
    await createProfile(stranger)

    await call("/v1/me/sessions", {
      token: await token(owner),
      method: "POST",
      body: commitPayload({ sessionId: "owner-session", words: ["u-w1"] }),
    })

    const own = await json<MeResponse>(
      await call("/v1/me", { token: await token(owner) }),
    )
    const other = await json<MeResponse>(
      await call("/v1/me", { token: await token(stranger) }),
    )

    expect(own.profile?.xp).toBe(7)
    expect(own.progress).toHaveLength(1)
    expect(other.profile?.xp).toBe(0)
    expect(other.progress).toEqual([])
    expect(other.introductions).toEqual([])
  })
})

describe("request guards", () => {
  it("refuses a body over 64 KB before writing", async () => {
    const oid = "user-oversized"
    await createProfile(oid)

    const response = await call("/v1/me/profile", {
      token: await token(oid),
      method: "PATCH",
      rawBody: JSON.stringify({ characterName: "a".repeat(70 * 1024) }),
    })

    expect(response.status).toBe(422)
    expect(
      count("profiles", "user_id = 'user-oversized'"),
    ).toBe(1)
  })

  it("reports invalid JSON as invalid_json", async () => {
    const response = await call("/v1/me/profile", {
      token: await token("user-bad-json"),
      method: "POST",
      rawBody: "{not json",
    })

    expect(response.status).toBe(400)
    expect(await json<{ error: { code: string } }>(response)).toMatchObject({
      error: { code: "invalid_json" },
    })
  })
})
describe("token identity sync", () => {
  async function readMeWith(tokenValue: string): Promise<MeResponse> {
    return json<MeResponse>(
      await call("/v1/me", { token: tokenValue }),
    )
  }
  it("creates the profile with the token's role and stores its email", async () => {
    const oid = "user-claims"
    const first = await identityToken(oid, {
      email: "mia@example.com",
      preferred_username: "upn@example.com",
      roles: ["teacher"],
    })
    const created = await call("/v1/me/profile", {
      token: first,
      method: "POST",
      body: {
        characterName: "Mia",
        avatar: "alex",
        locale: "en",
        now: Date.now(),
      },
    })
    expect((await json<MeResponse["profile"]>(created))?.role).toBe("teacher")
    const body = await readMeWith(first)
    expect(body.email).toBe("mia@example.com")
    expect(body.profile?.role).toBe("teacher")
  })
  it("falls back to preferred_username and never clears a stored email", async () => {
    const oid = "user-claims-upn"
    await readMeWith(
      await identityToken(oid, { preferred_username: "upn@example.com" }),
    )
    await createProfile(oid)
    expect((await readMeWith(await token(oid))).email).toBe("upn@example.com")
    await readMeWith(
      await identityToken(oid, {
        email: "new@example.com",
        roles: ["admin"],
      }),
    )
    const body = await readMeWith(await token(oid))
    expect(body.email).toBe("new@example.com")
    expect(body.profile?.role).toBe("user")
  })
  it("takes the token as authoritative when the role changes", async () => {
    const oid = "user-claims-role"
    await createProfile(oid)
    // The response to the token that changed the role carries the new value;
    // the stored row is read directly because a later token overwrites it.
    const storedRole = (): string | null =>
      worker.query<{ role: string }>(
        `SELECT role FROM profiles WHERE user_id = '${oid}'`,
      )[0]?.role ?? null
    expect(
      (await readMeWith(await identityToken(oid, { roles: ["admin"] }))).profile
        ?.role,
    ).toBe("admin")
    expect(storedRole()).toBe("admin")
    await readMeWith(await identityToken(oid, { roles: ["teacher"] }))
    expect(storedRole()).toBe("teacher")
    // A token without a recognised role is authoritative too: back to user.
    await readMeWith(await token(oid))
    expect(storedRole()).toBe("user")
  })
  it("refuses email, role, and the avatar key in a profile body", async () => {
    const oid = "user-claims-body"
    for (const [method, body] of [
      [
        "POST",
        { characterName: "A", avatar: "alex", locale: "en", now: Date.now() },
      ],
      ["PATCH", {}],
    ] as const) {
      for (const field of ["email", "role", "userAvatarKey"]) {
        const response = await call("/v1/me/profile", {
          token: await token(oid),
          method,
          body:
            method === "POST"
              ? { ...body, [field]: field === "role" ? "admin" : "x" }
              : { [field]: field === "role" ? "admin" : "x" },
        })
        expect(response.status, `${method} ${field}`).toBe(422)
      }
    }
    expect(
      worker.query<{ n: number }>(
        "SELECT COUNT(*) AS n FROM profiles WHERE user_id = 'user-claims-body'",
      )[0]?.n,
    ).toBe(0)
  })
})
describe("avatar storage", () => {
  it("stores, serves, replaces, and removes the user's photo", async () => {
    const oid = "user-avatar"
    const tokenValue = await token(oid)
    await createProfile(oid)
    const first = await uploadAvatar(tokenValue)
    expect(first.status).toBe(200)
    const firstKey = (await json<{ key: string }>(first)).key
    expect(firstKey).toMatch(/^avatars\/user-avatar\/[0-9a-f-]+\.png$/)
    expect(profileAvatarKey(oid)).toBe(firstKey)
    const served = await fetch(
      `${worker.baseUrl}/v1/avatars/${firstKey}`,
    )
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/png")
    expect(served.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    )
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG)
    const second = await uploadAvatar(tokenValue)
    const secondKey = (await json<{ key: string }>(second)).key
    expect(secondKey).not.toBe(firstKey)
    expect(profileAvatarKey(oid)).toBe(secondKey)
    expect(
      (await fetch(`${worker.baseUrl}/v1/avatars/${firstKey}`)).status,
    ).toBe(404)
    const removed = await call("/v1/me/avatar", {
      token: tokenValue,
      method: "DELETE",
    })
    expect(removed.status).toBe(204)
    expect(profileAvatarKey(oid)).toBeNull()
    expect(
      (await fetch(`${worker.baseUrl}/v1/avatars/${secondKey}`)).status,
    ).toBe(404)
    // Removal is idempotent.
    expect(
      (
        await call("/v1/me/avatar", {
          token: tokenValue,
          method: "DELETE",
        })
      ).status,
    ).toBe(204)
  })
  it("detects the type from the bytes rather than the declared one", async () => {
    const oid = "user-avatar-type"
    await createProfile(oid)
    const response = await uploadAvatar(await token(oid), PNG, {
      name: "photo.txt",
      type: "text/plain",
    })
    expect(response.status).toBe(200)
    expect((await json<{ key: string }>(response)).key).toMatch(/\.png$/)
  })
  it("refuses an oversize, wrong, or missing file before storing it", async () => {
    const oid = "user-avatar-bad"
    await createProfile(oid)
    const big = new Uint8Array(2 * 1024 * 1024 + 1)
    big.set(PNG)
    const cases: Array<[Promise<Response>, string]> = [
      [uploadAvatar(await token(oid), big), "oversize"],
      [
        uploadAvatar(await token(oid), new TextEncoder().encode("not image")),
        "wrong type",
      ],
      [
        uploadAvatar(await token(oid), PNG, { field: "other" }),
        "missing file field",
      ],
    ]
    for (const [pending, label] of cases) {
      const response = await pending
      expect(response.status, label).toBe(422)
      expect(
        (await json<{ error: { code: string } }>(response)).error.code,
        label,
      ).toBe("validation_failed")
    }
    expect(profileAvatarKey(oid)).toBeNull()
  })
  it("answers 404 when the identity has no profile", async () => {
    const response = await uploadAvatar(await token("user-avatar-noprofile"))
    expect(response.status).toBe(404)
    expect(
      (await json<{ error: { code: string } }>(response)).error.code,
    ).toBe("profile_not_found")
  })
  it("answers 404 for an unknown or malformed public key", async () => {
    for (const key of [
      "avatars/nobody/missing.png",
      "avatars/nobody/missing.gif",
      "art/avatars/nobody/missing.png",
      "avatars/../secret.png",
    ]) {
      const response = await fetch(
        `${worker.baseUrl}/v1/avatars/${encodeURI(key)}`,
      )
      expect(response.status, key).toBe(404)
      expect(
        (await json<{ error: { code: string } }>(response)).error.code,
      ).toBe("not_found")
    }
  })
})

describe("legacy import", () => {
  function legacyProgress(
    overrides: {
      wordId?: string
      status?: "new" | "learning" | "mastered"
      strength?: number
      nextReviewAt?: number
      correctCount?: number
      wrongCount?: number
      masteryXpAwarded?: boolean
      firstSeenAt?: number
      lastSeenAt?: number
    } = {},
  ) {
    return {
      wordId: overrides.wordId ?? "u-w1",
      status: overrides.status ?? "learning",
      strength: overrides.strength ?? 0.4,
      nextReviewAt: overrides.nextReviewAt ?? NOW + DAY,
      correctCount: overrides.correctCount ?? 1,
      wrongCount: overrides.wrongCount ?? 0,
      firstSeenAt: overrides.firstSeenAt ?? NOW - 30 * DAY,
      lastSeenAt: overrides.lastSeenAt ?? NOW - DAY,
      masteryXpAwarded: overrides.masteryXpAwarded ?? false,
    }
  }

  function legacyPayload(
    overrides: {
      profile?: Record<string, unknown>
      progress?: ReturnType<typeof legacyProgress>[]
      metrics?: Array<{ name: string; value: number; updatedAt: number }>
    } = {},
  ) {
    return {
      profile: {
        xp: 50,
        lastPracticeAt: NOW - DAY,
        lastWakeAt: null,
        frozenDays: 0,
        careTokens: 1,
        sessionsSinceLastToken: 0,
        completedSessions: 8,
        streakCount: 3,
        bestStreak: 5,
        lastStreakDate: "2026-10-30",
        lastMonthlyReviewAt: null,
        ...overrides.profile,
      },
      progress: overrides.progress ?? [legacyProgress()],
      metrics: overrides.metrics ?? [
        { name: METRIC_NAMES.sessionCompleted, value: 8, updatedAt: NOW - DAY },
      ],
    }
  }

  it("answers 404 before a profile exists and writes nothing", async () => {
    const oid = "user-import-noprofile"
    const response = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload(),
    })

    expect(response.status).toBe(404)
    expect(
      (await json<{ error: { code: string } }>(response)).error.code,
    ).toBe("profile_not_found")
    expect(count("progress", `user_id = '${oid}'`)).toBe(0)
  })

  it("merges progress, profile counters, and metrics and returns the new me", async () => {
    const oid = "user-import"
    await createProfile(oid)

    const response = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: [legacyProgress({ status: "mastered", strength: 0.9 })],
      }),
    })
    const body = await json<{
      progress: { imported: number; skipped: number }
      metrics: { imported: number; skipped: number }
      profileUpdated: boolean
      me: MeResponse
    }>(response)
    const text = JSON.stringify(body)

    expect(response.status, text).toBe(200)
    expect(body.progress).toEqual({ imported: 1, skipped: 0 })
    expect(body.metrics).toEqual({ imported: 1, skipped: 0 })
    expect(body.profileUpdated).toBe(true)
    expect(body.me.profile).toMatchObject({
      xp: 50,
      completedSessions: 8,
      streakCount: 0,
      bestStreak: 0,
      careTokens: 1,
    })
    expect(body.me.profile).not.toHaveProperty("lastStreakDate")
    expect(body.me.progress).toEqual([
      expect.objectContaining({
        wordId: "u-w1",
        status: "mastered",
        strength: 0.9,
      }),
    ])
    expect(
      body.me.metrics.find(
        (metric) => metric.name === METRIC_NAMES.sessionCompleted,
      )?.value,
    ).toBe(8)
  })

  it("skips unknown word ids and metric names and counts them", async () => {
    const oid = "user-import-unknown"
    await createProfile(oid)

    const response = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: [
          legacyProgress({ wordId: "u-w1" }),
          legacyProgress({ wordId: "u-missing" }),
        ],
        metrics: [
          { name: METRIC_NAMES.sessionCompleted, value: 4, updatedAt: NOW },
          { name: "made.up", value: 9, updatedAt: NOW },
        ],
      }),
    })
    const body = await json<{
      progress: { imported: number; skipped: number }
      metrics: { imported: number; skipped: number }
    }>(response)

    expect(response.status).toBe(200)
    expect(body.progress).toEqual({ imported: 1, skipped: 1 })
    expect(body.metrics).toEqual({ imported: 1, skipped: 1 })
    expect(count("progress", "user_id = 'user-import-unknown'")).toBe(1)
    expect(
      count("metrics", "user_id = 'user-import-unknown' AND name = 'made.up'"),
    ).toBe(0)
  })

  it("keeps the more advanced row and ORs mastery", async () => {
    const oid = "user-import-merge"
    await createProfile(oid)
    await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "import-merge-session",
        words: ["u-w1"],
        profile: { xp: 7 },
        metrics: {},
      }),
    })
    // The commit wrote u-w1 as learning/0.4. Make it the cloud authority.
    worker.query(
      `UPDATE progress SET status = 'mastered', strength = 0.8,
          next_review_at = ${NOW + DAY}
        WHERE user_id = '${oid}' AND word_id = 'u-w1'`,
    )

    const weaker = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: [
          legacyProgress({
            status: "learning",
            strength: 0.2,
            masteryXpAwarded: true,
          }),
        ],
        profile: { xp: 3 },
      }),
    })
    const weakBody = await json<{ me: MeResponse }>(weaker)

    expect(weaker.status).toBe(200)
    expect(weakBody.me.profile?.xp).toBe(7)
    expect(weakBody.me.progress[0]).toMatchObject({
      status: "mastered",
      strength: 0.8,
      masteryXpAwarded: true,
    })

    const stronger = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: [legacyProgress({ status: "mastered", strength: 0.95 })],
        metrics: [],
        profile: { xp: 3 },
      }),
    })
    const strongBody = await json<{ me: MeResponse }>(stronger)

    expect(strongBody.me.progress[0]).toMatchObject({
      status: "mastered",
      strength: 0.95,
    })
    expect(strongBody.me.profile?.xp).toBe(7)
  })

  it("breaks a rank and strength tie on the earlier review", async () => {
    const oid = "user-import-tie"
    await createProfile(oid)
    await call("/v1/me/sessions", {
      token: await token(oid),
      method: "POST",
      body: commitPayload({
        sessionId: "import-tie-session",
        words: ["u-w1"],
        metrics: {},
      }),
    })
    worker.query(
      `UPDATE progress SET next_review_at = ${NOW + 2 * DAY}
        WHERE user_id = '${oid}' AND word_id = 'u-w1'`,
    )

    const response = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: [
          legacyProgress({
            status: "learning",
            strength: 0.4,
            nextReviewAt: NOW + DAY,
          }),
        ],
        metrics: [],
      }),
    })
    const body = await json<{ me: MeResponse }>(response)

    expect(body.me.progress[0]?.nextReviewAt).toBe(NOW + DAY)
  })

  it("changes nothing on an identical replay", async () => {
    const oid = "user-import-replay"
    await createProfile(oid)
    const payload = legacyPayload({
      progress: [legacyProgress({ status: "mastered", strength: 0.9 })],
    })

    const first = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: payload,
    })
    const before = await json<{ me: MeResponse }>(first)
    const second = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: payload,
    })
    const after = await json<{ me: MeResponse }>(second)

    expect(second.status).toBe(200)
    expect(after.me).toEqual(before.me)
    expect(count("progress", "user_id = 'user-import-replay'")).toBe(1)
    expect(
      count(
        "metrics",
        `user_id = 'user-import-replay' AND name = '${METRIC_NAMES.sessionCompleted}' AND value = 8`,
      ),
    ).toBe(1)
  })

  it("refuses a duplicate word id or metric name with nothing written", async () => {
    const oid = "user-import-duplicate"
    const created = await createProfile(oid)

    for (const body of [
      legacyPayload({
        progress: [
          legacyProgress({ wordId: "u-w1" }),
          legacyProgress({ wordId: "u-w1", strength: 0.9 }),
        ],
      }),
      legacyPayload({
        metrics: [
          { name: METRIC_NAMES.sessionCompleted, value: 1, updatedAt: NOW },
          { name: METRIC_NAMES.sessionCompleted, value: 2, updatedAt: NOW },
        ],
      }),
      legacyPayload({ profile: { characterName: "Mallory" } }),
    ]) {
      const response = await call("/v1/me/import", {
        token: await token(oid),
        method: "POST",
        body,
      })

      expect(response.status).toBe(422)
      expect(
        (await json<{ error: { code: string } }>(response)).error.code,
      ).toBe("validation_failed")
    }

    expect(count("progress", "user_id = 'user-import-duplicate'")).toBe(0)
    expect(
      count(
        "profiles",
        `user_id = 'user-import-duplicate' AND xp = ${created?.xp}`,
      ),
    ).toBe(1)
  })

  it("accepts a valid body between 64 and 256 KB and refuses one over 256 KB", async () => {
    const oid = "user-import-size"
    await createProfile(oid)
    const longId = "x".repeat(200)

    const accepted = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      body: legacyPayload({
        progress: Array.from({ length: 512 }, (_unused, index) =>
          legacyProgress({ wordId: `${longId}-${index}` }),
        ),
        metrics: [],
      }),
    })
    const acceptedBody = await json<{
      progress: { imported: number; skipped: number }
    }>(accepted)

    expect(accepted.status).toBe(200)
    expect(acceptedBody.progress.skipped).toBe(512)

    const refused = await call("/v1/me/import", {
      token: await token(oid),
      method: "POST",
      rawBody: JSON.stringify({
        ...legacyPayload(),
        pad: "a".repeat(300 * 1024),
      }),
    })

    expect(refused.status).toBe(422)
    expect(count("progress", "user_id = 'user-import-size'")).toBe(0)
  })

  it("writes only the token's rows and refuses a body naming another identity", async () => {
    const owner = "user-import-owner"
    const stranger = "user-import-stranger"
    await createProfile(owner)
    await createProfile(stranger)

    const accepted = await call("/v1/me/import", {
      token: await token(owner),
      method: "POST",
      body: legacyPayload(),
    })

    expect(accepted.status).toBe(200)
    expect(count("progress", `user_id = '${owner}'`)).toBe(1)
    expect(count("progress", `user_id = '${stranger}'`)).toBe(0)

    const smuggled = await call("/v1/me/import", {
      token: await token(owner),
      method: "POST",
      body: { ...legacyPayload(), oid: stranger, profileId: 77 },
    })

    expect(smuggled.status).toBe(422)
    expect(count("progress", `user_id = '${stranger}'`)).toBe(0)
  })
})
