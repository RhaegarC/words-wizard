import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const COPY_KEYS = [
  "common.screen.challenge",
  "common.screen.challenges",
  "challenge.hubTitle",
  "challenge.hubBody",
  "challenge.noWords",
  "challenge.noSpeech",
  "challenge.eyebrow",
  "challenge.landingTitle",
  "challenge.landingLead",
  "challenge.ruleClock",
  "challenge.ruleCorrect",
  "challenge.ruleWrong",
  "challenge.ruleScore",
  "challenge.ruleLimit",
  "challenge.ruleBonus",
  "challenge.ruleReadOnce",
  "challenge.poolSize",
  "challenge.start",
  "challenge.backHome",
  "challenge.emptyTitle",
  "challenge.loadError",
  "challenge.clockLabel",
  "challenge.typeAnswer",
  "challenge.submit",
  "challenge.feedbackCorrect",
  "challenge.feedbackWrong",
  "challenge.summaryTitle",
  "challenge.correctLabel",
  "challenge.incorrectLabel",
  "challenge.timeLabel",
  "challenge.scoreLabel",
  "challenge.scoreGoal",
  "challenge.xpLabel",
  "challenge.saving",
  "challenge.saved",
  "challenge.saveError",
  "challenge.retrySave",
  "challenge.done",
  "challenge.cardTitle",
  "challenge.cardBody",
  "challenge.historyTitle",
  "challenge.historyLead",
  "challenge.empty",
  "challenge.loadMore",
  "challenge.historyLoadError",
  "challenge.rowCounts",
  "challenge.leaveConfirm",
] as const

describe("challenge copy", () => {
  for (const locale of ["en", "zh"] as const) {
    it(`covers every challenge key in ${locale}`, () => {
      const dictionary = readLocale(locale)

      for (const key of COPY_KEYS) {
        expect(dictionary[key], `${locale}:${key}`).toBeTruthy()
      }
    })
  }

  it("states the +5 / -3 clock in both locales", () => {
    const en = readLocale("en")
    const zh = readLocale("zh")

    expect(en["challenge.ruleCorrect"]).toBe("Correct spelling: +5 seconds")
    expect(en["challenge.ruleWrong"]).toBe("Wrong spelling: -3 seconds")
    expect(en["challenge.feedbackCorrect"]).toBe("Correct +5s — {word}")
    expect(en["challenge.feedbackWrong"]).toBe("Not quite -3s — {word}")

    expect(zh["challenge.ruleCorrect"]).toBe("拼对：+5 秒")
    expect(zh["challenge.ruleWrong"]).toBe("拼错：-3 秒")
    expect(zh["challenge.feedbackCorrect"]).toBe("答对了 +5 秒 —— {word}")
    expect(zh["challenge.feedbackWrong"]).toBe("差一点 -3 秒 —— {word}")
  })

  it("no longer mentions the old +10 / -5 clock values", () => {
    for (const locale of ["en", "zh"] as const) {
      const dictionary = readLocale(locale)

      for (const key of [
        "challenge.ruleCorrect",
        "challenge.ruleWrong",
        "challenge.feedbackCorrect",
        "challenge.feedbackWrong",
      ]) {
        expect(dictionary[key], `${locale}:${key}`).not.toMatch(/\+10|-5/)
      }
    }
  })

  it("states the score rule and row score in both locales", () => {
    const en = readLocale("en")
    const zh = readLocale("zh")

    expect(en["challenge.scoreLabel"]).toBe("Score")
    expect(zh["challenge.scoreLabel"]).toBe("得分")
    expect(en["challenge.ruleScore"]).toBe(
      "Score starts at 100: +10 correct, -5 incorrect (minimum 0)",
    )
    expect(zh["challenge.ruleScore"]).toBe(
      "得分从 100 开始：拼对 +10，拼错 -5（最低 0）",
    )
    expect(en["challenge.rowCounts"]).toContain("{score}")
    expect(zh["challenge.rowCounts"]).toContain("{score}")
  })

  it("states the 1000 limit, early finish and time bonus in both locales", () => {
    const en = readLocale("en")
    const zh = readLocale("zh")

    expect(en["challenge.ruleLimit"]).toBe(
      "Reach {limit} points to finish early",
    )
    expect(zh["challenge.ruleLimit"]).toBe("达到 {limit} 分即刻结束")
    expect(en["challenge.ruleBonus"]).toBe(
      "Leftover seconds become bonus points (1 second = 1 point)",
    )
    expect(zh["challenge.ruleBonus"]).toBe("剩余每秒加 1 分作为奖励")
    expect(en["challenge.scoreGoal"]).toBe("Goal {limit}")
    expect(zh["challenge.scoreGoal"]).toBe("目标 {limit}")
  })
})
