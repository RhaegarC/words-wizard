import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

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
  ('d-t1', 'Dictation topic', '听写主题', 'DT', 'd', 'd', 1, 0, 0, NULL),
  ('d-t2', 'Other topic', '其他主题', 'OT', 'd', 'd', 2, 0, 0, NULL);

INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('d-p1', 'd-t1', 'Dictation pack', '听写包', 1, 0, 0, NULL),
  ('d-p2', 'd-t2', 'Other pack', '其他包', 1, 0, 0, NULL);

INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('d-w1', 'apple', '/apple/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see an apple.","zh":"我看到一个苹果。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('d-w2', 'banana', '/banana/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see a banana.","zh":"我看到一个香蕉。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('d-w3', 'cherry', '/cherry/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see a cherry.","zh":"我看到一个樱桃。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('d-w-unlearned', 'duck', '/duck/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see a duck.","zh":"我看到一只鸭子。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
  ('d-w-other', 'zebra', '/zebra/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see a zebra.","zh":"我看到一只斑马。"}]', NULL, NULL, 1, '[]', 0, 0, NULL);

INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('d-p1', 'd-w1', 1),
  ('d-p1', 'd-w2', 2),
  ('d-p1', 'd-w3', 3),
  ('d-p1', 'd-w-unlearned', 4),
  ('d-p2', 'd-w-other', 1);

INSERT INTO users (oid, created_at, last_seen_at, email) VALUES
  ('d-user', 0, 0, NULL),
  ('d-other', 0, 0, NULL);

INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded) VALUES
  ('d-user', 'd-w1', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('d-user', 'd-w2', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('d-user', 'd-w3', 'learning', 0.5, 0, 1, 0, 0, 0, 0),
  ('d-user', 'd-w-other', 'learning', 0.5, 0, 1, 0, 0, 0, 0);

INSERT INTO profiles (user_id, character_name, nickname, avatar, current_topic_id, xp, created_at, last_practice_at, completed_sessions, daily_streak_count, daily_best_streak, daily_last_complete_date, last_monthly_review_at, locale)
VALUES ('d-user', 'Hero', 'Hero', 'alex', 'd-t1', 0, 0, 0, 0, 0, 0, NULL, NULL, 'en');
` +
  Array.from({ length: 27 }, (_, index) => index + 4)
    .map(
      (n) => `INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('d-w${n}', 'word${n}', '/word${n}/', 'noun', 'm', 'm', 'd', 'd', '[]', NULL, NULL, 1, '[]', 0, 0, NULL);
INSERT INTO pack_words (pack_id, word_id, position) VALUES ('d-p1', 'd-w${n}', ${n + 1});
INSERT INTO progress (user_id, word_id, status, strength, next_review_at, correct_count, wrong_count, first_seen_at, last_seen_at, mastery_xp_awarded) VALUES
  ('d-user', 'd-w${n}', 'learning', 0.5, 0, 1, 0, 0, 0, 0);`,
    )
    .join("\n")

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03,
])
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
let userToken: string
let otherToken: string
let idCounter = 0

function nextId(): string {
  idCounter += 1
  const suffix = String(idCounter).padStart(12, "0")

  return `11111111-1111-4111-8111-${suffix}`
}

function photoForm(
  id: string,
  overrides: {
    topicId?: string
    words?: unknown
    file?: Uint8Array<ArrayBuffer> | null
    extra?: Record<string, string>
  } = {},
): FormData {
  const form = new FormData()
  form.append("id", id)
  form.append("topicId", overrides.topicId ?? "d-t1")
  form.append("words", JSON.stringify(overrides.words ?? ["d-w1", "d-w2"]))
  form.append(
    "file",
    new Blob([overrides.file ?? PNG_BYTES], { type: "image/png" }),
    "paper.png",
  )

  for (const [name, value] of Object.entries(overrides.extra ?? {})) {
    form.append(name, value)
  }

  return form
}

function post(form: FormData, token: string | null = userToken): Promise<Response> {
  return fetch(`${worker.baseUrl}/v1/me/dictations`, {
    method: "POST",
    headers:
      token === null ? {} : { Authorization: `Bearer ${token}` },
    body: form,
  })
}

function rows(id: string): Array<{
  user_id: string
  topic_id: string
  topic_title: string
  topic_title_zh: string
  words: string
  photo_key: string
  photo_type: string
  photo_bytes: number
  created_at: number
}> {
  return worker.query(
    `SELECT user_id, topic_id, topic_title, topic_title_zh, words, photo_key,
            photo_type, photo_bytes, created_at
       FROM dictation_sessions WHERE id = '${id}';`,
  )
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

  userToken = await mintToken(key, { oid: "d-user" })
  otherToken = await mintToken(key, { oid: "d-other" })
}, 180_000)

afterAll(async () => {
  await worker?.stop()
  await jwks?.close()
})

describe("dictation records", () => {
  it("stores the run, its content-derived snapshot and the photo", async () => {
    const id = nextId()
    const response = await post(photoForm(id))
    const body = (await response.json()) as unknown

    expect(response.status).toBe(201)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body).toEqual({
      id,
      topicId: "d-t1",
      createdAt: expect.any(Number),
      wordCount: 2,
      photo: { contentType: "image/png", bytes: PNG_BYTES.length },
    })

    const [row] = rows(id)
    expect(row.user_id).toBe("d-user")
    expect(row.topic_title).toBe("Dictation topic")
    expect(row.topic_title_zh).toBe("听写主题")
    expect(JSON.parse(row.words)).toEqual([
      { wordId: "d-w1", text: "apple" },
      { wordId: "d-w2", text: "banana" },
    ])
    expect(row.photo_type).toBe("image/png")
    expect(row.photo_bytes).toBe(PNG_BYTES.length)

    expect(
      readR2Object(
        worker.persistDir,
        "words-wizard-dictation-photos",
        `dictation/d-user/${id}`,
      ),
    ).toEqual(PNG_BYTES)
  })

  it("accepts a dictation of 30 learned words", async () => {
    const id = nextId()
    const words = Array.from({ length: 30 }, (_, index) => `d-w${index + 1}`)
    const response = await post(photoForm(id, { words }))
    const body = (await response.json()) as { wordCount: number }

    expect(response.status).toBe(201)
    expect(body.wordCount).toBe(30)
  })

  it("returns the same record for a repeated id without writing twice", async () => {
    const id = nextId()
    const first = await post(photoForm(id))
    const firstBody = (await first.json()) as { createdAt: number }
    const second = await post(photoForm(id))
    const secondBody = (await second.json()) as { createdAt: number }

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(secondBody.createdAt).toBe(firstBody.createdAt)
    expect(rows(id)).toHaveLength(1)
  })

  it("awards the level's fixed XP per saved dictation, once per record", async () => {
    const xp = () =>
      worker.query<{ xp: number }>(
        `SELECT xp FROM profiles WHERE user_id = 'd-user'`,
      )[0]?.xp ?? 0

    const start = xp()
    expect((await post(photoForm(nextId()))).status).toBe(201)
    expect(xp()).toBe(start + 20)

    const withDifficulty = async (difficulty: string, expected: number) => {
      const before = xp()
      const response = await post(
        photoForm(nextId(), { extra: { difficulty } }),
      )
      expect(response.status).toBe(201)
      expect(xp()).toBe(before + expected)
    }

    await withDifficulty("beginner", 20)
    await withDifficulty("intermediate", 40)
    await withDifficulty("expert", 60)

    const expertId = nextId()
    const beforeRepeat = xp()
    expect(
      (
        await post(
          photoForm(expertId, { extra: { difficulty: "expert" } }),
        )
      ).status,
    ).toBe(201)
    expect(xp()).toBe(beforeRepeat + 60)
    expect(
      (
        await post(
          photoForm(expertId, { extra: { difficulty: "expert" } }),
        )
      ).status,
    ).toBe(200)
    expect(xp()).toBe(beforeRepeat + 60)

    const beforeInvalid = xp()
    expect(
      (
        await post(
          photoForm(nextId(), { extra: { difficulty: "export" } }),
        )
      ).status,
    ).toBe(422)
    expect(xp()).toBe(beforeInvalid)
  })

  it("answers 404 for an id owned by another caller", async () => {
    const id = nextId()
    expect((await post(photoForm(id))).status).toBe(201)

    const response = await post(photoForm(id), otherToken)

    expect(response.status).toBe(404)
    expect(rows(id)[0].user_id).toBe("d-user")
  })

  it("takes the owner from the token, not the form", async () => {
    const id = nextId()
    const response = await post(photoForm(id, { extra: { userId: "d-other" } }))

    expect(response.status).toBe(201)
    expect(rows(id)[0].user_id).toBe("d-user")
  })

  it("requires a token", async () => {
    expect((await post(photoForm(nextId()), null)).status).toBe(401)
  })

  it("rejects invalid word lists", async () => {
    for (const words of [
      [],
      ["d-w1", "d-w1"],
      Array.from({ length: 31 }, (_, index) => `d-w${index + 1}`),
      ["d-w-missing"],
      ["d-w-other"],
      ["d-w-unlearned"],
    ]) {
      const response = await post(photoForm(nextId(), { words }))

      expect(response.status, JSON.stringify(words)).toBe(422)
      expect(
        ((await response.json()) as { error?: { code?: string } }).error?.code,
      ).toBe("validation_failed")
    }
  })

  it("rejects an unknown topic", async () => {
    const response = await post(
      photoForm(nextId(), { topicId: "d-t-missing" }),
    )

    expect(response.status).toBe(422)
  })

  it("rejects a missing, unsupported or oversize photo", async () => {
    const missing = new FormData()
    missing.append("id", nextId())
    missing.append("topicId", "d-t1")
    missing.append("words", JSON.stringify(["d-w1"]))
    expect((await post(missing)).status).toBe(422)

    expect(
      (await post(photoForm(nextId(), { file: GIF_BYTES }))).status,
    ).toBe(422)

    const oversize = new Uint8Array(5 * 1024 * 1024 + 1)
    expect(
      (await post(photoForm(nextId(), { file: oversize }))).status,
    ).toBe(422)
  })
})
