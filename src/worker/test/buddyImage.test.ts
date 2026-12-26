import { describe, expect, it } from "vitest"

import {
  BUDDY_IMAGE_CACHE_CONTROL,
  MAX_BUDDY_IMAGE_BYTES,
  buddyImageKey,
  buddyImageUrl,
  detectBuddyImageType,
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
    expect(buddyImageKey("nova", "egg", "0c9f", "gif")).toBe(
      "buddy-images/nova/egg/0c9f.gif",
    )
  })

  it("accepts only keys the upload route could write", () => {
    expect(isBuddyImageKey("buddy-images/nova/adult/0c9f.jpg")).toBe(true)
    expect(isBuddyImageKey("buddy-images/nova/adult/0c9f.gif")).toBe(true)
    for (const key of [
      "word-images/nova/adult/0c9f.png",
      "buddy-images/../adult/0c9f.png",
      "buddy-images/nova/unknown/0c9f.png",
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

  it("recognises GIF87a/GIF89a in addition to the common image types", () => {
    expect(
      detectBuddyImageType(
        new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01]),
      ),
    ).toEqual({ mime: "image/gif", ext: "gif" })
    expect(
      detectBuddyImageType(
        new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0xff]),
      ),
    ).toEqual({ mime: "image/gif", ext: "gif" })
    expect(
      detectBuddyImageType(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toEqual({ mime: "image/png", ext: "png" })
    expect(detectBuddyImageType(new Uint8Array([1, 2, 3]))).toBeNull()
  })

  it("matches the image caps", () => {
    expect(MAX_BUDDY_IMAGE_BYTES).toBe(5 * 1024 * 1024)
    expect(BUDDY_IMAGE_CACHE_CONTROL).toBe(
      "public, max-age=31536000, immutable",
    )
  })
})
