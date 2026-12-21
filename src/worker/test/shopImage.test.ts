import { describe, expect, it } from "vitest"

import {
  MAX_SHOP_IMAGE_BYTES,
  SHOP_IMAGE_CACHE_CONTROL,
  isShopImageKey,
  keyFromShopImageUrl,
  shopImageKey,
  shopImageUrl,
} from "../shopImage"

/**
 * Unit tier: the shop-image key and URL rules decided from strings alone.
 * The multipart/R2 path is exercised by the host-tier shop test.
 */

describe("shopImageKey", () => {
  it("places the item and a fresh immutable id under the shop-images prefix", () => {
    expect(shopImageKey("card-no-homework", "0c9f", "png")).toBe(
      "shop-images/card-no-homework/0c9f.png",
    )
    expect(shopImageKey("card-gift-2", "a1b2", "jpg")).toBe(
      "shop-images/card-gift-2/a1b2.jpg",
    )
  })
})

describe("isShopImageKey", () => {
  it("accepts only keys the upload route could have written", () => {
    expect(isShopImageKey("shop-images/card-gift/0c9f.png")).toBe(true)
    expect(isShopImageKey("shop-images/card-gift/0c9f.jpg")).toBe(true)
    expect(isShopImageKey("shop-images/card-gift/0c9f.webp")).toBe(true)
  })

  it("refuses another prefix, traversal, nested paths and other extensions", () => {
    for (const key of [
      "word-images/card-gift/0c9f.png",
      "shop-images/../secret.png",
      "shop-images/card-gift/../../etc/passwd",
      "/shop-images/card-gift/0c9f.png",
      "art/shop-images/card-gift/0c9f.png",
      "shop-images/card-gift/0c9f.gif",
      "shop-images/card-gift/0c9f",
      "shop-images/card-gift/nested/0c9f.png",
      "shop-images//0c9f.png",
      "shop-images/card gift/0c9f.png",
    ]) {
      expect(isShopImageKey(key), key).toBe(false)
    }
  })
})

describe("shopImageUrl", () => {
  it("derives the public URL without repeating the R2 bucket prefix", () => {
    expect(
      shopImageUrl("http://localhost:8787", "shop-images/card-gift/0c9f.png"),
    ).toBe("http://localhost:8787/v1/shop-images/card-gift/0c9f.png")
    expect(
      shopImageUrl("https://wordsapi.nioh.uk", "shop-images/card-gift/a.webp"),
    ).toBe("https://wordsapi.nioh.uk/v1/shop-images/card-gift/a.webp")
  })
})

describe("keyFromShopImageUrl", () => {
  it("reads back the key the worker wrote", () => {
    expect(
      keyFromShopImageUrl(
        "http://localhost:8787/v1/shop-images/card-gift/0c9f.png",
      ),
    ).toBe("shop-images/card-gift/0c9f.png")
  })

  it("refuses a URL whose path is not a shop-image key", () => {
    for (const url of [
      "https://example.test/shop-images/card-gift/0c9f.png",
      "https://example.test/v1/shop-images/shop-images/card-gift/0c9f.png",
      "https://example.test/v1/images/shop-images/card-gift/0c9f.png",
      "https://example.test/v1/shop-images/card-gift/0c9f.gif",
      "https://example.test/?next=/v1/shop-images/card-gift/0c9f.png",
      "not a url",
      "ftp://example.test/v1/shop-images/card-gift/0c9f.png",
    ]) {
      expect(keyFromShopImageUrl(url), url).toBeNull()
    }
  })
})

describe("caps", () => {
  it("matches the avatar and word-image limits", () => {
    expect(MAX_SHOP_IMAGE_BYTES).toBe(2 * 1024 * 1024)
    expect(SHOP_IMAGE_CACHE_CONTROL).toBe(
      "public, max-age=31536000, immutable",
    )
  })
})
