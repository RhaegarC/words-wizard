import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { boostExpiryDay, boostWindowFor } from "../../shared/boosts"
import type { ServerChallengePayload } from "../../shared/challenge"
import { utc8DayKey } from "../../shared/dailyTasks"
import { previousUtc8Day } from "../../shared/dailyStreak"
import type { MeResponse } from "../../shared/me"
import { buildSessionCommit } from "../../shared/progression"
import type { ServerSessionCommitPayload } from "../../shared/sessionPayload"
import type { ShopState } from "../../shared/shop"
import {
  buddyEggItemId,
  GLOBAL_SYSTEM_ITEM_IDS,
} from "../../shared/systemItems"
import type { Profile } from "../../shared/types"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 81: system items, boosts, buddy eggs and Streak Freeze
 * against the real Worker, local D1 and real RS256 tokens.
 */

vi.setConfig({ testTimeout: 120_000 })

const DAY = 86_400_000
const TODAY = () => utc8DayKey(Date.now())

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
let teacherToken: string
const tokens = new Map<string, Promise<string>>()

function childToken(oid: string): Promise<string> {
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
    token?: string | null
    method?: string
    body?: unknown
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = {}
  if (options.token !== undefined && options.token !== null) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function call(
  oid: string,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  return request(path, { ...options, token: await childToken(oid) })
}

async function adminCall(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<Response> {
  return request(path, { ...options, token: teacherToken })
}

async function createProfile(oid: string, avatar = "alex"): Promise<MeResponse> {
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
  return me(oid)
}

async function me(oid: string): Promise<MeResponse> {
  const response = await call(oid, "/v1/me")
  expect(response.status).toBe(200)
  return response.json() as Promise<MeResponse>
}

async function shopState(oid: string): Promise<ShopState> {
  const response = await call(oid, "/v1/me/shop")
  expect(response.status).toBe(200)
  return response.json() as Promise<ShopState>
}

function setCoins(oid: string, cents: number): void {
  worker.query(
    `UPDATE profiles SET coin_cents = ${cents} WHERE user_id = '${oid}'`,
  )
}

async function patchItem(
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return adminCall(`/v1/admin/shop/items/${id}`, {
    method: "PATCH",
    body,
  })
}

async function configureItem(
  id: string,
  body: Record<string, unknown>,
): Promise<void> {
  const response = await patchItem(id, body)
  expect(response.status).toBe(200)
}

async function buy(oid: string, itemId: string): Promise<Response> {
  return call(oid, "/v1/me/shop/purchase", {
    method: "POST",
    body: { itemId },
  })
}

async function buyOk(oid: string, itemId: string): Promise<ShopState> {
  const response = await buy(oid, itemId)
  expect(response.status).toBe(200)
  return response.json() as Promise<ShopState>
}

async function useCard(
  oid: string,
  cardId: string,
): Promise<Response> {
  return call(oid, `/v1/me/shop/cards/${cardId}/use`, { method: "POST" })
}

async function useOk(oid: string, cardId: string): Promise<ShopState> {
  const response = await useCard(oid, cardId)
  expect(response.status).toBe(200)
  return response.json() as Promise<ShopState>
}

function seedDictation(oid: string, at: number): void {
  worker.query(
    `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
     VALUES ('sys-d-${oid}-${at}', '${oid}', 'sys-topic', 'Topic', '主题', '[]', 'dictation/sys/${oid}.png', 'image/png', 1, ${at})`,
  )
}

async function completeDaily(oid: string, suffix: string, finishedAt = Date.now()): Promise<void> {
  const response = await call(oid, "/v1/me/sessions", {
    method: "POST",
    body: {
      session: {
        id: `sys-${oid}-daily-${suffix}`,
        kind: "daily",
        localDate: utc8DayKey(finishedAt),
        contentVersion: "v1",
        xpEarned: 0,
        finishedAt,
      },
      now: finishedAt,
      profile: {
        xp: 0,
        lastPracticeAt: finishedAt,
        completedSessions: 0,
        lastMonthlyReviewAt: null,
      },
      progress: [],
      introductions: [],
      metrics: {},
    },
  })
  expect(response.status).toBe(200)
}

async function completeChallenge(oid: string, suffix: string, finishedAt = Date.now()): Promise<void> {
  const response = await call(oid, "/v1/me/challenges", {
    method: "POST",
    body: {
      session: {
        id: `sys-${oid}-challenge-${suffix}`,
        kind: "challenge",
        localDate: utc8DayKey(finishedAt),
        contentVersion: "v1",
        xpEarned: 1,
        finishedAt,
      },
      now: finishedAt,
      profile: {
        xp: 0,
        lastPracticeAt: finishedAt,
        completedSessions: 0,
        lastMonthlyReviewAt: null,
      },
      progress: [],
      introductions: [],
      metrics: {},
      challenge: {
        correctCount: 1,
        incorrectCount: 0,
        durationSeconds: 60,
        startedAt: finishedAt - 60_000,
      },
    },
  })
  expect(response.status).toBe(200)
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)
  teacherToken = await mintToken(key, { oid: "sys-teacher", roles: ["teacher"] })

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

describe("admin system items and egg lifecycle", () => {
  it("lists seeded system items with fixed copy and derived egg defaults", async () => {
    const response = await adminCall("/v1/admin/shop/items")
    expect(response.status).toBe(200)
    const items = ((await response.json()) as { items: ShopState["items"] }).items
    const byId = new Map(items.map((item) => [item.id, item]))

    expect(byId.get(GLOBAL_SYSTEM_ITEM_IDS.double_xp)).toMatchObject({
      kind: "double_xp",
      titleEn: "Double XP",
      titleZh: "双倍经验",
      priceCoins: 0,
      stock: 0,
      active: false,
      buddyAvatarId: null,
    })
    expect(byId.get(GLOBAL_SYSTEM_ITEM_IDS.double_coin)).toMatchObject({
      kind: "double_coin",
      titleEn: "Double Coins",
      titleZh: "双倍金币",
    })
    expect(byId.get(GLOBAL_SYSTEM_ITEM_IDS.streak_freeze)).toMatchObject({
      kind: "streak_freeze",
      titleEn: "Streak Freeze",
      titleZh: "连胜冻结",
    })
    expect(byId.get(buddyEggItemId("alex"))).toMatchObject({
      kind: "buddy_egg",
      buddyAvatarId: "alex",
      titleEn: "Alex Egg",
      titleZh: "Alex 蛋",
      imageUrl: "./art/avatars/alex.jpeg",
      active: false,
    })
    expect(byId.get(buddyEggItemId("cody"))?.imageUrl).toBe("./art/avatars/cody.png")
  })

  it("allows editing only price, stock, active and image for system items", async () => {
    const id = GLOBAL_SYSTEM_ITEM_IDS.double_xp
    for (const body of [
      { titleEn: "Changed" },
      { titleZh: "改" },
      { descriptionEn: "Changed" },
      { descriptionZh: "改" },
      { kind: "card" },
    ]) {
      expect((await patchItem(id, body)).status, JSON.stringify(body)).toBe(422)
    }

    await configureItem(id, { priceCoins: 1.5, stock: 4, active: true })
    const response = await adminCall(`/v1/admin/shop/items/${id}`)
    const item = ((await response.json()) as { item: ShopState["items"][number] }).item
    expect(item).toMatchObject({
      kind: "double_xp",
      titleEn: "Double XP",
      titleZh: "双倍经验",
      priceCoins: 1.5,
      stock: 4,
      active: true,
    })
    expect(
      worker.query<{ price_cents: number }>(
        `SELECT price_cents FROM shop_items WHERE id = '${id}'`,
      ),
    ).toEqual([{ price_cents: 150 }])
  })

  it("creates an egg item with a new buddy and deactivates it on archive", async () => {
    const created = await adminCall("/v1/admin/buddies", {
      method: "POST",
      body: {
        name: "Nova",
        nameZh: "诺娃",
        color: "#7059dc",
        pale: "#eeeafd",
      },
    })
    expect(created.status).toBe(201)
    const buddy = ((await created.json()) as { buddy: { id: string } }).buddy
    const eggId = buddyEggItemId(buddy.id)
    const itemResponse = await adminCall(`/v1/admin/shop/items/${eggId}`)
    expect(itemResponse.status).toBe(200)
    expect(
      ((await itemResponse.json()) as { item: ShopState["items"][number] }).item,
    ).toMatchObject({
      kind: "buddy_egg",
      buddyAvatarId: buddy.id,
      titleEn: "Nova Egg",
      titleZh: "诺娃 蛋",
      active: false,
      priceCoins: 0,
      stock: 0,
    })

    // New buddies start archived; their egg cannot be activated until restored.
    expect((await patchItem(eggId, { active: true })).status).toBe(422)

    const codyEgg = buddyEggItemId("cody")
    await configureItem(codyEgg, { active: true })
    const archived = await adminCall("/v1/admin/buddies/cody/archive", {
      method: "POST",
    })
    expect(archived.status).toBe(200)
    const afterArchive = await adminCall(`/v1/admin/shop/items/${codyEgg}`)
    expect(
      ((await afterArchive.json()) as { item: ShopState["items"][number] }).item
        .active,
    ).toBe(false)
    expect((await patchItem(codyEgg, { active: true })).status).toBe(422)

    const restored = await adminCall("/v1/admin/buddies/cody/restore", {
      method: "POST",
    })
    expect(restored.status).toBe(200)
    expect((await patchItem(codyEgg, { active: true })).status).toBe(200)
  })
})

describe("system item purchase and use", () => {
  it("purchases system items repeatedly into snapshots with kind and avatar", async () => {
    const oid = "sys-buyer"
    await createProfile(oid)
    setCoins(oid, 100_000)
    const itemId = GLOBAL_SYSTEM_ITEM_IDS.double_xp
    await configureItem(itemId, { priceCoins: 2, stock: 2, active: true })

    const first = await buyOk(oid, itemId)
    expect(first.coins).toBe(998)
    expect(first.profile.coins).toBe(998)
    expect(first.cards).toHaveLength(1)
    expect(first.cards[0]).toMatchObject({
      itemId,
      kind: "double_xp",
      buddyAvatarId: null,
      titleEn: "Double XP",
      titleZh: "双倍经验",
      usedAt: null,
    })
    expect(first.items.find((item) => item.id === itemId)?.stock).toBe(1)

    const second = await buyOk(oid, itemId)
    expect(second.coins).toBe(996)
    expect(second.cards).toHaveLength(2)
    expect(second.items.find((item) => item.id === itemId)?.stock).toBe(0)
    expect((await buy(oid, itemId)).status).toBe(409)

    const other = "sys-buyer-other"
    await createProfile(other)
    const foreign = await useCard(other, first.cards[0].id)
    expect(foreign.status).toBe(404)
  })

  it("activates Double XP and Double Coins for seven UTC+8 days without stacking", async () => {
    const oid = "sys-boosts"
    await createProfile(oid)
    const xpId = GLOBAL_SYSTEM_ITEM_IDS.double_xp
    const coinId = GLOBAL_SYSTEM_ITEM_IDS.double_coin
    await configureItem(xpId, { priceCoins: 0, stock: 10, active: true })
    await configureItem(coinId, { priceCoins: 0, stock: 10, active: true })

    const xpBuy = await buyOk(oid, xpId)
    await buyOk(oid, xpId)
    await buyOk(oid, coinId)
    const xpCards = (await shopState(oid)).cards.filter(
      (card) => card.kind === "double_xp",
    )
    const coinCard = (await shopState(oid)).cards.find(
      (card) => card.kind === "double_coin",
    )!

    const startedAt = Date.now()
    const usedXp = await useOk(oid, xpCards[0].id)
    expect(usedXp.profile.doubleXpFrom).not.toBeNull()
    expect(usedXp.profile.doubleXpUntil).not.toBeNull()
    expect(usedXp.profile.doubleXpFrom!).toBeGreaterThanOrEqual(startedAt)
    expect(boostExpiryDay(usedXp.profile.doubleXpUntil!)).toBe(
      boostExpiryDay(boostWindowFor(startedAt).until),
    )
    expect(usedXp.profile.doubleCoinUntil).toBeNull()
    expect(
      usedXp.cards.find((card) => card.id === xpCards[0].id)?.usedAt,
    ).not.toBeNull()

    // A second Double XP while active is rejected and leaves the card Available.
    const rejected = await useCard(oid, xpCards[1].id)
    expect(rejected.status).toBe(409)
    expect(
      (await shopState(oid)).cards.find((card) => card.id === xpCards[1].id)
        ?.usedAt,
    ).toBeNull()

    const usedCoin = await useOk(oid, coinCard.id)
    expect(usedCoin.profile.doubleCoinFrom).not.toBeNull()
    expect(usedCoin.profile.doubleCoinUntil).not.toBeNull()
    expect(usedCoin.profile.doubleXpUntil).toBe(usedXp.profile.doubleXpUntil)

    const profile = (await me(oid)).profile!
    expect(profile.doubleXpFrom).toBe(usedXp.profile.doubleXpFrom)
    expect(profile.doubleCoinUntil).toBe(usedCoin.profile.doubleCoinUntil)
    expect(xpBuy.cards).toHaveLength(1)

    // An expired Double XP allows a fresh activation.
    worker.query(
      `UPDATE profiles SET double_xp_from = ${Date.now() - 2 * DAY}, double_xp_until = ${Date.now() - DAY} WHERE user_id = '${oid}'`,
    )
    await buyOk(oid, xpId)
    const freshCard = (await shopState(oid)).cards.find(
      (card) => card.kind === "double_xp" && card.usedAt === null,
    )!
    const reactivated = await useOk(oid, freshCard.id)
    expect(reactivated.profile.doubleXpUntil!).toBeGreaterThan(Date.now())
  })

  it("doubles daily-task coin awards inside Double Coins and keeps 100 outside", async () => {
    const boosted = "sys-double-coin"
    await createProfile(boosted)
    const coinId = GLOBAL_SYSTEM_ITEM_IDS.double_coin
    await configureItem(coinId, { priceCoins: 0, stock: 5, active: true })
    await buyOk(boosted, coinId)
    const card = (await shopState(boosted)).cards.find(
      (c) => c.kind === "double_coin",
    )!
    await useOk(boosted, card.id)

    const now = Date.now()
    seedDictation(boosted, now)
    await completeDaily(boosted, "double-coin", now)
    await completeChallenge(boosted, "double-coin", now)

    expect((await me(boosted)).profile?.coins).toBe(2)
    expect(
      worker.query<{ amount_cents: number }>(
        `SELECT amount_cents FROM coin_awards WHERE user_id = '${boosted}'`,
      ),
    ).toEqual([{ amount_cents: 200 }])

    const plain = "sys-double-coin-plain"
    await createProfile(plain)
    worker.query(
      `UPDATE profiles SET double_coin_from = ${now - 2 * DAY}, double_coin_until = ${now - DAY} WHERE user_id = '${plain}'`,
    )
    seedDictation(plain, now)
    await completeDaily(plain, "plain", now)
    await completeChallenge(plain, "plain", now)

    expect((await me(plain)).profile?.coins).toBe(1)
    expect(
      worker.query<{ amount_cents: number }>(
        `SELECT amount_cents FROM coin_awards WHERE user_id = '${plain}'`,
      ),
    ).toEqual([{ amount_cents: 100 }])
  })

  it("doubles session and challenge XP through the shared commit builder and stays idempotent", async () => {
    const oid = "sys-double-xp"
    await createProfile(oid)
    const xpId = GLOBAL_SYSTEM_ITEM_IDS.double_xp
    await configureItem(xpId, { priceCoins: 0, stock: 5, active: true })
    await buyOk(oid, xpId)
    const card = (await shopState(oid)).cards.find(
      (c) => c.kind === "double_xp",
    )!
    await useOk(oid, card.id)

    const startedAt = Date.now()
    const profile = (await me(oid)).profile!
    const sessionResult = {
      id: `${oid}:daily:${TODAY()}:${startedAt}`,
      kind: "daily" as const,
      startedAt: startedAt - 60_000,
      completedAt: startedAt,
      words: [],
      xpEarned: 2,
    }
    const built = buildSessionCommit(
      sessionResult,
      { ...profile, id: oid } as Profile,
      [],
      startedAt,
      { contentVersion: "v1" },
    )
    const body = {
      session: {
        id: sessionResult.id,
        kind: "daily",
        localDate: utc8DayKey(startedAt),
        contentVersion: "v1",
        xpEarned: built.payload.xpEarned,
        finishedAt: startedAt,
      },
      now: startedAt,
      profile: {
        xp: built.payload.profile.xp!,
        lastPracticeAt: built.payload.profile.lastPracticeAt!,
        completedSessions: built.payload.profile.completedSessions!,
        lastMonthlyReviewAt: built.payload.profile.lastMonthlyReviewAt ?? null,
      },
      progress: [],
      introductions: [],
      metrics: built.payload.metrics,
    } satisfies ServerSessionCommitPayload

    const first = await call(oid, "/v1/me/sessions", { method: "POST", body })
    expect(first.status).toBe(200)
    expect(built.summary.xpEarned).toBe(14)
    expect((await me(oid)).profile?.xp).toBe(14)
    expect(
      worker.query<{ xp_earned: number }>(
        `SELECT xp_earned FROM sessions WHERE id = '${sessionResult.id}'`,
      ),
    ).toEqual([{ xp_earned: 14 }])
    expect(
      worker.query<{ value: number }>(
        `SELECT value FROM metrics WHERE user_id = '${oid}' AND name = 'xp.earned'`,
      ),
    ).toEqual([{ value: 14 }])

    const replay = await call(oid, "/v1/me/sessions", { method: "POST", body })
    expect(replay.status).toBe(200)
    expect((await me(oid)).profile?.xp).toBe(14)

    const challengeStarted = Date.now()
    const challengeResult = {
      id: `${oid}:challenge:${TODAY()}:${challengeStarted}`,
      kind: "challenge" as const,
      startedAt: challengeStarted - 30_000,
      completedAt: challengeStarted,
      words: [],
      xpEarned: 2,
    }
    const challengeBuilt = buildSessionCommit(
      challengeResult,
      { ...profile, id: oid, xp: 14 } as Profile,
      [],
      challengeStarted,
      { contentVersion: "v1" },
    )
    const challengeBody = {
      session: {
        ...challengeBuilt.payload.session,
        xpEarned: challengeBuilt.payload.xpEarned,
      },
      now: challengeStarted,
      profile: {
        xp: challengeBuilt.payload.profile.xp!,
        lastPracticeAt: challengeBuilt.payload.profile.lastPracticeAt!,
        completedSessions: challengeBuilt.payload.profile.completedSessions!,
        lastMonthlyReviewAt:
          challengeBuilt.payload.profile.lastMonthlyReviewAt ?? null,
      },
      progress: challengeBuilt.payload.progress,
      introductions: [],
      metrics: challengeBuilt.payload.metrics,
      challenge: {
        correctCount: 1,
        incorrectCount: 0,
        durationSeconds: 30,
        startedAt: challengeStarted - 30_000,
      },
    } satisfies ServerChallengePayload

    const challenge = await call(oid, "/v1/me/challenges", {
      method: "POST",
      body: challengeBody,
    })
    expect(challenge.status).toBe(200)
    const challengeJson = (await challenge.json()) as {
      challenge: { xpEarned: number }
      me: MeResponse
    }
    expect(challengeJson.challenge.xpEarned).toBe(14)
    expect(challengeJson.me.profile?.xp).toBe(28)
  })

  it("hatches a fresh duplicate buddy instance from an egg only at Legendary", async () => {
    const oid = "sys-egg"
    const created = await createProfile(oid)
    const originalId = created.profile!.currentBuddyId!
    const eggId = buddyEggItemId("cody")
    await configureItem(eggId, { priceCoins: 0, stock: 5, active: true })

    await buyOk(oid, eggId)
    await buyOk(oid, eggId)
    const firstCard = (await shopState(oid)).cards.find(
      (card) => card.kind === "buddy_egg" && card.usedAt === null,
    )!

    // Buying is ungated, but using requires a Legendary current buddy.
    expect((await useCard(oid, firstCard.id)).status).toBe(409)
    expect(
      (await shopState(oid)).cards.find((card) => card.id === firstCard.id)
        ?.usedAt,
    ).toBeNull()

    worker.query(
      `UPDATE buddies SET fed_xp = 2000, legendary_at = ${Date.now()}
        WHERE id = '${originalId}'`,
    )
    const hatched = await useOk(oid, firstCard.id)
    expect(hatched.profile.avatar).toBe("cody")
    expect(hatched.profile.currentBuddyId).not.toBe(originalId)
    expect(hatched.profile.buddyFedXp).toBe(0)
    expect(hatched.profile.buddies).toHaveLength(2)
    const newBuddy = hatched.profile.buddies.find(
      (buddy) => buddy.id === hatched.profile.currentBuddyId,
    )
    expect(newBuddy).toMatchObject({
      avatarId: "cody",
      fedXp: 0,
      legendaryAt: null,
    })
    expect(
      hatched.profile.buddies.find((buddy) => buddy.id === originalId),
    ).toMatchObject({ avatarId: "alex", fedXp: 2_000 })
    expect(
      hatched.cards.find((card) => card.id === firstCard.id)?.usedAt,
    ).not.toBeNull()

    // The new buddy is Legendary-gated too; raising it allows another duplicate.
    const secondCard = (await shopState(oid)).cards.find(
      (card) => card.kind === "buddy_egg" && card.usedAt === null,
    )!
    expect((await useCard(oid, secondCard.id)).status).toBe(409)
    worker.query(
      `UPDATE buddies SET fed_xp = 2000, legendary_at = ${Date.now()}
        WHERE id = '${hatched.profile.currentBuddyId}'`,
    )
    const twice = await useOk(oid, secondCard.id)
    expect(twice.profile.buddies).toHaveLength(3)
    expect(
      twice.profile.buddies.filter((buddy) => buddy.avatarId === "cody"),
    ).toHaveLength(2)
    expect(twice.profile.currentBuddyId).not.toBe(
      hatched.profile.currentBuddyId,
    )
    worker.query(
      `UPDATE buddies SET fed_xp = 2000, legendary_at = ${Date.now()}
        WHERE id = '${twice.profile.currentBuddyId}'`,
    )

    // An archived owned target remains usable when it came from a bought egg.
    const mayEgg = buddyEggItemId("may")
    await configureItem(mayEgg, { priceCoins: 0, stock: 2, active: true })
    await buyOk(oid, mayEgg)
    const mayCard = (await shopState(oid)).cards.find(
      (card) => card.itemId === mayEgg && card.usedAt === null,
    )!
    expect(
      (await adminCall("/v1/admin/buddies/may/archive", { method: "POST" }))
        .status,
    ).toBe(200)
    const mayUse = await useOk(oid, mayCard.id)
    expect(mayUse.profile.avatar).toBe("may")
    expect(mayUse.profile.buddies).toHaveLength(4)
  })

  it("repairs one missed yesterday with Streak Freeze before and after today's completion", async () => {
    const today = TODAY()
    const yesterday = previousUtc8Day(today)
    const twoBack = previousUtc8Day(yesterday)
    const freezeId = GLOBAL_SYSTEM_ITEM_IDS.streak_freeze
    await configureItem(freezeId, { priceCoins: 0, stock: 20, active: true })

    // Before today's completion: advance last complete day to yesterday, keep count.
    const before = "sys-freeze-before"
    await createProfile(before)
    worker.query(
      `UPDATE profiles SET daily_streak_count = 5, daily_best_streak = 9,
         daily_last_complete_date = '${twoBack}', daily_repair_count = NULL,
         daily_repair_day = NULL WHERE user_id = '${before}'`,
    )
    await buyOk(before, freezeId)
    const beforeCard = (await shopState(before)).cards[0]!
    const beforeUse = await useOk(before, beforeCard.id)
    expect(beforeUse.profile).toMatchObject({ streakCount: 5, bestStreak: 9 })
    expect(
      worker.query<{
        daily_streak_count: number
        daily_best_streak: number
        daily_last_complete_date: string | null
      }>(
        `SELECT daily_streak_count, daily_best_streak, daily_last_complete_date
           FROM profiles WHERE user_id = '${before}'`,
      ),
    ).toEqual([
      {
        daily_streak_count: 5,
        daily_best_streak: 9,
        daily_last_complete_date: yesterday,
      },
    ])

    const beforeAt = Date.now()
    seedDictation(before, beforeAt)
    await completeDaily(before, "freeze-before", beforeAt)
    await completeChallenge(before, "freeze-before", beforeAt)
    expect((await me(before)).profile).toMatchObject({
      streakCount: 6,
      bestStreak: 9,
    })

    // After today's completion reset the streak: freeze restores N + 1.
    const after = "sys-freeze-after"
    await createProfile(after)
    worker.query(
      `UPDATE profiles SET daily_streak_count = 5, daily_best_streak = 5,
         daily_last_complete_date = '${twoBack}', daily_repair_count = NULL,
         daily_repair_day = NULL WHERE user_id = '${after}'`,
    )
    const afterAt = Date.now()
    seedDictation(after, afterAt)
    await completeDaily(after, "freeze-after", afterAt)
    await completeChallenge(after, "freeze-after", afterAt)
    expect((await me(after)).profile?.streakCount).toBe(1)
    expect(
      worker.query<{ daily_repair_count: number; daily_repair_day: string }>(
        `SELECT daily_repair_count, daily_repair_day FROM profiles WHERE user_id = '${after}'`,
      ),
    ).toEqual([{ daily_repair_count: 5, daily_repair_day: today }])

    await buyOk(after, freezeId)
    const afterCard = (await shopState(after)).cards[0]!
    const afterUse = await useOk(after, afterCard.id)
    expect(afterUse.profile).toMatchObject({ streakCount: 6, bestStreak: 6 })
    expect(
      worker.query<{
        daily_streak_count: number
        daily_best_streak: number
        daily_last_complete_date: string | null
        daily_repair_count: number | null
        daily_repair_day: string | null
      }>(
        `SELECT daily_streak_count, daily_best_streak, daily_last_complete_date,
                daily_repair_count, daily_repair_day
           FROM profiles WHERE user_id = '${after}'`,
      ),
    ).toEqual([
      {
        daily_streak_count: 6,
        daily_best_streak: 6,
        daily_last_complete_date: today,
        daily_repair_count: null,
        daily_repair_day: null,
      },
    ])

    // Invalid cases reject and leave the card Available.
    for (const [oid, state] of [
      ["sys-freeze-gap", `daily_streak_count = 5, daily_last_complete_date = '${previousUtc8Day(twoBack)}'`],
      ["sys-freeze-none", `daily_streak_count = 0, daily_last_complete_date = '${twoBack}'`],
      ["sys-freeze-done", `daily_streak_count = 5, daily_last_complete_date = '${yesterday}'`],
    ] as const) {
      await createProfile(oid)
      worker.query(
        `UPDATE profiles SET ${state}, daily_best_streak = 9 WHERE user_id = '${oid}'`,
      )
      await buyOk(oid, freezeId)
      const card = (await shopState(oid)).cards[0]!
      expect((await useCard(oid, card.id)).status, oid).toBe(409)
      expect(
        (await shopState(oid)).cards.find((c) => c.id === card.id)?.usedAt,
        oid,
      ).toBeNull()
    }
  })
})
