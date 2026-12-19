import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import type {
  DictationDetail,
  DictationPage,
  DictationProfile,
} from "../../shared/dictation"
import {
  readR2Object,
  startWorker,
  workerConfig,
  type RunningWorker,
} from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

vi.setConfig({ testTimeout: 90_000 })

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('r-t1', 'Review topic', '复习主题', 'RT', 'd', 'd', 1, 0, 0, NULL);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('r-p1', 'r-t1', 'Review pack', '复习包', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('r-w1', 'apple', '/apple/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see an apple.","zh":"我看到一个苹果。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('r-w2', 'banana', '/banana/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see a banana.","zh":"我看到一个香蕉。"}]', NULL, NULL, 1, '[]', 0, 0, NULL);

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('r-p1', 'r-w1', 1),
  ('r-p1', 'r-w2', 2);

INSERT INTO users (oid, created_at, last_seen_at, email) VALUES
  ('u-owner', 0, 0, NULL),
  ('u-other', 0, 0, NULL),
  ('u-page', 0, 0, NULL);

INSERT INTO profiles (user_id, character_name, avatar, current_topic_id, xp, created_at, last_practice_at, last_wake_at, frozen_days, care_tokens, sessions_since_last_token, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale, role, user_avatar_key) VALUES
  ('u-owner', 'Nova', 'alex', 'r-t1', 0, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user', NULL),
  ('u-other', 'Orion', 'alex', 'r-t1', 0, 0, 0, NULL, 0, 0, 0, 0, 0, 0, NULL, NULL, 'en', 'user', NULL);

INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded) VALUES
  ('u-owner', 'r-w1', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('u-owner', 'r-w2', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('u-other', 'r-w1', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('u-other', 'r-w2', 'learning', 0.5, 0, 1, 0, 0, 0, 0);
`

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x11, 0x22,
])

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
let ownerToken: string
let otherToken: string
let teacherToken: string
let adminToken: string
let userToken: string
let idCounter = 0

interface CreatedRecord {
  readonly id: string
}

let ownerRecord: CreatedRecord
let ownerDelete: CreatedRecord
let otherRecord: CreatedRecord

function nextId(): string {
  idCounter += 1
  const suffix = String(idCounter).padStart(12, "0")

  return `22222222-2222-4222-8222-${suffix}`
}

function form(id: string, wordIds: readonly string[]): FormData {
  const body = new FormData()
  body.append("id", id)
  body.append("topicId", "r-t1")
  body.append("words", JSON.stringify(wordIds))
  body.append(
    "file",
    new Blob([PNG_BYTES], { type: "image/png" }),
    "paper.png",
  )

  return body
}

async function postDictation(
  token: string,
  id: string,
  wordIds: readonly string[],
): Promise<CreatedRecord> {
  const response = await fetch(`${worker.baseUrl}/v1/me/dictations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form(id, wordIds),
  })

  expect(response.status).toBe(201)

  return (await response.json()) as CreatedRecord
}

function get(path: string, token?: string): Promise<Response> {
  return fetch(`${worker.baseUrl}${path}`, {
    headers: token === undefined ? {} : { Authorization: `Bearer ${token}` },
  })
}

function remove(path: string, token: string): Promise<Response> {
  return fetch(`${worker.baseUrl}${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  })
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

  ownerToken = await mintToken(key, { oid: "u-owner" })
  otherToken = await mintToken(key, { oid: "u-other" })
  teacherToken = await mintToken(key, { oid: "u-teacher", roles: ["teacher"] })
  adminToken = await mintToken(key, { oid: "u-admin", roles: ["admin"] })
  userToken = await mintToken(key, { oid: "u-user" })

  ownerRecord = await postDictation(ownerToken, nextId(), ["r-w1", "r-w2"])
  ownerDelete = await postDictation(ownerToken, nextId(), ["r-w1"])
  otherRecord = await postDictation(otherToken, nextId(), ["r-w1"])

  // 25 rows for the pagination walk; the list does not read the photo. One
  // INSERT keeps this to a single wrangler process while the Worker is live.
  const paginationRows = Array.from({ length: 25 }, (_, index) => {
    const id = `p-page-${String(index + 1).padStart(2, "0")}`

    return `('${id}', 'u-page', 'r-t1', 'Review topic', '复习主题', '[{"wordId":"r-w1","text":"apple"}]', 'dictation/u-page/${id}', 'image/png', 1, ${1000 + index})`
  }).join(",\n")

  worker.query(
    `INSERT INTO dictation_sessions (id, user_id, topic_id, topic_title, topic_title_zh, words, photo_key, photo_type, photo_bytes, created_at)
     VALUES ${paginationRows};`,
  )
}, 180_000)

afterAll(async () => {
  await worker?.stop()
  await jwks?.close()
})

describe("owner review", () => {
  it("lists the caller's records newest first and excludes another user's", async () => {
    const response = await get("/v1/me/dictations", ownerToken)
    const page = (await response.json()) as DictationPage

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(page.items.map((item) => item.id)).toEqual([
      ownerDelete.id,
      ownerRecord.id,
    ])
    expect(page.items.map((item) => item.id)).not.toContain(otherRecord.id)
    expect(page.items[0]).toMatchObject({
      topicTitle: "Review topic",
      topicTitleZh: "复习主题",
      wordCount: 1,
      photoType: "image/png",
      createdAt: expect.any(Number),
    })
    expect(page.nextCursor).toBeNull()
  })

  it("returns the ordered word snapshot and photo metadata", async () => {
    const response = await get(
      `/v1/me/dictations/${ownerRecord.id}`,
      ownerToken,
    )
    const detail = (await response.json()) as DictationDetail

    expect(response.status).toBe(200)
    expect(detail.words).toEqual([
      { wordId: "r-w1", text: "apple" },
      { wordId: "r-w2", text: "banana" },
    ])
    expect(detail.photo).toEqual({
      contentType: "image/png",
      bytes: PNG_BYTES.length,
    })
    expect(detail.topicId).toBe("r-t1")
  })

  it("streams the photo privately with the stored type", async () => {
    const response = await get(
      `/v1/me/dictations/${ownerRecord.id}/photo`,
      ownerToken,
    )
    const bytes = new Uint8Array(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/png")
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(response.headers.get("content-disposition")).toBe("inline")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(bytes).toEqual(PNG_BYTES)
  })

  it("answers 404 for another user's record on every route", async () => {
    for (const method of ["detail", "photo", "delete"]) {
      const path =
        method === "photo"
          ? `/v1/me/dictations/${ownerRecord.id}/photo`
          : `/v1/me/dictations/${ownerRecord.id}`
      const response =
        method === "delete"
          ? await remove(path, otherToken)
          : await get(path, otherToken)

      expect(response.status, method).toBe(404)
    }
  })

  it("walks two pages without repeating or skipping", async () => {
    const first = (await (
      await get("/v1/me/dictations?limit=20", ownerToken)
    ).json()) as DictationPage

    expect(first.items).toHaveLength(2)
    expect(first.nextCursor).toBeNull()
  })

  it("paginates a longer history with an opaque cursor", async () => {
    const pageToken = await mintToken(key, { oid: "u-page" })
    const first = (await (
      await get("/v1/me/dictations?limit=20", pageToken)
    ).json()) as DictationPage

    expect(first.items).toHaveLength(20)
    expect(first.nextCursor).not.toBeNull()

    const second = (await (
      await get(
        `/v1/me/dictations?limit=20&before=${encodeURIComponent(first.nextCursor!)}`,
        pageToken,
      )
    ).json()) as DictationPage

    expect(second.items).toHaveLength(5)
    expect(second.nextCursor).toBeNull()

    const ids = [...first.items, ...second.items].map((item) => item.id)
    expect(new Set(ids).size).toBe(25)
  })

  it("rejects a malformed cursor", async () => {
    const response = await get(
      "/v1/me/dictations?before=not-a-cursor",
      ownerToken,
    )

    expect(response.status).toBe(422)
  })

  it("deletes the row and the object; a second delete is 404", async () => {
    const path = `/v1/me/dictations/${ownerDelete.id}`
    const response = await remove(path, ownerToken)

    expect(response.status).toBe(204)
    expect(
      worker.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM dictation_sessions WHERE id = '${ownerDelete.id}';`,
      )[0]?.n,
    ).toBe(0)
    expect(
      readR2Object(
        worker.persistDir,
        "words-wizard-dictation-photos",
        `dictation/u-owner/${ownerDelete.id}`,
      ),
    ).toBeNull()
    expect((await remove(path, ownerToken)).status).toBe(404)
  })
})

describe("staff review", () => {
  it("searches children by name without exposing email", async () => {
    const response = await get("/v1/admin/profiles?q=no", teacherToken)
    const body = (await response.json()) as { profiles: DictationProfile[] }

    expect(response.status).toBe(200)
    expect(body.profiles).toEqual([
      {
        oid: "u-owner",
        name: "Nova",
        characterName: "Nova",
        createdAt: 0,
        lastSeenAt: expect.any(Number),
      },
    ])
    expect(body.profiles[0]).not.toHaveProperty("email")
  })

  it("requires at least two search characters", async () => {
    expect((await get("/v1/admin/profiles?q=n", teacherToken)).status).toBe(
      422,
    )
  })

  it("lists a child's records for a teacher and an admin", async () => {
    for (const token of [teacherToken, adminToken]) {
      const response = await get(
        "/v1/admin/profiles/u-owner/dictations",
        token,
      )
      const page = (await response.json()) as DictationPage

      expect(response.status).toBe(200)
      expect(page.items.map((item) => item.id)).toContain(ownerRecord.id)
    }
  })

  it("reads the detail and photo for staff", async () => {
    const detail = await get(
      `/v1/admin/profiles/u-owner/dictations/${ownerRecord.id}`,
      teacherToken,
    )
    expect(detail.status).toBe(200)

    const photo = await get(
      `/v1/admin/profiles/u-owner/dictations/${ownerRecord.id}/photo`,
      adminToken,
    )
    expect(photo.status).toBe(200)
    expect(photo.headers.get("cache-control")).toBe("private, no-store")
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(PNG_BYTES)
  })

  it("answers 404 when the record belongs to another child", async () => {
    const response = await get(
      `/v1/admin/profiles/u-other/dictations/${ownerRecord.id}`,
      teacherToken,
    )

    expect(response.status).toBe(404)
  })

  it("refuses a signed-in user and an anonymous caller", async () => {
    for (const path of [
      "/v1/admin/profiles?q=no",
      "/v1/admin/profiles/u-owner/dictations",
    ]) {
      expect((await get(path)).status, path).toBe(401)
      expect((await get(path, userToken)).status, path).toBe(403)
    }
  })

  it("has no staff delete route", async () => {
    const response = await remove(
      `/v1/admin/profiles/u-owner/dictations/${ownerRecord.id}`,
      teacherToken,
    )

    expect([404, 405]).toContain(response.status)
    expect(
      worker.query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM dictation_sessions WHERE id = '${ownerRecord.id}';`,
      )[0]?.n,
    ).toBe(1)
  })
})
