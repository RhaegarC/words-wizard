import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const en = readLocale("en")
const zh = readLocale("zh")

describe("feature 71 Profile copy", () => {
  it("covers the empty badges state and the Topic table label in both locales", () => {
    for (const key of ["badges.empty", "settings.topic"]) {
      expect(en[key]?.trim(), `en:${key}`).toBeTruthy()
      expect(zh[key]?.trim(), `zh:${key}`).toBeTruthy()
    }

    expect(en["badges.empty"]).toBe("No badges yet.")
    expect(en["settings.topic"]).toBe("Topic")
  })
})
