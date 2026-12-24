/**
 * Feature 77: private dictation photos stay in memory only for the signed-in
 * app session, keyed by profile identity and dictation id. The bound prevents
 * a long history from holding every photo at once; clearing an entry makes
 * any still-running request discard its result instead of caching it.
 */

export interface CachedDictationPhoto {
  readonly blob: Blob
  readonly contentType: string
}

export const DICTATION_PHOTO_CACHE_LIMIT = 20

const cache = new Map<string, CachedDictationPhoto>()
const inFlight = new Map<string, Promise<CachedDictationPhoto>>()

function keyFor(identity: string, id: string): string {
  return `${identity}:${id}`
}

export function loadCachedDictationPhoto(
  identity: string,
  id: string,
  load: () => Promise<CachedDictationPhoto>,
): Promise<CachedDictationPhoto> {
  const key = keyFor(identity, id)
  const cached = cache.get(key)

  if (cached !== undefined) {
    // Refresh recency for LRU eviction.
    cache.delete(key)
    cache.set(key, cached)
    return Promise.resolve(cached)
  }

  const pending = inFlight.get(key)
  if (pending !== undefined) {
    return pending
  }

  let promise: Promise<CachedDictationPhoto> | undefined
  promise = load()
    .then((photo) => {
      if (inFlight.get(key) === promise) {
        cache.delete(key)
        cache.set(key, photo)

        while (cache.size > DICTATION_PHOTO_CACHE_LIMIT) {
          const oldest = cache.keys().next().value
          if (oldest === undefined) break
          cache.delete(oldest)
        }
      }

      return photo
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key)
      }
    })

  inFlight.set(key, promise)
  return promise
}

export function clearDictationPhotoCache(
  identity?: string,
  id?: string,
): void {
  if (identity === undefined) {
    cache.clear()
    inFlight.clear()
    return
  }

  if (id === undefined) {
    const prefix = `${identity}:`

    for (const key of [...cache.keys()]) {
      if (key.startsWith(prefix)) cache.delete(key)
    }
    for (const key of [...inFlight.keys()]) {
      if (key.startsWith(prefix)) inFlight.delete(key)
    }
    return
  }

  const key = keyFor(identity, id)
  cache.delete(key)
  inFlight.delete(key)
}
