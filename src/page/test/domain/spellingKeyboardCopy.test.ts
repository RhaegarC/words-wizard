import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

type Dictionary = Record<string, string>

function readLocale(locale: "en" | "zh"): Dictionary {
  const url = new URL(`../../i18n/locales/${locale}.json`, import.meta.url)

  return JSON.parse(readFileSync(url, "utf8")) as Dictionary
}

const en = readLocale("en")
const zh = readLocale("zh")

describe("spelling keyboard copy", () => {
  it("uses typed-spelling labels and prompts in both locales", () => {
    expect(en["modes.spellingBuilder"]).toBe("Spell the word")
    expect(zh["modes.spellingBuilder"]).toBe("拼写单词")
    expect(en["exercise.spellingPrompt"]).toBe("Type the word with the keyboard.")
    expect(zh["exercise.spellingPrompt"]).toBe("用屏幕键盘输入单词。")
    expect(en["exercise.spellingPrompt"]).not.toMatch(/letter tiles/i)
    expect(zh["exercise.spellingPrompt"]).not.toContain("字母卡片")
  })

  it("carries the answer label and keyboard confirm copy in both locales", () => {
    expect(en["exercise.spellingLabel"]).toBe("Type the spelling")
    expect(zh["exercise.spellingLabel"]).toBe("输入拼写")
    expect(en["exercise.spellSubmit"]).toBe("Check")
    expect(zh["exercise.spellSubmit"]).toBe("检查")
    expect(en["exercise.firstLetter"]).toBe("The word starts with “{letter}”.")
    expect(zh["exercise.firstLetter"]).toBe("这个单词以“{letter}”开头。")
  })

  it("labels the Space key in both locales", () => {
    expect(en["common.space"]).toBe("Space")
    expect(zh["common.space"]).toBe("空格")
  })
})
