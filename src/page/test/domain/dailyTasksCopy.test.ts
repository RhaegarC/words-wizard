import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const en = readLocale("en")
const zh = readLocale("zh")
const keys = [
  "dailyTasks.title",
  "dailyTasks.newWords",
  "dailyTasks.dictation",
  "dailyTasks.challenge",
  "dailyTasks.progress",
  "dailyTasks.done",
  "dailyTasks.todo",
  "dailyTasks.goNewWords",
  "dailyTasks.goDictation",
  "dailyTasks.goChallenge",
  "dailyTasks.complete",
  "dailyTasks.loadError",
  "dailyTasks.cardLabel",
  "dailyTasks.loadingLabel",
  "dailyTasks.errorLabel",
]

describe("feature 59 Daily tasks copy", () => {
  it("covers the Home card copy in both locales", () => {
    for (const key of keys) {
      expect(en[key]?.trim(), `en:${key}`).toBeTruthy()
      expect(zh[key]?.trim(), `zh:${key}`).toBeTruthy()
    }

    expect(en["dailyTasks.title"]).toBe("Daily tasks")
    expect(zh["dailyTasks.title"]).toBe("每日任务")
    expect(en["dailyTasks.newWords"]).toBe("New words or Random Practice")
    expect(zh["dailyTasks.newWords"]).toBe("新单词或随机练习")
    expect(en["dailyTasks.dictation"]).toBe("Dictation")
    expect(en["dailyTasks.challenge"]).toBe("Timed challenge")
  })

  it("shows progress and celebration without an extra reward claim", () => {
    expect(en["dailyTasks.progress"]).toContain("{completed}")
    expect(en["dailyTasks.progress"]).toContain("{total}")
    expect(en["dailyTasks.complete"]).not.toMatch(/xp|token|reward/i)
    expect(zh["dailyTasks.complete"]).not.toMatch(/经验|代币|奖励/)
  })

  it("covers the top-bar card labels in both locales", () => {
    expect(en["dailyTasks.cardLabel"]).toBe("Daily tasks {completed} of {total}")
    expect(zh["dailyTasks.cardLabel"]).toContain("{completed}")
    expect(zh["dailyTasks.cardLabel"]).toContain("{total}")
    expect(en["dailyTasks.loadingLabel"]).toBe("Daily tasks loading")
    expect(en["dailyTasks.errorLabel"]).toBe("Daily tasks could not load")
  })
})
