# 70 — Platform

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §8, §10.

## 8. Technical Architecture

Mission 2 moved content and learner data from the browser to Cloudflare D1 behind a
Worker API, and made the app online-required. The SPA is a thin client: it renders what
the API returns and commits finished sessions back to it. See the
[Mission 2 sprint](../features/archive/mission-2/00-mission-2-sprint.md) and features 22–24.

### 8.1 Stack

| Layer | Choice |
|-------|--------|
| App type | PWA (installable, online-only) |
| Framework | React 19 + Vite 8 + TypeScript + Tailwind CSS 4 (promoted from `figma/`) |
| Storage | Cloudflare D1 behind the Worker API; the browser keeps only the session, outbox, and device flags |
| Content | D1, served as one bundle by `GET /v1/content` |
| Pronunciation | **Web Speech API** + IPA fallback |
| Routing | Hash routes (`#/home`, `#/practice`, …) |
| Hosting | Cloudflare Pages (app) + Cloudflare Workers (API) |
| Sync | Server-side; one profile per Entra `oid` |
| Backend | Hono Worker on Cloudflare Workers |

### 8.2 Storage Rules

- **D1 is authoritative** for content and user data. The browser is not a progress
  store.
- localStorage holds only the Entra session, the pending-session outbox, and device
  flags (install status, speech availability, last boot). The locale lives on the
  profile.
- **Do not** use IndexedDB, Dexie, SQLite, or WA-SQLite for live progress. The only
  IndexedDB access is the one-time Mission 1 import (feature 27), which reads
  `WordsWizardDB`, posts it to `POST /v1/me/import`, and deletes the database only
  after a successful import or an explicit discard.
- Every authenticated request carries the Entra access token. The Worker derives the
  `oid` from the validated token and never trusts a client-supplied user id.

### 8.3 Data Model

| Group | Tables |
|---|---|
| Content | `topics`, `packs`, `words`, `pack_words`, `avatars`, `avatar_stages`, `content_meta` |
| User | `users`, `profiles`, `buddies`, `progress`, `pack_introductions`, `sessions`, `session_metrics`, `metrics`, `metric_events`, `topic_exam_progress`, `exam_attempts`, `dictation_sessions`, `challenge_sessions` |

`users.oid` is the Entra object id and the only user key. Every user-owned table
declares `ON DELETE cascade` to `users(oid)`. `profiles` has one row per user (its `xp` is the
unspent wallet and `avatar` is the current buddy); `buddies` has one row per `(user_id, avatar_id)`
with the buddy's nullable custom name, `fed_xp`, `created_at` and `legendary_at`;
`progress` has one row per `(user_id, word_id)`; `pack_introductions` has one row per
`(user_id, pack_id, word_id)` and drives pack unlock.

`dictation_sessions` has one row per completed handwriting run, keyed by a client-generated id:
the frozen topic titles, the ordered `{ wordId, text }` snapshot, the private R2 `photo_key` and
its detected `photo_type` and `photo_bytes`. It cascades from `users.oid`; the photo object lives
outside D1 and is removed by the operator procedure.

`challenge_sessions` has one row per completed timed challenge, keyed by the session id, with the
correct/incorrect counts, elapsed duration and start/finish timestamps. It cascades from
`users.oid` and stores no words or typed answers.

**Coin and shop facts (features 72/79):** `profiles.coin_cents`, `coin_awards.amount_cents`,
`shop_items.price_cents` and `owned_cards.price_cents` are SQLite `INTEGER` cents (1 coin =
100 cents); the API and UI expose decimal `coins`/`priceCoins` values with at most two decimal
places. Migration `0015_coin_cents` converts the original integer columns ×100. The unique
`(user_id, day)` coin award ledger records 100 cents per completed UTC+8 daily-task day
(200 while Double Coins is active; feature 81 adds `shop_items.kind`/`buddy_avatar_id`,
`owned_cards.kind`/`buddy_avatar_id`, profile boost windows `double_xp_from`/`double_xp_until` and
`double_coin_from`/`double_coin_until`, streak-repair state `daily_repair_count`/`daily_repair_day`,
`profiles.current_buddy_id`, and rebuilds `buddies` with an instance `id` primary key allowing
duplicate avatars in migration `0016_system_items`);
purchases deduct cents atomically and owned snapshots keep their `price_cents`.

`sessions.kind` is `daily`, `monthly`, `free`, or `challenge`. `topic_exam_progress` has one row per
`(user_id, topic_id)`: `passed_parts`, `part_count`, `content_version`, `attempts`,
`last_attempt_at`, `completed_at` (sticky) and `updated_at`. `exam_attempts` has one row per
submitted part keyed by `(user_id, attempt_id)`, recording the topic, part index, pass flag and
missed word id for idempotency; **the typed spelling is never stored**. Badges are derived from
the existing counters and add no table.

**Identity facts** are copied from the verified access token on every authenticated
request and are never writable from a request body:

- `users.email` is nullable. It is the `email` claim, else `preferred_username`; a
  token with neither stores nothing, and a later token without one never clears a
  stored address.
- `profiles.role` is `user`, `teacher`, or `admin`, default `user`, with a database
  check constraint. The token's `roles` claim maps `admin > teacher > user`; an
  absent, malformed, or unknown claim means `user`. The token is authoritative, so a
  removed role downgrades on the next fresh token.
- `profiles.user_avatar_key` is a nullable R2 object key shaped
  `avatars/<oid>/<uuid>.<ext>`. The photo is the user's own upload, distinct from the
  buddy id in `profiles.avatar`.

**Profile facts** (v0.2 fields, keyed by `users.oid`):

```ts
Profile {
  userId: string                // users.oid
  name: string
  nickname: string              // user-editable display name (feature 76); name mirrors it
  characterName: string         // compatibility field holding the first buddy's catalogue name
  avatar: string
  currentTopicId: string | null // null until the topic picker completes
  xp: number
  createdAt: number
  lastPracticeAt: number        // set to createdAt at character creation
  completedSessions: number
  streakCount: number
  bestStreak: number
  lastStreakDate: string | null
  lastMonthlyReviewAt: number | null
  locale: 'en' | 'zh'
  role: 'user' | 'teacher' | 'admin'  // token-derived; default 'user'
  userAvatarKey: string | null        // R2 key; null until a photo is uploaded
}
```

**Progress record** is the v0.2 shape with `userId` in place of `profileId`:

```ts
Progress {
  userId: string
  wordId: string
  status: 'new' | 'learning' | 'mastered'
  strength: number          // 0–1, drives spacing
  nextReviewAt: number      // timestamp
  correctCount: number
  wrongCount: number
  firstSeenAt: number
  lastSeenAt: number
  masteryXpAwarded: boolean // prevents re-awarding the +10 mastery XP
}
```

`sessions`, `session_metrics`, `metrics`, and `metric_events` carry session history and
the per-user counters used by badges and server-side rules. The API computes them; the
client does not write an `oid` of its own, and there is no diagnostics view.

**Legacy import** (feature 27) merges Mission 1 IndexedDB rows into these tables and is
never additive:

- **Progress** — the row with the higher status rank (`new < learning < mastered`) wins;
  equal rank breaks on higher `strength`, then earlier `nextReviewAt`, then the cloud
  row. The winner is written whole, and `masteryXpAwarded` is `incoming OR cloud`.
- **Profile counters** — `xp`, session and streak counters take the larger value;
  `lastPracticeAt` and `lastMonthlyReviewAt` take the later timestamp; `lastStreakDate` takes
  the lexicographically later date. Old Mission 1 care/wake fields are accepted and ignored
  (feature 78). Identity fields (`name`, `nickname`, `characterName`, `avatar`,
  `currentTopicId`, `locale`, `createdAt`, `role`, `userAvatarKey`) are never imported.
- **Metrics** — `value` takes the larger of the two.

The same payload can therefore be replayed without changing a row. Unknown word ids and
metric names are skipped and counted, not failed.

**Browser state (not progress):** `localStorage` holds the Entra session, the unsent
session outbox, and device flags such as `installed`, `speechAvailable`, and
`lastBootAt`. Sign-out clears all three.

### 8.4 Startup

After sign-in, the app calls `GET /v1/me`.

- **Profile present:** normal flow. Boot drains the pending-session outbox before reads.
- **Profile absent:** route to Character Creation. The same copy covers first sign-in
  and a profile that no longer exists ("Let's make a new friend!").
- **API unreachable or `401`:** show the retry surface or return to sign-in. A `401`
  never falls through to Character Creation. There is no local fallback.
- A light post-session check re-reads `/v1/me`; if the profile is gone, show the
  graceful recovery entry point rather than a blank or broken screen.

### 8.5 Persistence & Data Safety (Online)

- **D1 is the source of truth** for content and progress. A device holds no progress
  and cannot drift from the server.
- The session commit is idempotent by session id. If the request fails, the finished
  session goes into the local outbox and is replayed on the next boot; the outbox is
  cleared when it is applied or when the user signs out.
- A browser kill or cleared storage loses only the session in progress and the outbox;
  it does not lose committed progress.
- **Mission 1 upgrade:** on the first boot of the new version after sign-in, the app reads
  the legacy `WordsWizardDB` and imports it automatically, then deletes it. A failed
  import leaves the database untouched and retries on the next boot; Profile carries a
  fallback card with Retry and Discard. Nothing is deleted before a successful import or
  an explicit discard.
- The install prompt remains a strong onboarding step, but installation is not a
  durability requirement: the profile follows the Entra account.
- Clock tampering and timezone changes are accepted: the client computes local day
  boundaries from the device clock.
- There is no in-app JSON export or diagnostics view (feature 38). The API remains the
  source of record; import is Phase 3.

### 8.6 Platform Notes

- **iPad Safari / installed PWA:** primary target. Online required. Web Speech voices
  vary by device; use tap-to-hear and IPA fallback.
- **Edge (desktop/Android):** primary development and debugging target.
- **No offline mode on any platform.** A missing network shows the retry surface, not
  cached progress.

### 8.7 App Shell & Service Worker

- Precache the app shell only: built JS/CSS/HTML, locales, manifest, and icons. Content
  comes from `/v1/content` and is never precached.
- Avatar art is cache-first at runtime; word images are cache-first with a bounded cache,
  whether served from `/v1/images/` or an older R2 URL. Admin-uploaded buddy stage images
  (feature 73) are served immutably from the separate `BUDDY_IMAGES` bucket through
  `/v1/buddy-images/*`; bundled relative stage paths remain valid. Shop card images use the
  separate `SHOP_IMAGES` bucket. Admin-uploaded badge images (feature 74) use the separate
  `BADGE_IMAGES` bucket and `/v1/badge-images/*`, with badge copy/image overrides stored in
  `badge_content` (migration `0012_badge_content`) and served in `/v1/content`. API responses
  are never cached by the service worker.
- A new service worker **does not** silently `skipWaiting`; the app shows "A new pack is
  ready!" and refreshes on confirmation.
- Content updates are server-side: a new `contentVersion` and `ETag` make a stale cache
  detectable without an app rebuild. The app still needs the network to read it.

### 8.8 Internationalization

- UI strings live in `locales/en.json` and `locales/zh.json`. A test asserts key
  completeness between the two files.
- Default locale: `navigator.language` starting with `zh` → `zh`; otherwise `en`.
  Stored per profile and editable in Profile.
- Word content uses `definitionEn` / `definitionZh` and paired examples. The
  introduction card and Word Detail show both language versions of the meaning and
  definition; the example follows the UI language, and Word Detail shows both example
  languages.
- **Bilingual meaning rule:** meaning and definition are never hidden by the UI
  language. This applies to the learning card and Word Detail (feature 20), replacing
  feature 19's English-only detail rule.
- Audio: English words use an English voice; Chinese UI read-aloud uses a Chinese voice.
- Chinese font: system CJK fallback stack; do not bundle a font in v1.

### 8.9 Hosting & Deployment

- **Cloudflare Pages** serves the child SPA at `words.nioh.uk` from `src/dist/` and the
  admin portal at `wordsadmin.nioh.uk` from `src/dist-portal/` — two Pages projects, one per
  app. **Cloudflare Workers Builds** deploys the API to `wordsapi.nioh.uk`; the Worker serves
  both front ends.
- All three are connected to the GitHub repository through Cloudflare's Git integration; a
  push to `master` builds and deploys. There is no deploy workflow and no Cloudflare
  deploy token in GitHub Actions.
- The admin portal reuses the child app's Entra registration. Both origins are listed in the
  Worker's `ALLOWED_ORIGINS`, and the Worker gates every `/v1/admin` route on the token's
  `roles` claim: anonymous is `401`, a signed-in `user` is `403 forbidden`, and only `teacher`
  or `admin` proceeds. The portal's Access Denied screen is presentation, not enforcement.
- The Worker deploy command applies pending D1 migrations before `wrangler deploy`, so
  production cannot run ahead of its schema.
- Hash routing means every route is a fragment (`#/home`), so `index.html` is the only
  document the server returns. No SPA rewrite or `_redirects` file is used; a missing
  file is a real 404.
- `_headers` (shipped from `src/public/`) carries the cache policy: hashed `assets/*`
  immutable for a year, artwork and icons for 7 days, locale JSON for 1 hour, and
  `index.html`, the service worker, and the manifest `no-cache`.
- **CI (GitHub Actions)** runs on pull requests to `develop`: frozen install, typecheck,
  tests, both builds (`build` and `build:portal`), and dist check. A separate gated job runs the
  remote D1 tier when the `WORDS_TEST_*` secrets exist; it never uses production credentials.
- Rollback is a Cloudflare deployment rollback for either project. Database migrations
  are forward-only; fix a bad migration with a new one.
- The `words.nioh.uk` and `wordsapi.nioh.uk` custom domains are attached in Cloudflare
  with automatic TLS. Setup is recorded in [operations.md](../operations.md).

---

## 10. Accessibility & Age-Appropriateness

- Large touch targets; clear fonts; high contrast; works on tablets.
- **Read-aloud everywhere:** UI text and word audio use Web Speech, with Chinese and
  English voices.
- IPA is shown whenever audio is unavailable.
- Semantic HTML and labels remain the fallback for screen readers when no voice exists.
- Minimal reading-heavy screens; lean on image, audio, and interaction.
- Short sessions; no punishing default timers.
- Encouraging tone throughout; never punitive language.
- Bilingual UI reduces comprehension barriers.
- Animations respect `prefers-reduced-motion`.
