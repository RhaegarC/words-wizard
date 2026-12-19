import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { MeResponse } from "../../shared/me"
import { METRIC_NAMES } from "../../shared/metrics"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier: feature 57's buddy feeding, selection and profile read on the
 * real Worker, local D1 and real RS256 tokens.
 */

vi.setConfig({ testTimeout: 90_000 })

const NOW = Date.now()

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

async function createBuddyProfile(oid: string, avatar = "alex"): Promise<MeResponse> {
  const response = await call(oid, "/v1/me/profile", {
    method: "POST",
    body: {
      characterName: "Hero",
      avatar,
      currentTopicId: null,
      locale: "en",
      now: Date.now(),
    },
  })

  expect(response.status).toBe(201)
  return call(oid, "/v1/me").then((r) => r.json() as Promise<MeResponse>)
}

function setWallet(oid: string, xp: number): void {
  worker.query(
    `UPDATE profiles SET xp = ${xp} WHERE user_id = '${oid}'`,
  )
}

function setBuddyFed(
  oid: string,
  avatarId: string,
  fedXp: number,
  legendaryAt: number | null = null,
): void {
  worker.query(
    `UPDATE buddies SET fed_xp = ${fedXp}, legendary_at = ${legendaryAt === null ? "NULL" : legendaryAt}
      WHERE user_id = '${oid}' AND avatar_id = '${avatarId}'`,
  )
}

async function feed(oid: string): Promise<MeResponse> {
  const response = await call(oid, "/v1/me/buddy/feed", { method: "POST" })
  expect(response.status).toBe(200)
  return response.json() as Promise<MeResponse>
}

async function select(oid: string, body: unknown): Promise<Response> {
  return call(oid, "/v1/me/buddy/select", { method: "POST", body })
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)

  try {
    worker = await startWorker(
      workerConfig,
      { ...TEST_ENV, JWKS_URL: jwks.url },
      { migrate: true },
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

describe("buddy creation and reading", () => {
  it("creates the first buddy row and returns the wallet/buddy split", async () => {
    const me = await createBuddyProfile("b-create")

    expect(me.profile).toMatchObject({
      avatar: "alex",
      characterName: "Hero",
      xp: 0,
      buddyFedXp: 0,
    })
    expect(me.profile?.buddies).toEqual([
      {
        avatarId: "alex",
        name: "Hero",
        fedXp: 0,
        createdAt: expect.any(Number),
        legendaryAt: null,
      },
    ])
  })

  it("rejects buddy changes through the profile patch", async () => {
    await createBuddyProfile("b-patch")

    for (const body of [{ avatar: "cody" }, { characterName: "Other" }]) {
      const response = await call("b-patch", "/v1/me/profile", {
        method: "PATCH",
        body,
      })

      expect(response.status).toBe(422)
    }

    const me = (await (
      await call("b-patch", "/v1/me")
    ).json()) as MeResponse
    expect(me.profile?.avatar).toBe("alex")
    expect(me.profile?.characterName).toBe("Hero")
  })
})

describe("feeding", () => {
  it("caps one click at the stage target and leaves the wallet remainder", async () => {
    const oid = "b-feed-cap"
    await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 500)
    setWallet(oid, 1_000)

    const first = await feed(oid)

    expect(first.profile).toMatchObject({
      xp: 600,
      buddyFedXp: 900,
    })

    // Next click feeds the rest of the wallet toward 2,000 (600 of 1,100).
    const second = await feed(oid)
    expect(second.profile).toMatchObject({ xp: 0, buddyFedXp: 1_500 })

    const third = await feed(oid)
    expect(third.profile).toMatchObject({ xp: 0, buddyFedXp: 1_500 })
  })

  it("marks Legendary at 2,000 and records the stage-up metric", async () => {
    const oid = "b-feed-legend"
    await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 1_900)
    setWallet(oid, 1_000)

    const me = await feed(oid)

    expect(me.profile).toMatchObject({
      xp: 900,
      buddyFedXp: 2_000,
      avatar: "alex",
    })
    const buddy = me.profile?.buddies.find((row) => row.avatarId === "alex")
    expect(buddy?.legendaryAt).toEqual(expect.any(Number))

    const metric = worker.query<{ value: number }>(
      `SELECT value FROM metrics WHERE user_id = '${oid}' AND name = '${METRIC_NAMES.stageUp}'`,
    )[0]
    expect(metric?.value).toBe(1)

    // A further click is a no-op at Legendary.
    setWallet(oid, 500)
    const after = await feed(oid)
    expect(after.profile).toMatchObject({ xp: 500, buddyFedXp: 2_000 })
    expect(
      worker.query<{ value: number }>(
        `SELECT value FROM metrics WHERE user_id = '${oid}' AND name = '${METRIC_NAMES.stageUp}'`,
      )[0]?.value,
    ).toBe(1)
  })

  it("records one stage-up event per threshold crossed", async () => {
    const oid = "b-feed-events"
    await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 0)
    setWallet(oid, 500)

    await feed(oid) // 0 → 50 (egg → hatchling), wallet 450
    await feed(oid) // 50 → 300 (hatchling → juvenile), wallet 200
    await feed(oid) // 300 → 500 (partial, no stage-up), wallet 0

    expect(
      worker.query<{ value: number }>(
        `SELECT value FROM metrics WHERE user_id = '${oid}' AND name = '${METRIC_NAMES.stageUp}'`,
      )[0]?.value,
    ).toBe(2)
  })

  it("does not feed on an empty wallet", async () => {
    const oid = "b-feed-empty"
    await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 0)
    setWallet(oid, 0)

    const me = await feed(oid)
    expect(me.profile).toMatchObject({ xp: 0, buddyFedXp: 0 })
  })
})

describe("collection and selection", () => {
  it("refuses selection before Legendary and for unknown avatars", async () => {
    const oid = "b-select-locked"
    await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 1_999)

    expect((await select(oid, { avatarId: "cody" })).status).toBe(422)
    expect((await select(oid, { avatarId: "nobody" })).status).toBe(422)
    expect((await select(oid, {})).status).toBe(422)
    expect((await select(oid, { avatarId: "cody", extra: 1 })).status).toBe(422)
  })

  it("selects an uncollected avatar after Legendary with its built-in name and a fresh clock", async () => {
    const oid = "b-select-ok"
    const created = await createBuddyProfile(oid)
    setBuddyFed(oid, "alex", 2_000, NOW)
    worker.query(
      `UPDATE profiles SET frozen_days = 3, last_wake_at = NULL WHERE user_id = '${oid}'`,
    )

    const response = await select(oid, { avatarId: "cody" })
    expect(response.status).toBe(200)
    const me = (await response.json()) as MeResponse

    expect(me.profile).toMatchObject({
      avatar: "cody",
      characterName: "Cody",
      xp: 0,
      buddyFedXp: 0,
      frozenDays: 0,
    })
    expect(me.profile?.lastWakeAt).toEqual(expect.any(Number))
    expect(me.profile?.buddies.map((row) => row.avatarId)).toEqual([
      "alex",
      "cody",
    ])
    expect(
      me.profile?.buddies.find((row) => row.avatarId === "cody"),
    ).toMatchObject({ name: null, fedXp: 0, legendaryAt: null })

    // A collected Legendary avatar cannot be selected again.
    setBuddyFed(oid, "cody", 2_000, NOW)
    expect((await select(oid, { avatarId: "alex" })).status).toBe(422)
    // An avatar already in the collection cannot be selected again either.
    expect((await select(oid, { avatarId: "cody" })).status).toBe(422)
    // The previous buddy row is unchanged.
    expect(
      worker.query<{ fed_xp: number; legendary_at: number | null }>(
        `SELECT fed_xp, legendary_at FROM buddies WHERE user_id = '${oid}' AND avatar_id = 'alex'`,
      )[0],
    ).toMatchObject({ fed_xp: 2_000, legendary_at: expect.any(Number) })
    expect(created.profile?.avatar).toBe("alex")
  })

  it("returns 401 for anonymous buddy actions", async () => {
    const response = await fetch(`${worker.baseUrl}/v1/me/buddy/feed`, {
      method: "POST",
    })
    expect(response.status).toBe(401)
  })
})
