import { describe, expect, it } from "vitest"

import { MEDAL_DEFINITIONS } from "../badges"
import {
  MEDAL_DEFAULT_COPY,
  badgeOverrideCopy,
  defaultBadgeCopy,
  effectiveBadgeCopy,
  hasBadgeCopyOverride,
  isValidBadgeIdShape,
  isValidBadgeImageUrl,
  parseBadgeCopyPatch,
  type BadgeContentOverride,
} from "../badgeContent"

function override(
  fields: Partial<BadgeContentOverride> = {},
): BadgeContentOverride {
  return {
    badgeId: "collection.bronze",
    nameEn: "Star Reader",
    nameZh: "阅读之星",
    descriptionEn: "Read 10 words.",
    descriptionZh: "读 10 个单词。",
    imageUrl: null,
    updatedAt: 1,
    ...fields,
  }
}

describe("badge copy defaults and overrides", () => {
  it("covers all eighteen fixed medals with defaults", () => {
    expect(Object.keys(MEDAL_DEFAULT_COPY).sort()).toEqual(
      MEDAL_DEFINITIONS.map((definition) => definition.id).sort(),
    )
  })

  it("resolves localized copy from a complete override or falls back", () => {
    expect(badgeOverrideCopy(override(), "en")).toEqual({
      name: "Star Reader",
      description: "Read 10 words.",
    })
    expect(badgeOverrideCopy(override(), "zh")).toEqual({
      name: "阅读之星",
      description: "读 10 个单词。",
    })

    const partial = override({ nameZh: null })
    expect(hasBadgeCopyOverride(partial)).toBe(false)
    expect(badgeOverrideCopy(partial, "en")).toBeNull()
    expect(
      effectiveBadgeCopy(partial, MEDAL_DEFAULT_COPY["collection.bronze"]!),
    ).toEqual(MEDAL_DEFAULT_COPY["collection.bronze"])
  })

  it("uses topic titles for trophy defaults and generic copy when archived", () => {
    expect(
      defaultBadgeCopy("topic.forest", { title: "Forest", titleZh: "森林" }),
    ).toEqual({
      nameEn: "Forest trophy",
      nameZh: "森林奖杯",
      descriptionEn: "Complete the Forest exam.",
      descriptionZh: "通过森林考试。",
    })
    expect(defaultBadgeCopy("topic.gone")).toEqual({
      nameEn: "Completed topic",
      nameZh: "已完成的主题",
      descriptionEn: "A topic you completed is no longer in the course.",
      descriptionZh: "你完成的主题已不在课程中。",
    })
    expect(defaultBadgeCopy("unknown.badge")).toBeNull()
  })

  it("accepts fixed medal and topic trophy ids, and http(s) image URLs", () => {
    expect(isValidBadgeIdShape("collection.bronze")).toBe(true)
    expect(isValidBadgeIdShape("topic.craft-and-build")).toBe(true)
    expect(isValidBadgeIdShape("topic.")).toBe(false)
    expect(isValidBadgeIdShape("collection.platinum")).toBe(false)
    expect(isValidBadgeImageUrl("https://api.test/v1/badge-images/a.png")).toBe(true)
    expect(isValidBadgeImageUrl("javascript:alert(1)")).toBe(false)
    expect(isValidBadgeImageUrl("art/badge.png")).toBe(false)
  })
})

describe("parseBadgeCopyPatch", () => {
  const COMPLETE = {
    nameEn: " Star Reader ",
    nameZh: " 阅读之星 ",
    descriptionEn: " Read 10 words. ",
    descriptionZh: " 读 10 个单词。 ",
  }

  it("parses complete trimmed bilingual copy", () => {
    expect(parseBadgeCopyPatch(COMPLETE)).toEqual({
      ok: true,
      value: {
        nameEn: "Star Reader",
        nameZh: "阅读之星",
        descriptionEn: "Read 10 words.",
        descriptionZh: "读 10 个单词。",
      },
    })
  })

  it("treats all blank/null fields as clearing the copy override", () => {
    expect(
      parseBadgeCopyPatch({
        nameEn: "",
        nameZh: "  ",
        descriptionEn: null,
        descriptionZh: undefined,
      }),
    ).toEqual({ ok: true, value: null })
  })

  it("rejects partial copy, overlong text, unknown fields and malformed values", () => {
    expect(parseBadgeCopyPatch({ ...COMPLETE, nameZh: "" })).toEqual({
      ok: false,
      issues: ["partial-copy"],
    })
    expect(parseBadgeCopyPatch({ ...COMPLETE, nameEn: "a".repeat(81) }).ok).toBe(
      false,
    )
    expect(
      parseBadgeCopyPatch({ ...COMPLETE, descriptionZh: "字".repeat(241) }).ok,
    ).toBe(false)
    expect(parseBadgeCopyPatch({ ...COMPLETE, extra: 1 }).ok).toBe(false)
    expect(parseBadgeCopyPatch({ ...COMPLETE, nameEn: 4 }).ok).toBe(false)
    expect(parseBadgeCopyPatch(null).ok).toBe(false)
  })
})
