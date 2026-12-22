import { describe, expect, it } from "vitest"

import { validateContent } from "../../shared/content/validate"

import {
  ContentUnavailableError,
  contentEtag,
  ifNoneMatchMatches,
  toContentBundle,
  type AvatarRow,
  type AvatarStageRow,
  type ContentRows,
  type MetaRow,
  type PackRow,
  type PackWordRow,
  type TopicRow,
  type WordRow,
} from "../content"

const META: MetaRow = {
  schema_version: 1,
  dataset: "dev",
  content_version: "0.3.0",
}

function topic(
  id: string,
  sortOrder: number,
  archivedAt: number | null = null,
  status: "draft" | "active" = "active",
): TopicRow {
  return {
    id,
    title: id,
    title_zh: id,
    icon: "🔤",
    description: `${id} description`,
    description_zh: `${id} 描述`,
    sort_order: sortOrder,
    archived_at: archivedAt,
    status,
  }
}

function pack(
  id: string,
  topicId: string,
  sortOrder: number,
  archivedAt: number | null = null,
): PackRow {
  return {
    id,
    topic_id: topicId,
    title: id,
    title_zh: id,
    sort_order: sortOrder,
    archived_at: archivedAt,
  }
}

function word(
  id: string,
  overrides: Partial<WordRow> = {},
): WordRow {
  return {
    id,
    text: id,
    phonetic: `/${id}/`,
    part_of_speech: "noun",
    meaning_en: `meaning of ${id}`,
    meaning_zh: `${id} 的意思`,
    definition_en: `definition of ${id}`,
    definition_zh: `${id} 的解释`,
    examples: JSON.stringify([
      { en: `I see a ${id}.`, zh: `我看见一个${id}。` },
    ]),
    image: null,
    emoji: null,
    level: 1,
    tags: "[]",
    archived_at: null,
    ...overrides,
  }
}

function membership(packId: string, wordId: string, position: number): PackWordRow {
  return { pack_id: packId, word_id: wordId, position }
}

const AVATARS: AvatarRow[] = [
  {
    id: "luma",
    name: "Luma",
    name_zh: "露玛",
    color: "#7059dc",
    pale: "#eeeafd",
    sort_order: 2,
    archived_at: null,
  },
  {
    id: "alex",
    name: "Alex",
    name_zh: "亚历克斯",
    color: "#000000",
    pale: "#ffffff",
    sort_order: 1,
    archived_at: null,
  },
]

const STAGES: AvatarStageRow[] = [
  { avatar_id: "luma", stage: "egg", file: "luma-egg.webp" },
  { avatar_id: "luma", stage: "hatchling", file: "luma-hatchling.webp" },
  { avatar_id: "luma", stage: "juvenile", file: "luma-juvenile.webp" },
  { avatar_id: "luma", stage: "adult", file: "luma-adult.webp" },
  { avatar_id: "luma", stage: "legendary", file: "luma-legendary.webp" },
]

function rows(overrides: Partial<ContentRows> = {}): ContentRows {
  return {
    meta: META,
    // Served out of order and with an archived row.
    topics: [topic("t2", 2), topic("t3", 3, 1), topic("t1", 1)],
    packs: [
      pack("p2", "t1", 2),
      pack("p1", "t1", 1),
      pack("p3", "t2", 1),
      pack("p-archived", "t1", 3, 1),
      pack("p-under-archived-topic", "t3", 1),
    ],
    words: [
      word("w4"),
      word("w1", {
        image: "https://images.example.test/w1.webp",
        emoji: "🅰️",
        level: 2,
        tags: JSON.stringify(["abstract"]),
        examples: JSON.stringify([
          { en: "One example.", zh: "一个例子。" },
          { en: "Another example.", zh: "另一个例子。" },
        ]),
      }),
      word("w3"),
      word("w2"),
      word("w-archived", { archived_at: 1 }),
      word("w-unserved"),
    ],
    packWords: [
      // Deliberately out of position order.
      membership("p1", "w2", 2),
      membership("p1", "w1", 1),
      membership("p2", "w3", 1),
      membership("p3", "w3", 1),
      membership("p3", "w4", 2),
      membership("p-archived", "w1", 1),
      membership("p-under-archived-topic", "w2", 1),
      membership("p1", "w-archived", 3),
    ],
    avatars: AVATARS,
    avatarStages: STAGES,
    badgeOverrides: [],
    ...overrides,
  }
}

describe("toContentBundle", () => {
  it("maps the meta row", () => {
    expect(toContentBundle(rows()).meta).toEqual({
      schemaVersion: 1,
      dataset: "dev",
      contentVersion: "0.3.0",
    })
  })

  it("coerces an unexpected dataset to dev rather than serving unknown states", () => {
    const bundle = toContentBundle(
      rows({ meta: { ...META, dataset: "staging" } }),
    )

    expect(bundle.meta.dataset).toBe("dev")
  })

  it("throws when the meta row is missing", () => {
    expect(() => toContentBundle(rows({ meta: null }))).toThrow(
      ContentUnavailableError,
    )
  })

  it("serves active topics sorted by sort_order", () => {
    const bundle = toContentBundle(rows())

    expect(bundle.topics.map((item) => item.id)).toEqual(["t1", "t2"])
  })

  it("omits draft topics, their packs, memberships and draft-only words", () => {
    const base = rows()
    const bundle = toContentBundle({
      ...base,
      topics: [...base.topics, topic("td", 4, null, "draft")],
      packs: [...base.packs, pack("pd", "td", 1)],
      words: [
        ...base.words,
        word("wd", {
          phonetic: null,
          part_of_speech: null,
          meaning_en: null,
          meaning_zh: null,
          definition_en: null,
          definition_zh: null,
          examples: null,
          emoji: null,
          tags: null,
        }),
      ],
      packWords: [
        ...base.packWords,
        membership("pd", "wd", 1),
        // A live word also listed in a draft pack gains no draft topic.
        membership("pd", "w1", 2),
      ],
    })

    expect(bundle.topics.map((item) => item.id)).toEqual(["t1", "t2"])
    expect(bundle.packs.map((item) => item.id)).toEqual(["p1", "p2", "p3"])
    expect(bundle.words.map((item) => item.id)).toEqual(["w1", "w2", "w3", "w4"])
    expect(bundle.words.find((item) => item.id === "w1")?.topicIds).toEqual(["t1"])
  })

  it("omits archived packs and packs under an archived topic", () => {
    const bundle = toContentBundle(rows())

    expect(bundle.packs.map((item) => item.id)).toEqual(["p1", "p2", "p3"])
  })

  it("drops an archived pack's duplicate membership before validation", () => {
    // p1 and p-archived both list w1 in t1; only p1 is live.
    const bundle = toContentBundle(rows())

    expect(
      validateContent(bundle).filter(
        (issue) => issue.code === "topic-duplicate-word",
      ),
    ).toEqual([])
  })

  it("orders a pack's words by position, not by id or insertion", () => {
    const bundle = toContentBundle(rows())
    const p1 = bundle.packs.find((item) => item.id === "p1")

    expect(p1?.wordIds).toEqual(["w1", "w2"])
  })

  it("derives a word's topics from its active pack memberships", () => {
    const bundle = toContentBundle(rows())
    const byId = new Map(bundle.words.map((item) => [item.id, item]))

    expect(byId.get("w1")?.topicIds).toEqual(["t1"])
    // Topic sort order first, then pack order — even when p3 is read first.
    expect(byId.get("w3")?.topicIds).toEqual(["t1", "t2"])
    expect(byId.get("w4")?.topicIds).toEqual(["t2"])
  })

  it("omits archived words and words with no active membership", () => {
    const bundle = toContentBundle(rows())

    expect(bundle.words.map((item) => item.id)).toEqual(["w1", "w2", "w3", "w4"])
  })

  it("maps every word column, parsing examples and tags as JSON", () => {
    const bundle = toContentBundle(rows())
    const w1 = bundle.words.find((item) => item.id === "w1")

    expect(w1).toEqual({
      id: "w1",
      text: "w1",
      phonetic: "/w1/",
      partOfSpeech: "noun",
      meaningEn: "meaning of w1",
      meaningZh: "w1 的意思",
      definitionEn: "definition of w1",
      definitionZh: "w1 的解释",
      examples: [
        { en: "One example.", zh: "一个例子。" },
        { en: "Another example.", zh: "另一个例子。" },
      ],
      image: "https://images.example.test/w1.webp",
      emoji: "🅰️",
      level: 2,
      tags: ["abstract"],
      topicIds: ["t1"],
    })
  })

  it("keeps a null image and omits an absent emoji", () => {
    const bundle = toContentBundle(rows())
    const w2 = bundle.words.find((item) => item.id === "w2")

    expect(w2?.image).toBeNull()
    expect(w2).not.toHaveProperty("emoji")
  })

  it("throws when a served word's examples are not a JSON array", () => {
    expect(() =>
      toContentBundle(
        rows({
          words: [word("w1", { examples: "not json" })],
        }),
      ),
    ).toThrow(ContentUnavailableError)
  })

  it("throws when tags are not a JSON array", () => {
    expect(() =>
      toContentBundle(
        rows({
          words: [word("w1", { tags: "{}" })],
        }),
      ),
    ).toThrow(ContentUnavailableError)
  })

  it("serves avatars in sort order with the stages the client knows", () => {
    const bundle = toContentBundle(rows())

    expect(bundle.avatars.map((item) => item.id)).toEqual(["alex", "luma"])
    expect(bundle.avatars[1]?.archivedAt).toBeNull()
    expect(bundle.avatars[1]?.stages).toEqual({
      egg: "luma-egg.webp",
      hatchling: "luma-hatchling.webp",
      juvenile: "luma-juvenile.webp",
      adult: "luma-adult.webp",
      legendary: "luma-legendary.webp",
    })
  })

  it("maps badge content overrides sorted by badge id", () => {
    const bundle = toContentBundle(
      rows({
        badgeOverrides: [
          {
            badge_id: "topic.t1",
            name_en: "Forest Champion",
            name_zh: "森林冠军",
            description_en: "Complete the forest.",
            description_zh: "完成森林。",
            image_url: "https://api.test/v1/badge-images/topic.t1/a.png",
            updated_at: 22,
          },
          {
            badge_id: "collection.bronze",
            name_en: "Star Reader",
            name_zh: "阅读之星",
            description_en: "Read 10 words.",
            description_zh: "读 10 个单词。",
            image_url: null,
            updated_at: 11,
          },
        ],
      }),
    )

    expect(bundle.badgeOverrides?.map((entry) => entry.badgeId)).toEqual([
      "collection.bronze",
      "topic.t1",
    ])
    expect(bundle.badgeOverrides?.[1]).toEqual({
      badgeId: "topic.t1",
      nameEn: "Forest Champion",
      nameZh: "森林冠军",
      descriptionEn: "Complete the forest.",
      descriptionZh: "完成森林。",
      imageUrl: "https://api.test/v1/badge-images/topic.t1/a.png",
      updatedAt: 22,
    })
  })

  it("keeps an archived avatar in the catalogue with its archived state", () => {
    const bundle = toContentBundle(
      rows({
        avatars: [
          ...AVATARS,
          {
            id: "retired",
            name: "Retired",
            name_zh: "退休",
            color: "#7059dc",
            pale: "#eeeafd",
            sort_order: 3,
            archived_at: 1234,
          },
        ],
        avatarStages: [
          ...STAGES,
          { avatar_id: "retired", stage: "egg", file: "retired-egg.webp" },
        ],
      }),
    )

    expect(bundle.avatars.find((item) => item.id === "retired")).toMatchObject({
      archivedAt: 1234,
      stages: { egg: "retired-egg.webp" },
    })
  })
})

describe("contentEtag", () => {
  it("quotes the content version as a strong tag", () => {
    expect(contentEtag("0.3.0")).toBe('"0.3.0"')
  })
})

describe("ifNoneMatchMatches", () => {
  const etag = contentEtag("0.3.0")

  it("matches an absent header never", () => {
    expect(ifNoneMatchMatches(undefined, etag)).toBe(false)
  })

  it("matches the exact tag", () => {
    expect(ifNoneMatchMatches('"0.3.0"', etag)).toBe(true)
  })

  it("matches one tag in a comma-separated list", () => {
    expect(ifNoneMatchMatches('"0.2.0", "0.3.0"', etag)).toBe(true)
  })

  it("matches a wildcard", () => {
    expect(ifNoneMatchMatches("*", etag)).toBe(true)
  })

  it("does not match a stale tag", () => {
    expect(ifNoneMatchMatches('"0.2.0"', etag)).toBe(false)
  })

  it("does not match a weak tag", () => {
    expect(ifNoneMatchMatches('W/"0.3.0"', etag)).toBe(false)
  })
})
