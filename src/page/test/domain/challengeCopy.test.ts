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
  "challenge.ruleReadOnce",
  "challenge.poolSize",
  "challenge.start",
  "challenge.backHome",
  "challenge.emptyTitle",
  "challenge.loadError",
  "challenge.clockLabel",
  "challenge.typeAnswer",
  "challenge.keyboardLabel",
  "challenge.backspace",
  "challenge.submit",
  "challenge.feedbackCorrect",
  "challenge.feedbackWrong",
  "challenge.summaryTitle",
  "challenge.correctLabel",
  "challenge.incorrectLabel",
  "challenge.timeLabel",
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
    expect(en["challenge.keyboardLabel"]).toBe("On-screen keyboard")
    expect(en["challenge.backspace"]).toBe("Backspace")

    expect(zh["challenge.ruleCorrect"]).toBe("拼对：+5 秒")
    expect(zh["challenge.ruleWrong"]).toBe("拼错：-3 秒")
    expect(zh["challenge.feedbackCorrect"]).toBe("答对了 +5 秒 —— {word}")
    expect(zh["challenge.feedbackWrong"]).toBe("差一点 -3 秒 —— {word}")
    expect(zh["challenge.keyboardLabel"]).toBe("屏幕键盘")
    expect(zh["challenge.backspace"]).toBe("退格")
  })

  it("no longer mentions the old +10 / -5 values", () => {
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
})
