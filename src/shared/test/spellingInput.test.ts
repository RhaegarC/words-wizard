import { describe, expect, it } from "vitest"

import {
  appendSpellingLetter,
  removeSpellingLetter,
  spellingTypedLetter,
} from "../spellingInput"

describe("shared spelling input", () => {
  it("appends a lowercase letter", () => {
    expect(appendSpellingLetter("", "a")).toBe("a")
    expect(appendSpellingLetter("ap", "P")).toBe("app")
  })

  it("removes the last letter and keeps empty empty", () => {
    expect(removeSpellingLetter("app")).toBe("ap")
    expect(removeSpellingLetter("a")).toBe("")
    expect(removeSpellingLetter("")).toBe("")
  })

  it("maps physical letters to lowercase and ignores non-letters", () => {
    expect(spellingTypedLetter("a")).toBe("a")
    expect(spellingTypedLetter("Z")).toBe("z")
    expect(spellingTypedLetter("Enter")).toBeNull()
    expect(spellingTypedLetter("Backspace")).toBeNull()
    expect(spellingTypedLetter("1")).toBeNull()
    expect(spellingTypedLetter(" ")).toBeNull()
  })
})
