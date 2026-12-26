# Feature 77 — Caching

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #229](https://github.com/RhaegarC/words-wizard/pull/229)**
> Depends on: 15–16 (PWA/Workbox shell), 31 and 72–76 (image routes and content assets),
> 42–43 (dictation photos), 59 and 70 (daily tasks and the Home card).
> Blocks: none.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Make repeated image loads and Home returns cheaper without changing the online-only progress
rule. Extend the existing Workbox cache-first rules to every immutable public image route, cache
private dictation photos in memory for the app session, and cache the Home daily-task read per
profile and UTC+8 day with explicit invalidation when a task changes.

## User story

As a **child**, I want avatars, word pictures, shop cards, badges and my dictation photos to
appear quickly when I revisit a screen, and I want Home's daily-task card to show my known
progress without waiting for the same request every time I return. As a **parent or teacher**, I
want private dictation photos and offline progress not to be written to a shared or persistent
cache.

## Design

### Public immutable images (service worker)

- `src/vite.config.ts` already registers `VitePWA` with a shell-only precache and Workbox
  runtime `CacheFirst` rules for `/art/` (bundled avatar art), `/v1/images/` (word images) and
  legacy R2 URLs. Keep those rules unchanged.
- Add bounded `CacheFirst` runtime cache rules (30-day `maxAgeSeconds`, consistent with existing
  image caches) for:
  - shop card images: `/v1/shop-images/*`;
  - buddy stage images: `/v1/buddy-images/*`;
  - badge images: `/v1/badge-images/*`;
  - uploaded avatars: `/v1/avatars/*` and the avatar URL path `/avatars/*` (covers configured
    production avatar hosts and local loopback URLs).
- Use distinct cache names (for example `shop-images`, `buddy-images`, `badge-images`,
  `avatars`) with generous `maxEntries` (e.g. 200–500) so old entries expire without letting
  storage grow unbounded.
- These routes generate a new immutable URL on every upload/replacement, so cache-first is
  safe; no API response or personalized data is added to the service worker cache.

### Private dictation photos (memory only)

- `DictationPhoto` currently fetches authenticated bytes through
  `progressProvider.getDictationPhoto(id)` and renders a component-local object URL. Add an
  in-memory cache in `src/page/api/ApiProgressProvider.ts` (or a small helper beside
  `src/page/api/historyCache.ts`) keyed by `profile id + dictation id`, storing the resolved
  `{ blob, contentType }` and in-flight promise so list/detail/expand views reuse bytes.
- Bound the cache (for example an LRU of a small number of photos) so a long history cannot grow
  memory without limit.
- The cache is never persisted to `localStorage`, `sessionStorage`, IndexedDB or CacheStorage.
- Clear one entry when `deleteDictation(id)` succeeds; clear all entries when the provider is
  replaced, on sign-out, or when the profile identity changes (same lifecycle as the history
  cache).
- Components still own and revoke their object URLs; the cached blobs are only shared by
  reference. A failed fetch is not cached as a success.

### Daily tasks (memory only)

- Cache `GET /v1/me/daily-tasks` inside the provider or a small cache module keyed by
  `profile id + UTC+8 day` (`utc8DayKey` from `src/shared/dailyTasks.ts`). The cache stores the
  `DailyTasks` response for the current app session only; no persistence across a full reload.
- Home's `DailyTasksCard` uses the cached value immediately when it remounts during the same
  UTC+8 day, avoiding a new request on every return to Home. When the UTC+8 day key changes the
  next mount fetches fresh.
- Invalidate the profile's cached daily tasks after successful task-producing mutations:
  - session commit sent/saved (`commitSession` / `sendCommit`, including a drained outbox
    commit), because daily or Random Practice can complete task 1;
  - `saveChallenge` and `saveDictation`;
  - `deleteDictation`, because deleting a dictation can un-complete the day on the server.
  Keep the cache update conservative: a mutation clears the entry, and the next Home read
  fetches the authoritative server value.
- Explicit **Retry** in `DailyTasksCard` bypasses the cache and forces a network read; provider
  replacement/profile change/sign-out clears it as above.
- Failures are not cached; a failed read leaves the card's existing error/Retry state and Retry
  performs a fresh request.

### Data/API summary

- No database migration, schema, Worker route or response-shape change.
- Client-only work in `src/vite.config.ts`, `src/page/api/ApiProgressProvider.ts` (and/or a
  small cache helper), the service-worker runtime-cache configuration, and any small
  `DailyTasksCard`/`DictationPhoto` cache hooks needed.
- Existing online-only policy is unchanged: no learner progress or outbox behavior is changed.

## Acceptance criteria

- [x] Workbox runtime caching adds cache-first rules for `/v1/shop-images/`, `/v1/buddy-images/`,
      `/v1/badge-images/`, `/v1/avatars/` and `/avatars/` with bounded entries and 30-day
      expiry; existing `/art/` and word-image rules remain.
- [x] A previously loaded public image of each new route is served from the service-worker
      cache on a repeat load; cache names are isolated and bounded.
- [x] Dictation photos are cached in memory keyed by profile id + dictation id and reused across
      list/detail/expanded views; deleting a dictation removes its entry; profile change,
      sign-out/provider replacement clears all entries; nothing private is persisted to disk or
      CacheStorage.
- [x] `/v1/me/daily-tasks` is cached per profile id + UTC+8 day; ordinary Home remounts on the
      same day do not refetch; a new UTC+8 day fetches; successful session/challenge/dictation
      saves and dictation deletes invalidate; Retry bypasses and fetches; failures are not
      cached; a reload starts with an empty cache.
- [x] No schema, Worker or offline-progress change; tests and page docs cover the new cache
      behavior and offline policy remains intact.

## Test plan

- **Unit/page** — test the daily-task cache keying (profile id + UTC+8 day boundary),
  invalidation on each mutation, Retry bypass and non-caching of failures; test the in-memory
  dictation photo cache hit/miss/clear/delete/LRU behavior and rejection of failed fetches;
  source-level PWA config test asserting every new Workbox route/cache name/expiry and preserving
  existing `/art/` and word-image rules.
- **Host/Worker** — no new host tests expected for runtime caching; existing provider host tests
  verify the underlying image/photo routes remain public/immutable/authenticated as appropriate.
- **Page/docs** — update `docs/develop/page.md` and any PWA caching notes; locale parity if a
  retry/cache label changes; existing `page/test/pwa` tests stay green.

## Verification

- `cd src && pnpm exec vitest run page/test/pwa/runtimeCaching.test.ts page/test/scripts/caching.test.ts page/test/api/ApiProgressProvider.test.ts page/test/api/dailyTasksCache.test.ts page/test/api/dictationPhotoCache.test.ts`
  — 5 files / 53 tests passed: Workbox rule blocks/expiry/cacheable opaque responses, Retry
  force wiring, daily-task day-keyed caching/dedupe/day-mismatch rejection/task-mutation and
  topic-change invalidation/in-flight guard/failure non-caching, dictation photo per-profile
  keying/LRU/failed-load retry/delete/identity/provider clearing, and sign-out/provider reset.
- `cd src && pnpm exec vitest run page/test` — 53 files / 443 tests passed (all page behavior).
- `pnpm typecheck`, `pnpm build` and `pnpm check:dist` passed; the generated `dist/sw.js`
  contains the new image cache names.

## Documentation impact

- `docs/develop/page.md` (Workbox runtime cache entries, in-memory private photo cache and
  daily-task cache lifecycle).
- Existing PRD notes on online-only behavior remain accurate; no PRD requirement changes unless
  a cache-facing label/copy is added.
- No Worker/portal/operations changes.

## Risks

- **Private data leakage.** Persisting dictation photos would expose children's work on a shared
  device; keep them memory-only and clear on identity change/sign-out.
- **Stale daily tasks.** Missing an invalidation would show a task as undone after saving, or
  done after deleting a dictation. Make provider mutation hooks the single invalidation point
  and test every one; server remains authoritative on next read.
- **Cache growth.** Unbounded caches can consume device storage; use finite `maxEntries` and
  expiry for public images and a bounded LRU for private photos.
- **Route matching.** Over-broad URL patterns could cache API/auth responses; match only the
  immutable image prefixes and test the patterns.
- **Day boundary/timezone.** Use the shared UTC+8 day helper so the cached day agrees with the
  Worker's daily-task day.

## Out of scope

Offline practice or caching learner progress, outbox/session commits, or `/v1/content` beyond
existing HTTP ETag behavior. Persisting dictation photos or daily-task responses across reloads
(localStorage/IndexedDB/CacheStorage). Caching admin portal content, API JSON responses, or
user-specific shop data. New image upload formats/routes; changing image compression or upload
limits.
