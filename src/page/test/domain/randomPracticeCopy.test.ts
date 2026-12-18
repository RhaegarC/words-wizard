import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const en = readLocale("en")
const zh = readLocale("zh")

describe("feature 62 Random Practice copy", () => {
  it("renames every visible Free Practice label in both locales", () => {
    expect(en["common.screen.sessionFree"]).toBe("Random Practice")
    expect(en["session.hub.freeTitle"]).toBe("Random Practice")
    expect(en["free.title"]).toBe("Random Practice")
    expect(zh["common.screen.sessionFree"]).toBe("随机练习")
    expect(zh["session.hub.freeTitle"]).toBe("随机练习")
    expect(zh["free.title"]).toBe("随机练习")

    for (const [key, value] of Object.entries(en)) {
      expect(value, `en:${key}`).not.toMatch(/Free Practice/i)
    }

    for (const [key, value] of Object.entries(zh)) {
      expect(value, `zh:${key}`).not.toContain("自由练习")
    }
  })

  it("carries the landing rules, counts and actions in both locales", () => {
    const keys = [
      "free.lead",
      "free.ruleWords",
      "free.ruleWithVoice",
      "free.ruleWithoutVoice",
      "free.wordsLabel",
      "free.puzzlesLabel",
      "free.start",
      "free.back",
      "free.locked",
      "free.unavailable",
    ]

    for (const key of keys) {
      expect(en[key]?.trim(), `en:${key}`).toBeTruthy()
      expect(zh[key]?.trim(), `zh:${key}`).toBeTruthy()
    }

    expect(en["free.start"]).toBe("Start random practice")
    expect(en["free.back"]).toBe("Back to practice")
    expect(en["free.ruleWithVoice"]).toContain("40")
    expect(en["free.ruleWithoutVoice"]).toContain("32")
    expect(zh["free.ruleWithVoice"]).toContain("40")
    expect(zh["free.ruleWithoutVoice"]).toContain("32")
  })
})
