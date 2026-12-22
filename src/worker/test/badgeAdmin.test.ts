import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type {
  AdminBadge,
  BadgeListResponse,
  BadgeWriteResponse,
} from "../../shared/badgeContent"
import type { ContentBundle } from "../../shared/content/types"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 74: admin badge copy/image overrides on the real
 * Worker, local D1 and emulated R2, plus content bundle/version delivery.
 */

vi.setConfig({ testTimeout: 120_000 })

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('badge-forest', 'Forest', '森林', '🌲', 'd', 'd', 1, 0, 0, NULL),
  ('badge-ocean', 'Ocean', '海洋', '🌊', 'd', 'd', 2, 0, 0, NULL),
  ('badge-old', 'Old Topic', '旧主题', '📜', 'd', 'd', 3, 0, 0, 111);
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

async function request(
  path: string,
  options: {
    token?: string | null
    method?: string
    body?: unknown
    ifMatch?: string
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = {}
  if (options.token !== undefined && options.token !== null) {
    headers.Authorization = `Bearer ${options.token}`
  }
  if (options.ifMatch !== undefined) headers["If-Match"] = `"${options.ifMatch}"`
  if (options.body !== undefined) headers["Content-Type"] = "application/json"

  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function admin(
  path: string,
  options: {
    token?: string | null
    method?: string
    body?: unknown
    ifMatch?: string
  } = {},
): Promise<Response> {
  return request(path, {
    ...options,
    token: options.token === undefined ? teacherToken : options.token,
  })
}

function uploadImage(
  badgeId: string,
  bytes: Uint8Array<ArrayBuffer> = PNG_BYTES,
  options: { token?: string | null; ifMatch?: string; name?: string } = {},
): Promise<Response> {
  const form = new FormData()
  form.append(
    "file",
    new Blob([bytes], { type: "image/png" }),
    options.name ?? "badge.png",
  )
  const headers: Record<string, string> = {}
  const token = options.token === undefined ? teacherToken : options.token
  if (token !== null) headers.Authorization = `Bearer ${token}`
  if (options.ifMatch !== undefined) headers["If-Match"] = `"${options.ifMatch}"`

  return fetch(`${worker.baseUrl}/v1/admin/badges/${badgeId}/image`, {
    method: "POST",
    headers,
    body: form,
  })
}

async function content(): Promise<ContentBundle> {
  const response = await fetch(`${worker.baseUrl}/v1/content`)
  expect(response.status).toBe(200)
  return response.json() as Promise<ContentBundle>
}

const COPY = {
  nameEn: "Star Reader",
  nameZh: "阅读之星",
  descriptionEn: "Read 10 words.",
  descriptionZh: "读 10 个单词。",
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)
  teacherToken = await mintToken(key, { oid: "badge-teacher", roles: ["teacher"] })
  userToken = await mintToken(key, { oid: "badge-user", roles: [] })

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

describe("admin badges boundary and read", () => {
  it("answers 401 anonymously and 403 to a signed-in user on every badge admin route", async () => {
    const routes = [
      ["GET", "/v1/admin/badges"],
      ["GET", "/v1/admin/badges/collection.bronze"],
      ["PATCH", "/v1/admin/badges/collection.bronze"],
      ["POST", "/v1/admin/badges/collection.bronze/image"],
      ["DELETE", "/v1/admin/badges/collection.bronze/image"],
    ] as const

    for (const [method, path] of routes) {
      const anonymous = await request(path, { method })
      expect(anonymous.status, `anonymous ${method} ${path}`).toBe(401)
      expect(anonymous.headers.get("cache-control")).toBe("no-store")

      const user = await admin(path, { method, token: userToken })
      expect(user.status, `user ${method} ${path}`).toBe(403)
    }
  })

  it("lists all 18 medals plus one trophy per live topic with effective defaults", async () => {
    const response = await admin("/v1/admin/badges")
    expect(response.status).toBe(200)
    const body = (await response.json()) as BadgeListResponse

    expect(body.contentVersion).toMatch(/^\d+\.\d+\.\d+$/)
    expect(body.badges).toHaveLength(20)
    expect(body.badges.slice(0, 18).map((badge) => badge.id)).toEqual([
      "collection.bronze",
      "collection.silver",
      "collection.gold",
      "mastery.bronze",
      "mastery.silver",
      "mastery.gold",
      "streak.week1",
      "streak.week2",
      "streak.month1",
      "streak.month3",
      "streak.month6",
      "streak.year1",
      "sessions.bronze",
      "sessions.silver",
      "sessions.gold",
      "reviews.bronze",
      "reviews.silver",
      "reviews.gold",
    ])
    expect(body.badges.find((badge) => badge.id === "collection.bronze")).toMatchObject({
      category: "collection",
      tier: "bronze",
      threshold: 10,
      fact: "wordsLearned",
      archivedTopic: false,
      nameEn: "Word Collector",
      nameZh: "单词收藏家",
      descriptionEn: "Learn 10 words.",
      descriptionZh: "学会 10 个单词。",
      imageUrl: null,
      override: null,
    })
    expect(body.badges.find((badge) => badge.id === "topic.badge-forest")).toMatchObject({
      category: "topics",
      tier: "trophy",
      threshold: null,
      fact: "completedTopicIds",
      topicId: "badge-forest",
      topicTitle: "Forest",
      topicTitleZh: "森林",
      archivedTopic: false,
      nameEn: "Forest trophy",
      nameZh: "森林奖杯",
      imageUrl: null,
    })
    expect(body.badges.some((badge) => badge.id === "topic.badge-old")).toBe(false)

    expect((await admin("/v1/admin/badges/missing.badge")).status).toBe(404)
    expect((await admin("/v1/admin/badges/topic.missing")).status).toBe(404)
    const archived = await admin("/v1/admin/badges/topic.badge-old")
    expect(archived.status).toBe(200)
    expect(((await archived.json()) as { badge: AdminBadge }).badge).toMatchObject({
      archivedTopic: true,
      nameEn: "Old Topic trophy",
      nameZh: "旧主题奖杯",
    })
  })
})

describe("editing badge copy overrides", () => {
  it("saves bilingual copy, bumps content version and serves it in /v1/content", async () => {
    const before = (await content()).meta.contentVersion
    const response = await admin("/v1/admin/badges/collection.bronze", {
      method: "PATCH",
      ifMatch: before,
      body: COPY,
    })

    expect(response.status).toBe(200)
    const body = (await response.json()) as BadgeWriteResponse
    expect(body.contentVersion).not.toBe(before)
    expect(body.badge).toMatchObject({
      ...COPY,
      override: { ...COPY, imageUrl: null },
      imageUrl: null,
    })

    const bundle = await content()
    expect(bundle.meta.contentVersion).toBe(body.contentVersion)
    expect(bundle.badgeOverrides).toContainEqual({
      badgeId: "collection.bronze",
      ...COPY,
      imageUrl: null,
      updatedAt: expect.any(Number),
    })

    const list = (await (await admin("/v1/admin/badges")).json()) as BadgeListResponse
    expect(
      list.badges.find((badge) => badge.id === "collection.bronze")?.nameEn,
    ).toBe("Star Reader")
  })

  it("rejects partial copy, unknown fields, stale versions and unknown badges without writing", async () => {
    const version = (await content()).meta.contentVersion

    expect(
      (
        await admin("/v1/admin/badges/collection.bronze", {
          method: "PATCH",
          body: { ...COPY, nameZh: "" },
        })
      ).status,
    ).toBe(422)
    expect(
      (
        await admin("/v1/admin/badges/collection.bronze", {
          method: "PATCH",
          body: { ...COPY, threshold: 1 },
        })
      ).status,
    ).toBe(422)
    expect(
      (
        await admin("/v1/admin/badges/collection.bronze", {
          method: "PATCH",
          ifMatch: "0.0.1",
          body: COPY,
        })
      ).status,
    ).toBe(409)
    expect(
      (
        await admin("/v1/admin/badges/collection.platinum", {
          method: "PATCH",
          body: COPY,
        })
      ).status,
    ).toBe(404)
    expect((await content()).meta.contentVersion).toBe(version)
  })

  it("clears copy back to defaults and keeps an image override", async () => {
    const uploaded = await uploadImage("collection.bronze")
    expect(uploaded.status).toBe(200)
    const withImage = (await uploaded.json()) as BadgeWriteResponse
    const imageUrl = withImage.badge.imageUrl
    expect(imageUrl).toMatch(
      /\/v1\/badge-images\/collection\.bronze\/[A-Za-z0-9-]+\.png$/,
    )
    expect(withImage.badge.nameEn).toBe("Star Reader")

    const cleared = await admin("/v1/admin/badges/collection.bronze", {
      method: "PATCH",
      ifMatch: withImage.contentVersion,
      body: { nameEn: "", nameZh: "", descriptionEn: "", descriptionZh: "" },
    })
    expect(cleared.status).toBe(200)
    const clearedBody = (await cleared.json()) as BadgeWriteResponse
    expect(clearedBody.badge).toMatchObject({
      nameEn: "Word Collector",
      nameZh: "单词收藏家",
      imageUrl,
      override: {
        nameEn: null,
        nameZh: null,
        descriptionEn: null,
        descriptionZh: null,
        imageUrl,
      },
    })

    const bundle = await content()
    expect(bundle.badgeOverrides).toContainEqual({
      badgeId: "collection.bronze",
      nameEn: null,
      nameZh: null,
      descriptionEn: null,
      descriptionZh: null,
      imageUrl,
      updatedAt: expect.any(Number),
    })
  })
})

describe("badge image overrides", () => {
  it("serves uploaded images publicly and replaces/removes objects cleanly", async () => {
    const uploaded = await uploadImage("topic.badge-forest")
    expect(uploaded.status).toBe(200)
    const uploadedBody = (await uploaded.json()) as BadgeWriteResponse
    const pngUrl = uploadedBody.badge.imageUrl!
    expect(pngUrl).toMatch(
      /\/v1\/badge-images\/topic\.badge-forest\/[A-Za-z0-9-]+\.png$/,
    )
    expect(uploadedBody.badge).toMatchObject({
      nameEn: "Forest trophy",
      nameZh: "森林奖杯",
      override: {
        nameEn: null,
        nameZh: null,
        descriptionEn: null,
        descriptionZh: null,
        imageUrl: pngUrl,
      },
    })

    const served = await fetch(pngUrl)
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/png")
    expect(served.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    )
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG_BYTES)

    const replaced = await uploadImage("topic.badge-forest", JPEG_BYTES, {
      name: "badge.jpg",
    })
    expect(replaced.status).toBe(200)
    const replacedBody = (await replaced.json()) as BadgeWriteResponse
    const jpgUrl = replacedBody.badge.imageUrl!
    expect(jpgUrl).not.toBe(pngUrl)
    expect(jpgUrl).toMatch(/\.jpg$/)
    expect((await fetch(pngUrl)).status).toBe(404)
    expect((await fetch(jpgUrl)).headers.get("content-type")).toBe("image/jpeg")

    const bundle = await content()
    expect(bundle.badgeOverrides?.find((entry) => entry.badgeId === "topic.badge-forest")?.imageUrl).toBe(
      jpgUrl,
    )

    const removed = await admin("/v1/admin/badges/topic.badge-forest/image", {
      method: "DELETE",
      ifMatch: replacedBody.contentVersion,
    })
    expect(removed.status).toBe(200)
    const removedBody = (await removed.json()) as BadgeWriteResponse
    expect(removedBody.badge.imageUrl).toBeNull()
    expect(removedBody.badge.override).toBeNull()
    expect((await fetch(jpgUrl)).status).toBe(404)
    expect(
      (await content()).badgeOverrides?.some(
        (entry) => entry.badgeId === "topic.badge-forest",
      ),
    ).toBe(false)
  })

  it("keeps a copy override when its image is removed and rejects bad uploads", async () => {
    const copy = await admin("/v1/admin/badges/mastery.bronze", {
      method: "PATCH",
      body: {
        nameEn: "First Win",
        nameZh: "首次胜利",
        descriptionEn: "Master one word.",
        descriptionZh: "掌握一个单词。",
      },
    })
    expect(copy.status).toBe(200)
    const copyBody = (await copy.json()) as BadgeWriteResponse
    const uploaded = await uploadImage("mastery.bronze")
    expect(uploaded.status).toBe(200)
    const uploadedBody = (await uploaded.json()) as BadgeWriteResponse

    const removed = await admin("/v1/admin/badges/mastery.bronze/image", {
      method: "DELETE",
      ifMatch: uploadedBody.contentVersion,
    })
    expect(removed.status).toBe(200)
    const removedBody = (await removed.json()) as BadgeWriteResponse
    expect(removedBody.badge).toMatchObject({
      nameEn: "First Win",
      nameZh: "首次胜利",
      imageUrl: null,
      override: {
        nameEn: "First Win",
        nameZh: "首次胜利",
        descriptionEn: "Master one word.",
        descriptionZh: "掌握一个单词。",
        imageUrl: null,
      },
    })
    expect(copyBody.badge.override).toMatchObject({ imageUrl: null })

    const before = (await content()).meta.contentVersion
    for (const bytes of [GIF_BYTES, new Uint8Array([1, 2, 3])]) {
      expect((await uploadImage("mastery.bronze", bytes)).status).toBe(422)
    }
    const large = new Uint8Array(2 * 1024 * 1024 + 1)
    large.set(PNG_BYTES)
    expect((await uploadImage("mastery.bronze", large)).status).toBe(422)
    expect((await content()).meta.contentVersion).toBe(before)
    expect((await uploadImage("missing.badge")).status).toBe(404)
  })

  it("allows archived topic trophies to be edited and listed with an archived indicator", async () => {
    const response = await admin("/v1/admin/badges/topic.badge-old", {
      method: "PATCH",
      body: {
        nameEn: "Old Forest Champion",
        nameZh: "旧森林冠军",
        descriptionEn: "Completed the old forest.",
        descriptionZh: "完成了旧森林。",
      },
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as BadgeWriteResponse
    expect(body.badge).toMatchObject({ archivedTopic: true, nameEn: "Old Forest Champion" })

    const list = (await (await admin("/v1/admin/badges")).json()) as BadgeListResponse
    expect(list.badges.find((badge) => badge.id === "topic.badge-old")).toMatchObject({
      archivedTopic: true,
      topicTitle: "Old Topic",
      nameEn: "Old Forest Champion",
    })

    const bundle = await content()
    expect(
      bundle.badgeOverrides?.some((entry) => entry.badgeId === "topic.badge-old"),
    ).toBe(true)
  })

  it("requires staff auth on stage image upload and removal", async () => {
    expect((await uploadImage("collection.bronze", PNG_BYTES, { token: null })).status).toBe(401)
    expect((await uploadImage("collection.bronze", PNG_BYTES, { token: userToken })).status).toBe(
      403,
    )
    expect(
      (await request("/v1/admin/badges/collection.bronze/image", {
        method: "DELETE",
        token: null,
      })).status,
    ).toBe(401)
    expect(
      (await request("/v1/admin/badges/collection.bronze/image", {
        method: "DELETE",
        token: userToken,
      })).status,
    ).toBe(403)
  })

  it("answers 404 for public badge-image paths the upload route could not write", async () => {
    for (const path of [
      "/v1/badge-images/missing.badge/one.png",
      "/v1/badge-images/collection.bronze/one.gif",
      "/v1/badge-images/../one.png",
      "/v1/badge-images/collection.bronze/missing.png",
    ]) {
      expect((await fetch(`${worker.baseUrl}${path}`)).status, path).toBe(404)
    }
  })
})
