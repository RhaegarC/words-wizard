import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const COPY_KEYS = [
  "dictation.difficultyTitle",
  "dictation.beginner",
  "dictation.beginnerBody",
  "dictation.intermediate",
  "dictation.intermediateBody",
  "dictation.expert",
  "dictation.expertBody",
  "dictation.xpReward",
] as const

describe("dictation difficulty copy", () => {
  for (const locale of ["en", "zh"] as const) {
    it(`names all three levels in ${locale}`, () => {
      const dictionary = readLocale(locale)

      for (const key of COPY_KEYS) {
        expect(dictionary[key], `${locale}:${key}`).toBeTruthy()
      }
    })
  }

  it("states the per-word time and fixed XP for every level in the level copy", () => {
    const en = readLocale("en")
    const zh = readLocale("zh")

    expect(en["dictation.beginnerBody"]).toContain("15")
    expect(en["dictation.beginnerBody"]).toContain("20")
    expect(en["dictation.intermediateBody"]).toContain("10")
    expect(en["dictation.intermediateBody"]).toContain("40")
    expect(en["dictation.expertBody"]).toContain("5")
    expect(en["dictation.expertBody"]).toContain("60")
    expect(zh["dictation.beginnerBody"]).toContain("15")
    expect(zh["dictation.beginnerBody"]).toContain("20")
    expect(zh["dictation.intermediateBody"]).toContain("10")
    expect(zh["dictation.intermediateBody"]).toContain("40")
    expect(zh["dictation.expertBody"]).toContain("5")
    expect(zh["dictation.expertBody"]).toContain("60")
  })
})

describe("dictation level timing and rewards wiring", () => {
  it("uses the run difficulty rules for the countdown and summary XP", () => {
    const provider = readFileSync(
      new URL("../../dictation/DictationProvider.tsx", import.meta.url),
      "utf8",
    )
    const summary = readFileSync(
      new URL("../../screens/DictationSummaryScreen.tsx", import.meta.url),
      "utf8",
    )

    expect(provider).toContain("dictationWritingWindowMs(runDifficulty)")
    expect(provider).not.toContain("DICTATION_WRITING_WINDOW_MS")
    expect(provider).toContain("difficulty: runDifficulty")
    expect(summary).toContain("dictationXp(runDifficulty)")
    expect(summary).toContain('t("dictation.xpReward"')
  })
})
