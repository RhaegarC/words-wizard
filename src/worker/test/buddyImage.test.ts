import { describe, expect, it } from "vitest"

import {
  BUDDY_IMAGE_CACHE_CONTROL,
  MAX_BUDDY_IMAGE_BYTES,
  buddyImageKey,
  buddyImageUrl,
  isBuddyImageKey,
  keyFromBuddyImageUrl,
} from "../buddyImage"

describe("buddy stage image keys", () => {
  it("puts the avatar, stage and a fresh id under the buddy-images prefix", () => {
    expect(buddyImageKey("nova", "egg", "0c9f", "png")).toBe(
      "buddy-images/nova/egg/0c9f.png",
    )
    expect(buddyImageKey("card-2", "legendary", "a1b2", "webp")).toBe(
      "buddy-images/card-2/legendary/a1b2.webp",
    )
  })

  it("accepts only keys the upload route could write", () => {
    expect(isBuddyImageKey("buddy-images/nova/adult/0c9f.jpg")).toBe(true)
    for (const key of [
      "word-images/nova/adult/0c9f.png",
      "buddy-images/../adult/0c9f.png",
      "buddy-images/nova/unknown/0c9f.png",
      "buddy-images/nova/adult/0c9f.gif",
      "buddy-images/nova/adult/nested/0c9f.png",
      "buddy-images/nova/adult/0c9f",
    ]) {
      expect(isBuddyImageKey(key), key).toBe(false)
    }
  })

  it("derives the public URL and reads the key back", () => {
    const key = "buddy-images/nova/egg/0c9f.png"
    expect(buddyImageUrl("https://wordsapi.nioh.uk", key)).toBe(
      "https://wordsapi.nioh.uk/v1/buddy-images/nova/egg/0c9f.png",
    )
    expect(
      keyFromBuddyImageUrl(
        "http://localhost:8787/v1/buddy-images/nova/egg/0c9f.png",
      ),
    ).toBe(key)
    expect(
      keyFromBuddyImageUrl(
        "https://example.test/v1/buddy-images/nova/unknown/0c9f.png",
      ),
    ).toBeNull()
  })

  it("matches the image caps", () => {
    expect(MAX_BUDDY_IMAGE_BYTES).toBe(2 * 1024 * 1024)
    expect(BUDDY_IMAGE_CACHE_CONTROL).toBe(
      "public, max-age=31536000, immutable",
    )
  })
})
