import { describe, expect, it } from "vitest"

import {
  BADGE_IMAGE_CACHE_CONTROL,
  MAX_BADGE_IMAGE_BYTES,
  badgeImageKey,
  badgeImageUrl,
  isBadgeImageKey,
  keyFromBadgeImageUrl,
} from "../badgeImage"

describe("badge image keys", () => {
  it("stores each badge under a fresh immutable object key", () => {
    expect(badgeImageKey("collection.bronze", "0c9f", "png")).toBe(
      "badge-images/collection.bronze/0c9f.png",
    )
    expect(badgeImageKey("topic.craft-and-build", "a1b2", "webp")).toBe(
      "badge-images/topic.craft-and-build/a1b2.webp",
    )
  })

  it("accepts only keys the upload route could write", () => {
    expect(isBadgeImageKey("badge-images/topic.forest/a1b2.jpg")).toBe(true)
    for (const key of [
      "word-images/topic.forest/a1b2.png",
      "badge-images/../a1b2.png",
      "badge-images/topic.forest/a1b2.gif",
      "badge-images/topic.forest/nested/a1b2.png",
      "badge-images/topic.forest/a1b2",
    ]) {
      expect(isBadgeImageKey(key), key).toBe(false)
    }
  })

  it("derives the public URL and reads the key back", () => {
    const key = "badge-images/collection.bronze/0c9f.png"
    expect(badgeImageUrl("https://wordsapi.nioh.uk", key)).toBe(
      "https://wordsapi.nioh.uk/v1/badge-images/collection.bronze/0c9f.png",
    )
    expect(
      keyFromBadgeImageUrl(
        "http://localhost:8787/v1/badge-images/collection.bronze/0c9f.png",
      ),
    ).toBe(key)
    expect(
      keyFromBadgeImageUrl(
        "https://example.test/v1/badge-images/collection.bronze/0c9f.gif",
      ),
    ).toBeNull()
  })

  it("matches the image caps", () => {
    expect(MAX_BADGE_IMAGE_BYTES).toBe(2 * 1024 * 1024)
    expect(BADGE_IMAGE_CACHE_CONTROL).toBe(
      "public, max-age=31536000, immutable",
    )
  })
})
