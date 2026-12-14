import { describe, expect, it } from "vitest"

import {
  DEFAULT_DICTATION_DIFFICULTY,
  DICTATION_WORD_LIMIT,
  DICTATION_WRITING_WINDOW_MS,
  decodeDictationCursor,
  dictationClue,
  dictationPool,
  encodeDictationCursor,
  formatDictationDate,
  selectDictationWords,
  type DictationWord,
} from "../dictation"
import { createRng, shuffle } from "../random"

const WORDS: DictationWord[] = Array.from({ length: 40 }, (_, index) => ({
  id: `w-${index + 1}`,
  text: `Word ${index + 1}`,
  topicIds: ["t-a"],
}))

describe("dictationPool", () => {
  it("keeps only the topic words with a progress row", () => {
    const learned = new Set(["w-2", "w-4"])

    expect(dictationPool(WORDS.slice(0, 5), learned, "t-a")).toEqual([
      WORDS[1],
      WORDS[3],
    ])
  })

  it("excludes a word that belongs only to another topic", () => {
    const learned = new Set(["w-1", "w-2"])
    const words = [
      WORDS[0],
      { ...WORDS[1], topicIds: ["t-b"] },
      { ...WORDS[2], topicIds: ["t-a", "t-b"] },
    ]

    expect(dictationPool(words, learned, "t-a")).toEqual([WORDS[0]])
  })

  it("returns an empty pool when nothing is learned", () => {
    expect(dictationPool(WORDS, new Set(), "t-a")).toEqual([])
  })

  it("preserves the run cue fields through the pool and selector", () => {
    const cue = {
      ...WORDS[0],
      image: "https://images.example.test/apple.webp",
      emoji: "🍎",
      meaningZh: "苹果",
    }

    expect(dictationPool([cue], new Set([cue.id]), "t-a")).toEqual([cue])
    expect(selectDictationWords([cue], 1, createRng(1))).toEqual([cue])
  })
})

describe("dictationClue", () => {
  it("defaults to beginner", () => {
    expect(DEFAULT_DICTATION_DIFFICULTY).toBe("beginner")
  })

  it("shows the picture and the Chinese meaning at beginner", () => {
    expect(dictationClue("beginner")).toEqual({ image: true, meaning: true })
  })

  it("shows only the picture at intermediate", () => {
    expect(dictationClue("intermediate")).toEqual({
      image: true,
      meaning: false,
    })
  })

  it("shows neither at expert", () => {
    expect(dictationClue("expert")).toEqual({ image: false, meaning: false })
  })
})

describe("dictation cursor", () => {
  it("round-trips the created time and id", () => {
    const cursor = { createdAt: 1_797_000_000_000, id: "dictation-1" }

    expect(decodeDictationCursor(encodeDictationCursor(cursor))).toEqual(cursor)
  })

  it("is URL-safe and opaque", () => {
    const encoded = encodeDictationCursor({ createdAt: 1, id: "w+/=" })

    expect(encoded).not.toMatch(/[+/=]/)
    expect(encoded).not.toContain("dictation")
  })

  it("rejects a malformed cursor", () => {
    expect(decodeDictationCursor("")).toBeNull()
    expect(decodeDictationCursor("not-base64!!")).toBeNull()
    expect(decodeDictationCursor(btoa("[]"))).toBeNull()
    expect(decodeDictationCursor(btoa('["x","y"]'))).toBeNull()
  })
})

describe("formatDictationDate", () => {
  it("formats a local date in English and Chinese", () => {
    const noon = new Date(2026, 9, 21, 12).getTime()

    expect(formatDictationDate(noon, "en")).toBe("21 Oct 2026")
    expect(formatDictationDate(noon, "zh")).toBe("2026年10月21日")
  })
})

describe("selectDictationWords", () => {
  it("caps a dictation at 30 words", () => {
    expect(DICTATION_WORD_LIMIT).toBe(30)
    expect(selectDictationWords(WORDS, DICTATION_WORD_LIMIT, createRng(1))).toHaveLength(
      30,
    )
  })

  it("allows a 5-second writing window", () => {
    expect(DICTATION_WRITING_WINDOW_MS).toBe(5_000)
  })

  it("takes the whole pool when it is smaller than the limit", () => {
    expect(
      selectDictationWords(WORDS.slice(0, 4), DICTATION_WORD_LIMIT, createRng(1)),
    ).toHaveLength(4)
  })

  it("returns distinct ids", () => {
    const pool = [...WORDS.slice(0, 4), WORDS[0], WORDS[1]]
    const ids = selectDictationWords(pool, DICTATION_WORD_LIMIT, createRng(2)).map(
      (word) => word.id,
    )

    expect(new Set(ids).size).toBe(ids.length)
  })

  it("is deterministic for a fixed rng", () => {
    expect(selectDictationWords(WORDS, 20, createRng(7))).toEqual(
      selectDictationWords(WORDS, 20, createRng(7)),
    )
  })

  it("follows the shuffle order", () => {
    const pool = WORDS.slice(0, 5)

    expect(selectDictationWords(pool, 5, createRng(3))).toEqual(
      shuffle(pool, createRng(3)),
    )
  })
})
