/**
 * Feature 71: in-memory cache for the Profile history lists, keyed by list
 * kind and profile identity. It lives only for the signed-in app session;
 * saves, deletes, identity changes and sign-out clear it.
 */

export type HistoryKind = "dictations" | "challenges"

export interface HistoryListState<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

const cache = new Map<string, HistoryListState<unknown>>()

function keyFor(kind: HistoryKind, identity: string): string {
  return `${kind}:${identity}`
}

export function readHistoryCache<T>(
  kind: HistoryKind,
  identity: string,
): HistoryListState<T> | null {
  const state = cache.get(keyFor(kind, identity))

  return state === undefined ? null : (state as HistoryListState<T>)
}

export function writeHistoryCache<T>(
  kind: HistoryKind,
  identity: string,
  state: HistoryListState<T>,
): void {
  cache.set(keyFor(kind, identity), state)
}

export function appendHistoryCache<T>(
  kind: HistoryKind,
  identity: string,
  page: HistoryListState<T>,
): HistoryListState<T> {
  const current = readHistoryCache<T>(kind, identity)
  const next: HistoryListState<T> = {
    items: [...(current?.items ?? []), ...page.items],
    nextCursor: page.nextCursor,
  }

  writeHistoryCache(kind, identity, next)
  return next
}

/**
 * Clear one identity's list, every identity's list of one kind, or the whole
 * cache when called with no arguments.
 */
export function clearHistoryCache(
  kind?: HistoryKind,
  identity?: string,
): void {
  if (kind === undefined) {
    cache.clear()
    return
  }

  if (identity === undefined) {
    const prefix = `${kind}:`

    for (const key of [...cache.keys()]) {
      if (key.startsWith(prefix)) {
        cache.delete(key)
      }
    }

    return
  }

  cache.delete(keyFor(kind, identity))
}
