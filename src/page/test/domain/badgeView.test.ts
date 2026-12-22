import { readFileSync } from "node:fs"

import { beforeAll, describe, expect, it } from "vitest"

import type { BadgeDefinition, BadgeFacts } from "@shared/badges"
import type { ContentBundle } from "@shared/content/types"
import type { Topic } from "@shared/types"

import { loadContent } from "../../content"
import { badgeCatalogueFor, badgeCopy, badgeCopyForId, badgeImageUrlForId, earnedBadgeGroups } from "../../domain/badgeView"
import { createTranslator, type Dictionary } from "../../i18n/messages"

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const en = readLocale("en")
const zh = readLocale("zh")

function makeTopic(id: string, title: string, titleZh: string): Topic {
  return {
    id,
    title,
    titleZh,
    icon: "🌲",
    description: "",
    descriptionZh: "",
    sortOrder: 1,
  }
}

const TOPICS = [
  makeTopic("t1", "Forest", "森林"),
  makeTopic("t2", "Ocean", "海洋"),
]

const BUNDLE: ContentBundle = {
  meta: { schemaVersion: 1, dataset: "dev", contentVersion: "1.0.0" },
  topics: TOPICS,
  packs: [],
  words: [],
  avatars: [],
}

const NO_FACTS: BadgeFacts = {
  wordsLearned: 0,
  wordsMastered: 0,
  bestStreak: 0,
  completedSessions: 0,
  monthlyReviews: 0,
  completedTopicIds: [],
}

beforeAll(() => {
  loadContent(BUNDLE)
})

describe("badgeCatalogueFor", () => {
  it("adds one trophy per live topic, in content order", () => {
    const catalogue = badgeCatalogueFor(NO_FACTS)
    const trophies = catalogue.filter((entry) => entry.tier === "trophy")

    expect(trophies.map((entry) => entry.topicId)).toEqual(["t1", "t2"])
    expect(catalogue).toHaveLength(18 + TOPICS.length)
  })

  it("keeps a completed topic's trophy after the topic leaves the course", () => {
    const catalogue = badgeCatalogueFor({
      ...NO_FACTS,
      completedTopicIds: ["t1", "gone"],
    })

    expect(
      catalogue
        .filter((entry) => entry.tier === "trophy")
        .map((entry) => entry.topicId),
    ).toEqual(["t1", "t2", "gone"])
  })
})

describe("badgeCopy", () => {
  it("names a live trophy after its topic in both locales", () => {
    const definition = badgeCatalogueFor(NO_FACTS).find(
      (entry) => entry.topicId === "t1",
    ) as BadgeDefinition

    expect(badgeCopy(definition, "en", createTranslator("en", en, en))).toEqual({
      name: "Forest trophy",
      description: "Complete the Forest exam.",
    })
    expect(badgeCopy(definition, "zh", createTranslator("zh", zh, en))).toEqual({
      name: "森林奖杯",
      description: "通过森林考试。",
    })
  })

  it("uses the generic copy for a trophy whose topic is gone", () => {
    const definition: BadgeDefinition = {
      id: "topic.gone",
      category: "topics",
      tier: "trophy",
      threshold: null,
      fact: "completedTopicIds",
      topicId: "gone",
    }

    expect(
      badgeCopy(definition, "en", createTranslator("en", en, en)),
    ).toEqual({
      name: "Completed topic",
      description: "A topic you completed is no longer in the course.",
    })
  })
})

describe("streak badge copy", () => {
  it("carries the six streak names and descriptions in both locales", () => {
    const expected = [
      ["week1", "One-Week Streak", "连续一周", "7"],
      ["week2", "Two-Week Streak", "连续两周", "14"],
      ["month1", "One-Month Streak", "连续一个月", "30"],
      ["month3", "Three-Month Streak", "连续三个月", "90"],
      ["month6", "Six-Month Streak", "连续六个月", "180"],
      ["year1", "One-Year Streak", "连续一年", "365"],
    ] as const

    for (const [tier, enName, zhName, days] of expected) {
      expect(en[`badges.streak.${tier}.name`]).toBe(enName)
      expect(zh[`badges.streak.${tier}.name`]).toBe(zhName)
      expect(en[`badges.streak.${tier}.description`]).toContain(days)
      expect(en[`badges.streak.${tier}.description`]).toMatch(/daily tasks/i)
      expect(zh[`badges.streak.${tier}.description`]).toContain(days)
      expect(en[`badges.streak.bronze.name`]).toBeUndefined()
      expect(zh[`badges.streak.gold.description`]).toBeUndefined()
    }
  })
})

describe("badgeCopyForId", () => {
  const t = createTranslator("en", en, en)

  it("resolves a medal, a live trophy and an archived trophy", () => {
    expect(badgeCopyForId("streak.year1", "en", t).name).toBe("One-Year Streak")
    expect(badgeCopyForId("topic.t2", "en", t).name).toBe("Ocean trophy")
    expect(badgeCopyForId("topic.gone", "en", t).name).toBe("Completed topic")
  })

  it("falls back to the id rather than throwing on an unknown badge", () => {
    expect(badgeCopyForId("unknown.badge", "en", t)).toEqual({
      name: "unknown.badge",
      description: "",
    })
  })
})

describe("earnedBadgeGroups", () => {
  it("returns no groups when nothing is earned", () => {
    expect(earnedBadgeGroups(NO_FACTS)).toEqual({ medals: [], trophies: [] })
  })

  it("keeps only earned medals under non-empty categories", () => {
    const groups = earnedBadgeGroups({
      ...NO_FACTS,
      wordsLearned: 12,
      bestStreak: 7,
    })

    expect(groups.medals.map((group) => group.category)).toEqual([
      "collection",
      "streak",
    ])
    expect(
      groups.medals.flatMap((group) =>
        group.definitions.map((definition) => definition.id),
      ),
    ).toEqual(["collection.bronze", "streak.week1"])
    expect(groups.trophies).toEqual([])
  })

  it("shows trophies only for completed topics", () => {
    const groups = earnedBadgeGroups({
      ...NO_FACTS,
      completedTopicIds: ["t1"],
    })

    expect(groups.medals).toEqual([])
    expect(groups.trophies.map((definition) => definition.topicId)).toEqual([
      "t1",
    ])
  })
})

describe("badge content overrides (feature 74)", () => {
  const t = createTranslator("en", en, en)
  const tZh = createTranslator("zh", zh, en)

  const OVERRIDES = [
    {
      badgeId: "collection.bronze",
      nameEn: "Star Reader",
      nameZh: "阅读之星",
      descriptionEn: "Read 10 words.",
      descriptionZh: "读 10 个单词。",
      imageUrl: "https://api.test/v1/badge-images/collection.bronze/a.png",
      updatedAt: 1,
    },
    {
      badgeId: "topic.gone",
      nameEn: "Old Forest Champion",
      nameZh: "旧森林冠军",
      descriptionEn: "Completed the old forest.",
      descriptionZh: "完成了旧森林。",
      imageUrl: null,
      updatedAt: 2,
    },
  ]

  it("prefers complete overrides in each locale and keeps defaults elsewhere", () => {
    loadContent({ ...BUNDLE, badgeOverrides: OVERRIDES })

    try {
      const definition = badgeCatalogueFor(NO_FACTS).find(
        (entry) => entry.id === "collection.bronze",
      ) as BadgeDefinition

      expect(badgeCopy(definition, "en", t)).toEqual({
        name: "Star Reader",
        description: "Read 10 words.",
      })
      expect(badgeCopy(definition, "zh", tZh)).toEqual({
        name: "阅读之星",
        description: "读 10 个单词。",
      })
      expect(badgeCopyForId("collection.bronze", "en", t).name).toBe(
        "Star Reader",
      )
      expect(badgeCopyForId("topic.gone", "en", t).name).toBe(
        "Old Forest Champion",
      )
      expect(badgeCopyForId("collection.silver", "en", t).name).toBe(
        "Word Curator",
      )
      expect(badgeImageUrlForId("collection.bronze")).toBe(
        "https://api.test/v1/badge-images/collection.bronze/a.png",
      )
      expect(badgeImageUrlForId("topic.gone")).toBeNull()
      expect(badgeImageUrlForId("collection.silver")).toBeNull()
    } finally {
      loadContent(BUNDLE)
    }
  })

  it("uses defaults when an override is incomplete", () => {
    loadContent({
      ...BUNDLE,
      badgeOverrides: [
        {
          ...OVERRIDES[0]!,
          nameZh: null,
          descriptionZh: null,
        },
      ],
    })

    try {
      const definition = badgeCatalogueFor(NO_FACTS).find(
        (entry) => entry.id === "collection.bronze",
      ) as BadgeDefinition

      expect(badgeCopy(definition, "en", t)).toEqual({
        name: "Word Collector",
        description: "Learn 10 words.",
      })
      expect(badgeCopyForId("collection.bronze", "zh", tZh).name).toBe(
        "单词收藏家",
      )
    } finally {
      loadContent(BUNDLE)
    }
  })
})
