import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type { ShopItem, ShopState } from "../../shared/shop"
import { utc8DayKey } from "../../shared/dailyTasks"
import type { MeResponse } from "../../shared/me"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 72: the real Worker, local D1 and real RS256 tokens.
 * Covers coin earning on daily-task completion, the child shop/purchase/use
 * routes, and the admin shop catalogue/image routes.
 */

vi.setConfig({ testTimeout: 120_000 })

const NOW = Date.now()
const DAY = 86_400_000
const TODAY = utc8DayKey(NOW)
const YESTERDAY = utc8DayKey(NOW - DAY)

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])

interface SeedProfile {
  oid: string
  coins?: number
}

const PROFILES: SeedProfile[] = [
  { oid: "shop-coin-1" },
  { oid: "shop-coin-2" },
  { oid: "shop-coin-3" },
  { oid: "shop-coin-repeat" },
  { oid: "shop-coin-incomplete" },
  { oid: "shop-coin-history" },
  { oid: "shop-buyer", coins: 10 },
  { oid: "shop-free", coins: 0 },
  { oid: "shop-poor", coins: 0 },
  { oid: "shop-racer", coins: 10 },
  { oid: "shop-other", coins: 0 },
  { oid: "shop-fraction-low", coins: 1.49 },
  { oid: "shop-fraction-exact", coins: 1.5 },
  { oid: "shop-fraction-high", coins: 2.75 },
]

function profileSeedSql(profile: SeedProfile): string {
  return `INSERT INTO users (oid, created_at, last_seen_at) VALUES ('${profile.oid}', 0, 0);
INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, coin_cents, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale)
VALUES ('${profile.oid}', 'Hero', 'alex', 'shop-t1', 0, ${Math.round((profile.coins ?? 0) * 100)}, ${NOW - 10 * DAY}, ${NOW}, 0, 0, 0, NULL, NULL, 'en');
INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded)
VALUES ('${profile.oid}', 'shop-w1', 'learning', 0.4, 0, 1, 0, 0, 0, 0);`
}

const SHOP_ITEMS = `
INSERT INTO shop_items
  (id, title_en, title_zh, description_en, description_zh, image_url, price_cents, stock, active, created_at, updated_at)
VALUES
  ('card-basic', 'Basic Card', '基础卡片', 'A basic reward.', '一份基础奖励。', NULL, 200, 3, 1, 100, 100),
  ('card-free', 'Free Card', '免费卡片', 'Costs nothing.', '不要金币。', NULL, 0, 1, 1, 101, 101),
  ('card-soldout', 'Sold Out Card', '售罄卡片', 'None left.', '没有了。', NULL, 100, 0, 1, 102, 102),
  ('card-inactive', 'Inactive Card', '下架卡片', 'Hidden.', '已隐藏。', NULL, 100, 5, 0, 103, 103),
  ('card-pricey', 'Pricey Card', '昂贵卡片', 'Too expensive.', '太贵了。', NULL, 10000, 5, 1, 104, 104),
  ('card-edit', 'Editable Card', '可编辑卡片', 'Original description.', '原始描述。', NULL, 300, 2, 1, 105, 105),
  ('card-race', 'Race Card', '竞速卡片', 'Limited stock.', '库存有限。', NULL, 100, 2, 1, 106, 106),
  ('card-half', 'Half Coin Card', '半金币卡片', 'Costs one and a half.', '需要一点五金币。', NULL, 150, 2, 1, 107, 107);
`

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('shop-t1', 'Shop topic', '商店主题', 'ST', 'd', 'd', 1, 0, 0, NULL);
INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('shop-p1', 'shop-t1', 'Shop pack', '商店包', 1, 0, 0, NULL);
INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('shop-w1', 'alpha', '/alpha/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"alpha","zh":"m"}]', NULL, NULL, 1, '[]', 0, 0, NULL);
INSERT INTO pack_words (pack_id, word_id, position) VALUES ('shop-p1', 'shop-w1', 1);
${PROFILES.map(profileSeedSql).join("\n")}
${SHOP_ITEMS}
INSERT INTO sessions (id, user_id, kind, local_date, content_version, xp_earned, finished_at, created_at) VALUES
  ('shop-history-daily', 'shop-coin-history', 'daily', '${YESTERDAY}', 'v1', 0, ${NOW - DAY}, ${NOW - DAY});
INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at) VALUES
  ('11111111-1111-4111-8111-000000000900', 'shop-coin-history', 'shop-t1', 'Shop topic', '商店主题', '[]', 'dictation/old.png', 'image/png', 1, ${NOW - DAY});
INSERT INTO challenge_sessions (id, user_id, correct_count, incorrect_count, duration_seconds, started_at, finished_at) VALUES
  ('shop-history-challenge', 'shop-coin-history', 1, 0, 60, ${NOW - DAY - 60_000}, ${NOW - DAY});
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
let teacherToken: string
let userToken: string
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
  options: {
    token?: string | null
    method?: string
    body?: unknown
  } = {},
): Promise<Response> {
  return request(path, {
    ...options,
    token: options.token === undefined ? teacherToken : options.token,
  })
}

async function me(oid: string): Promise<MeResponse> {
  const response = await call(oid, "/v1/me")
  expect(response.status).toBe(200)
  return response.json() as Promise<MeResponse>
}

async function shopState(oid: string): Promise<ShopState> {
  const response = await call(oid, "/v1/me/shop")
  expect(response.status).toBe(200)
  expect(response.headers.get("cache-control")).toBe("no-store")
  return response.json() as Promise<ShopState>
}

function commitProfile() {
  return {
    xp: 0,
    lastPracticeAt: NOW,
    completedSessions: 0,
    lastMonthlyReviewAt: null,
  }
}

async function completeDaily(oid: string, suffix: string): Promise<void> {
  const response = await call(oid, "/v1/me/sessions", {
    method: "POST",
    body: {
      session: {
        id: `shop-${oid}-daily-${suffix}`,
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
        id: `shop-${oid}-challenge-${suffix}`,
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
  form.append("topicId", "shop-t1")
  form.append("words", JSON.stringify(["shop-w1"]))
  form.append("file", new Blob([PNG_BYTES], { type: "image/png" }), "paper.png")

  const response = await fetch(`${worker.baseUrl}/v1/me/dictations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await childToken(oid)}` },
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

async function useCard(oid: string, cardId: string): Promise<Response> {
  return call(oid, `/v1/me/shop/cards/${cardId}/use`, { method: "POST" })
}

function uploadShopImage(
  itemId: string,
  bytes: Uint8Array<ArrayBuffer> = PNG_BYTES,
  options: { token?: string | null; name?: string } = {},
): Promise<Response> {
  const form = new FormData()
  form.append(
    "file",
    new Blob([bytes], { type: "image/png" }),
    options.name ?? "card.png",
  )

  const headers: Record<string, string> = {}
  const token = options.token === undefined ? teacherToken : options.token
  if (token !== null) headers.Authorization = `Bearer ${token}`

  return fetch(`${worker.baseUrl}/v1/admin/shop/items/${itemId}/image`, {
    method: "POST",
    headers,
    body: form,
  })
}

async function removeShopImage(
  itemId: string,
  options: { token?: string | null } = {},
): Promise<Response> {
  return adminCall(`/v1/admin/shop/items/${itemId}/image`, {
    method: "DELETE",
    ...options,
  })
}

const CREATE_BODY = {
  titleEn: "Extra Homework Pass",
  titleZh: "额外作业券",
  descriptionEn: "One extra homework pass.",
  descriptionZh: "一张额外作业券。",
  priceCoins: 4,
  stock: 2,
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)
  teacherToken = await mintToken(key, { oid: "shop-teacher", roles: ["teacher"] })
  userToken = await mintToken(key, { oid: "shop-user", roles: [] })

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

describe("coin earning", () => {
  const ORDERS: readonly Task[][] = [
    ["daily", "dictation", "challenge"],
    ["dictation", "challenge", "daily"],
    ["challenge", "daily", "dictation"],
  ]

  for (const [index, order] of ORDERS.entries()) {
    it(`awards one coin when the third task is ${order[2]}`, async () => {
      const oid = `shop-coin-${index + 1}`

      await completeTask(oid, order[0], "one")
      expect((await me(oid)).profile?.coins).toBe(0)
      await completeTask(oid, order[1], "two")
      expect((await me(oid)).profile?.coins).toBe(0)
      await completeTask(oid, order[2], "three")

      expect((await me(oid)).profile?.coins).toBe(1)
      expect(await shopState(oid)).toMatchObject({ coins: 1, cards: [] })
    })
  }

  it("never awards a second coin for the same day and keeps an awarded coin", async () => {
    const oid = "shop-coin-repeat"
    await completeTask(oid, "daily", "one")
    await completeTask(oid, "dictation", "two")
    await completeTask(oid, "challenge", "three")
    expect((await me(oid)).profile?.coins).toBe(1)

    await completeDaily(oid, "extra")
    await completeChallenge(oid, "extra")
    expect((await me(oid)).profile?.coins).toBe(1)

    worker.query(`DELETE FROM dictation_sessions WHERE user_id = '${oid}'`)
    expect((await me(oid)).profile?.coins).toBe(1)
    const awards = worker.query<{ day: string; amount_cents: number }>(
      `SELECT day, amount_cents FROM coin_awards WHERE user_id = '${oid}'`,
    )
    expect(awards).toEqual([{ day: TODAY, amount_cents: 100 }])
    expect(
      worker.query<{ coin_cents: number }>(
        `SELECT coin_cents FROM profiles WHERE user_id = '${oid}'`,
      ),
    ).toEqual([{ coin_cents: 100 }])
  })

  it("awards nothing for an incomplete day", async () => {
    const oid = "shop-coin-incomplete"
    await completeDaily(oid, "one")
    await completeDictation(oid)

    expect((await me(oid)).profile?.coins).toBe(0)
    expect(
      worker.query(`SELECT 1 AS present FROM coin_awards WHERE user_id = '${oid}'`),
    ).toEqual([])
  })

  it("does not backfill coins for activities recorded before the feature", async () => {
    const oid = "shop-coin-history"
    expect((await me(oid)).profile?.coins).toBe(0)
    await completeTask(oid, "daily", "history")
    await completeTask(oid, "dictation", "history")
    await completeTask(oid, "challenge", "history")
    expect((await me(oid)).profile?.coins).toBe(1)
  })
})

describe("children's shop and purchase", () => {
  it("requires auth on every child shop route", async () => {
    for (const [method, path] of [
      ["GET", "/v1/me/shop"],
      ["POST", "/v1/me/shop/purchase"],
      ["POST", "/v1/me/shop/cards/owned-x/use"],
    ] as const) {
      const response = await request(path, { method })

      expect(response.status, path).toBe(401)
      expect(response.headers.get("cache-control")).toBe("no-store")
    }
  })

  it("lists only active items with the coin balance", async () => {
    const state = await shopState("shop-other")

    expect(state.coins).toBe(0)
    expect(state.cards).toEqual([])
    expect(state.items.map((item) => item.id).sort()).toEqual([
      "card-basic",
      "card-edit",
      "card-free",
      "card-half",
      "card-pricey",
      "card-race",
      "card-soldout",
    ])
  })

  it("buys repeatedly, deducts coins and stock, and snapshots each purchase", async () => {
    const first = await buyOk("shop-buyer", "card-basic")

    expect(first.coins).toBe(8)
    expect(first.items.find((item) => item.id === "card-basic")?.stock).toBe(2)
    expect(first.cards).toHaveLength(1)
    expect(first.cards[0]).toMatchObject({
      itemId: "card-basic",
      titleEn: "Basic Card",
      titleZh: "基础卡片",
      descriptionEn: "A basic reward.",
      descriptionZh: "一份基础奖励。",
      imageUrl: null,
      priceCoins: 2,
      usedAt: null,
    })

    const second = await buyOk("shop-buyer", "card-basic")
    expect(second.coins).toBe(6)
    expect(second.items.find((item) => item.id === "card-basic")?.stock).toBe(1)
    expect(second.cards).toHaveLength(2)
    expect(second.cards[0]?.id).not.toBe(second.cards[1]?.id)
    expect(second.cards[0]?.itemId).toBe("card-basic")
    expect(second.cards[1]?.itemId).toBe("card-basic")
  })

  it("compares and deducts fractional coin prices in exact cents", async () => {
    expect(
      worker.query<{ coin_cents: number }>(
        "SELECT coin_cents FROM profiles WHERE user_id = 'shop-fraction-exact'",
      ),
    ).toEqual([{ coin_cents: 150 }])
    expect(
      (await shopState("shop-fraction-low")).coins,
    ).toBe(1.49)
    expect((await me("shop-fraction-low")).profile?.coins).toBe(1.49)

    const low = await buy("shop-fraction-low", "card-half")
    expect(low.status).toBe(409)
    expect((await shopState("shop-fraction-low")).coins).toBe(1.49)

    const exact = await buyOk("shop-fraction-exact", "card-half")
    expect(exact.coins).toBe(0)
    expect(exact.cards[0]?.priceCoins).toBe(1.5)
    expect(exact.items.find((item) => item.id === "card-half")?.stock).toBe(1)
    expect(
      worker.query<{ coin_cents: number }>(
        "SELECT coin_cents FROM profiles WHERE user_id = 'shop-fraction-exact'",
      ),
    ).toEqual([{ coin_cents: 0 }])

    const high = await buyOk("shop-fraction-high", "card-half")
    expect(high.coins).toBe(1.25)
    expect((await me("shop-fraction-high")).profile?.coins).toBe(1.25)
    expect(high.cards[0]?.priceCoins).toBe(1.5)
    expect(high.items.find((item) => item.id === "card-half")?.stock).toBe(0)
  })

  it("allows an exact-coin purchase at price zero and refuses after stock runs out", async () => {
    const bought = await buyOk("shop-free", "card-free")

    expect(bought.coins).toBe(0)
    expect(bought.cards).toHaveLength(1)
    expect(bought.items.find((item) => item.id === "card-free")?.stock).toBe(0)

    const refused = await buy("shop-free", "card-free")
    expect(refused.status).toBe(409)
    expect((await shopState("shop-free")).cards).toHaveLength(1)
  })

  it("refuses insufficient coins, sold-out, inactive, unknown and malformed purchases", async () => {
    for (const [oid, itemId, status] of [
      ["shop-poor", "card-basic", 409],
      ["shop-other", "card-soldout", 409],
      ["shop-other", "card-inactive", 409],
      ["shop-other", "card-missing", 404],
    ] as const) {
      const before = await shopState(oid)
      const response = await buy(oid, itemId)

      expect(response.status, `${oid}:${itemId}`).toBe(status)
      const after = await shopState(oid)
      expect(after.coins).toBe(before.coins)
      expect(after.cards).toEqual(before.cards)
      expect(after.items).toEqual(before.items)
    }

    const malformed = await call("shop-other", "/v1/me/shop/purchase", {
      method: "POST",
      body: { itemId: "card-basic", qty: 2 },
    })
    expect(malformed.status).toBe(422)
  })

  it("lets only one owner use a card, permanently marks it used, and never un-uses it", async () => {
    const bought = await buyOk("shop-buyer", "card-edit")
    const card = bought.cards.find((entry) => entry.itemId === "card-edit")!
    expect(bought.coins).toBe(3)

    const stolen = await useCard("shop-other", card.id)
    expect(stolen.status).toBe(404)
    expect((await shopState("shop-other")).cards).toEqual([])

    const used = await useCard("shop-buyer", card.id)
    expect(used.status).toBe(200)
    const usedState = (await used.json()) as ShopState
    const stored = usedState.cards.find((entry) => entry.id === card.id)
    expect(stored?.usedAt).toEqual(expect.any(Number))

    const again = await useCard("shop-buyer", card.id)
    expect(again.status).toBe(409)

    const persisted = await shopState("shop-buyer")
    expect(persisted.cards.find((entry) => entry.id === card.id)?.usedAt).toBe(
      stored?.usedAt,
    )
  })

  it("keeps owned snapshots after the item is edited and deactivated", async () => {
    const before = await shopState("shop-buyer")
    const owned = before.cards.find((entry) => entry.itemId === "card-edit")!
    expect(owned.titleEn).toBe("Editable Card")

    const patched = await adminCall("/v1/admin/shop/items/card-edit", {
      method: "PATCH",
      body: {
        titleEn: "Changed Card",
        titleZh: "已改卡片",
        descriptionEn: "Changed description.",
        descriptionZh: "已改描述。",
        priceCoins: 9,
        active: false,
      },
    })
    expect(patched.status).toBe(200)

    const after = await shopState("shop-buyer")
    expect(after.items.some((item) => item.id === "card-edit")).toBe(false)
    expect(after.cards.find((entry) => entry.id === owned.id)).toMatchObject({
      titleEn: "Editable Card",
      titleZh: "可编辑卡片",
      descriptionEn: "Original description.",
      descriptionZh: "原始描述。",
      priceCoins: 3,
    })
  })

  it("serialises a stock race so only the available stock is sold", async () => {
    const responses = await Promise.all([
      buy("shop-racer", "card-race"),
      buy("shop-racer", "card-race"),
      buy("shop-racer", "card-race"),
    ])

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 200, 409,
    ])

    const state = await shopState("shop-racer")
    expect(state.coins).toBe(8)
    expect(state.items.find((item) => item.id === "card-race")?.stock).toBe(0)
    expect(state.cards).toHaveLength(2)
  })
})

describe("admin shop catalogue", () => {
  it("answers 401 anonymously and 403 to a non-staff user on every admin shop route", async () => {
    const routes = [
      ["GET", "/v1/admin/shop/items"],
      ["POST", "/v1/admin/shop/items"],
      ["GET", "/v1/admin/shop/items/card-basic"],
      ["PATCH", "/v1/admin/shop/items/card-basic"],
      ["POST", "/v1/admin/shop/items/card-basic/image"],
      ["DELETE", "/v1/admin/shop/items/card-basic/image"],
    ] as const

    for (const [method, path] of routes) {
      const anonymous = await request(path, { method })
      expect(anonymous.status, `anonymous ${method} ${path}`).toBe(401)

      const user = await adminCall(path, { method, token: userToken })
      expect(user.status, `user ${method} ${path}`).toBe(403)
    }
  })

  it("creates an inactive item, derives collision-safe ids, and validates input", async () => {
    const created = await adminCall("/v1/admin/shop/items", {
      method: "POST",
      body: CREATE_BODY,
    })
    expect(created.status).toBe(201)
    const item = ((await created.json()) as { item: ShopItem }).item
    expect(item).toMatchObject({
      id: "card-extra-homework-pass",
      ...CREATE_BODY,
      active: false,
      imageUrl: null,
    })

    const duplicate = await adminCall("/v1/admin/shop/items", {
      method: "POST",
      body: CREATE_BODY,
    })
    expect(duplicate.status).toBe(201)
    expect(((await duplicate.json()) as { item: ShopItem }).item.id).toBe(
      "card-extra-homework-pass-2",
    )

    for (const body of [
      { ...CREATE_BODY, titleEn: "Active Without Image", active: true },
      { ...CREATE_BODY, titleEn: "Bad Price", priceCoins: -1 },
      { ...CREATE_BODY, titleEn: "Bad Decimal", priceCoins: 1.234 },
      { ...CREATE_BODY, titleEn: "Too Pricey", priceCoins: 1_000_000.01 },
      { ...CREATE_BODY, titleEn: "Bad Stock", stock: 1.5 },
      { ...CREATE_BODY, titleEn: "Unknown", id: "client-id" },
      { ...CREATE_BODY, titleZh: "" },
    ]) {
      const refused = await adminCall("/v1/admin/shop/items", {
        method: "POST",
        body,
      })
      expect(refused.status, JSON.stringify(body)).toBe(422)
    }

    const list = await adminCall("/v1/admin/shop/items")
    expect(list.status).toBe(200)
    const items = ((await list.json()) as { items: ShopItem[] }).items
    expect(items.some((row) => row.id === "card-inactive")).toBe(true)
    expect(items.some((row) => row.id === "card-extra-homework-pass")).toBe(true)

    const single = await adminCall(
      "/v1/admin/shop/items/card-extra-homework-pass",
    )
    expect(single.status).toBe(200)
    expect(((await single.json()) as { item: ShopItem }).item.titleEn).toBe(
      CREATE_BODY.titleEn,
    )

    const missing = await adminCall("/v1/admin/shop/items/card-missing")
    expect(missing.status).toBe(404)

    const patch = await adminCall(
      "/v1/admin/shop/items/card-extra-homework-pass",
      { method: "PATCH", body: { stock: 7, priceCoins: 1.5 } },
    )
    expect(patch.status).toBe(200)
    expect(((await patch.json()) as { item: ShopItem }).item).toMatchObject({
      stock: 7,
      priceCoins: 1.5,
      active: false,
    })
    expect(
      worker.query<{ price_cents: number }>(
        "SELECT price_cents FROM shop_items WHERE id = 'card-extra-homework-pass'",
      ),
    ).toEqual([{ price_cents: 150 }])
  })

  it("uploads, replaces, serves and removes a card image with immutable caching", async () => {
    const itemId = "card-extra-homework-pass"
    const uploaded = await uploadShopImage(itemId)
    expect(uploaded.status).toBe(200)
    const item = ((await uploaded.json()) as { item: ShopItem }).item
    expect(item.imageUrl).toMatch(
      /\/v1\/shop-images\/card-extra-homework-pass\/[A-Za-z0-9-]+\.png$/,
    )

    const served = await fetch(item.imageUrl!)
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/png")
    expect(served.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    )
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG_BYTES)

    const replaced = await uploadShopImage(itemId, JPEG_BYTES, {
      name: "card.jpg",
    })
    expect(replaced.status).toBe(200)
    const replacement = ((await replaced.json()) as { item: ShopItem }).item
    expect(replacement.imageUrl).not.toBe(item.imageUrl)
    expect(replacement.imageUrl).toMatch(
      /\/v1\/shop-images\/card-extra-homework-pass\/[A-Za-z0-9-]+\.jpg$/,
    )
    expect((await fetch(item.imageUrl!)).status).toBe(404)
    expect((await fetch(replacement.imageUrl!)).status).toBe(200)

    const activated = await adminCall(`/v1/admin/shop/items/${itemId}`, {
      method: "PATCH",
      body: { active: true },
    })
    expect(activated.status).toBe(200)
    expect((await shopState("shop-other")).items.some((row) => row.id === itemId)).toBe(
      true,
    )

    const activeRemove = await removeShopImage(itemId)
    expect(activeRemove.status).toBe(409)

    const deactivate = await adminCall(`/v1/admin/shop/items/${itemId}`, {
      method: "PATCH",
      body: { active: false },
    })
    expect(deactivate.status).toBe(200)
    expect((await shopState("shop-other")).items.some((row) => row.id === itemId)).toBe(
      false,
    )

    const removed = await removeShopImage(itemId)
    expect(removed.status).toBe(200)
    expect(((await removed.json()) as { item: ShopItem }).item.imageUrl).toBeNull()
    expect((await fetch(replacement.imageUrl!)).status).toBe(404)

    const reactivate = await adminCall(`/v1/admin/shop/items/${itemId}`, {
      method: "PATCH",
      body: { active: true },
    })
    expect(reactivate.status).toBe(422)
  })

  it("rejects fake and oversized images without touching the item", async () => {
    const itemId = "card-extra-homework-pass-2"
    for (const bytes of [GIF_BYTES, new Uint8Array([1, 2, 3, 4, 5])]) {
      const response = await uploadShopImage(itemId, bytes)

      expect(response.status).toBe(422)
    }

    const large = new Uint8Array(2 * 1024 * 1024 + 1)
    large.set(PNG_BYTES)
    const tooLarge = await uploadShopImage(itemId, large)
    expect(tooLarge.status).toBe(422)

    const item = await adminCall(`/v1/admin/shop/items/${itemId}`)
    expect(((await item.json()) as { item: ShopItem }).item.imageUrl).toBeNull()
  })

  it("requires a staff token on image upload and removal", async () => {
    expect((await uploadShopImage("card-basic", PNG_BYTES, { token: null })).status).toBe(401)
    expect((await uploadShopImage("card-basic", PNG_BYTES, { token: userToken })).status).toBe(403)
    expect((await removeShopImage("card-basic", { token: null })).status).toBe(401)
    expect((await removeShopImage("card-basic", { token: userToken })).status).toBe(403)
  })

  it("answers 404 for public shop-image paths the upload route could not write", async () => {
    for (const path of [
      "/v1/shop-images/shop-images/card-basic/missing.png",
      "/v1/shop-images/card-basic/missing.gif",
      "/v1/shop-images/../secret.png",
      "/v1/shop-images/card-basic/nested/missing.png",
    ]) {
      expect((await fetch(`${worker.baseUrl}${path}`)).status, path).toBe(404)
    }
  })
})
