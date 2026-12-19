import { describe, expect, it } from "vitest"

import {
  appendSpellingLetter,
  normaliseSpellingAnswer,
  removeSpellingLetter,
  spellingTypedLetter,
} from "../spellingInput"

describe("shared spelling input", () => {
  it("appends a lowercase letter and a space", () => {
    expect(appendSpellingLetter("", "a")).toBe("a")
    expect(appendSpellingLetter("ap", "P")).toBe("app")
    expect(appendSpellingLetter("New", " ")).toBe("New ")
  })

  it("removes the last letter and keeps empty empty", () => {
    expect(removeSpellingLetter("app")).toBe("ap")
    expect(removeSpellingLetter("a")).toBe("")
    expect(removeSpellingLetter("")).toBe("")
  })

  it("maps physical letters to lowercase, space to a space, and ignores other keys", () => {
    expect(spellingTypedLetter("a")).toBe("a")
    expect(spellingTypedLetter("Z")).toBe("z")
    expect(spellingTypedLetter(" ")).toBe(" ")
    expect(spellingTypedLetter("Enter")).toBeNull()
    expect(spellingTypedLetter("Backspace")).toBeNull()
    expect(spellingTypedLetter("1")).toBeNull()
  })

  it("normalises answers with trimmed, case-folded and collapsed spaces", () => {
    expect(normaliseSpellingAnswer("  New   Zealand ")).toBe("new zealand")
    expect(normaliseSpellingAnswer("APPLE")).toBe("apple")
    expect(normaliseSpellingAnswer("new\tzealand")).toBe("new zealand")
    expect(normaliseSpellingAnswer("   ")).toBe("")
  })
})
