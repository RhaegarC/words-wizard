import { describe, expect, it } from "vitest"

import { fitWithin } from "../../domain/photo"

describe("fitWithin", () => {
  it("keeps an image that already fits", () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
  })

  it("scales the long edge to the limit and keeps the aspect ratio", () => {
    expect(fitWithin(3200, 2000, 1600)).toEqual({ width: 1600, height: 1000 })
  })

  it("scales a portrait image by its height", () => {
    expect(fitWithin(1000, 2000, 1600)).toEqual({ width: 800, height: 1600 })
  })

  it("scales a square image on both edges", () => {
    expect(fitWithin(4000, 4000, 1600)).toEqual({ width: 1600, height: 1600 })
  })

  it("never upscales a small image", () => {
    expect(fitWithin(320, 200, 1600)).toEqual({ width: 320, height: 200 })
  })
})
