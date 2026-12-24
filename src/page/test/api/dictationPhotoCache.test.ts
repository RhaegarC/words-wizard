import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  DICTATION_PHOTO_CACHE_LIMIT,
  clearDictationPhotoCache,
  loadCachedDictationPhoto,
} from "../../api/dictationPhotoCache"

function photo(marker: string) {
  return {
    blob: new Blob([marker], { type: "image/png" }),
    contentType: "image/png",
  }
}

beforeEach(() => {
  clearDictationPhotoCache()
})

describe("dictation photo cache", () => {
  it("loads once and reuses the photo per profile and dictation id", async () => {
    const load = vi.fn(() => Promise.resolve(photo("a")))

    const first = await loadCachedDictationPhoto("oid-1", "d-1", load)
    const second = await loadCachedDictationPhoto("oid-1", "d-1", load)

    expect(second).toBe(first)
    expect(load).toHaveBeenCalledTimes(1)

    await loadCachedDictationPhoto("oid-1", "d-2", load)
    await loadCachedDictationPhoto("oid-2", "d-1", load)
    expect(load).toHaveBeenCalledTimes(3)
  })

  it("shares one in-flight load between concurrent readers", async () => {
    let resolve!: (value: ReturnType<typeof photo>) => void
    const pending = new Promise<ReturnType<typeof photo>>((done) => {
      resolve = done
    })
    const load = vi.fn(() => pending)

    const first = loadCachedDictationPhoto("oid-1", "d-1", load)
    const second = loadCachedDictationPhoto("oid-1", "d-1", load)
    resolve(photo("shared"))

    await expect(Promise.all([first, second])).resolves.toEqual([
      expect.objectContaining({ contentType: "image/png" }),
      expect.objectContaining({ contentType: "image/png" }),
    ])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it("does not cache a rejected load and allows a retry", async () => {
    const load = vi
      .fn<() => Promise<ReturnType<typeof photo>>>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(photo("ok"))

    await expect(loadCachedDictationPhoto("oid-1", "d-1", load)).rejects.toThrow(
      "network",
    )
    await expect(
      loadCachedDictationPhoto("oid-1", "d-1", load),
    ).resolves.toMatchObject({ contentType: "image/png" })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it("evicts the least recently used photo at the bound", async () => {
    for (let index = 0; index < DICTATION_PHOTO_CACHE_LIMIT; index += 1) {
      await loadCachedDictationPhoto("oid-1", `d-${index}`, () =>
        Promise.resolve(photo(`p-${index}`)),
      )
    }

    // Touch the first entry so the second becomes the least recently used.
    await loadCachedDictationPhoto("oid-1", "d-0", () =>
      Promise.reject(new Error("cached")),
    )
    await loadCachedDictationPhoto("oid-1", "extra", () =>
      Promise.resolve(photo("extra")),
    )

    const loadEvicted = vi.fn(() => Promise.resolve(photo("d-1-again")))
    await loadCachedDictationPhoto("oid-1", "d-1", loadEvicted)
    expect(loadEvicted).toHaveBeenCalledTimes(1)

    const loadKept = vi.fn(() => Promise.reject(new Error("cached")))
    await expect(
      loadCachedDictationPhoto("oid-1", "d-0", loadKept),
    ).resolves.toMatchObject({ contentType: "image/png" })
    expect(loadKept).not.toHaveBeenCalled()
  })

  it("clears one id, one identity or everything", async () => {
    const load = vi.fn(() => Promise.resolve(photo("a")))
    await loadCachedDictationPhoto("oid-1", "d-1", load)
    await loadCachedDictationPhoto("oid-1", "d-2", load)
    await loadCachedDictationPhoto("oid-2", "d-1", load)
    load.mockClear()

    clearDictationPhotoCache("oid-1", "d-1")
    await loadCachedDictationPhoto("oid-1", "d-1", load)
    expect(load).toHaveBeenCalledTimes(1)
    await loadCachedDictationPhoto("oid-1", "d-2", () =>
      Promise.reject(new Error("cached")),
    )

    load.mockClear()
    clearDictationPhotoCache("oid-1")
    await loadCachedDictationPhoto("oid-1", "d-2", load)
    expect(load).toHaveBeenCalledTimes(1)
    await loadCachedDictationPhoto("oid-2", "d-1", () =>
      Promise.reject(new Error("cached")),
    )

    load.mockClear()
    clearDictationPhotoCache()
    await loadCachedDictationPhoto("oid-2", "d-1", load)
    expect(load).toHaveBeenCalledTimes(1)
  })
})
