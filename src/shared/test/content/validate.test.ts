import { describe, expect, it } from "vitest"

import {
  STAGE_IDS,
  type Pack,
  type StageId,
  type Topic,
  type Word,
  type WordLevel,
} from "../../types"
import type { Avatar, ContentBundle } from "../../content/types"
import { hasErrors, validateContent } from "../../content/validate"

const WORD_IDS = ["w-alpha", "w-beta", "w-gamma", "w-delta", "w-epsilon"]

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function makeWord(id: string, overrides: Partial<Word> = {}): Word {
  const text = id.slice(2)

  return {
    id,
    text,
    phonetic: `/${text}/`,
    partOfSpeech: "noun",
    meaningEn: `the ${text}`,
    meaningZh: `含义 ${text}`,
    definitionEn: `${capitalise(text)} is a word.`,
    definitionZh: `${text} 是一个词。`,
    examples: [
      { en: `I see a ${text} here.`, zh: `我在这里看到一个${text}。` },
      { en: `We say ${text} again.`, zh: `我们再说一次${text}。` },
    ],
    image: `https://images.example.test/${id}.webp`,
    emoji: "🅰️",
    level: 1,
    tags: ["abstract"],
    topicIds: ["topic-a"],
    ...overrides,
  }
}

/**
 * Two topics, three packs, one word shared between topics — deliberately not
 * the old five-topics/three-packs/twenty-slots shape: the validator no longer
 * knows or cares about counts.
 */
function makeBundle(dataset: "dev" | "final" = "dev"): ContentBundle {
  const words = WORD_IDS.map((id) => makeWord(id))
  words[0].topicIds = ["topic-a", "topic-b"]

  const topics: Topic[] = [
    {
      id: "topic-a",
      title: "Topic A",
      titleZh: "主题 A",
      icon: "🔨",
      description: "Things to make.",
      descriptionZh: "做东西。",
      sortOrder: 1,
    },
    {
      id: "topic-b",
      title: "Topic B",
      titleZh: "主题 B",
      icon: "🌿",
      description: "Things outside.",
      descriptionZh: "外面的东西。",
      sortOrder: 2,
    },
  ]

  const packs: Pack[] = [
    {
      id: "a-1",
      title: "First A",
      titleZh: "第一包 A",
      topicId: "topic-a",
      order: 1,
      wordIds: ["w-alpha", "w-beta"],
    },
    {
      id: "a-2",
      title: "Second A",
      titleZh: "第二包 A",
      topicId: "topic-a",
      order: 2,
      wordIds: ["w-gamma"],
    },
    {
      id: "b-1",
      title: "First B",
      titleZh: "第一包 B",
      topicId: "topic-b",
      order: 1,
      wordIds: ["w-alpha", "w-delta", "w-epsilon"],
    },
  ]

  return {
    meta: { schemaVersion: 1, dataset, contentVersion: "1.0.0" },
    topics,
    packs,
    words,
    avatars: makeAvatars(),
  }
}

function makeAvatars(): Avatar[] {
  return [
    "alex",
    "cody",
    "creeper",
    "malenia",
    "may",
    "radahn",
    "steve",
    "warden",
  ].map((id) => ({
    id,
    name: capitalise(id),
    nameZh: id,
    color: "#7562df",
    pale: "#ded9ff",
    archivedAt: null,
    stages: Object.fromEntries(
      STAGE_IDS.map((stage) => [stage, `art/avatars/${id}-${stage}.webp`]),
    ) as Record<StageId, string>,
  }))
}

function codes(bundle: ContentBundle): string[] {
  return validateContent(bundle, { forbiddenTerms: ["minecraft"] }).map(
    (issue) => issue.code,
  )
}

function pack(bundle: ContentBundle, id: string): Pack {
  const found = bundle.packs.find((candidate) => candidate.id === id)

  if (!found) {
    throw new Error(`Fixture is missing pack ${id}`)
  }

  return found
}

describe("validateContent", () => {
  it("accepts a valid dev bundle", () => {
    expect(validateContent(makeBundle(), { forbiddenTerms: ["minecraft"] })).toEqual([])
  })

  it("accepts a valid final bundle", () => {
    expect(codes(makeBundle("final"))).toEqual([])
  })

  it("accepts a single topic with a single pack and word — no fixed counts", () => {
    const bundle = makeBundle()
    bundle.topics = [bundle.topics[0]]
    bundle.packs = [pack(bundle, "a-1")]
    bundle.words = [bundle.words[0], bundle.words[1]]
    bundle.words[0].topicIds = ["topic-a"]
    bundle.words[1].topicIds = ["topic-a"]

    expect(codes(bundle)).toEqual([])
  })

  it("rejects duplicate ids", () => {
    const bundle = makeBundle()
    bundle.topics.push({ ...bundle.topics[0] })

    expect(codes(bundle)).toEqual(["duplicate-id"])
  })

  it("rejects a headword repeated case-insensitively", () => {
    const bundle = makeBundle()
    bundle.words[1].text = "ALPHA"
    bundle.words[1].examples[0].en = "I see ALPHA here."

    expect(codes(bundle)).toEqual(["word-text-duplicate"])
  })

  it("accepts a phrase headword whose first example contains the phrase", () => {
    const bundle = makeBundle()
    bundle.words[0].text = "New Zealand"
    bundle.words[0].examples = [
      { en: "I want to visit New Zealand.", zh: "我想去新西兰。" },
    ]
    const allowlist = WORD_IDS.map((id) => id.slice(2))
      .filter((text) => text !== "alpha")
      .concat("new zealand")

    expect(
      validateContent(bundle, { forbiddenTerms: [], allowlist }),
    ).toEqual([])
  })

  it("skips the allowlist check for multi-word headwords", () => {
    const bundle = makeBundle()
    bundle.words[0].text = "New Zealand"
    bundle.words[0].examples = [
      { en: "I want to visit New Zealand.", zh: "我想去新西兰。" },
    ]
    const allowlist = WORD_IDS.map((id) => id.slice(2)).filter(
      (text) => text !== "alpha",
    )

    expect(
      validateContent(bundle, { forbiddenTerms: [], allowlist }),
    ).toEqual([])
  })

  it("warns when the first example lacks the exact phrase", () => {
    const bundle = makeBundle()
    bundle.words[0].text = "New Zealand"
    bundle.words[0].examples = [
      { en: "I want to visit the South Island.", zh: "我想去南岛。" },
    ]

    const issues = validateContent(bundle, { forbiddenTerms: [] })
    expect(issues.map((issue) => issue.code)).toEqual(["example-missing-word"])
  })

  it("rejects a headword that breaks the phrase shape", () => {
    const bundle = makeBundle()
    bundle.words[0].text = "New Zealand 2"
    bundle.words[0].examples = [
      { en: "I see New Zealand 2.", zh: "我看到 New Zealand 2。" },
    ]

    const issues = validateContent(bundle, { forbiddenTerms: [] })
    expect(issues.map((issue) => issue.code)).toEqual([
      "word-invalid-headword",
    ])
    expect(issues[0].severity).toBe("error")
  })

  it("detects a duplicate phrase with different case or spacing", () => {
    const bundle = makeBundle()
    bundle.words[0].text = "New Zealand"
    bundle.words[0].examples = [
      { en: "I want to visit New Zealand.", zh: "我想去新西兰。" },
    ]
    bundle.words[1].text = "new   zealand"
    bundle.words[1].examples = [
      { en: "I see new zealand here.", zh: "我在这里看到新西兰。" },
    ]

    expect(codes(bundle)).toEqual(["word-text-duplicate"])
  })

  it("reports an unknown pack word as an error, even in dev", () => {
    const bundle = makeBundle()
    pack(bundle, "a-1").wordIds[0] = "w-missing"

    const issues = validateContent(bundle, { forbiddenTerms: [] })

    expect(issues.map((issue) => issue.code)).toEqual(["pack-word-ref"])
    expect(issues[0].severity).toBe("error")
    expect(issues[0].id).toBe("w-missing")
    expect(issues[0].message).toContain("a-1")
  })

  it("rejects a pack that names an unknown topic", () => {
    const bundle = makeBundle()
    bundle.packs[0].topicId = "topic-missing"

    expect(codes(bundle)).toEqual(["pack-topic-ref"])
  })

  it("rejects a pack that lists the same word twice", () => {
    const bundle = makeBundle()
    pack(bundle, "a-1").wordIds = ["w-alpha", "w-alpha"]

    expect(codes(bundle)).toEqual(["pack-duplicate-word"])
  })

  it("rejects one word in two live packs of the same topic", () => {
    const bundle = makeBundle()
    pack(bundle, "a-2").wordIds = ["w-gamma", "w-alpha"]

    const issues = validateContent(bundle, { forbiddenTerms: [] })

    expect(issues.map((issue) => issue.code)).toEqual(["topic-duplicate-word"])
    expect(issues[0].severity).toBe("error")
    expect(issues[0].message).toContain('"w-alpha"')
    expect(issues[0].message).toContain('"a-1"')
    expect(issues[0].message).toContain('"a-2"')
    expect(issues[0].message).toContain('"topic-a"')
  })

  it("allows the same word in packs of different topics", () => {
    // The fixture already holds w-alpha in a-1 (topic-a) and b-1 (topic-b).
    expect(codes(makeBundle())).toEqual([])
  })

  it("rejects a topic with no pack", () => {
    const bundle = makeBundle()
    bundle.packs = bundle.packs.filter((candidate) => candidate.id !== "b-1")
    bundle.words[0].topicIds = ["topic-a"]

    expect(codes(bundle)).toEqual(["topic-no-packs"])
  })

  it("rejects a pack with no word", () => {
    const bundle = makeBundle()
    pack(bundle, "a-2").wordIds = []

    expect(codes(bundle)).toEqual(["pack-no-words"])
  })

  it("rejects a served word with no topic", () => {
    const bundle = makeBundle()
    bundle.words[4].topicIds = []

    expect(codes(bundle)).toEqual(["word-no-topic"])
  })

  it("rejects a word that names an unknown topic", () => {
    const bundle = makeBundle()
    bundle.words[1].topicIds = ["topic-missing"]

    expect(codes(bundle)).toEqual(["word-topic-ref"])
  })

  it("rejects a level outside 1, 2, or 3", () => {
    const bundle = makeBundle()
    bundle.words[0].level = 4 as WordLevel

    expect(codes(bundle)).toEqual(["bad-level"])
  })

  it("rejects an empty bilingual field", () => {
    const bundle = makeBundle()
    bundle.words[0].meaningZh = " "

    expect(codes(bundle)).toEqual(["word-empty-field"])
  })

  it("rejects an example with only one language", () => {
    const bundle = makeBundle()
    bundle.words[0].examples[0].zh = ""

    expect(codes(bundle)).toEqual(["example-unpaired"])
  })

  it("rejects a word with no examples", () => {
    const bundle = makeBundle()
    bundle.words[0].examples = []

    expect(codes(bundle)).toEqual(["word-no-examples"])
  })

  it("accepts a null image and rejects a relative one", () => {
    const bundle = makeBundle()
    bundle.words[0].image = null

    expect(codes(bundle)).toEqual([])

    bundle.words[0].image = "art/w-alpha.webp"

    expect(codes(bundle)).toEqual(["image-url"])
  })

  it("warns about a first example that omits the word in dev, and errors in final", () => {
    const bundle = makeBundle()
    bundle.words[0].examples[0].en = "Something else entirely."

    const dev = validateContent(bundle, { forbiddenTerms: [] })
    expect(dev.map((issue) => issue.code)).toEqual(["example-missing-word"])
    expect(dev[0].severity).toBe("warning")

    bundle.meta.dataset = "final"

    const final = validateContent(bundle, { forbiddenTerms: [] })
    expect(final.map((issue) => issue.code)).toEqual(["example-missing-word"])
    expect(final[0].severity).toBe("error")
    expect(hasErrors(final)).toBe(true)
  })

  it("warns about a forbidden term in dev and errors in final", () => {
    const bundle = makeBundle()
    pack(bundle, "a-1").title = "Minecraft Builders"

    const dev = validateContent(bundle, { forbiddenTerms: ["minecraft"] })
    expect(dev.map((issue) => issue.code)).toEqual(["forbidden-term"])
    expect(dev[0].severity).toBe("warning")

    bundle.meta.dataset = "final"

    const final = validateContent(bundle, { forbiddenTerms: ["minecraft"] })
    expect(final.map((issue) => issue.code)).toEqual(["forbidden-term"])
    expect(final[0].severity).toBe("error")
  })

  it("checks the Cambridge allowlist only when one is supplied", () => {
    const bundle = makeBundle()
    const allowlist = WORD_IDS.map((id) => id.slice(2)).filter(
      (text) => text !== "epsilon",
    )

    const without = validateContent(bundle, { forbiddenTerms: [] })
    expect(without.map((issue) => issue.code)).not.toContain(
      "word-not-in-allowlist",
    )

    const dev = validateContent(bundle, { forbiddenTerms: [], allowlist })
    expect(dev.map((issue) => issue.code)).toEqual(["word-not-in-allowlist"])
    expect(dev[0].severity).toBe("warning")
    expect(dev[0].id).toBe("w-epsilon")

    bundle.meta.dataset = "final"

    const final = validateContent(bundle, { forbiddenTerms: [], allowlist })
    expect(final[0].severity).toBe("error")
  })

  it("requires an abstract word in every topic and in each pack's final third", () => {
    const bundle = makeBundle()

    for (const word of bundle.words) {
      word.tags = []
    }

    const dev = validateContent(bundle, { forbiddenTerms: [] })

    // Two topics plus three packs.
    expect(dev).toHaveLength(5)
    expect(dev.every((issue) => issue.code === "abstract-word-missing")).toBe(true)
    expect(dev.every((issue) => issue.severity === "warning")).toBe(true)

    bundle.meta.dataset = "final"

    const final = validateContent(bundle, { forbiddenTerms: [] })
    expect(final.every((issue) => issue.severity === "error")).toBe(true)
  })

  it("accepts a variable avatar count when at least one is active", () => {
    const bundle = makeBundle()
    bundle.avatars = [bundle.avatars[0]]

    expect(codes(bundle)).toEqual([])
  })

  it("requires at least one active avatar", () => {
    const bundle = makeBundle()
    bundle.avatars = bundle.avatars.map((avatar) => ({
      ...avatar,
      archivedAt: 1,
    }))

    expect(codes(bundle)).toEqual(["avatar-count"])
  })

  it("requires every active avatar stage but allows an incomplete inactive draft", () => {
    const bundle = makeBundle()
    const active = bundle.avatars[0]
    const stages = active.stages as Partial<Record<StageId, string>>
    delete stages.egg

    expect(codes(bundle)).toEqual(["avatar-stage-missing"])

    const draft = makeBundle()
    draft.avatars.push({
      ...draft.avatars[0],
      id: "draft",
      archivedAt: 10,
      stages: {},
    })
    expect(codes(draft)).toEqual([])
  })

  it("validates avatar names, colours, stage paths and unique ids", () => {
    const bundle = makeBundle()
    bundle.avatars[0] = {
      ...bundle.avatars[0],
      name: " ",
      color: "purple",
      stages: { ...bundle.avatars[0].stages, egg: "javascript:alert(1)" },
    }
    expect(codes(bundle)).toEqual([
      "avatar-name",
      "avatar-color",
      "avatar-stage-invalid",
    ])

    const duplicate = makeBundle()
    duplicate.avatars.push({ ...duplicate.avatars[0] })
    expect(codes(duplicate)).toEqual(["duplicate-id"])
  })
})

describe("badge content overrides", () => {
  const override = {
    badgeId: "collection.bronze",
    nameEn: "Star Reader",
    nameZh: "阅读之星",
    descriptionEn: "Read 10 words.",
    descriptionZh: "读 10 个单词。",
    imageUrl: "https://api.test/v1/badge-images/collection.bronze/a.png",
    updatedAt: 1,
  }

  it("accepts complete overrides for medals and topic trophies", () => {
    const bundle = makeBundle()
    bundle.badgeOverrides = [
      override,
      {
        ...override,
        badgeId: "topic.topic-a",
        nameEn: "Forest Champion",
        nameZh: "森林冠军",
      },
      {
        ...override,
        badgeId: "topic.gone",
        nameEn: null,
        nameZh: null,
        descriptionEn: null,
        descriptionZh: null,
        imageUrl: null,
      },
    ]

    expect(codes(bundle)).toEqual([])
  })

  it("rejects unknown ids, duplicates, incomplete copy and invalid image URLs", () => {
    const bundle = makeBundle()
    bundle.badgeOverrides = [
      { ...override, badgeId: "collection.platinum" },
      { ...override, nameZh: null },
      { ...override, badgeId: "topic.topic-a", imageUrl: "ftp://bad/badge.png" },
    ]

    expect(codes(bundle)).toEqual([
      "badge-override-id",
      "badge-override-copy",
      "badge-override-image",
    ])

    const duplicate = makeBundle()
    duplicate.badgeOverrides = [override, { ...override }]
    expect(codes(duplicate)).toEqual(["duplicate-id"])
  })
})
