import { describe, expect, it } from "vitest"

import {
  HEADWORD_MAX_LENGTH,
  HEADWORD_MAX_WORDS,
  headwordKey,
  isPhraseHeadword,
  isValidHeadword,
  normaliseHeadword,
} from "../headword"

describe("headword rules", () => {
  it("normalises whitespace but preserves casing", () => {
    expect(normaliseHeadword("  New   Zealand  ")).toBe("New Zealand")
    expect(normaliseHeadword("Eiffel\tTower")).toBe("Eiffel Tower")
    expect(headwordKey("  New   Zealand  ")).toBe("new zealand")
    expect(headwordKey("New Zealand")).toBe(headwordKey("new zealand"))
  })

  it("accepts single words and phrases of one to five words", () => {
    for (const value of [
      "apple",
      "New Zealand",
      "Eiffel Tower",
      "ice cream",
      "T-shirt",
      "o'clock",
      "a b c d e",
      "  New   Zealand  ",
    ]) {
      expect(isValidHeadword(value), value).toBe(true)
    }

    expect(HEADWORD_MAX_WORDS).toBe(5)
    expect(HEADWORD_MAX_LENGTH).toBe(60)
  })

  it("rejects empty, too long, too many words and unsupported characters", () => {
    for (const value of [
      "",
      "   ",
      "a b c d e f",
      "apple2",
      "New Zealand 2",
      "ice--cream",
      "ice cream?",
      "ice.cream",
      "ice_cream",
      "a".repeat(61),
    ]) {
      expect(isValidHeadword(value), value).toBe(false)
    }

    expect(isValidHeadword(`a`.repeat(60))).toBe(true)
  })

  it("distinguishes phrases from single words", () => {
    expect(isPhraseHeadword("New Zealand")).toBe(true)
    expect(isPhraseHeadword("  Eiffel   Tower ")).toBe(true)
    expect(isPhraseHeadword("apple")).toBe(false)
  })
})
