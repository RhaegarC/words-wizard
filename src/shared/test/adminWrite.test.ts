import { describe, expect, it } from "vitest"

import {
  MAX_EXAMPLES,
  MAX_MEMBERSHIP,
  MAX_TAGS,
  bumpContentVersion,
  checkProposal,
  headwordTaken,
  packIdFor,
  parseMembership,
  parsePackCreate,
  parsePackOrder,
  parsePackPatch,
  parseTopicCreate,
  parseTopicOrder,
  parseTopicPatch,
  parseWordCreate,
  parseWordPatch,
  slugify,
  topicIdFor,
  wordIdFor,
} from "../adminWrite"
import { STAGE_IDS } from "../types"
import type { ContentBundle } from "../content/types"

const TOPIC = {
  title: "Craft & Build",
  titleZh: "手工与建造",
  icon: "🔨",
  description: "Make things with your hands.",
  descriptionZh: "用双手做东西。",
}

function avatars(): ContentBundle["avatars"] {
  return Array.from({ length: 8 }, (_, index) => ({
    id: `avatar-${index}`,
    name: `Avatar ${index}`,
    nameZh: `伙伴 ${index}`,
    color: "#7059dc",
    pale: "#eeeafd",
    archivedAt: null,
    stages: Object.fromEntries(
      STAGE_IDS.map((stage) => [stage, `${index}-${stage}.png`]),
    ) as ContentBundle["avatars"][number]["stages"],
  }))
}

function bundle(
  overrides: Partial<Pick<ContentBundle, "topics" | "packs" | "words">> = {},
): ContentBundle {
  return {
    meta: { schemaVersion: 1, dataset: "dev", contentVersion: "0.3.0" },
    topics: [],
    packs: [],
    words: [],
    avatars: avatars(),
    ...overrides,
  }
}

describe("slugify", () => {
  it("lowercases and joins words with a single dash", () => {
    expect(slugify("Craft & Build")).toBe("craft-build")
    expect(slugify("Hello,   World!")).toBe("hello-world")
  })

  it("folds diacritics before slugging", () => {
    expect(slugify("Café au lait")).toBe("cafe-au-lait")
  })

  it("returns an empty slug for input with no Latin letters or digits", () => {
    expect(slugify("手工与建造")).toBe("")
    expect(slugify("---")).toBe("")
  })

  it("caps the length and never ends with a dash", () => {
    const slug = slugify(`${"a".repeat(40)} b`)

    expect(slug.length).toBe(40)
    expect(slug.endsWith("-")).toBe(false)
  })
})

describe("generated ids", () => {
  it("uses the title slug when it is free", () => {
    expect(topicIdFor("Craft & Build", new Set())).toBe("craft-build")
  })

  it("suffixes a collision from 2 upwards", () => {
    expect(topicIdFor("Craft & Build", new Set(["craft-build"]))).toBe(
      "craft-build-2",
    )
    expect(
      topicIdFor("Craft & Build", new Set(["craft-build", "craft-build-2"])),
    ).toBe("craft-build-3")
  })

  it("falls back to a numbered id for non-Latin titles", () => {
    expect(topicIdFor("手工与建造", new Set())).toBe("topic-1")
    expect(topicIdFor("手工与建造", new Set(["topic-1"]))).toBe("topic-2")
  })

  it("numbers packs from 1 and reuses the smallest free number", () => {
    expect(packIdFor("craft-build", new Set())).toBe("craft-build-1")
    expect(
      packIdFor("craft-build", new Set(["craft-build-1", "craft-build-3"])),
    ).toBe("craft-build-2")
  })

  it("counts archived ids, because the caller passes every row", () => {
    expect(packIdFor("craft-build", new Set(["craft-build-1"]))).toBe(
      "craft-build-2",
    )
  })
})

describe("content version", () => {
  it("bumps the patch component", () => {
    expect(bumpContentVersion("0.3.0")).toBe("0.3.1")
    expect(bumpContentVersion("1.9.9")).toBe("1.9.10")
  })

  it("falls back to a valid starting version for a malformed value", () => {
    expect(bumpContentVersion("draft")).toBe("0.0.1")
    expect(bumpContentVersion("1.2")).toBe("0.0.1")
  })
})

describe("topic request rules", () => {
  it("accepts and trims a complete create body", () => {
    const parsed = parseTopicCreate({ ...TOPIC, title: "  Craft & Build  " })

    expect(parsed).toEqual({
      ok: true,
      value: { ...TOPIC, title: "Craft & Build" },
    })
  })

  it("accepts optional import words and trims each token", () => {
    expect(
      parseTopicCreate({ ...TOPIC, words: [" apple ", "banana"] }),
    ).toEqual({
      ok: true,
      value: { ...TOPIC, words: ["apple", "banana"] },
    })

    const parsed = parseTopicCreate({ ...TOPIC, words: [] })
    expect(parsed).toEqual({ ok: true, value: { ...TOPIC, words: [] } })
  })

  it("accepts an optional pack size and omits it when absent", () => {
    expect(parseTopicCreate({ ...TOPIC, packSize: 20 })).toEqual({
      ok: true,
      value: { ...TOPIC, packSize: 20 },
    })
    expect(parseTopicCreate({ ...TOPIC })).toEqual({
      ok: true,
      value: { ...TOPIC },
    })
    expect(
      parseTopicCreate({ ...TOPIC, words: ["apple"], packSize: 5 }),
    ).toEqual({
      ok: true,
      value: { ...TOPIC, words: ["apple"], packSize: 5 },
    })
  })

  it("rejects pack sizes outside 5..20 or the wrong shape", () => {
    for (const packSize of [4, 21, 5.5, "10", null, true]) {
      const parsed = parseTopicCreate({ ...TOPIC, packSize })

      expect(parsed.ok, String(packSize)).toBe(false)
      expect(parsed.ok === false && parsed.issues).toContain("invalid-pack-size")
    }
  })

  it("rejects malformed import words", () => {
    for (const words of [
      "apple banana",
      [1],
      [""],
      ["   "],
      Array.from({ length: 501 }, () => "word"),
    ]) {
      const parsed = parseTopicCreate({ ...TOPIC, words })

      expect(parsed.ok, JSON.stringify(words).slice(0, 30)).toBe(false)
      expect(parsed.ok === false && parsed.issues).toContain("invalid-words")
    }
  })

  it("rejects an unknown field", () => {
    const parsed = parseTopicCreate({ ...TOPIC, id: "chosen-by-client" })

    expect(parsed.ok).toBe(false)
    expect(parsed.ok === false && parsed.issues).toContain("unknown-field")
  })

  it("rejects every required field when it is missing or blank", () => {
    for (const field of [
      "title",
      "titleZh",
      "icon",
      "description",
      "descriptionZh",
    ] as const) {
      const parsed = parseTopicCreate({ ...TOPIC, [field]: "   " })

      expect(parsed.ok, field).toBe(false)
    }
  })

  it("rejects a body that is not an object", () => {
    expect(parseTopicCreate([])).toEqual({
      ok: false,
      issues: ["invalid-payload"],
    })
  })

  it("accepts a partial edit and rejects an empty one", () => {
    expect(parseTopicPatch({ title: "Renamed" })).toEqual({
      ok: true,
      value: { title: "Renamed" },
    })
    expect(parseTopicPatch({})).toEqual({
      ok: false,
      issues: ["empty-patch"],
    })
  })

  it("rejects the generated id in an edit body", () => {
    const parsed = parseTopicPatch({ id: "craft-build" })

    expect(parsed.ok).toBe(false)
    expect(parsed.ok === false && parsed.issues).toContain("unknown-field")
  })
})

describe("pack request rules", () => {
  it("requires a topic id and both titles", () => {
    expect(
      parsePackCreate({
        topicId: "craft-build",
        title: "My Workshop",
        titleZh: "我的工坊",
      }),
    ).toEqual({
      ok: true,
      value: {
        topicId: "craft-build",
        title: "My Workshop",
        titleZh: "我的工坊",
      },
    })

    expect(
      parsePackCreate({ title: "My Workshop", titleZh: "我的工坊" }).ok,
    ).toBe(false)
  })

  it("keeps the topic immutable in an edit", () => {
    const parsed = parsePackPatch({
      topicId: "another-topic",
      title: "Renamed",
    })

    expect(parsed.ok).toBe(false)
    expect(parsed.ok === false && parsed.issues).toContain("unknown-field")
  })

  it("accepts a title-only edit", () => {
    expect(parsePackPatch({ titleZh: "新标题" })).toEqual({
      ok: true,
      value: { titleZh: "新标题" },
    })
  })
})

describe("order request rules", () => {
  it("accepts a list of ids", () => {
    expect(parseTopicOrder({ ids: ["b", "a"] })).toEqual({
      ok: true,
      value: { ids: ["b", "a"] },
    })
  })

  it("rejects a duplicate or non-string id", () => {
    const duplicate = parseTopicOrder({ ids: ["a", "a"] })

    expect(duplicate.ok).toBe(false)
    expect(duplicate.ok === false && duplicate.issues).toContain("duplicate-id")
    expect(parseTopicOrder({ ids: ["a", 2] }).ok).toBe(false)
  })

  it("requires the topic for a pack order", () => {
    expect(
      parsePackOrder({ topicId: "craft-build", ids: ["p-2", "p-1"] }),
    ).toEqual({
      ok: true,
      value: { topicId: "craft-build", ids: ["p-2", "p-1"] },
    })
    expect(parsePackOrder({ ids: ["p-1"] }).ok).toBe(false)
  })
})

const WORD = {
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

describe("word ids", () => {
  it("prefixes the headword slug with w-", () => {
    expect(wordIdFor("Brave", new Set())).toBe("w-brave")
    expect(wordIdFor("ice cream", new Set())).toBe("w-ice-cream")
  })

  it("suffixes a collision from 2 upwards", () => {
    expect(wordIdFor("Brave", new Set(["w-brave"]))).toBe("w-brave-2")
    expect(wordIdFor("Brave", new Set(["w-brave", "w-brave-2"]))).toBe(
      "w-brave-3",
    )
  })

  it("falls back to a numbered id for a non-Latin headword", () => {
    expect(wordIdFor("勇敢", new Set())).toBe("w-1")
    expect(wordIdFor("勇敢", new Set(["w-1"]))).toBe("w-2")
  })
})

describe("headword uniqueness", () => {
  const words = [
    { id: "w-brave", text: "Brave" },
    { id: "w-old", text: "Old" },
  ]

  it("matches case-insensitively and trims the candidate", () => {
    expect(headwordTaken(words, "brave")).toBe("w-brave")
    expect(headwordTaken(words, "  BRAVE  ")).toBe("w-brave")
  })

  it("matches phrases case-insensitively with collapsed spaces", () => {
    const phraseWords = [
      { id: "w-new-zealand", text: "New Zealand" },
      { id: "w-eiffel-tower", text: "Eiffel Tower" },
    ]

    expect(headwordTaken(phraseWords, "new   zealand")).toBe("w-new-zealand")
    expect(headwordTaken(phraseWords, "  New  Zealand ")).toBe("w-new-zealand")
    expect(headwordTaken(phraseWords, "eiffel tower")).toBe("w-eiffel-tower")
  })

  it("returns null when the headword is free", () => {
    expect(headwordTaken(words, "kind")).toBeNull()
  })

  it("skips the row being edited", () => {
    expect(headwordTaken(words, "Brave", "w-brave")).toBeNull()
  })

  it("sees an archived row because the caller passes every row", () => {
    expect(headwordTaken([{ id: "w-old", text: "Old" }], "old")).toBe("w-old")
  })
})

describe("word request rules", () => {
  it("accepts and trims a complete create body", () => {
    expect(parseWordCreate({ ...WORD, text: "  brave  " })).toEqual({
      ok: true,
      value: { ...WORD, text: "brave" },
    })
  })

  it("accepts a phrase headword and preserves its typed casing", () => {
    expect(parseWordCreate({ ...WORD, text: "  New   Zealand  " })).toEqual({
      ok: true,
      value: { ...WORD, text: "New Zealand" },
    })
  })

  it("rejects a headword that breaks the phrase shape", () => {
    for (const text of [
      "New Zealand 2",
      "One Two Three Four Five Six",
      "ice--cream",
      "ice cream?",
    ]) {
      const parsed = parseWordCreate({ ...WORD, text })

      expect(parsed.ok, text).toBe(false)
      expect(parsed.ok === false && parsed.issues).toContain("invalid-headword")
    }
  })

  it("normalises and validates a phrase in a partial edit", () => {
    expect(parseWordPatch({ text: "  Eiffel   Tower " })).toEqual({
      ok: true,
      value: { text: "Eiffel Tower" },
    })
    expect(parseWordPatch({ text: "Eiffel Tower!" })).toEqual({
      ok: false,
      issues: ["invalid-headword"],
    })
  })

  it("accepts a create with an optional pack", () => {
    expect(parseWordCreate({ ...WORD, packId: "craft-build-1" })).toEqual({
      ok: true,
      value: { ...WORD, packId: "craft-build-1" },
    })
  })

  it("rejects the id and the image, which only the server writes", () => {
    for (const field of ["id", "image"]) {
      const parsed = parseWordCreate({ ...WORD, [field]: "x" })

      expect(parsed.ok, field).toBe(false)
      expect(parsed.ok === false && parsed.issues).toContain("unknown-field")
    }
  })

  it("rejects every required text field when it is blank", () => {
    for (const field of [
      "text",
      "phonetic",
      "partOfSpeech",
      "meaningEn",
      "meaningZh",
      "definitionEn",
      "definitionZh",
    ] as const) {
      const parsed = parseWordCreate({ ...WORD, [field]: "   " })

      expect(parsed.ok, field).toBe(false)
    }
  })

  it("requires at least one paired example and caps the count", () => {
    expect(parseWordCreate({ ...WORD, examples: [] }).ok).toBe(false)
    expect(
      parseWordCreate({
        ...WORD,
        examples: Array.from({ length: MAX_EXAMPLES + 1 }, () => ({
          en: "One.",
          zh: "一。",
        })),
      }).ok,
    ).toBe(false)
  })

  it("rejects an example missing either language", () => {
    expect(
      parseWordCreate({ ...WORD, examples: [{ en: "One.", zh: " " }] }).ok,
    ).toBe(false)
    expect(
      parseWordCreate({ ...WORD, examples: [{ en: "One." }] }).ok,
    ).toBe(false)
  })

  it("accepts only level 1, 2, or 3", () => {
    for (const level of [0, 4, 2.5, "2", null]) {
      expect(parseWordCreate({ ...WORD, level }).ok, String(level)).toBe(false)
    }

    for (const level of [1, 2, 3]) {
      expect(parseWordCreate({ ...WORD, level }).ok, String(level)).toBe(true)
    }
  })

  it("trims, deduplicates, and caps the tags", () => {
    expect(parseWordCreate({ ...WORD, tags: [" abstract ", "abstract"] })).toEqual({
      ok: true,
      value: { ...WORD, tags: ["abstract"] },
    })
    expect(
      parseWordCreate({
        ...WORD,
        tags: Array.from({ length: MAX_TAGS + 1 }, (_, index) => `tag-${index}`),
      }).ok,
    ).toBe(false)
    expect(parseWordCreate({ ...WORD, tags: [1] }).ok).toBe(false)
  })

  it("treats a blank or absent emoji as null and caps its length", () => {
    expect(parseWordCreate({ ...WORD, emoji: "  " })).toEqual({
      ok: true,
      value: { ...WORD, emoji: null },
    })
    expect(parseWordCreate({ ...WORD, emoji: null })).toEqual({
      ok: true,
      value: { ...WORD, emoji: null },
    })
    expect(parseWordCreate({ ...WORD, emoji: "😀".repeat(20) }).ok).toBe(false)
  })

  it("accepts a partial edit and rejects an empty one", () => {
    expect(parseWordPatch({ meaningZh: "勇敢的。" })).toEqual({
      ok: true,
      value: { meaningZh: "勇敢的。" },
    })
    expect(parseWordPatch({})).toEqual({
      ok: false,
      issues: ["empty-patch"],
    })
  })

  it("keeps pack, id, and image out of an edit", () => {
    for (const field of ["packId", "id", "image"]) {
      const parsed = parseWordPatch({ [field]: "x" })

      expect(parsed.ok, field).toBe(false)
      expect(parsed.ok === false && parsed.issues).toContain("unknown-field")
    }
  })

  it("rejects a non-object body", () => {
    expect(parseWordCreate(null)).toEqual({
      ok: false,
      issues: ["invalid-payload"],
    })
  })
})

describe("membership request rules", () => {
  it("accepts an ordered list and an empty one", () => {
    expect(parseMembership({ ids: ["w-b", "w-a"] })).toEqual({
      ok: true,
      value: { ids: ["w-b", "w-a"] },
    })
    expect(parseMembership({ ids: [] })).toEqual({ ok: true, value: { ids: [] } })
  })

  it("rejects a duplicate id", () => {
    const parsed = parseMembership({ ids: ["w-a", "w-a"] })

    expect(parsed.ok).toBe(false)
    expect(parsed.ok === false && parsed.issues).toContain("duplicate-id")
  })

  it("rejects a non-string id and an unknown field", () => {
    expect(parseMembership({ ids: ["w-a", 2] }).ok).toBe(false)
    expect(parseMembership({ ids: [], position: 1 }).ok).toBe(false)
  })

  it("caps the list length", () => {
    const parsed = parseMembership({
      ids: Array.from({ length: MAX_MEMBERSHIP + 1 }, (_, index) => `w-${index}`),
    })

    expect(parsed.ok).toBe(false)
    expect(parsed.ok === false && parsed.issues).toContain("list-too-long")
  })

  it("rejects a body that is not an object", () => {
    expect(parseMembership([])).toEqual({
      ok: false,
      issues: ["invalid-payload"],
    })
  })
})

describe("checkProposal", () => {
  it("downgrades an empty topic and an empty pack to warnings", () => {
    const result = checkProposal(
      bundle({
        topics: [
          {
            id: "craft-build",
            title: "Craft & Build",
            titleZh: "手工与建造",
            icon: "🔨",
            description: "d",
            descriptionZh: "d",
            sortOrder: 1,
          },
        ],
        packs: [
          {
            id: "craft-build-1",
            topicId: "craft-build",
            title: "My Workshop",
            titleZh: "我的工坊",
            wordIds: [],
            order: 1,
          },
        ],
      }),
    )

    expect(result.errors).toEqual([])
    expect(result.warnings.map((issue) => issue.code)).toContain(
      "pack-no-words",
    )
  })

  it("keeps a structural finding as an error", () => {
    const result = checkProposal(
      bundle({
        packs: [
          {
            id: "orphan-pack",
            topicId: "missing-topic",
            title: "Orphan",
            titleZh: "孤儿",
            wordIds: [],
            order: 1,
          },
        ],
      }),
    )

    expect(result.errors.map((issue) => issue.code)).toContain(
      "pack-topic-ref",
    )
  })
})
