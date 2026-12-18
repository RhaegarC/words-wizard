import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

describe("feature 58 copy", () => {
  it("renames every your-buddy phrase to my buddy in English", () => {
    const en = readLocale("en")

    for (const [key, value] of Object.entries(en)) {
      expect(value, key).not.toMatch(/your (?:word )?buddy/i)
    }
    expect(en["common.screen.character"]).toBe("My buddy")
    expect(en["character.title"]).toBe("My buddy")
    expect(en["character.eyebrow"]).toBe("My word buddy")
    expect(en["create.title"]).toBe("Create my word buddy")
    expect(en["home.grow"]).toBe(
      "Grow my buddy by practising a little every day.",
    )
    expect(en["character.sleepy"]).toBe("My buddy is getting sleepy.")
  })

  it("renames every Chinese buddy-address phrase to my buddy", () => {
    const zh = readLocale("zh")

    for (const [key, value] of Object.entries(zh)) {
      expect(value, key).not.toContain("你的伙伴")
      expect(value, key).not.toContain("你的单词伙伴")
      expect(value, key).not.toContain("你的英语单词伙伴")
    }
    expect(zh["common.screen.character"]).toBe("我的伙伴")
    expect(zh["character.title"]).toBe("我的伙伴")
    expect(zh["character.eyebrow"]).toBe("我的单词伙伴")
    expect(zh["create.title"]).toBe("创建我的单词伙伴")
  })

  it("carries the shared keyboard labels in both locales", () => {
    const en = readLocale("en")
    const zh = readLocale("zh")

    expect(en["common.keyboardLabel"]).toBe("On-screen keyboard")
    expect(en["common.backspace"]).toBe("Backspace")
    expect(zh["common.keyboardLabel"]).toBe("屏幕键盘")
    expect(zh["common.backspace"]).toBe("退格")
  })
})
