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
})
