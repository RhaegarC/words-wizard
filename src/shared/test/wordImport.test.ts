import { describe, expect, it } from "vitest"

import {
  WORD_IMPORT_MAX_WORDS,
  activationIssues,
  buildImportPacks,
  generateWordsUpdateScript,
  missingColumnsForWord,
  previewWordImport,
  previewWordImportTokens,
  type ImportWordFields,
} from "../wordImport"

function word(
  overrides: Partial<ImportWordFields> = {},
): ImportWordFields {
  return {
    id: "w-apple",
    text: "apple",
    phonetic: "/ˈæp.əl/",
    part_of_speech: "noun",
    meaning_en: "a fruit",
    meaning_zh: "苹果",
    definition_en: "A round fruit.",
    definition_zh: "一种圆圆的水果。",
    examples: JSON.stringify([{ en: "I eat an apple.", zh: "我吃苹果。" }]),
    emoji: "🍎",
    level: 1,
    tags: "[]",
    image: null,
    ...overrides,
  }
}

describe("previewWordImport", () => {
  it("splits on explicit separators and preserves typed case", () => {
    const preview = previewWordImport(
      "  Apple, banana / CHERRY\napple  ",
      [],
    )

    expect(preview.words).toEqual(["Apple", "banana", "CHERRY"])
    expect(preview.duplicateInput).toEqual(["apple"])
    expect(preview.invalidTokens).toEqual([])
    expect(preview.skippedExisting).toEqual([])
    expect(preview.overflow).toEqual([])
  })

  it("reports invalid tokens and skips existing headwords case-insensitively", () => {
    const preview = previewWordImport(
      "apple 123 banana banana? BRAVE pear",
      ["Apple", "brave"],
    )

    expect(preview.words).toEqual(["banana", "pear"])
    expect(preview.skippedExisting).toEqual(["apple", "BRAVE"])
    expect(preview.invalidTokens).toEqual(["123", "banana?"])
  })

  it("keeps spaces inside phrases when explicit separators are present", () => {
    const preview = previewWordImport(
      "New Zealand, Eiffel Tower / ice cream\napple",
      [],
    )

    expect(preview.words).toEqual([
      "New Zealand",
      "Eiffel Tower",
      "ice cream",
      "apple",
    ])
    expect(preview.invalidTokens).toEqual([])
  })

  it("falls back to whitespace splitting only with no explicit separator", () => {
    expect(previewWordImport("apple banana cherry", []).words).toEqual([
      "apple",
      "banana",
      "cherry",
    ])
    expect(previewWordImport("New Zealand\nEiffel Tower", []).words).toEqual([
      "New Zealand",
      "Eiffel Tower",
    ])
  })

  it("normalises duplicate and existing phrase headwords case-insensitively", () => {
    const preview = previewWordImport(
      "new zealand, New  Zealand",
      ["New Zealand"],
    )

    expect(preview.words).toEqual([])
    expect(preview.skippedExisting).toEqual(["new zealand"])
    expect(preview.duplicateInput).toEqual(["New Zealand"])
  })

  it("reports phrases that break the headword shape as invalid", () => {
    const preview = previewWordImport(
      "New Zealand 2, One Two Three Four Five Six",
      [],
    )

    expect(preview.words).toEqual([])
    expect(preview.invalidTokens).toEqual([
      "New Zealand 2",
      "One Two Three Four Five Six",
    ])
  })

  it("caps new words at 200 without counting skipped/invalid/duplicate tokens", () => {
    const letters = Array.from({ length: WORD_IMPORT_MAX_WORDS + 3 }, (_, i) => {
      let n = i
      let s = ""
      do {
        s = String.fromCharCode(97 + (n % 26)) + s
        n = Math.floor(n / 26) - 1
      } while (n >= 0)
      return `cap${s}`
    })
    const input = ["existing", "existing", "123", ...letters].join(" ")

    expect(WORD_IMPORT_MAX_WORDS).toBe(200)
    const preview = previewWordImport(input, ["existing"])

    expect(preview.words).toHaveLength(200)
    expect(preview.overflow).toEqual(letters.slice(200))
    expect(preview.skippedExisting).toEqual(["existing"])
    expect(preview.duplicateInput).toEqual(["existing"])
    expect(preview.invalidTokens).toEqual(["123"])
  })

  it("treats an array from the portal as tokens and rechecks against the library", () => {
    const preview = previewWordImportTokens(
      ["Apple", "banana", "apple", "carrot"],
      ["apple"],
    )

    expect(preview.words).toEqual(["banana", "carrot"])
    expect(preview.skippedExisting).toEqual(["Apple"])
    expect(preview.duplicateInput).toEqual(["apple"])
  })

  it("uses the chosen pack size for preview packs", () => {
    const preview = previewWordImport(
      "a, b, c, d, e, f, g",
      [],
      6,
    )

    expect(preview.packs.map((pack) => pack.words.length)).toEqual([6, 1])
  })

  it("splits words into packs with the chosen size and numbered bilingual titles", () => {
    expect(buildImportPacks(["a", "b", "c", "d", "e", "f", "g"])).toEqual([
      { title: "Pack 1", titleZh: "第 1 包", words: ["a", "b", "c", "d", "e"] },
      { title: "Pack 2", titleZh: "第 2 包", words: ["f", "g"] },
    ])
    expect(buildImportPacks(["a", "b", "c", "d", "e", "f", "g"], 6)).toEqual([
      { title: "Pack 1", titleZh: "第 1 包", words: ["a", "b", "c", "d", "e", "f"] },
      { title: "Pack 2", titleZh: "第 2 包", words: ["g"] },
    ])
    expect(buildImportPacks(["a", "b", "c"], 20)).toEqual([
      { title: "Pack 1", titleZh: "第 1 包", words: ["a", "b", "c"] },
    ])
    expect(buildImportPacks([])).toEqual([])
  })
})

describe("missingColumnsForWord and UPDATE script", () => {
  it("lists only NULL/blank fillable columns with the agreed SQL literals", () => {
    const empty = word({
      phonetic: null,
      part_of_speech: null,
      meaning_en: "",
      meaning_zh: null,
      definition_en: null,
      definition_zh: "  ",
      examples: null,
      emoji: null,
      tags: "   ",
    })

    expect(missingColumnsForWord(empty)).toEqual([
      { column: "phonetic", value: "''" },
      { column: "part_of_speech", value: "''" },
      { column: "meaning_en", value: "''" },
      { column: "meaning_zh", value: "''" },
      { column: "definition_en", value: "''" },
      { column: "definition_zh", value: "''" },
      { column: "examples", value: "'[]'" },
      { column: "emoji", value: "''" },
      { column: "tags", value: "'[]'" },
    ])
  })

  it("omits complete columns, level and complete words", () => {
    expect(
      missingColumnsForWord(word({ phonetic: null })),
    ).toEqual([{ column: "phonetic", value: "''" }])
    expect(missingColumnsForWord(word())).toEqual([])
  })

  it("generates statements only, with no comments or blank lines", () => {
    const script = generateWordsUpdateScript("draft-topic", "Draft Topic", [
      word({
        id: "w-apple",
        text: "apple",
        phonetic: null,
        examples: null,
        tags: null,
      }),
      word({ id: "w-banana", text: "banana" }),
      word({
        id: "w-o'clock",
        text: "o'clock",
        emoji: null,
        meaning_zh: null,
      }),
    ])

    expect(script).toBe(
      [
        "UPDATE words SET phonetic = '', examples = '[]', tags = '[]', updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = 'w-apple';",
        "UPDATE words SET meaning_zh = '', emoji = '', updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = 'w-o''clock';",
      ].join("\n"),
    )
    expect(script).not.toContain("--")
    expect(script).not.toMatch(/^\s*$/m)
    expect(script.split("\n")).toHaveLength(2)
    expect(script).not.toContain("w-banana")
    expect(script).not.toMatch(/SET[^;]*level/)
    expect(script).not.toMatch(/topics|content_version/)
  })

  it("writes an empty script when every word is complete", () => {
    const script = generateWordsUpdateScript("draft-empty", "Empty", [word()])

    expect(script).toBe("")
  })
})

describe("activationIssues", () => {
  const pack = { id: "p1", wordIds: ["w-apple"] }

  it("accepts a complete topic with at least one pack word and optional image", () => {
    expect(
      activationIssues({
        topicId: "t1",
        packs: [pack],
        words: [word()],
      }),
    ).toEqual([])
  })

  it("requires at least one pack and every pack to have a word", () => {
    expect(
      activationIssues({ topicId: "t1", packs: [], words: [] }).map(
        (issue) => issue.code,
      ),
    ).toEqual(["topic-no-packs"])
    expect(
      activationIssues({
        topicId: "t1",
        packs: [{ id: "p1", wordIds: [] }],
        words: [],
      }).map((issue) => issue.code),
    ).toEqual(["pack-no-words"])
  })

  it("reports each missing text field and blank emoji with word and field details", () => {
    const issues = activationIssues({
      topicId: "t1",
      packs: [pack],
      words: [
        word({
          text: "",
          phonetic: null,
          part_of_speech: " ",
          meaning_en: null,
          meaning_zh: "",
          definition_en: null,
          definition_zh: null,
          emoji: null,
        }),
      ],
    })
    const codes = issues.map((issue) => issue.code)

    expect(codes.filter((code) => code === "word-empty-field")).toHaveLength(7)
    expect(codes).toContain("word-no-emoji")
    expect(issues.every((issue) => issue.severity === "error")).toBe(true)
    expect(issues.every((issue) => issue.id === "w-apple")).toBe(true)
    expect(issues.some((issue) => issue.message.includes("emoji"))).toBe(true)
  })

  it("requires paired non-empty examples and valid tags JSON", () => {
    const missing = activationIssues({
      topicId: "t1",
      packs: [pack],
      words: [word({ examples: null, tags: null })],
    }).map((issue) => issue.code)

    expect(missing).toContain("word-no-examples")
    expect(missing).toContain("word-invalid-tags")

    const broken = activationIssues({
      topicId: "t1",
      packs: [pack],
      words: [
        word({
          examples: JSON.stringify([{ en: "I see.", zh: " " }]),
          tags: JSON.stringify(["ok", 1]),
        }),
      ],
    }).map((issue) => issue.code)

    expect(broken).toContain("example-unpaired")
    expect(broken).toContain("word-invalid-tags")

    const emptyJson = activationIssues({
      topicId: "t1",
      packs: [pack],
      words: [word({ examples: "[]", tags: "[]" })],
    }).map((issue) => issue.code)

    expect(emptyJson).toContain("word-no-examples")
    expect(emptyJson).not.toContain("word-invalid-tags")
  })

  it("rejects an invalid level and duplicate words within a topic", () => {
    const issues = activationIssues({
      topicId: "t1",
      packs: [{ id: "p1", wordIds: ["w-apple", "w-apple"] }],
      words: [word({ level: 4 as 1 })],
    }).map((issue) => issue.code)

    expect(issues).toContain("bad-level")
    expect(issues).toContain("pack-duplicate-word")
  })
})
