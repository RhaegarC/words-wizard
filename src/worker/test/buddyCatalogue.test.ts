import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { validateContent } from "../../shared/content/validate"
import type { ContentBundle } from "../../shared/content/types"
import type { AdminBuddy, BuddyListResponse, BuddyWriteResponse } from "../../shared/buddies"
import type { MeResponse } from "../../shared/me"
import { STAGE_IDS } from "../../shared/types"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 73: admin buddy catalogue CRUD, five stage images in
 * R2, content exposure/versioning, and the active-only child creation/select
 * rules on the real Worker, local D1 and real RS256 tokens.
 */

vi.setConfig({ testTimeout: 120_000 })

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
])
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])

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
const childTokens = new Map<string, Promise<string>>()

function childToken(oid: string): Promise<string> {
  let cached = childTokens.get(oid)
  if (cached === undefined) {
    cached = mintToken(key, { oid })
    childTokens.set(oid, cached)
  }
  return cached
}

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

function uploadStage(
  buddyId: string,
  stage: string,
  bytes: Uint8Array<ArrayBuffer> = PNG_BYTES,
  options: { token?: string | null; ifMatch?: string; name?: string } = {},
): Promise<Response> {
  const form = new FormData()
  form.append(
    "file",
    new Blob([bytes], { type: "image/png" }),
    options.name ?? `${stage}.png`,
  )
  const headers: Record<string, string> = {}
  const token = options.token === undefined ? teacherToken : options.token
  if (token !== null) headers.Authorization = `Bearer ${token}`
  if (options.ifMatch !== undefined) headers["If-Match"] = `"${options.ifMatch}"`

  return fetch(`${worker.baseUrl}/v1/admin/buddies/${buddyId}/stages/${stage}/image`, {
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

async function contentVersion(): Promise<string> {
  return (await content()).meta.contentVersion
}

async function createChild(oid: string, avatar: string): Promise<Response> {
  const token = await childToken(oid)
  return request("/v1/me/profile", {
    token,
    method: "POST",
    body: {
      characterName: "Hero",
      avatar,
      currentTopicId: null,
      locale: "en",
      now: Date.now(),
    },
  })
}

beforeAll(async () => {
  key = await createTestKey()
  jwks = await startJwksServer(key.jwk)
  teacherToken = await mintToken(key, { oid: "buddy-teacher", roles: ["teacher"] })
  userToken = await mintToken(key, { oid: "buddy-user", roles: [] })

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

describe("admin buddies boundary and read", () => {
  it("answers 401 anonymously and 403 to a signed-in user on every buddy admin route", async () => {
    const routes = [
      ["GET", "/v1/admin/buddies"],
      ["POST", "/v1/admin/buddies"],
      ["GET", "/v1/admin/buddies/alex"],
      ["PATCH", "/v1/admin/buddies/alex"],
      ["PUT", "/v1/admin/buddies/order"],
      ["POST", "/v1/admin/buddies/alex/archive"],
      ["POST", "/v1/admin/buddies/alex/restore"],
      ["POST", "/v1/admin/buddies/alex/stages/egg/image"],
      ["DELETE", "/v1/admin/buddies/alex/stages/egg/image"],
    ] as const

    for (const [method, path] of routes) {
      const anonymous = await request(path, { method })
      expect(anonymous.status, `anonymous ${method} ${path}`).toBe(401)
      expect(anonymous.headers.get("cache-control")).toBe("no-store")

      const user = await admin(path, { method, token: userToken })
      expect(user.status, `user ${method} ${path}`).toBe(403)
    }
  })

  it("lists the eight seeded active buddies in order with five stages each", async () => {
    const response = await admin("/v1/admin/buddies")
    expect(response.status).toBe(200)
    const body = (await response.json()) as BuddyListResponse

    expect(body.contentVersion).toMatch(/^\d+\.\d+\.\d+$/)
    expect(body.buddies.map((buddy) => buddy.id)).toEqual([
      "alex",
      "cody",
      "creeper",
      "malenia",
      "may",
      "radahn",
      "steve",
      "warden",
    ])
    for (const buddy of body.buddies) {
      expect(buddy.archivedAt).toBeNull()
      expect(Object.keys(buddy.stages).sort()).toEqual([...STAGE_IDS].sort())
    }
  })

  it("creates inactive drafts with collision-safe ids and validates payloads", async () => {
    const before = await contentVersion()
    const response = await admin("/v1/admin/buddies", {
      method: "POST",
      ifMatch: before,
      body: { name: "Nova", nameZh: "诺娃", color: "#7059dc", pale: "#eeeafd" },
    })

    expect(response.status).toBe(201)
    const body = (await response.json()) as BuddyWriteResponse
    expect(body.contentVersion).not.toBe(before)
    expect(body.buddy).toMatchObject({
      id: "nova",
      name: "Nova",
      nameZh: "诺娃",
      color: "#7059dc",
      pale: "#eeeafd",
      archivedAt: expect.any(Number),
      stages: {},
    })
    expect(body.buddy?.sortOrder).toBe(9)

    const second = await admin("/v1/admin/buddies", {
      method: "POST",
      body: { name: "Nova", nameZh: "诺娃二号", color: "#7059dc", pale: "#eeeafd" },
    })
    expect(second.status).toBe(201)
    expect(((await second.json()) as BuddyWriteResponse).buddy?.id).toBe("nova-2")

    const version = await contentVersion()
    for (const bodyPayload of [
      { name: "", nameZh: "诺娃", color: "#7059dc", pale: "#eeeafd" },
      { name: "Bad", nameZh: "坏", color: "purple", pale: "#eeeafd" },
      { name: "Bad", nameZh: "坏", color: "#7059dc", pale: "#eeeafd", id: "x" },
    ]) {
      const refused = await admin("/v1/admin/buddies", {
        method: "POST",
        body: bodyPayload,
      })
      expect(refused.status).toBe(422)
    }
    expect(await contentVersion()).toBe(version)

    const stale = await admin("/v1/admin/buddies", {
      method: "POST",
      ifMatch: "0.0.1",
      body: { name: "Stale", nameZh: "过期", color: "#7059dc", pale: "#eeeafd" },
    })
    expect(stale.status).toBe(409)
    expect(await contentVersion()).toBe(version)

    const bundle = await content()
    expect(bundle.avatars.find((avatar) => avatar.id === "nova")).toMatchObject({
      name: "Nova",
      archivedAt: expect.any(Number),
      stages: {},
    })
    expect(validateContent(bundle).filter((issue) => issue.severity === "error")).toEqual([])
  })

  it("edits names and colours with a version bump", async () => {
    const before = await contentVersion()
    const response = await admin("/v1/admin/buddies/nova", {
      method: "PATCH",
      ifMatch: before,
      body: { nameZh: "新星", color: "#123456", pale: "#fedcba" },
    })

    expect(response.status).toBe(200)
    const body = (await response.json()) as BuddyWriteResponse
    expect(body.contentVersion).not.toBe(before)
    expect(body.buddy).toMatchObject({
      id: "nova",
      name: "Nova",
      nameZh: "新星",
      color: "#123456",
      pale: "#fedcba",
    })
    expect((await admin("/v1/admin/buddies/nova")).status).toBe(200)
    expect((await admin("/v1/admin/buddies/missing")).status).toBe(404)
    expect(
      (await admin("/v1/admin/buddies/missing", { method: "PATCH", body: { name: "X" } })).status,
    ).toBe(404)
  })
})

describe("buddy stage images and activation", () => {
  it("uploads all five stages, serves them publicly and replaces/deletes objects", async () => {
    const first = await uploadStage("nova", "egg")
    expect(first.status).toBe(200)
    const firstBody = (await first.json()) as BuddyWriteResponse
    const eggUrl = firstBody.buddy?.stages.egg
    expect(eggUrl).toMatch(
      /\/v1\/buddy-images\/nova\/egg\/[A-Za-z0-9-]+\.png$/,
    )

    const served = await fetch(eggUrl!)
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/png")
    expect(served.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    )
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG_BYTES)

    const replaced = await uploadStage("nova", "egg", JPEG_BYTES, {
      name: "egg.jpg",
    })
    expect(replaced.status).toBe(200)
    const replacement = (await replaced.json()) as BuddyWriteResponse
    const newUrl = replacement.buddy?.stages.egg
    expect(newUrl).not.toBe(eggUrl)
    expect(newUrl).toMatch(/\.jpg$/)
    expect((await fetch(eggUrl!)).status).toBe(404)
    expect((await fetch(newUrl!)).headers.get("content-type")).toBe("image/jpeg")

    for (const stage of ["hatchling", "juvenile", "adult", "legendary"] as const) {
      const uploaded = await uploadStage("nova", stage)
      expect(uploaded.status, stage).toBe(200)
    }

    const list = (await (
      await admin("/v1/admin/buddies/nova")
    ).json()) as { buddy: AdminBuddy }
    expect(Object.keys(list.buddy.stages).sort()).toEqual([...STAGE_IDS].sort())

    const before = await contentVersion()
    const restored = await admin("/v1/admin/buddies/nova/restore", {
      method: "POST",
      ifMatch: before,
    })
    expect(restored.status).toBe(200)
    const restoredBody = (await restored.json()) as BuddyWriteResponse
    expect(restoredBody.buddy?.archivedAt).toBeNull()
    expect(restoredBody.contentVersion).not.toBe(before)

    const bundle = await content()
    expect(bundle.avatars.find((avatar) => avatar.id === "nova")?.archivedAt).toBeNull()

    const removeActive = await admin("/v1/admin/buddies/nova/stages/legendary/image", {
      method: "DELETE",
    })
    expect(removeActive.status).toBe(409)

    const archived = await admin("/v1/admin/buddies/nova/archive", { method: "POST" })
    expect(archived.status).toBe(200)
    const removed = await admin("/v1/admin/buddies/nova/stages/legendary/image", {
      method: "DELETE",
    })
    expect(removed.status).toBe(200)
    expect(
      ((await removed.json()) as BuddyWriteResponse).buddy?.stages.legendary,
    ).toBeUndefined()

    const restoreMissing = await admin("/v1/admin/buddies/nova/restore", {
      method: "POST",
    })
    expect(restoreMissing.status).toBe(409)
  })

  it("accepts GIF stage images and files between 2 and 5 MiB", async () => {
    const gif = await uploadStage("nova", "egg", GIF_BYTES, { name: "egg.gif" })
    expect(gif.status).toBe(200)
    const gifUrl = ((await gif.json()) as BuddyWriteResponse).buddy?.stages.egg
    expect(gifUrl).toMatch(/\/v1\/buddy-images\/nova\/egg\/[A-Za-z0-9-]+\.gif$/)
    const served = await fetch(gifUrl!)
    expect(served.status).toBe(200)
    expect(served.headers.get("content-type")).toBe("image/gif")
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(GIF_BYTES)

    const medium = new Uint8Array(2 * 1024 * 1024 + 1)
    medium.set(PNG_BYTES)
    expect((await uploadStage("nova", "hatchling", medium)).status).toBe(200)
  })

  it("rejects fake, oversized and malformed stage uploads without writing", async () => {
    const response = await uploadStage("nova", "egg", new Uint8Array([1, 2, 3]))
    expect(response.status).toBe(422)

    const large = new Uint8Array(5 * 1024 * 1024 + 1)
    large.set(PNG_BYTES)
    expect((await uploadStage("nova", "egg", large)).status).toBe(422)

    expect((await uploadStage("nova", "unknown")).status).toBe(422)
    expect((await uploadStage("missing", "egg")).status).toBe(404)
  })

  it("rejects an inactive incomplete buddy restore and keeps it in content while archived", async () => {
    const response = await admin("/v1/admin/buddies/nova-2/restore", {
      method: "POST",
    })
    expect(response.status).toBe(409)

    const bundle = await content()
    expect(bundle.avatars.find((avatar) => avatar.id === "nova-2")?.archivedAt).toEqual(
      expect.any(Number),
    )
  })

  it("orders all buddies and rejects an incomplete order", async () => {
    const list = (await (
      await admin("/v1/admin/buddies")
    ).json()) as BuddyListResponse
    const ids = list.buddies.map((buddy) => buddy.id)
    const reordered = [...ids].reverse()
    const before = list.contentVersion

    const response = await admin("/v1/admin/buddies/order", {
      method: "PUT",
      ifMatch: before,
      body: { ids: reordered },
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as BuddyWriteResponse
    expect(body.contentVersion).not.toBe(before)
    expect(body.buddies?.map((buddy) => buddy.id)).toEqual(reordered)

    const bad = await admin("/v1/admin/buddies/order", {
      method: "PUT",
      body: { ids: reordered.slice(1) },
    })
    expect(bad.status).toBe(422)

    // Put the seeded order back for the child-facing tests below.
    const restored = await admin("/v1/admin/buddies/order", {
      method: "PUT",
      ifMatch: body.contentVersion,
      body: { ids },
    })
    expect(restored.status).toBe(200)
  })
})

describe("child selection and legacy names", () => {
  it("rejects an archived buddy for profile creation and keeps new buddy names null", async () => {
    const archivedAvatar = await admin("/v1/admin/buddies/nova/archive", {
      method: "POST",
    })
    expect(archivedAvatar.status).toBe(200)

    const refused = await createChild("buddy-archived-create", "nova")
    expect(refused.status).toBe(422)

    const created = await createChild("buddy-new-child", "alex")
    expect(created.status).toBe(201)
    const profile = (await created.json()) as MeResponse["profile"]
    expect(profile?.avatar).toBe("alex")
    expect(profile?.buddies).toEqual([
      {
        avatarId: "alex",
        name: null,
        fedXp: 0,
        createdAt: expect.any(Number),
        legendaryAt: null,
      },
    ])
  })

  it("only selects active uncollected buddies and leaves the user's profile name alone", async () => {
    const oid = "buddy-select-child"
    expect((await createChild(oid, "alex")).status).toBe(201)
    worker.query(
      `UPDATE buddies SET fed_xp = 2000, legendary_at = ${Date.now()} WHERE user_id = '${oid}' AND avatar_id = 'alex'`,
    )

    const archived = await admin("/v1/admin/buddies/cody/archive", {
      method: "POST",
    })
    expect(archived.status).toBe(200)

    const token = await childToken(oid)
    const refused = await request("/v1/me/buddy/select", {
      token,
      method: "POST",
      body: { avatarId: "cody" },
    })
    expect(refused.status).toBe(422)

    const selected = await request("/v1/me/buddy/select", {
      token,
      method: "POST",
      body: { avatarId: "may" },
    })
    expect(selected.status).toBe(200)
    const me = (await selected.json()) as MeResponse
    expect(me.profile).toMatchObject({ avatar: "may", characterName: "Hero" })
    expect(me.profile?.buddies.find((buddy) => buddy.avatarId === "may")?.name).toBeNull()
  })

  it("answers 404 for public buddy-image paths the upload route could not write", async () => {
    for (const path of [
      "/v1/buddy-images/nova/unknown/one.png",
      "/v1/buddy-images/nova/egg/one.gif",
      "/v1/buddy-images/../egg/one.png",
      "/v1/buddy-images/nova/egg/missing.png",
    ]) {
      expect((await fetch(`${worker.baseUrl}${path}`)).status, path).toBe(404)
    }
  })
})
