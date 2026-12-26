import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  draftOnlyWordIds,
  type AdminSnapshot,
  type AdminTopic,
  type AdminWord,
} from "../../shared/admin"
import { previewWordImport } from "../../shared/wordImport"
import { startWorker, workerConfig, type RunningWorker } from "./harness"
import { TEST_ENV, createTestKey, mintToken, type TestKey } from "./tokens"

/**
 * Host tier for feature 61: draft topics, pasted-word import, the downloaded
 * UPDATE script, Active validation/activation and Discard.
 */

vi.setConfig({ testTimeout: 90_000 })

const SHARED_WORD_TEXTS = Array.from({ length: 19 }, (_, index) => {
  let n = index
  let suffix = ""
  do {
    suffix = String.fromCharCode(97 + (n % 26)) + suffix
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return `shared${suffix}`
})

const SHARED_WORD_ROWS = SHARED_WORD_TEXTS.map(
  (text) =>
    `  ('w-${text}', '${text}', '/x/', 'noun', 'meaning', '意思', 'definition', '定义', '[{"en":"I see ${text}.","zh":"我看到 ${text}。"}]', NULL, '🦁', 1, '[]', 0, 0, NULL)`,
).join(",\n")

const SHARED_MEMBERSHIP_ROWS = ["alpha", ...SHARED_WORD_TEXTS]
  .map((text, index) => `  ('ad-p-library', 'w-${text}', ${index + 1})`)
  .join(",\n")

const SEED = `
INSERT INTO topics (id, title, title_zh, icon, description, description_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('ad-t-active', 'Active topic', '活动主题', 'AT', 'd', 'd', 1, 0, 0, NULL),
  ('ad-t-library', 'Library topic', '共享主题', 'LT', 'd', 'd', 50, 0, 0, NULL),
  ('noemoji-topic', 'No emoji topic', '无表情主题', 'NE', 'd', 'd', 55, 0, 0, NULL),
  ('archive-word-topic', 'Archived words', '归档词', 'AW', 'd', 'd', 60, 0, 0, 123);
INSERT INTO packs (id, topic_id, title, title_zh, sort_order, created_at, updated_at, archived_at) VALUES
  ('ad-p-active', 'ad-t-active', 'Active pack', '活动包', 1, 0, 0, NULL),
  ('ad-p-library', 'ad-t-library', 'Library pack', '共享包', 1, 0, 0, NULL),
  ('noemoji-pack', 'noemoji-topic', 'No emoji pack', '无表情包', 1, 0, 0, NULL),
  ('archive-word-pack', 'archive-word-topic', 'Archived pack', '归档包', 1, 0, 0, 123);
INSERT INTO words (id, text, phonetic, part_of_speech, meaning_en, meaning_zh, definition_en, definition_zh, examples, image, emoji, level, tags, created_at, updated_at, archived_at) VALUES
  ('w-alpha', 'alpha', '/alpha/', 'noun', 'm', 'm', 'd', 'd', '[{"en":"I see alpha.","zh":"我看到 alpha。"}]', NULL, 'A', 1, '[]', 0, 0, NULL),
  ('w-archonly', 'archonly', '/x/', 'noun', 'meaning', '意思', 'definition', '定义', '[{"en":"I see archonly.","zh":"我看到 archonly。"}]', NULL, '🦁', 1, '[]', 0, 0, 123),
  ('w-archorphan', 'archorphan', '/x/', 'noun', 'meaning', '意思', 'definition', '定义', '[{"en":"I see archorphan.","zh":"我看到 archorphan。"}]', NULL, '🦁', 1, '[]', 0, 0, 124),
  ('w-nopack', 'nopack', '/x/', 'noun', 'meaning', '意思', 'definition', '定义', '[{"en":"I see nopack.","zh":"我看到 nopack。"}]', NULL, '🦁', 1, '[]', 0, 0, NULL),
  ('w-noemoji', 'noemoji', '/x/', 'noun', 'meaning', '意思', 'definition', '定义', '[{"en":"I see noemoji.","zh":"我看到 noemoji。"}]', NULL, NULL, 1, '[]', 0, 0, NULL),
${SHARED_WORD_ROWS};
INSERT INTO pack_words (pack_id, word_id, position) VALUES
  ('ad-p-active', 'w-alpha', 1),
${SHARED_MEMBERSHIP_ROWS},
  ('noemoji-pack', 'w-noemoji', 1),
  ('archive-word-pack', 'w-archonly', 1);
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
        close: () => new Promise<void>((done) => server.close(() => done())),
      })
    })
  })
}

let worker: RunningWorker
let jwks: JwksServer
let key: TestKey
let teacherToken: string
let userToken: string

async function call(
  path: string,
  options: {
    token?: string
    method?: string
    body?: unknown
    ifMatch?: string
    headers?: Record<string, string>
  } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers }
  if (options.token !== undefined) headers.Authorization = `Bearer ${options.token}`
  if (options.ifMatch !== undefined) headers["If-Match"] = `"${options.ifMatch}"`
  if (options.body !== undefined) headers["Content-Type"] = "application/json"
  return fetch(`${worker.baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

async function currentVersion(): Promise<string> {
  const response = await call("/health")
  return ((await response.json()) as { contentVersion: string }).contentVersion
}

async function snapshot(): Promise<AdminSnapshot> {
  const response = await call("/v1/admin/content", { token: teacherToken })
  expect(response.status).toBe(200)
  return response.json() as Promise<AdminSnapshot>
}

interface WriteResult {
  readonly contentVersion: string
  readonly warnings: ReadonlyArray<{ code: string; severity: string }>
  readonly topic?: AdminTopic
  readonly packs?: Array<{ id: string; title: string; titleZh: string }>
  readonly words?: AdminWord[]
  readonly skipped?: string[]
  readonly error?: { code: string; issues?: Array<{ code: string; message: string }> }
}

async function createDraft(
  title: string,
  words?: string[],
  packSize?: number,
): Promise<WriteResult> {
  const version = await currentVersion()
  const response = await call("/v1/admin/topics", {
    token: teacherToken,
    method: "POST",
    ifMatch: version,
    body: {
      title,
      titleZh: `${title} 中文`,
      icon: "🔤",
      description: "d",
      descriptionZh: "d",
      ...(words === undefined ? {} : { words }),
      ...(packSize === undefined ? {} : { packSize }),
    },
  })
  expect(response.status).toBe(201)
  return response.json() as Promise<WriteResult>
}

function tokens(count: number, prefix = "cap"): string[] {
  return Array.from({ length: count }, (_, index) => {
    let n = index
    let suffix = ""
    do {
      suffix = String.fromCharCode(97 + (n % 26)) + suffix
      n = Math.floor(n / 26) - 1
    } while (n >= 0)
    return `${prefix}${suffix}`
  })
}

function sql(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function contentFields(word: AdminWord): Omit<AdminWord, "topicIds"> {
  const { topicIds: _topicIds, ...rest } = word
  return rest
}

function fillWord(
  id: string,
  overrides: Partial<{
    phonetic: string
    partOfSpeech: string
    meaningEn: string
    meaningZh: string
    definitionEn: string
    definitionZh: string
    examples: string
    emoji: string | null
    level: number
    tags: string
  }> = {},
): void {
  const examples = JSON.stringify([{ en: `I see ${id}.`, zh: `我看到 ${id}。` }])
  worker.query(
    `UPDATE words SET
       phonetic = ${sql(overrides.phonetic ?? "/x/")},
       part_of_speech = ${sql(overrides.partOfSpeech ?? "noun")},
       meaning_en = ${sql(overrides.meaningEn ?? "meaning")},
       meaning_zh = ${sql(overrides.meaningZh ?? "意思")},
       definition_en = ${sql(overrides.definitionEn ?? "definition")},
       definition_zh = ${sql(overrides.definitionZh ?? "定义")},
       examples = ${sql(overrides.examples ?? examples)},
       emoji = ${overrides.emoji === null ? "NULL" : sql(overrides.emoji ?? "🦁")},
       level = ${overrides.level ?? 1},
       tags = ${sql(overrides.tags ?? "[]")}
     WHERE id = ${sql(id)};`,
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
  teacherToken = await mintToken(key, { oid: "ad-teacher", roles: ["teacher"] })
  userToken = await mintToken(key, { oid: "ad-user", roles: [] })
}, 180_000)

afterAll(async () => {
  await worker?.stop()
  await jwks?.close()
})

describe("New topic import creates drafts", () => {
  it("creates packs of 5, empty null words, and no content-version bump", async () => {
    const before = await currentVersion()
    const words = [
      "alpha",
      "apple",
      "apple",
      "banana",
      "cherry",
      "date",
      "elder",
      "fig",
      "grape",
    ]
    const preview = previewWordImport(words.join(" "), ["alpha"])
    expect(preview.words).toEqual([
      "alpha",
      "apple",
      "banana",
      "cherry",
      "date",
      "elder",
      "fig",
      "grape",
    ])
    expect(preview.linkedExisting).toEqual(["alpha"])

    const result = await createDraft("Import Pack", words)
    const topic = result.topic!

    expect(result.contentVersion).toBe(before)
    expect(result.warnings).toEqual([])
    expect(topic.status).toBe("draft")
    expect(result.packs?.map((pack) => [pack.title, pack.titleZh])).toEqual([
      ["Pack 1", "第 1 包"],
      ["Pack 2", "第 2 包"],
    ])
    expect(result.skipped).toEqual(["apple"])

    const snap = await snapshot()
    const packs = snap.packs.filter((pack) => pack.topicId === topic.id)
    expect(packs).toHaveLength(2)
    const firstWords = snap.memberships.find((m) => m.packId === packs[0]!.id)?.wordIds ?? []
    const secondWords = snap.memberships.find((m) => m.packId === packs[1]!.id)?.wordIds ?? []
    expect(firstWords).toEqual([
      "w-alpha",
      "w-apple",
      "w-banana",
      "w-cherry",
      "w-date",
    ])
    expect(secondWords).toEqual(["w-elder", "w-fig", "w-grape"])
    expect([...firstWords, ...secondWords]).toHaveLength(8)
    expect(snap.words.filter((word) => word.text.toLowerCase() === "alpha")).toHaveLength(1)
    expect(
      worker.query<{ phonetic: string; meaning_en: string; emoji: string }>(
        "SELECT phonetic, meaning_en, emoji FROM words WHERE id = 'w-alpha'",
      )[0],
    ).toEqual({ phonetic: "/alpha/", meaning_en: "m", emoji: "A" })

    const appleRow = worker.query<{
      phonetics: string | null
      examples: string | null
      tags: string | null
      level: number
    }>(
      "SELECT phonetic AS phonetics, examples, tags, level FROM words WHERE id = 'w-apple'",
    )[0]
    expect(appleRow).toEqual({
      phonetics: null,
      examples: null,
      tags: null,
      level: 1,
    })

    const publicResponse = await call("/v1/content")
    const bundle = (await publicResponse.json()) as {
      topics: Array<{ id: string }>
      words: Array<{ id: string }>
    }
    expect(bundle.topics.map((t) => t.id)).not.toContain(topic.id)
    expect(bundle.words.map((w) => w.id)).not.toContain("w-apple")
    expect(bundle.words.map((w) => w.id)).toContain("w-alpha")
    expect(await currentVersion()).toBe(before)
  })

  it("imports 100 words with 20 existing as 20 packs, reuses shared rows and preserves them on discard", async () => {
    const existing = ["alpha", ...SHARED_WORD_TEXTS]
    const existingIds = existing.map((text) => `w-${text}`)
    const existingIdSet = new Set(existingIds)

    const fresh = tokens(80, "mixednew")
    const imported = [
      ...fresh.slice(0, 10),
      ...existing.slice(0, 5).map((text) => text.toUpperCase()),
      ...fresh.slice(10, 30),
      ...existing.slice(5),
      ...fresh.slice(30),
    ]
    const existingIdByKey = new Map(
      existing.map((text) => [text.toLowerCase(), `w-${text}`]),
    )
    const expectedMembershipIds = imported.map(
      (text) => existingIdByKey.get(text.toLowerCase()) ?? `w-${text.toLowerCase()}`,
    )
    const beforeVersion = await currentVersion()
    const beforeSnap = await snapshot()
    const beforeWordCount = beforeSnap.words.length
    const existingBefore = beforeSnap.words
      .filter((word) => existingIdSet.has(word.id))
      .map(contentFields)
      .sort((left, right) => left.id.localeCompare(right.id))

    const result = await createDraft("Mixed Import", imported, 5)
    const topicId = result.topic!.id

    expect(result.contentVersion).toBe(beforeVersion)
    expect(result.skipped).toEqual([])
    expect(result.packs).toHaveLength(20)
    expect(result.words).toHaveLength(80)
    expect(result.words?.every((word) => !existingIdSet.has(word.id))).toBe(true)

    const snap = await snapshot()
    const packIds = snap.packs
      .filter((pack) => pack.topicId === topicId)
      .map((pack) => pack.id)
    expect(packIds).toHaveLength(20)
    const memberships = packIds.map(
      (packId) =>
        snap.memberships.find((membership) => membership.packId === packId)
          ?.wordIds ?? [],
    )
    expect(memberships.every((wordIds) => wordIds.length === 5)).toBe(true)
    expect(memberships.flat()).toEqual(expectedMembershipIds)
    expect(snap.words).toHaveLength(beforeWordCount + 80)

    const existingAfter = snap.words
      .filter((word) => existingIdSet.has(word.id))
      .map(contentFields)
      .sort((left, right) => left.id.localeCompare(right.id))
    expect(existingAfter).toEqual(existingBefore)
    expect(
      snap.memberships.find((membership) => membership.packId === "ad-p-library")
        ?.wordIds,
    ).toEqual(existingIds)

    const hidden = draftOnlyWordIds(snap)
    const newIds = expectedMembershipIds.filter((wordId) => !existingIdSet.has(wordId))
    expect(newIds).toHaveLength(80)
    for (const wordId of existingIds) expect(hidden.has(wordId)).toBe(false)
    for (const wordId of newIds) expect(hidden.has(wordId)).toBe(true)

    const bundle = (await (await call("/v1/content")).json()) as {
      topics: Array<{ id: string }>
      words: Array<{ id: string }>
    }
    expect(bundle.topics.map((topic) => topic.id)).not.toContain(topicId)
    for (const wordId of newIds) {
      expect(bundle.words.map((word) => word.id)).not.toContain(wordId)
    }

    const discard = await call(`/v1/admin/topics/${topicId}/discard`, {
      token: teacherToken,
      method: "POST",
      ifMatch: beforeVersion,
    })
    expect(discard.status).toBe(200)

    const after = await snapshot()
    expect(after.words).toHaveLength(beforeWordCount)
    for (const wordId of existingIds) {
      expect(after.words.some((word) => word.id === wordId)).toBe(true)
    }
    for (const wordId of newIds) {
      expect(after.words.some((word) => word.id === wordId)).toBe(false)
    }
    expect(
      after.memberships.find((membership) => membership.packId === "ad-p-library")
        ?.wordIds,
    ).toEqual(existingIds)
    expect(await currentVersion()).toBe(beforeVersion)
  })

  it("imports 200 new words and splits them by the chosen pack size", async () => {
    const before = await currentVersion()
    const large = await createDraft("Large Import", tokens(200, "large"), 20)
    expect(large.contentVersion).toBe(before)
    expect(large.topic?.status).toBe("draft")
    expect(large.packs).toHaveLength(10)
    expect(large.words).toHaveLength(200)

    const snap = await snapshot()
    const packIds = snap.packs
      .filter((pack) => pack.topicId === large.topic!.id)
      .map((pack) => pack.id)
    expect(packIds).toHaveLength(10)
    const counts = packIds.map(
      (packId) =>
        snap.memberships.find((membership) => membership.packId === packId)
          ?.wordIds.length ?? 0,
    )
    expect(counts.every((count) => count === 20)).toBe(true)
    expect(await currentVersion()).toBe(before)
  })

  it("uses a custom pack size with a remainder and rejects invalid sizes", async () => {
    const before = await currentVersion()
    const custom = await createDraft(
      "Custom Pack Size",
      ["one", "two", "three", "four", "five", "six", "seven"],
      6,
    )
    expect(custom.packs?.map((pack) => [pack.title, pack.titleZh])).toEqual([
      ["Pack 1", "第 1 包"],
      ["Pack 2", "第 2 包"],
    ])
    const snap = await snapshot()
    const packs = snap.packs.filter((pack) => pack.topicId === custom.topic!.id)
    expect(
      packs.map(
        (pack) =>
          snap.memberships.find((membership) => membership.packId === pack.id)
            ?.wordIds.length ?? 0,
      ),
    ).toEqual([6, 1])

    for (const packSize of [4, 21, 6.5, "8"]) {
      const invalid = await call("/v1/admin/topics", {
        token: teacherToken,
        method: "POST",
        ifMatch: before,
        body: {
          title: `Bad Size ${String(packSize)}`,
          titleZh: "错误包大小",
          icon: "🔤",
          description: "d",
          descriptionZh: "d",
          words: ["valid"],
          packSize,
        },
      })
      expect(invalid.status, String(packSize)).toBe(422)
    }
    expect(await currentVersion()).toBe(before)
  })

  it("accepts 200 imported headwords including existing ones and rejects the 201st", async () => {
    const before = await currentVersion()
    const allowed = await createDraft(
      "Cap Includes Existing",
      ["alpha", ...tokens(199, "capincl")],
      20,
    )
    expect(allowed.contentVersion).toBe(before)
    expect(allowed.skipped).toEqual([])
    expect(allowed.packs).toHaveLength(10)
    expect(allowed.words).toHaveLength(199)

    const snap = await snapshot()
    const packIds = snap.packs
      .filter((pack) => pack.topicId === allowed.topic!.id)
      .map((pack) => pack.id)
    const wordIds = packIds.flatMap(
      (packId) =>
        snap.memberships.find((membership) => membership.packId === packId)
          ?.wordIds ?? [],
    )
    expect(wordIds).toHaveLength(200)
    expect(new Set(wordIds).size).toBe(200)
    expect(wordIds).toContain("w-alpha")

    const overflow = await call("/v1/admin/topics", {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: {
        title: "Cap Includes Existing Over",
        titleZh: "超过上限",
        icon: "🔤",
        description: "d",
        descriptionZh: "d",
        words: ["alpha", ...tokens(200, "capover")],
      },
    })
    expect(overflow.status).toBe(422)
    expect(await currentVersion()).toBe(before)
  })

  it("creates an empty draft and rejects invalid or over-cap import tokens", async () => {
    const before = await currentVersion()
    const empty = await createDraft("Empty Draft")
    expect(empty.topic?.status).toBe("draft")
    expect(empty.packs).toEqual([])
    expect(empty.contentVersion).toBe(before)

    const invalid = await call("/v1/admin/topics", {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: {
        title: "Invalid Import",
        titleZh: "无效导入",
        icon: "🔤",
        description: "d",
        descriptionZh: "d",
        words: ["good!", "fine"],
      },
    })
    expect(invalid.status).toBe(422)

    const many = tokens(201, "over")
    const overflow = await call("/v1/admin/topics", {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: {
        title: "Over Cap",
        titleZh: "超过上限",
        icon: "🔤",
        description: "d",
        descriptionZh: "d",
        words: many,
      },
    })
    expect(overflow.status).toBe(422)
    expect(await currentVersion()).toBe(before)
  })

  it("edits draft topic, pack and word without bumping the version or live validation", async () => {
    const before = await currentVersion()
    const created = await createDraft("Editable Draft", ["zebra"])
    const topicId = created.topic!.id
    const packId = created.packs![0]!.id
    const wordId = created.words![0]!.id

    const patchedTopic = await call(`/v1/admin/topics/${topicId}`, {
      token: teacherToken,
      method: "PATCH",
      ifMatch: before,
      body: { title: "Renamed Draft" },
    })
    expect(patchedTopic.status).toBe(200)
    expect(((await patchedTopic.json()) as WriteResult).contentVersion).toBe(before)

    const addedPack = await call("/v1/admin/packs", {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: { topicId, title: "Extra Pack", titleZh: "额外包" },
    })
    expect(addedPack.status).toBe(201)
    expect(await currentVersion()).toBe(before)

    const patchedWord = await call(`/v1/admin/words/${wordId}`, {
      token: teacherToken,
      method: "PATCH",
      ifMatch: before,
      body: { phonetic: "/ziː/", meaningZh: "斑马" },
    })
    expect(patchedWord.status).toBe(200)
    expect(await currentVersion()).toBe(before)

    const snap = await snapshot()
    expect(snap.topics.find((topic) => topic.id === topicId)?.status).toBe("draft")
    expect(snap.packs.filter((pack) => pack.topicId === topicId)).toHaveLength(2)
    expect(snap.words.find((word) => word.id === wordId)).toMatchObject({
      phonetic: "/ziː/",
      meaningZh: "斑马",
    })

    const membership = await call(`/v1/admin/packs/${packId}/membership`, {
      token: teacherToken,
      method: "PUT",
      ifMatch: before,
      body: { ids: [wordId] },
    })
    expect(membership.status).toBe(200)
    expect(await currentVersion()).toBe(before)

    const archiveTopic = await call(`/v1/admin/topics/${topicId}/archive`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: {},
    })
    expect(archiveTopic.status).toBe(409)

    const archivePack = await call(`/v1/admin/packs/${packId}/archive`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
      body: {},
    })
    expect(archivePack.status).toBe(409)
    expect(await currentVersion()).toBe(before)
  })
})

describe("UPDATE script and Active validation", () => {
  it("downloads a SQL attachment with only missing fields for incomplete words", async () => {
    const draft = await createDraft("Script Draft", ["plum", "peach"])
    const topicId = draft.topic!.id
    worker.query("UPDATE words SET phonetic = '/plʌm/' WHERE id = 'w-plum'")

    const response = await call(`/v1/admin/topics/${topicId}/words-update.sql`, {
      token: teacherToken,
    })
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("application/sql")
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="draft-${topicId}-words.sql"`,
    )
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(body).not.toContain("--")
    expect(body).not.toMatch(/^\s*$/m)
    const lines = body.split("\n")
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain("UPDATE words SET")
    expect(lines[0]).not.toContain("phonetic =")
    expect(lines[0]).toContain("examples = '[]'")
    expect(lines[0]).toContain("tags = '[]'")
    expect(lines[0]).toContain("emoji = ''")
    expect(lines[0]).toContain("updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000")
    expect(lines[0]).toContain("WHERE id = 'w-plum';")
    expect(lines[1]).toContain("phonetic = ''")
    expect(lines[1]).toContain("WHERE id = 'w-peach';")
    expect(body).not.toContain("level =")
    expect(body).not.toContain("UPDATE topics")
    expect(body).not.toContain("content_version")

    fillWord("w-plum")
    fillWord("w-peach")
    const complete = await call(`/v1/admin/topics/${topicId}/words-update.sql`, {
      token: teacherToken,
    })
    expect(complete.status).toBe(200)
    expect(await complete.text()).toBe("")
  })

  it("Active rejects incomplete words, missing packs and empty packs without writing", async () => {
    const before = await currentVersion()
    const draft = await createDraft("Incomplete Draft", ["kiwi"])
    const topicId = draft.topic!.id
    const activate = () =>
      call(`/v1/admin/topics/${topicId}/activate`, {
        token: teacherToken,
        method: "POST",
        ifMatch: before,
      })

    const incomplete = await activate()
    const incompleteBody = (await incomplete.json()) as {
      error?: WriteResult["error"]
    }
    expect(incomplete.status).toBe(422)
    expect(incompleteBody.error?.code).toBe("validation_failed")
    const codes = incompleteBody.error?.issues?.map((issue) => issue.code) ?? []
    expect(codes).toContain("word-empty-field")
    expect(codes).toContain("word-no-emoji")
    expect(codes).toContain("word-no-examples")
    expect(await currentVersion()).toBe(before)

    const empty = await createDraft("No Packs Draft")
    const emptyActivate = await call(`/v1/admin/topics/${empty.topic!.id}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    expect(emptyActivate.status).toBe(422)
    expect(
      ((await emptyActivate.json()) as { error?: WriteResult["error"] }).error
        ?.issues?.map((issue) => issue.code),
    ).toContain("topic-no-packs")

    const ordered = await createDraft("Empty Pack Draft", ["papaya"])
    const packId = ordered.packs![0]!.id
    await call(`/v1/admin/packs/${packId}/membership`, {
      token: teacherToken,
      method: "PUT",
      ifMatch: before,
      body: { ids: [] },
    })
    const emptyPack = await call(`/v1/admin/topics/${ordered.topic!.id}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    expect(emptyPack.status).toBe(422)
    expect(
      ((await emptyPack.json()) as { error?: WriteResult["error"] }).error
        ?.issues?.map((issue) => issue.code),
    ).toContain("pack-no-words")
  })

  it("activates a reused live word that has no emoji and excludes it from the update script", async () => {
    const before = await currentVersion()
    const draft = await createDraft("Shared Without Emoji", ["noemoji"])
    const script = await call(`/v1/admin/topics/${draft.topic!.id}/words-update.sql`, {
      token: teacherToken,
    })
    expect(script.status).toBe(200)
    expect(await script.text()).toBe("")

    const activated = await call(`/v1/admin/topics/${draft.topic!.id}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    const result = (await activated.json()) as WriteResult
    expect(activated.status).toBe(200)
    expect(result.topic?.status).toBe("active")

    const snap = await snapshot()
    expect(snap.words.filter((word) => word.text.toLowerCase() === "noemoji")).toHaveLength(1)
    expect(
      snap.memberships.find((membership) => membership.packId === draft.packs![0]!.id)
        ?.wordIds,
    ).toEqual(["w-noemoji"])
  })

  it("Active validates, activates once, bumps the version and serves the topic", async () => {
    const before = await currentVersion()
    const draft = await createDraft("Ready Draft", ["mango"])
    const topicId = draft.topic!.id
    const packId = draft.packs![0]!.id
    const wordId = draft.words![0]!.id
    fillWord(wordId)

    const activated = await call(`/v1/admin/topics/${topicId}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    const result = (await activated.json()) as WriteResult

    expect(activated.status).toBe(200)
    expect(result.topic?.status).toBe("active")
    expect(result.contentVersion).not.toBe(before)
    expect(await currentVersion()).toBe(result.contentVersion)

    const snap = await snapshot()
    expect(snap.topics.find((topic) => topic.id === topicId)?.status).toBe("active")
    const bundle = (await (await call("/v1/content")).json()) as {
      topics: Array<{ id: string }>
      packs: Array<{ id: string; wordIds: string[] }>
      words: Array<{ id: string; text: string }>
    }
    expect(bundle.topics.map((topic) => topic.id)).toContain(topicId)
    expect(bundle.packs.find((pack) => pack.id === packId)?.wordIds).toEqual([wordId])
    expect(bundle.words.find((word) => word.id === wordId)?.text).toBe("mango")

    const repeat = await call(`/v1/admin/topics/${topicId}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: result.contentVersion,
    })
    expect(repeat.status).toBe(409)
    expect(await currentVersion()).toBe(result.contentVersion)
  })
})

describe("Discard draft", () => {
  it("preserves a no-pack live word when its draft is discarded and keeps it visible", async () => {
    const version = await currentVersion()
    const before = await snapshot()
    const existing = before.words.find((word) => word.id === "w-nopack")
    expect(existing?.topicIds).toEqual([])

    const draft = await createDraft("No Pack Reuse", ["nopack"])
    const snap = await snapshot()
    expect(draftOnlyWordIds(snap).has("w-nopack")).toBe(false)
    expect(snap.words.filter((word) => word.text === "nopack")).toHaveLength(1)
    expect(
      snap.memberships.find((membership) => membership.packId === draft.packs![0]!.id)
        ?.wordIds,
    ).toEqual(["w-nopack"])

    const discard = await call(`/v1/admin/topics/${draft.topic!.id}/discard`, {
      token: teacherToken,
      method: "POST",
      ifMatch: version,
    })
    expect(discard.status).toBe(200)

    const after = await snapshot()
    expect(after.words.find((word) => word.id === "w-nopack")).toEqual(existing)
    expect(after.memberships.some((membership) => membership.packId === draft.packs![0]!.id)).toBe(false)
    expect(await currentVersion()).toBe(version)
  })

  it("reuses archived and draft-existing headwords and preserves them through draft discard", async () => {
    const version = await currentVersion()

    const sourceDraft = await createDraft("Draft Source", ["draftonlyx"])
    const sourcePackId = sourceDraft.packs![0]!.id
    const draftWordId = sourceDraft.words![0]!.id
    expect(draftWordId).toBe("w-draftonlyx")

    const reuseDraft = await createDraft("Draft Reuse", [
      "archonly",
      "archorphan",
      "draftonlyx",
      "newonlyx",
    ])
    const reuseTopicId = reuseDraft.topic!.id
    const reusePackId = reuseDraft.packs![0]!.id
    expect(reuseDraft.skipped).toEqual([])
    expect(reuseDraft.words?.map((word) => word.id)).toEqual(["w-newonlyx"])

    const snap = await snapshot()
    expect(
      snap.memberships.find((membership) => membership.packId === reusePackId)
        ?.wordIds,
    ).toEqual(["w-archonly", "w-archorphan", draftWordId, "w-newonlyx"])
    expect(snap.words.filter((word) => word.text === "archonly")).toHaveLength(1)
    expect(snap.words.filter((word) => word.text === "draftonlyx")).toHaveLength(1)
    expect(snap.words.find((word) => word.id === "w-archonly")?.archivedAt).toBe(123)
    expect(snap.words.find((word) => word.id === "w-archorphan")?.archivedAt).toBe(124)
    expect(draftOnlyWordIds(snap).has("w-archonly")).toBe(false)
    expect(draftOnlyWordIds(snap).has("w-archorphan")).toBe(false)

    const membershipSave = await call(
      `/v1/admin/packs/${reusePackId}/membership`,
      {
        token: teacherToken,
        method: "PUT",
        ifMatch: version,
        body: {
          ids: ["w-newonlyx", "w-archonly", "w-archorphan", draftWordId],
        },
      },
    )
    expect(membershipSave.status).toBe(200)

    const activate = await call(`/v1/admin/topics/${reuseTopicId}/activate`, {
      token: teacherToken,
      method: "POST",
      ifMatch: version,
    })
    expect(activate.status).toBe(422)
    const activateBody = (await activate.json()) as {
      error?: { issues?: Array<{ code: string }> }
    }
    expect(activateBody.error?.issues?.map((issue) => issue.code)).toContain(
      "word-archived",
    )

    const discard = await call(`/v1/admin/topics/${reuseTopicId}/discard`, {
      token: teacherToken,
      method: "POST",
      ifMatch: version,
    })
    expect(discard.status).toBe(200)

    const after = await snapshot()
    expect(after.words.some((word) => word.id === "w-archonly")).toBe(true)
    expect(after.words.some((word) => word.id === "w-archorphan")).toBe(true)
    expect(after.words.some((word) => word.id === draftWordId)).toBe(true)
    expect(after.words.some((word) => word.id === "w-newonlyx")).toBe(false)
    expect(
      after.memberships.find((membership) => membership.packId === "archive-word-pack")
        ?.wordIds,
    ).toEqual(["w-archonly"])
    expect(
      after.memberships.find((membership) => membership.packId === sourcePackId)
        ?.wordIds,
    ).toEqual([draftWordId])
    expect(await currentVersion()).toBe(version)
  })

  it("deletes draft rows and draft-only words while keeping shared active words", async () => {
    const before = await currentVersion()
    const draft = await createDraft("Discard Draft", ["zucchini"])
    const topicId = draft.topic!.id
    const packId = draft.packs![0]!.id
    const zucchiniId = draft.words![0]!.id

    // Add the existing active word to the draft pack too: it is shared.
    const shared = await call(`/v1/admin/packs/${packId}/membership`, {
      token: teacherToken,
      method: "PUT",
      ifMatch: before,
      body: { ids: [zucchiniId, "w-alpha"] },
    })
    expect(shared.status).toBe(200)

    const response = await call(`/v1/admin/topics/${topicId}/discard`, {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    expect(response.status).toBe(200)
    expect(await currentVersion()).toBe(before)

    const snap = await snapshot()
    expect(snap.topics.some((topic) => topic.id === topicId)).toBe(false)
    expect(snap.packs.some((pack) => pack.id === packId)).toBe(false)
    expect(snap.words.some((word) => word.id === zucchiniId)).toBe(false)
    expect(snap.words.some((word) => word.id === "w-alpha")).toBe(true)
    expect(
      snap.memberships.find((membership) => membership.packId === "ad-p-active")
        ?.wordIds,
    ).toEqual(["w-alpha"])

    const activeDiscard = await call("/v1/admin/topics/ad-t-active/discard", {
      token: teacherToken,
      method: "POST",
      ifMatch: before,
    })
    expect(activeDiscard.status).toBe(409)
  })
})

describe("authorization", () => {
  it("gates the draft script and Active/Discard routes to staff", async () => {
    const draft = await createDraft("Auth Draft")
    const topicId = draft.topic!.id
    const routes: Array<["GET" | "POST", string]> = [
      ["POST", `/v1/admin/topics/${topicId}/activate`],
      ["POST", `/v1/admin/topics/${topicId}/discard`],
      ["GET", `/v1/admin/topics/${topicId}/words-update.sql`],
    ]

    for (const [method, path] of routes) {
      const anonymous = await call(path, { method })
      expect(anonymous.status, `${method} ${path} anonymous`).toBe(401)

      const user = await call(path, { method, token: userToken })
      expect(user.status, `${method} ${path} user`).toBe(403)
    }
  })
})
