import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

/**
 * Doc-assertion: the service worker's runtime-caching table is build
 * configuration, not runtime code, so the durable property is read from the
 * file. A word image is an immutable URL, so it can be cached first and kept —
 * the same shape as the bundled art and the R2 objects.
 */

const config = readFileSync(
  new URL("../../../vite.config.ts", import.meta.url),
  "utf8",
)

describe("service worker runtime caching", () => {
  it("caches word images served by the API for offline use", () => {
    expect(config).toContain("urlPattern: /\\/v1\\/images\\//")
    expect(config).toContain('cacheName: "word-images"')
  })

  it("still caches bundled art first", () => {
    expect(config).toContain("handler: \"CacheFirst\"")
    expect(config).toContain('cacheName: "art"')
  })

  it("caches shop, buddy, badge and avatar images with bounded 30-day caches", () => {
    for (const [route, cacheName, maxEntries] of [
      ["/\\/v1\\/shop-images\\//", "shop-images", 300],
      ["/\\/v1\\/buddy-images\\//", "buddy-images", 300],
      ["/\\/v1\\/badge-images\\//", "badge-images", 300],
      ["/\\/v1\\/avatars\\//", "avatars", 300],
      ["/\\/avatars\\//", "avatars", 300],
    ] as const) {
      const start = config.indexOf(`urlPattern: ${route}`)
      expect(start, route).toBeGreaterThan(-1)
      const end = config.indexOf("\n          },", start)
      const block = config.slice(start, end)
      expect(block, route).toContain('handler: "CacheFirst"')
      expect(block, route).toContain(`cacheName: "${cacheName}"`)
      expect(block, route).toContain("cacheableResponse: { statuses: [0, 200] }")
      expect(block, route).toContain(`maxEntries: ${maxEntries}`)
      expect(block, route).toContain("maxAgeSeconds: 30 * 24 * 60 * 60")
    }
  })
})
