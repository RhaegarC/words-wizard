import { useCallback, useEffect, useState } from "react"

import {
  appendHistoryCache,
  readHistoryCache,
  writeHistoryCache,
  type HistoryKind,
  type HistoryListState,
} from "../api/historyCache"

export interface HistoryPage<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

/**
 * Feature 71: shared state for the Profile Dictations and Challenges tabs.
 * A cached list renders immediately without calling the provider; otherwise
 * the first page loads on mount. Load more appends to both the component and
 * the cache, and an error leaves the cached items in place for retry.
 */
export function useHistoryList<T>(
  kind: HistoryKind,
  profileId: string,
  list: (before?: string | null) => Promise<HistoryPage<T>>,
) {
  const [items, setItems] = useState<readonly T[]>(
    () => readHistoryCache<T>(kind, profileId)?.items ?? [],
  )
  const [cursor, setCursor] = useState<string | null>(
    () => readHistoryCache<T>(kind, profileId)?.nextCursor ?? null,
  )
  const [ready, setReady] = useState(
    () => readHistoryCache<T>(kind, profileId) !== null,
  )
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const cached = readHistoryCache<T>(kind, profileId)

    if (cached !== null) {
      setItems(cached.items)
      setCursor(cached.nextCursor)
      setReady(true)
      setError(false)
      return
    }

    let active = true

    setReady(false)
    setError(false)

    void list()
      .then((page) => {
        if (!active) return

        const next: HistoryListState<T> = {
          items: page.items,
          nextCursor: page.nextCursor,
        }
        writeHistoryCache(kind, profileId, next)
        setItems(next.items)
        setCursor(next.nextCursor)
        setReady(true)
      })
      .catch((caught: unknown) => {
        console.error(`[${kind}] Could not load the history`, caught)

        if (active) {
          setError(true)
          setReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [kind, list, profileId, reloadKey])

  const loadMore = useCallback(async () => {
    if (cursor === null || loadingMore) return

    setLoadingMore(true)
    setError(false)

    try {
      const page = await list(cursor)
      const next = appendHistoryCache<T>(kind, profileId, page)
      setItems(next.items)
      setCursor(next.nextCursor)
    } catch (caught: unknown) {
      console.error(`[${kind}] Could not load more history`, caught)
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }, [cursor, kind, list, loadingMore, profileId])

  const retry = useCallback(() => setReloadKey((key) => key + 1), [])

  return { items, cursor, ready, error, loadingMore, loadMore, retry }
}
