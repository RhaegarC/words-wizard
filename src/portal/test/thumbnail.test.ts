import { describe, expect, it } from "vitest"

import { wordThumbnail } from "../thumbnail"

describe("wordThumbnail", () => {
  it("prefers an authored image", () => {
    expect(
      wordThumbnail({ image: "https://images.test/apple.webp", emoji: "🍎" }),
    ).toEqual({ kind: "image", src: "https://images.test/apple.webp" })
  })

  it("falls back to the emoji", () => {
    expect(wordThumbnail({ image: null, emoji: "🍎" })).toEqual({
      kind: "emoji",
      value: "🍎",
    })
  })

  it("uses the book placeholder when both are absent", () => {
    expect(wordThumbnail({ image: null })).toEqual({
      kind: "emoji",
      value: "📘",
    })
  })

  it("treats a blank image as absent", () => {
    expect(wordThumbnail({ image: "   ", emoji: "🍎" })).toEqual({
      kind: "emoji",
      value: "🍎",
    })
  })
})
