import { describe, expect, it } from "vitest"

import type { WordCreatePayload } from "../../shared/adminWrite"
import { AdminRequestError, createAdminApi } from "../api"

/**
 * The portal's write client against a stubbed `fetch`. The claims are the
 * contract with the Worker: the verb and path, the version header, and how a
 * conflict or a validation rejection reaches the screen.
 */

const TOPIC = {
  title: "Craft & Build",
  titleZh: "手工与建造",
  icon: "🔨",
  description: "Make things.",
  descriptionZh: "做东西。",
}

const TOPIC_ROW = {
  id: "craft-build",
  ...TOPIC,
  sortOrder: 1,
  archivedAt: null,
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

interface CapturedCall {
  url: string
  init: RequestInit
}

function apiWith(
  handler: (url: string, init: RequestInit) => Response,
): { api: ReturnType<typeof createAdminApi>; calls: CapturedCall[] } {
  const calls: CapturedCall[] = []
  const request = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} }
    calls.push(call)

    return handler(call.url, call.init)
  }) as typeof fetch

  return {
    api: createAdminApi("https://api.test", "token-abc", request),
    calls,
  }
}

function headersOf(init: RequestInit): Record<string, string> {
  return init.headers as Record<string, string>
}

describe("creating and editing", () => {
  it("posts a topic with the token and the snapshot version", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({
        contentVersion: "0.3.1",
        warnings: [],
        topic: TOPIC_ROW,
      }),
    )

    const result = await api.createTopic(TOPIC, "0.3.0")

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe("https://api.test/v1/admin/topics")
    expect(calls[0]?.init.method).toBe("POST")
    expect(headersOf(calls[0]!.init)).toMatchObject({
      Authorization: "Bearer token-abc",
      "Content-Type": "application/json",
      "If-Match": '"0.3.0"',
    })
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(TOPIC)
    expect(result).toEqual({
      contentVersion: "0.3.1",
      warnings: [],
      topic: TOPIC_ROW,
    })
  })

  it("sends pasted import words in the create-topic body", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({
        contentVersion: "0.3.0",
        warnings: [],
        topic: { ...TOPIC_ROW, status: "draft" },
        packs: [],
        words: [],
        skipped: [],
      }),
    )

    await api.createTopic(
      { ...TOPIC, words: ["apple", "banana"], packSize: 10 },
      "0.3.0",
    )

    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      ...TOPIC,
      words: ["apple", "banana"],
      packSize: 10,
    })
  })

  it("activates and discards a draft topic with its version header", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.4.0", warnings: [] }),
    )

    await api.activateTopic("craft-build", "0.3.0")
    await api.discardTopic("craft-build", "0.4.0")

    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([
      "POST https://api.test/v1/admin/topics/craft-build/activate",
      "POST https://api.test/v1/admin/topics/craft-build/discard",
    ])
    expect(headersOf(calls[0]!.init)["If-Match"]).toBe('"0.3.0"')
    expect(headersOf(calls[1]!.init)["If-Match"]).toBe('"0.4.0"')
  })

  it("downloads the draft UPDATE script as an authenticated blob", async () => {
    const { api, calls } = apiWith(
      () =>
        new Response("UPDATE words SET emoji = '' WHERE id = 'w-apple';", {
          status: 200,
          headers: { "content-type": "application/sql; charset=utf-8" },
        }),
    )

    const blob = await api.downloadUpdateScript("draft id")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/topics/draft%20id/words-update.sql",
    )
    expect(calls[0]?.init.method ?? "GET").toBe("GET")
    expect(headersOf(calls[0]!.init)).toEqual({
      Authorization: "Bearer token-abc",
    })
    expect(blob.type).toContain("application/sql")
    expect(await blob.text()).toContain("UPDATE words")
  })

  it("patches a pack at its parameterised path", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.2", warnings: [] }),
    )

    await api.updatePack("craft-build-1", { title: "Renamed" }, "0.3.1")

    expect(calls[0]?.url).toBe("https://api.test/v1/admin/packs/craft-build-1")
    expect(calls[0]?.init.method).toBe("PATCH")
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      title: "Renamed",
    })
  })

  it("chooses archive or restore from the flag", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.4.0", warnings: [] }),
    )

    await api.setTopicArchived("craft-build", true, "0.3.0")
    await api.setTopicArchived("craft-build", false, "0.4.0")

    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([
      "POST https://api.test/v1/admin/topics/craft-build/archive",
      "POST https://api.test/v1/admin/topics/craft-build/restore",
    ])
  })

  it("puts an order with the topic and the ids", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.4.0", warnings: [] }),
    )

    await api.orderPacks("craft-build", ["craft-build-2", "craft-build-1"], "0.3.0")

    expect(calls[0]?.url).toBe("https://api.test/v1/admin/packs/order")
    expect(calls[0]?.init.method).toBe("PUT")
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      topicId: "craft-build",
      ids: ["craft-build-2", "craft-build-1"],
    })
  })
})

const WORD: WordCreatePayload = {
  text: "brave",
  phonetic: "/breɪv/",
  partOfSpeech: "adjective",
  meaningEn: "Ready to face danger.",
  meaningZh: "勇敢的。",
  definitionEn: "Not afraid.",
  definitionZh: "不害怕。",
  examples: [{ en: "The brave knight smiled.", zh: "勇敢的骑士笑了。" }],
  level: 2,
  tags: ["abstract"],
  emoji: "🦁",
}

describe("words and membership", () => {
  it("posts a word, carrying the pack when creating from a pack", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.1", warnings: [] }),
    )

    await api.createWord({ ...WORD, packId: "craft-build-1" }, "0.3.0")

    expect(calls[0]?.url).toBe("https://api.test/v1/admin/words")
    expect(calls[0]?.init.method).toBe("POST")
    expect(headersOf(calls[0]!.init)["If-Match"]).toBe('"0.3.0"')
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      ...WORD,
      packId: "craft-build-1",
    })
  })

  it("patches a word at its parameterised path", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.2", warnings: [] }),
    )

    await api.updateWord("w-brave", { meaningZh: "勇敢。" }, "0.3.1")

    expect(calls[0]?.url).toBe("https://api.test/v1/admin/words/w-brave")
    expect(calls[0]?.init.method).toBe("PATCH")
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      meaningZh: "勇敢。",
    })
  })

  it("puts a membership as the full ordered list", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.4.0", warnings: [] }),
    )

    await api.saveMembership(
      "craft-build-1",
      ["w-zebra", "w-quokka"],
      "0.3.0",
    )

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/packs/craft-build-1/membership",
    )
    expect(calls[0]?.init.method).toBe("PUT")
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      ids: ["w-zebra", "w-quokka"],
    })
  })
})

describe("word images", () => {
  it("uploads the file as multipart and lets the browser set the boundary", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.1", warnings: [] }),
    )
    const file = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], {
      type: "image/png",
    })

    await api.uploadWordImage("w-brave", file, "0.3.0")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/words/w-brave/image",
    )
    expect(calls[0]?.init.method).toBe("POST")
    const headers = headersOf(calls[0]!.init)
    expect(headers.Authorization).toBe("Bearer token-abc")
    expect(headers["If-Match"]).toBe('"0.3.0"')
    // A hand-set Content-Type would lose the multipart boundary.
    expect(headers["Content-Type"]).toBeUndefined()

    const body = calls[0]?.init.body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect(body.get("file")).toBeInstanceOf(Blob)
  })

  it("removes the image with the version header", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.2", warnings: [] }),
    )

    await api.removeWordImage("w-brave", "0.3.1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/words/w-brave/image",
    )
    expect(calls[0]?.init.method).toBe("DELETE")
    expect(headersOf(calls[0]!.init)["If-Match"]).toBe('"0.3.1"')
  })
})

describe("dictation review", () => {
  it("searches children at the encoded query path", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({
        profiles: [
          {
            oid: "oid-1",
            name: "Nova",
            characterName: "Nova",
            createdAt: 0,
            lastSeenAt: 0,
          },
        ],
      }),
    )

    const result = await api.searchProfiles("no va")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/profiles?q=no%20va",
    )
    expect(headersOf(calls[0]!.init)).toMatchObject({
      Authorization: "Bearer token-abc",
    })
    expect(result.profiles[0]?.characterName).toBe("Nova")
  })

  it("reads a child's history with the cursor", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ items: [], nextCursor: null }),
    )

    await api.listChildDictations("oid/1", "cursor-1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/profiles/oid%2F1/dictations?before=cursor-1",
    )
  })

  it("reads one record at its parameterised path", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({
        id: "d-1",
        topicId: "t-1",
        topicTitle: "Topic",
        topicTitleZh: "主题",
        wordCount: 1,
        createdAt: 0,
        photoType: "image/png",
        words: [],
        photo: { contentType: "image/png", bytes: 1 },
      }),
    )

    await api.getChildDictation("oid-1", "d-1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/profiles/oid-1/dictations/d-1",
    )
  })

  it("fetches the private photo bytes with the token", async () => {
    const { api, calls } = apiWith(
      () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    )

    const blob = await api.getChildDictationPhoto("oid-1", "d-1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/profiles/oid-1/dictations/d-1/photo",
    )
    expect(headersOf(calls[0]!.init)).toMatchObject({
      Authorization: "Bearer token-abc",
    })
    expect(blob.type).toBe("image/png")
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    )
  })
})

describe("shop catalogue", () => {
  const ITEM = {
    id: "card-gift",
    titleEn: "Gift",
    titleZh: "礼物",
    descriptionEn: "A gift.",
    descriptionZh: "一份礼物。",
    imageUrl: null,
    priceCoins: 2,
    stock: 3,
    active: false,
    createdAt: 0,
    updatedAt: 0,
  }

  it("lists and reads shop items at encoded paths", async () => {
    const { api, calls } = apiWith((url) =>
      url.endsWith("/v1/admin/shop/items")
        ? jsonResponse({ items: [ITEM] })
        : jsonResponse({ item: ITEM }),
    )

    await expect(api.listShopItems()).resolves.toEqual({ items: [ITEM] })
    await expect(api.getShopItem("card gift")).resolves.toEqual({ item: ITEM })
    expect(calls.map((call) => call.url)).toEqual([
      "https://api.test/v1/admin/shop/items",
      "https://api.test/v1/admin/shop/items/card%20gift",
    ])
  })

  it("creates and patches without a content version and removes images with DELETE", async () => {
    const { api, calls } = apiWith(() => jsonResponse({ item: ITEM }))
    const input = {
      titleEn: "Gift",
      titleZh: "礼物",
      descriptionEn: "A gift.",
      descriptionZh: "一份礼物。",
      priceCoins: 2,
      stock: 3,
      active: false,
    }

    await api.createShopItem(input)
    await api.updateShopItem("card/gift", { stock: 0 })
    await api.removeShopItemImage("card/gift")

    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([
      "POST https://api.test/v1/admin/shop/items",
      "PATCH https://api.test/v1/admin/shop/items/card%2Fgift",
      "DELETE https://api.test/v1/admin/shop/items/card%2Fgift/image",
    ])
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(input)
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({ stock: 0 })
    expect(headersOf(calls[0]!.init)).toMatchObject({
      Authorization: "Bearer token-abc",
      "Content-Type": "application/json",
    })
    expect(headersOf(calls[0]!.init)["If-Match"]).toBeUndefined()
    expect(headersOf(calls[2]!.init)).toEqual({
      Authorization: "Bearer token-abc",
    })
  })

  it("uploads a shop image as multipart form data", async () => {
    const { api, calls } = apiWith(() => jsonResponse({ item: ITEM }))
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })

    await expect(api.uploadShopItemImage("card-gift", file)).resolves.toEqual({
      item: ITEM,
    })

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/shop/items/card-gift/image",
    )
    expect(calls[0]?.init.method).toBe("POST")
    expect(headersOf(calls[0]!.init)).toEqual({
      Authorization: "Bearer token-abc",
    })
    const form = calls[0]?.init.body
    expect(form).toBeInstanceOf(FormData)
    expect((form as FormData).get("file")).toBeInstanceOf(Blob)
  })
})

describe("buddy catalogue", () => {
  const BUDDY = {
    id: "nova",
    name: "Nova",
    nameZh: "诺娃",
    color: "#7059dc",
    pale: "#eeeafd",
    sortOrder: 1,
    archivedAt: 10,
    stages: {},
  }

  it("reads, creates, patches, orders, archives and restores buddies with version headers", async () => {
    const { api, calls } = apiWith((url) =>
      url.endsWith("/v1/admin/buddies") || url.endsWith("/order")
        ? jsonResponse({ contentVersion: "0.3.1", warnings: [], buddies: [BUDDY] })
        : jsonResponse({ contentVersion: "0.3.1", warnings: [], buddy: BUDDY }),
    )
    const input = { name: "Nova", nameZh: "诺娃", color: "#7059dc", pale: "#eeeafd" }

    await expect(api.listBuddies()).resolves.toMatchObject({ buddies: [BUDDY] })
    await expect(api.getBuddy("nova")).resolves.toMatchObject({ buddy: BUDDY })
    await api.createBuddy(input, "0.3.0")
    await api.updateBuddy("nova", { nameZh: "新星" }, "0.3.1")
    await api.orderBuddies(["nova", "alex"], "0.3.1")
    await api.setBuddyArchived("nova", true, "0.3.1")
    await api.setBuddyArchived("nova", false, "0.3.1")

    expect(calls.map((call) => `${call.init.method ?? "GET"} ${call.url}`)).toEqual([
      "GET https://api.test/v1/admin/buddies",
      "GET https://api.test/v1/admin/buddies/nova",
      "POST https://api.test/v1/admin/buddies",
      "PATCH https://api.test/v1/admin/buddies/nova",
      "PUT https://api.test/v1/admin/buddies/order",
      "POST https://api.test/v1/admin/buddies/nova/archive",
      "POST https://api.test/v1/admin/buddies/nova/restore",
    ])
    expect(headersOf(calls[2]!.init)["If-Match"]).toBe('"0.3.0"')
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual(input)
    expect(headersOf(calls[4]!.init)["If-Match"]).toBe('"0.3.1"')
    expect(JSON.parse(String(calls[4]?.init.body))).toEqual({ ids: ["nova", "alex"] })
  })

  it("uploads and removes stage images with multipart and If-Match", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.1", warnings: [], buddy: BUDDY }),
    )
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })

    await api.uploadBuddyStageImage("nova", "egg", file, "0.3.0")
    await api.removeBuddyStageImage("nova", "egg", "0.3.1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/buddies/nova/stages/egg/image",
    )
    expect(calls[0]?.init.method).toBe("POST")
    expect(headersOf(calls[0]!.init)).toMatchObject({
      Authorization: "Bearer token-abc",
      "If-Match": '"0.3.0"',
    })
    expect(calls[0]?.init.body).toBeInstanceOf(FormData)
    expect(calls[1]?.url).toBe(
      "https://api.test/v1/admin/buddies/nova/stages/egg/image",
    )
    expect(calls[1]?.init.method).toBe("DELETE")
    expect(headersOf(calls[1]!.init)["If-Match"]).toBe('"0.3.1"')
  })
})

describe("badge content overrides", () => {
  const BADGE = {
    id: "collection.bronze",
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
  }

  it("lists, reads, patches and clears badge copy with version headers", async () => {
    const { api, calls } = apiWith((url) =>
      url.endsWith("/v1/admin/badges")
        ? jsonResponse({ contentVersion: "0.3.0", badges: [BADGE] })
        : jsonResponse({ contentVersion: "0.3.1", warnings: [], badge: BADGE }),
    )
    const copy = {
      nameEn: "Star Reader",
      nameZh: "阅读之星",
      descriptionEn: "Read 10 words.",
      descriptionZh: "读 10 个单词。",
    }

    await expect(api.listBadges()).resolves.toMatchObject({ badges: [BADGE] })
    await expect(api.getBadge("collection.bronze")).resolves.toMatchObject({
      badge: BADGE,
    })
    await api.updateBadgeCopy("collection.bronze", copy, "0.3.0")
    await api.updateBadgeCopy("collection.bronze", null, "0.3.1")

    expect(calls.map((call) => `${call.init.method ?? "GET"} ${call.url}`)).toEqual([
      "GET https://api.test/v1/admin/badges",
      "GET https://api.test/v1/admin/badges/collection.bronze",
      "PATCH https://api.test/v1/admin/badges/collection.bronze",
      "PATCH https://api.test/v1/admin/badges/collection.bronze",
    ])
    expect(headersOf(calls[2]!.init)["If-Match"]).toBe('"0.3.0"')
    expect(JSON.parse(String(calls[2]?.init.body))).toEqual(copy)
    expect(JSON.parse(String(calls[3]?.init.body))).toEqual({
      nameEn: "",
      nameZh: "",
      descriptionEn: "",
      descriptionZh: "",
    })
  })

  it("uploads and removes badge images with multipart and If-Match", async () => {
    const { api, calls } = apiWith(() =>
      jsonResponse({ contentVersion: "0.3.1", warnings: [], badge: BADGE }),
    )
    const file = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })

    await api.uploadBadgeImage("topic.forest", file, "0.3.0")
    await api.removeBadgeImage("topic.forest", "0.3.1")

    expect(calls[0]?.url).toBe(
      "https://api.test/v1/admin/badges/topic.forest/image",
    )
    expect(calls[0]?.init.method).toBe("POST")
    expect(headersOf(calls[0]!.init)["If-Match"]).toBe('"0.3.0"')
    expect(calls[0]?.init.body).toBeInstanceOf(FormData)
    expect(calls[1]?.init.method).toBe("DELETE")
    expect(headersOf(calls[1]!.init)["If-Match"]).toBe('"0.3.1"')
  })
})

describe("errors the screen acts on", () => {
  it("carries the conflict code from a stale version", async () => {
    const { api } = apiWith(() =>
      jsonResponse(
        { error: { code: "conflict", message: "Content changed." } },
        409,
      ),
    )

    const error: unknown = await api
      .updateTopic("craft-build", { title: "x" }, "0.3.0")
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AdminRequestError)
    expect(error).toMatchObject({ status: 409, code: "conflict" })
  })

  it("carries the issue list from a validation rejection", async () => {
    const { api } = apiWith(() =>
      jsonResponse(
        {
          error: {
            code: "validation_failed",
            message: "The change has problems.",
            issues: ["title-required"],
          },
        },
        422,
      ),
    )

    const error = (await api
      .createTopic(TOPIC, "0.3.0")
      .catch((caught: unknown) => caught)) as AdminRequestError

    expect(error).toMatchObject({ status: 422, code: "validation_failed" })
    expect(error.issues).toEqual(["title-required"])
  })

  it("reports a server it could not reach as status 0", async () => {
    const request = (async () => {
      throw new TypeError("fetch failed")
    }) as typeof fetch
    const api = createAdminApi("https://api.test", "token-abc", request)

    await expect(api.snapshot()).rejects.toMatchObject({ status: 0 })
  })
})
