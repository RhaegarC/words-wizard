# Deploy the Worker

The API is a Hono Worker in `src/worker`, with a D1 binding and the custom domain
`wordsapi.nioh.uk`. Cloudflare Workers Builds builds and deploys it from Git — no GitHub
deployment workflow and no Cloudflare deploy token are involved.

## Local development

### Configure

The Worker reads its vars from `src/worker/wrangler.jsonc`. Replace `EXPECTED_AUDIENCE` and
`EXPECTED_TENANT` (the API client id and the **home tenant** id); the issuer and key-set values are
already the `common` ones:

| Var | Value |
|---|---|
| `JWKS_URL` | `https://login.microsoftonline.com/common/discovery/v2.0/keys` |
| `TOKEN_ISSUER` | `https://login.microsoftonline.com/common/v2.0` |
| `EXPECTED_AUDIENCE` | the API application (client) id |
| `EXPECTED_TENANT` | the home tenant id — the only tenant whose app roles are trusted |
| `ALLOWED_ORIGINS` | must include `http://localhost:8443` and `http://localhost:8444` |

A `TOKEN_ISSUER` carrying `/common/v2.0` selects multi-tenant mode: tokens from any Entra tenant
and personal Microsoft accounts are accepted, `tid` must be a GUID, and the issuer must be the
template with that `tid` in place of `common`. Roles are honoured only when `tid` is
`EXPECTED_TENANT`. A `common` issuer paired with a tenant-specific `JWKS_URL`, or with an
`EXPECTED_TENANT` that is not a GUID, is refused at startup (`config_missing`). To restrict
sign-in to one tenant, name that tenant in `TOKEN_ISSUER` and `JWKS_URL` as well.

The `d1_databases[0].database_id` placeholder does not matter locally: `--local` never contacts a
remote database, and the id is only used before a deploy. The `r2_buckets` bindings `AVATARS`,
`WORD_IMAGES`, `SHOP_IMAGES`, `BUDDY_IMAGES`, `BADGE_IMAGES` and `DICTATION_PHOTOS` are emulated the same way: uploads land in the local persistence directory and need
no credentials. There is no local secret, so no
`.dev.vars` file is needed. To try an override without editing the file, pass it on the command
line:

```bash
pnpm exec wrangler dev --config worker/wrangler.jsonc --var EXPECTED_TENANT:<tenant-id>
```

### Apply migrations to the local database

Local D1 starts empty. Apply the committed migration set before the first run and after adding a
migration:

```bash
cd src
pnpm exec wrangler d1 migrations apply DB --local --config worker/wrangler.jsonc
npx wrangler d1 execute words-wizard-prd --local --file=../docs/develop/content/scripts/initData.sql
```

- Only unapplied migrations run, so the command is safe to repeat.
- `wrangler d1 migrations list DB --local --config worker/wrangler.jsonc` shows what is pending.
- The database lives under `src/worker/.wrangler/state/` (gitignored) and survives a restart.
- To start from an empty database, stop the dev server, delete `src/worker/.wrangler/state/`, and
  apply again. This also discards seeded content and any local profiles; the committed migrations
  recreate the content, not the users.

Apply migrations with the dev server stopped. `wrangler dev` opens the local database at startup;
a new table is normally visible on the next request, but a schema change is easiest to reason
about after a restart.

### Run

```bash
cd src
pnpm worker:dev    # http://localhost:8787
```

`pnpm worker:dev` passes `--infer-origin-from-routes false`, so the Worker sees the real local
request origin (`http://localhost:8787`) instead of the configured production route. Every
uploaded image URL derives from that origin, so without the flag local uploads would be stored
with `http://wordsapi.nioh.uk/...` and fail to load on localhost. If you invoke `wrangler dev`
directly, pass the same flag:

```bash
pnpm exec wrangler dev --config worker/wrangler.jsonc --infer-origin-from-routes false
```

`pnpm worker:deploy` targets production — do not run it to test a local change.

### Avatars

Three routes touch R2. All of them require authentication except the public reader:

| Route | Behaviour |
|---|---|
| `POST /v1/me/avatar` | multipart `file`, ≤2 MiB, JPEG/PNG/WebP by magic bytes; stores `avatars/<oid>/<uuid>.<ext>`, replaces and deletes the previous object, returns `{ key }` |
| `DELETE /v1/me/avatar` | idempotent `204`; clears the stored key and deletes the object |
| `GET /v1/avatars/*` | public, no auth; serves the object with `Cache-Control: public, max-age=31536000, immutable` |

`src/worker/avatar.ts` owns the constants and pure checks: `detectImageType` reads the file's
signature rather than trusting `Content-Type`, `avatarKey` builds the storage path, and
`isAvatarKey` rejects anything outside `avatars/<one-segment>/<one-segment>.<ext>`. The public
route validates the key **before** calling R2, so a traversal attempt or an arbitrary key is a
`404` and never a bucket read.

`src/worker/r2.ts` declares the minimal structural interface (`get`, `put`, `delete`) so the
Worker does not depend on `@cloudflare/workers-types`. `requireAvatars(env)` in `config.ts`
throws `ConfigError("AVATARS")` — the same `config_missing` 500 as a missing `DB` — if the
binding is absent.

The object is written **before** the profile row is updated. If the row update fails, the new
object is deleted again, so a failed request leaves neither a stale key nor an orphan.

Local uploads and the public reader work against the emulated bucket; `pnpm test` uses its own
temporary persistence directory.

### Word images

Word pictures use a **separate** bucket, `words-wizard-images`, bound as `WORD_IMAGES`; the avatar
bucket and its keys are never touched. Two staff routes and one public reader:

| Route | Behaviour |
|---|---|
| `POST /v1/admin/words/:id/image` | multipart `file`, ≤2 MiB, JPEG/PNG/WebP by magic bytes; stores `word-images/<wordId>/<uuid>.<ext>`, sets `words.image`, deletes the previous object, bumps the content version |
| `DELETE /v1/admin/words/:id/image` | clears `words.image`, deletes the object, bumps the version; removing an absent image is a version-neutral no-op |
| `GET /v1/images/*` | public, no auth; validates the key shape before reading R2, serves the stored type with `Cache-Control: public, max-age=31536000, immutable` |

`src/worker/wordImage.ts` owns the key shape, the URL derivation, and the size cap;
`detectImageType` and the extension type come from `avatar.ts`, so both buckets accept the same
three formats and trust neither the declared content type nor the filename. The upload checks
`Content-Length` before parsing the multipart body and checks the file again afterwards; a rejected
upload writes nothing and leaves the version alone.

The stored URL is derived from the **request origin**: `<origin>/v1/images/<key>`. In production
that is the public API host; locally it is the dev server's origin. `wrangler dev` rewrites the
origin to the first configured custom-domain route unless it is started with
`--infer-origin-from-routes false`; `pnpm worker:dev` and the host-tier harness both pass it.
Without it a stored image URL points at production and cannot be fetched on a developer machine.

The object is written before the row update and deleted again if the batch fails; the previous
object is deleted best-effort only after the row update succeeds, so a failed delete leaves no row
pointing at a missing object. `requireWordImages(env)` throws `ConfigError("WORD_IMAGES")` when the
binding is absent.

### Shop card images

Shop card pictures use a **third** bucket, `words-wizard-shop-images`, bound as `SHOP_IMAGES`.
The public URL is `<origin>/v1/shop-images/<itemId>/<uuid>.<ext>`; the R2 key keeps the bucket
prefix (`shop-images/<itemId>/<uuid>.<ext>`), which the public route adds before key validation.

| Route | Behaviour |
|---|---|
| `POST /v1/admin/shop/items/:id/image` | multipart `file`, ≤2 MiB, JPEG/PNG/WebP by magic bytes; stores `shop-images/<itemId>/<uuid>.<ext>`, sets `shop_items.image_url`, deletes the previous object; no content-version bump |
| `DELETE /v1/admin/shop/items/:id/image` | refuses `409` while the item is active; clears `image_url` and deletes the object; removing an absent image is a no-op |
| `GET /v1/shop-images/*` | public, no auth; validates the key shape before R2, serves the stored type with `Cache-Control: public, max-age=31536000, immutable` |

`src/worker/shopImage.ts` owns the key shape, URL derivation and cap; `detectImageType` still
comes from `avatar.ts`. The object is written before the row update and deleted if the update
fails; the previous object is deleted best-effort only after success. A missing binding fails
with `config_missing` naming `SHOP_IMAGES`.

### Buddy stage images

Buddy stage pictures use a **fourth** bucket, `words-wizard-buddy-images`, bound as
`BUDDY_IMAGES`. The R2 key is `buddy-images/<avatarId>/<stage>/<uuid>.<ext>` and the public URL is
`<origin>/v1/buddy-images/<avatarId>/<stage>/<uuid>.<ext>`; the route adds the `buddy-images/`
prefix before key validation.

| Route | Behaviour |
|---|---|
| `POST /v1/admin/buddies/:id/stages/:stage/image` | multipart `file`, ≤5 MiB, JPEG/PNG/WebP/GIF by magic bytes; stores the stage under a fresh key, upserts `avatar_stages.file` with the absolute URL, bumps the content version and deletes the previous uploaded object best-effort |
| `DELETE /v1/admin/buddies/:id/stages/:stage/image` | refuses `409` while the buddy is active; deletes the stage row and the uploaded object (if any), bumps the content version; removing an absent stage is a no-op |
| `GET /v1/buddy-images/*` | public, no auth; validates the key shape before R2, serves the stored type with `Cache-Control: public, max-age=31536000, immutable` |

`src/worker/buddyImage.ts` owns the key shape, URL derivation, cap and `detectBuddyImageType`
(common types from `avatar.ts` plus GIF87a/GIF89a). A failed row write deletes the new object, and a missing binding fails
with `config_missing` naming `BUDDY_IMAGES`.

### Badge images

Badge pictures use a **fifth** bucket, `words-wizard-badge-images`, bound as `BADGE_IMAGES`.
The R2 key is `badge-images/<badgeId>/<uuid>.<ext>` and the public URL is
`<origin>/v1/badge-images/<badgeId>/<uuid>.<ext>`; the route prepends the `badge-images/` prefix
before key validation (badge ids include dots such as `collection.bronze` and `topic.forest`).

| Route | Behaviour |
|---|---|
| `POST /v1/admin/badges/:id/image` | multipart `file`, ≤2 MiB, JPEG/PNG/WebP by magic bytes; writes the image URL into `badge_content`, bumps the content version and deletes the previous uploaded object best-effort |
| `DELETE /v1/admin/badges/:id/image` | clears the image URL, deletes the object, deletes an image-only row or keeps the copy override, bumps the content version; absent image is a no-op |
| `GET /v1/badge-images/*` | public, no auth; validates the key shape before R2, serves the stored type with `Cache-Control: public, max-age=31536000, immutable` |

`src/worker/badgeImage.ts` owns key/URL/cap rules. A failed row write deletes the new object; a
missing binding fails with `config_missing` naming `BADGE_IMAGES`.

### Badge content overrides (feature 74)

- **Schema — migration `0012_badge_content`:** creates `badge_content` keyed by `badge_id` with
  nullable bilingual name/description overrides, nullable `image_url` and `updated_at`. A CHECK
  requires all four copy fields to be present/non-empty together or all null; image-only rows are
  valid.
- **Overrides:** rows are created lazily and replace both localized names and descriptions as one
  complete package, or default copy applies; `image_url` overrides the emoji mark independently.
  Fixed medal ids and topic-trophy ids (`topic.<topicId>`) are validated against
  `MEDAL_DEFINITIONS` or existing `topics` rows (archived topics keep editable overrides);
  thresholds, facts, categories, derivation and earned state are untouched.
- **Admin routes (staff gate, no-store, `If-Match`, content-version bump):**
  `GET /v1/admin/badges` returns the 18 medals + live-topic trophies + archived topics with stored
  overrides, with effective copy/image and raw override fields; `GET /v1/admin/badges/:id` returns
  one entry; `PATCH /v1/admin/badges/:id` saves or clears bilingual copy (all four non-empty
  strings, or all blank to clear); image routes are described above. Unknown ids are `404`,
  partial/overlong copy is `422`.
- **Content delivery:** `/v1/content` includes `badgeOverrides` (all stored rows, sorted by
  badge id) alongside the existing bundle; `validateContent` rejects malformed ids, duplicates,
  incomplete copy and non-http(s) image URLs. Cached bundles without `badgeOverrides` remain valid
  and fall back to defaults.

### Legacy import

`POST /v1/me/import` merges a Mission 1 device export into the token owner's rows.

| Aspect | Behaviour |
|---|---|
| Auth | required; rows are written for the token's `oid` only |
| Body | `{ profile, progress, metrics }`, camelCase, **256 KiB** cap (other routes keep 64 KiB) |
| Success | `{ progress: { imported, skipped }, metrics: { imported, skipped }, profileUpdated, me }` — `me` replaces the client snapshot in one round trip |
| Errors | `401` anonymous; `404 profile_not_found` before character creation; `422 validation_failed` for a malformed or oversized payload, with nothing written |
| Methods | `ROUTES` declares `POST` only, so another method is `405` with `Allow: POST` |

The payload validator lives in `src/shared/legacyImport.ts` (`parseLegacyImport`). It rejects
unknown fields, identity fields, duplicate word ids or metric names, more than 512 progress rows,
more than 32 metric rows, and out-of-range counters/timestamps. Unknown word ids and metric names
are **not** rejected: the merge looks them up, skips them, and counts them in `skipped`.

The merge is done in SQL in `src/worker/db/queries.ts`, never read-then-write:

- `progress` — one `INSERT ... ON CONFLICT(user_id, word_id) DO UPDATE`; the `CASE` keeps the row
  with the higher status rank (`new < learning < mastered`), then higher `strength`, then earlier
  `next_review_at`; a full tie keeps the stored row. `mastery_xp_awarded` is the OR of both.
- `profiles` — one `UPDATE` using `MAX` for counters and non-null timestamps and a `CASE` that
  keeps the stored value when the incoming one is `NULL` (otherwise `MAX`) for the nullable
  timestamps. Feature 60 removed the old streak fields from the payload merge; the daily-task
  streak columns are never written by a legacy import. Identity columns are absent from the
  statement.
- `metrics` — one `INSERT ... ON CONFLICT(user_id, name) DO UPDATE` with `MAX` for the value and a
  conditional `updated_at`.

Every statement is idempotent, so replaying the same payload changes nothing. Profile and metrics
share one atomic `db.batch` (≤33 statements); progress is written in chunks of **90** statements
because D1 caps bound parameters at 100. Progress is therefore not one atomic batch: a failed run
leaves a valid prefix and the retry converges.

### Buddy collection and feeding

Feature 57 adds `buddies` (migration `0007_buddy_collection`): one row per started avatar, keyed
`(user_id, avatar_id)`, with nullable custom `name` (null = built-in avatar name), `fed_xp`
(`>= 0`), `created_at` and `legendary_at`. The migration backfills a row for every existing
profile from `avatar`, `character_name` and `xp` (Legendary when `xp >= 2000`) and resets
`profiles.xp` to 0. `profiles.xp` is now the unspent XP wallet; practice/session commits only add
to it. `GET /v1/me` and every profile read return `buddyFedXp` (the current buddy's fed XP, the
input to stage/progress) and `buddies` (all rows); `profiles.avatar` is the current buddy.

- `POST /v1/me/buddy/feed` — authenticated owner, no body. Reads the wallet and current buddy,
  moves `min(next threshold − fed_xp, wallet)` 1:1 to the buddy in one atomic D1 batch (guarded so
  concurrent clicks cannot double-spend), sets `legendary_at` at 2,000, records `stage.up` once
  per threshold crossed, and returns the updated `/v1/me` shape. A 0 wallet or Legendary buddy is a
  no-op returning the current state.
- `POST /v1/me/buddy/select` — body `{ avatarId }` only. Requires the current buddy to be
  Legendary, an existing avatar id from `avatars`, and no existing buddy row for that avatar
  (422 otherwise). Inserts the new row (`fed_xp = 0`, `name = NULL`, `created_at = now`), switches
  `profiles.avatar` to the built-in avatar name (feature 78 removed the old frozen-day/wake
  updates), and returns the updated `/v1/me` shape.
- `PATCH /v1/me/profile` accepts only `currentTopicId`, `locale` and (feature 76) `nickname`;
  `characterName`/`avatar` are unknown fields. Initial profile creation still sets the first buddy
  and also inserts its `buddies` row; deleting the user cascades the buddy rows.

### Profile nickname (feature 76)

- **Schema — migration `0013_profile_nickname`:** adds `profiles.nickname TEXT NOT NULL DEFAULT
  'Friend'` with `CHECK (length(trim(nickname)) > 0)` and backfills every existing profile from
  `character_name` (falling back to `'Friend'` only if the legacy value is blank). Buddy rows and
  other profile columns are untouched.
- **Read shape:** every profile read (including `GET /v1/me`) returns `nickname` and mirrors it in
  `name`; `characterName` remains the compatibility field holding the first buddy's catalogue
  name and never drives the user display name.
- **Create (`POST /v1/me/profile`):** accepts optional `nickname`. A valid value is trimmed and
  stored; missing/null/blank falls back to `Friend` for `en` and `朋友` for `zh`. Wrong type,
  over 16 Unicode code points, or control/line-break characters is `422` with
  `nickname-invalid` in the validation issue list. Nickname is not unique.
- **Patch (`PATCH /v1/me/profile`):** accepts `nickname` alongside `currentTopicId` and `locale`;
  the value must be a valid trimmed non-empty 1–16 code-point string without controls/line breaks
  (`validateCharacterName`, otherwise `422`). It is written only for the token's own `user_id`,
  never changes buddy rows or `character_name`, and `oid`/user id fields remain unknown fields.
- **Shared rule:** `src/shared/characterName.ts` owns `validateCharacterName` and
  `defaultNickname`/`DEFAULT_NICKNAMES`; `worker/profileInput.ts` applies it before any database
  call. `GET /v1/me` returns `nickname` alongside the existing profile fields; invalid or missing
  initial names are never stored blank.

### Dictation

`POST /v1/me/dictations` stores one completed paper-dictation run and its required photo.

| Aspect | Behaviour |
|---|---|
| Auth | required; owner is the token's `oid`, never a body field |
| Body | `multipart/form-data`: `id` (UUID), `topicId`, `words` (JSON array of 1–30 distinct ids), optional `difficulty` (`beginner`/`intermediate`/`expert`, default `beginner`), `file` |
| Photo | required; JPEG, PNG, or WebP by magic bytes; at most **5 MiB** after client normalisation |
| Success | `201` `{ id, topicId, createdAt, wordCount, photo: { contentType, bytes } }`; no photo URL; `Cache-Control: no-store`; the first save also adds the level's XP to `profiles.xp` (Beginner 20, Intermediate 40, Expert 60) |
| Replay | the same `id` for the same caller returns the stored record with `200` and writes nothing; another caller's id is `404`, not a conflict |
| Errors | `401` anonymous; `422 validation_failed` for an unknown topic, a word outside the topic, an unlearned word, a malformed/empty/duplicate list, an unknown difficulty, or a missing, invalid, or oversize photo |

The Worker reads the topic titles and each word's `text` from the live content and stores them as
a frozen snapshot; the client sends ids only. Every word must belong to the topic and have a
`progress` row for the caller. The record is keyed by the client-generated id, and the object key
is `dictation/<oid>/<id>` with no extension in the private `DICTATION_PHOTOS` bucket. A retry
overwrites the same object. The object is written before the row; a duplicate id keeps the first
row and returns it, and an insert failure deletes the just-written object. The bucket has no public
domain: feature 43 streams the photo through the Worker.

The schema is `dictation_sessions` (migration 0005). This route writes no progress, session,
metric, or badge row; its only profile write is the guarded `xp = xp + ?` update for the fixed
difficulty reward, placed in the same batch immediately after the dictation insert so a duplicate
`id` (`changes() = 0`) awards nothing.

### Timed challenge

Feature 53 adds two owner-scoped routes under the existing `/v1/me/*` authentication.

`POST /v1/me/challenges` takes the standard server session-commit payload with
`session.kind = "challenge"` plus a `challenge` block:

```json
{
  "challenge": {
    "correctCount": 12,
    "incorrectCount": 3,
    "durationSeconds": 95,
    "startedAt": 1796500000000
  }
}
```

| Aspect | Behaviour |
|---|---|
| Success | `200` `{ me, challenge: { id, finishedAt, correctCount, incorrectCount, durationSeconds, xpEarned } }`; `Cache-Control: no-store` |
| Progression | at least one answer: one `sessions` row (`kind = challenge`), one `challenge_sessions` row, the profile, progress rows and metrics in one `db.batch` |
| Zero answers | the `sessions` row (xp 0) and `challenge_sessions` row only; no profile, progress or metric statement |
| Replay | the same `id` for its owner returns the stored result and writes nothing; an id owned by another user answers `404` |
| Validation | `422 validation_failed` for a non-challenge kind, a missing/malformed challenge block, a negative count or duration, a bad clock, or the standard session issues; up to 200 progress rows are allowed |
| Schema | migration `0006_timed_challenge` widens `sessions.kind` to include `challenge` and creates `challenge_sessions` (counts, duration, timestamps; `ON DELETE cascade` to `users.oid`) |

`GET /v1/me/challenges?limit=20&before=<cursor>` returns the caller's history, newest first, keyset
on `(finished_at, id)`:

```json
{
  "items": [
    {
      "id": "challenge-1",
      "finishedAt": 1796500000000,
      "correctCount": 12,
      "incorrectCount": 3,
      "durationSeconds": 95,
      "xpEarned": 29
    }
  ],
  "nextCursor": "…"
}
```

`limit` defaults to 20 and is capped at 50; a malformed cursor or non-positive limit is `422`.
`xpEarned` comes from the session row. There is no staff read and no delete route.

### Daily tasks

Feature 59 adds one owner-scoped read under the existing `/v1/me/*` authentication:

`GET /v1/me/daily-tasks` returns `Cache-Control: no-store` and:

```json
{
  "day": "2026-12-18",
  "newWords": true,
  "dictation": false,
  "challenge": false,
  "completedCount": 1,
  "done": false,
  "noNewWords": false
}
```

- **UTC+8 day:** `src/shared/dailyTasks.ts` defines `utc8DayKey` and `utc8DayRange` (fixed +08:00,
  no DST). The Worker computes the range from `Date.now()`; the device timezone and client
  `localDate` are not used.
- **Completion:** task 1 (`newWords`) is true when `sessions` has a `kind = 'daily'` row with
  `finished_at` in `[start, end)`, or a `kind = 'free'` row in that range when `noNewWords` is
  true. `dictation` is true when the owner has a `dictation_sessions` row with `created_at` in the
  range (deleting the record removes it). `challenge` is true when a `challenge_sessions` row has
  `finished_at` in the range and `correct_count + incorrect_count > 0`. `kind = 'monthly'` and
  abandoned runs never count. `completedCount` counts the three booleans and `done` is all three.
- **`noNewWords`:** true only when the profile has a current topic and every live pack word of that
  topic (`topics.archived_at`, `packs.archived_at` and `words.archived_at` all null) has a
  `pack_introductions` row for the caller. A missing profile answers `404 profile_not_found`.
- **Storage:** derived on every read from existing tables; no new table, migration or save-payload
  change. `src/worker/db/dailyTasks.ts` owns the queries; `src/worker/me.ts` owns the route.

### Daily-task streak

Feature 60 replaces the practice-based streak with a strict daily-task streak on the fixed UTC+8
day.

- **Schema — migration `0008_daily_task_streak`:** rebuilds `profiles` without `streak_count`,
  `best_streak` and `last_streak_date`, preserving every other column and row, and adds
  `daily_streak_count` (`DEFAULT 0 NOT NULL`), `daily_best_streak` (`DEFAULT 0 NOT NULL`) and
  `daily_last_complete_date` (nullable). No old data is backfilled: every profile starts at
  0/0/null.
- **Pure helper:** `src/shared/dailyStreak.ts` — `advanceDailyStreak` handles same-day idempotency,
  earlier/future-day no-ops, consecutive +1, gap reset to 1, and monotonic `best`;
  `effectiveDailyStreak` returns the current count while the last complete day is today or
  yesterday UTC+8, otherwise 0, and always the stored best.
- **Atomic advancement:** when a daily or Random Practice (`kind = 'free'`) session commit, a
  dictation save, or a challenge commit with at least one answer is written, the Worker reads the
  existing facts for that activity's UTC+8 day plus the incoming activity, applies the feature 59
  completion rule (`readDayFacts`/`buildDailyTasks`), and appends a streak `UPDATE profiles` to the
  same `db.batch` as the activity write. A failed batch advances nothing. Only the activity's own
  day is checked, so pre-release history is never scanned. The dictation insert guards its streak
  update with `changes() = 1` so a concurrent duplicate insert cannot advance it. Feature 72 adds
  the guarded coin-award statements to this same completion path (see *Shop and coins* below).
- **Read:** `GET /v1/me` keeps returning `streakCount` (effective current) and `bestStreak`; the
  old `lastStreakDate` field is gone. `readDailyTasks` and `/v1/me/daily-tasks` are unchanged in
  shape.
- **Session payload:** `streakCount`, `bestStreak` and `lastStreakDate` are removed from the
  server profile commit; the server validator refuses them (`profile-value-invalid`) if a stale
  client sends them. The client `ProfileCommit` no longer constructs them. The server is the only
  writer of the streak columns.
- **Care Tokens (feature 78):** removed together with freeze/quick-wake, `/v1/me/care`, dormancy
  and the four care profile columns; migration `0014_remove_care_tokens` rebuilds `profiles`
  without `last_wake_at`, `frozen_days`, `care_tokens` and `sessions_since_last_token` while
  preserving all other columns/data. Session commits now reject stale care fields alongside the
  removed streak fields. Legacy import still accepts old care/wake fields and ignores them.
- **Badges:** `MEDAL_DEFINITIONS` has 18 medals; the streak category uses six ordered tiers
  (`week1`/`week2`/`month1`/`month3`/`month6`/`year1`) at 7/14/30/90/180/365 best-streak days, and
  the old three streak medals/copy are removed.

### Shop and coins (features 72/79)

- **Shared cents rules (`src/shared/coins.ts`):** `COIN_CENTS = 100` and
  `MAX_COIN_PRICE_COINS = 1_000_000` (100,000,000 cents). `parseCoinCents` parses a decimal
  coin number or trimmed decimal string (at most two decimal places, non-negative, finite and
  in range) into exact integer cents using string arithmetic, rejecting negatives, non-finite
  values, more than two decimal places and over-max prices. `formatCoinCents`/`formatCoins`
  format trimmed decimals without trailing zeros (`1`, `1.5`, `2.75`, `0`). API contracts
  keep decimal `coins` and `priceCoins`; Worker and D1 keep integer cents.
- **Schema — migrations `0010_shop_coins` and `0015_coin_cents`:**
  - `profiles.coin_cents INTEGER NOT NULL DEFAULT 0 CHECK (coin_cents >= 0)`; migration 0015
    rebuilds `profiles`, migrating `coins * 100` and preserving every other column, check and
    foreign key.
  - `coin_awards(user_id, day)` primary key with `amount_cents > 0` check (`amount * 100`
    from 0010's `amount = 1`) and cascade to `users`; the unique `(user_id, day)` row is the
    idempotency guard, and daily awards are 100 cents.
  - `shop_items` with bilingual title/description, nullable `image_url`, `price_cents >= 0`,
    `stock >= 0`, `active IN (0, 1)` (default 1 at the table level; API creates inactive),
    timestamps. Migration 0015 renames `price_coins` to `price_cents` and multiplies values ×100.
  - `owned_cards` one row per purchase with a snapshot of title/description/image/price, item
    reference (no delete), user cascade, `purchased_at` and nullable `used_at`; migration 0015
    renames `price_coins` to `price_cents` and multiplies snapshot prices ×100.
- **Coin award:** the same daily-task completion check as the streak runs on a daily/Random
  Practice session commit, a dictation save, and a challenge commit with answers. When the day is
  complete, `INSERT OR IGNORE INTO coin_awards (user_id, day, amount_cents, awarded_at)` with
  `amount_cents = 100` and a guarded `coin_cents = coin_cents + 100` update are appended to the
  same `db.batch` as the activity write; `changes() = 1` gates both the increment and the
  dictation/duplicate-insert cases. Re-saving or deleting an activity never awards a second coin
  or claws one back. `GET /v1/me` exposes decimal `profile.coins` derived from `coin_cents`;
  clients cannot set it.
- **Child routes (owner-scoped, no-store):**
  - `GET /v1/me/shop` → `{ coins, items, cards }`; decimal coin/price values are derived from
    integer cents at the response boundary, only active items are listed and cards are the
    caller's own snapshots.
  - `POST /v1/me/shop/purchase` body `{ itemId }` → updated `ShopState`. Pre-checks active,
    stock > 0 and sufficient `coin_cents` (the item's decimal price is parsed to exact cents),
    then one D1 batch deducts `coin_cents` conditionally, decrements stock guarded by
    `changes() = 1`, and inserts the owned-card snapshot copying `price_cents` from the item
    row. Lost races return `409` with nothing written; repeated purchases create distinct cards.
  - `POST /v1/me/shop/cards/:id/use` → updated `ShopState`; marks only the caller's available
    card `used_at` once (`409` if already used, `404` for another owner's card).
- **Admin routes (staff gate, no-store):** `GET/POST /v1/admin/shop/items`,
  `GET/PATCH /v1/admin/shop/items/:id`, `POST/DELETE /v1/admin/shop/items/:id/image`. Create
  defaults inactive and rejects `active: true` before an image exists; PATCH validates the merged
  active state against the stored image; no delete route. Create/PATCH accept decimal
  `priceCoins` (0–1,000,000 coins, at most two decimal places) and store exact integer
  `price_cents`; negative, non-finite, >2-decimal and over-max prices return `422`
  (`invalid-price`). Shop writes do not bump the content version.

### System items (feature 81)

- **Schema — migration `0016_system_items`:** adds `shop_items.kind` (`card`, `double_xp`,
  `double_coin`, `streak_freeze`, `buddy_egg`, default `card`) and nullable `buddy_avatar_id`
  (unique), plus `owned_cards.kind`/`buddy_avatar_id`. It seeds `system-double-xp`,
  `system-double-coin`, `system-streak-freeze` and one `egg-<avatarId>` per existing avatar,
  all inactive at price 0/stock 0. Profiles gain `current_buddy_id`, `double_xp_from/_until`,
  `double_coin_from/_until`, `daily_repair_count` and `daily_repair_day`; `buddies` is rebuilt
  with a stable `id` primary key (no unique `(user_id, avatar_id)`), existing rows get
  `buddy:<user_id>:<avatar_id>` ids and `current_buddy_id` points at the current avatar row.
- **Copy/image resolution:** `src/shared/systemItems.ts` owns stable ids, kinds, emoji fallbacks
  and bilingual copy. Global system items always return their fixed copy; buddy eggs derive
  `"<name> Egg"` / `"<nameZh> 蛋"` and descriptions from the current avatar row, with the egg
  stage art (`assetSrc`) as default image until an admin uploads one. Admin Shop/API responses
  expose the effective `kind`, `buddyAvatarId`, bilingual title/description and `imageUrl`.
  Admin PATCH rejects title/description/kind edits on system items and ignores those columns when
  updating; only price, stock, active and image change. System items do not require an uploaded
  image to activate; an egg whose buddy is archived cannot activate. Admin buddy create inserts
  its egg row in the same batch; archive deactivates the egg (restore leaves it inactive).
- **Purchase/Use (`POST /v1/me/shop/purchase`, `POST /v1/me/shop/cards/:id/use`):** purchases copy
  `kind`/`buddy_avatar_id` into the owned snapshot as before. `ShopState` is
  `{ coins, items, cards, profile }`; GET and purchase/Use return the updated profile snapshot.
  Use validates the card kind first, then runs one guarded D1 batch (mark `used_at` plus effect)
  and returns the refreshed state; rejection writes nothing and leaves the card Available.
  - `double_xp` / `double_coin`: reject while `now < *_until`; otherwise set `*_from = now` and
    `*_until = utc8DayRange(now).end + 6 days` (seven UTC+8 calendar days including today).
    `src/shared/boosts.ts` owns window/doubling helpers; `buildSessionCommit` doubles total
    answer + completion + mastery XP for sessions whose `completedAt` is in the Double XP window
    (summary, payload XP, wallet and metrics), while the Worker doubles the daily coin award to
    200 cents when the activity timestamp is in the Double Coin window.
  - `buddy_egg`: requires the current buddy (`current_buddy_id`) to be Legendary and the snapshot
    avatar to exist (archived owned targets allowed); inserts a fresh `buddies` row (id
    `buddy-<uuid>`, `fed_xp = 0`) and moves `profiles.avatar` and `current_buddy_id` to it.
    Duplicate avatars are allowed.
  - `streak_freeze`: `repairDailyStreak` (shared) accepts exactly one missed yesterday. Before
    today's completion it moves `daily_last_complete_date` from D-2 to D-1 while keeping count and
    best. An exact one-day reset on today's completion stores `daily_repair_count`/`daily_repair_day`;
    using the card that day restores `count = repairCount + 1` and `best = max(best, count)`, then
    clears the repair fields. Longer gaps, no prior streak or stale repair day reject with 409.
- **Buddy routes:** `POST /v1/me/buddy/feed` targets the current instance by `current_buddy_id`;
  `POST /v1/me/buddy/select` and its parser/provider method are removed. `/v1/me` returns buddy
  instances with ids, `currentBuddyId`, and the four boost window fields.
- **Daily completion:** `dailyCompletionForActivity` takes the award cents computed with
  `coinAwardCents(profile, activityAt)` (100 or 200 cents); the chosen amount is written to
  `coin_awards.amount_cents` and added to `profiles.coin_cents` in the same atomic batch.

### Buddy catalogue (feature 73)

- **Schema — migration `0011_buddy_catalogue`:** adds nullable `avatars.archived_at` (null = active
  and selectable, timestamp = archived/inactive) and clears legacy per-child custom names with
  `UPDATE buddies SET name = NULL`. Existing eight buddies, their stage rows and child buddy
  assignments are preserved.
- **Content rules:** variable avatar count with **at least one active** buddy; unique ids; both
  bilingual names non-empty; valid `#rrggbb` colours; every active buddy requires all five stage
  files (bundled relative path or absolute http(s) URL). Archived/inactive buddies stay in
  `/v1/content` (so existing owners render them) and may have incomplete stage sets while drafts.
- **Admin routes (staff gate, no-store, `If-Match` version handling, content-version bump):**
  - `GET /v1/admin/buddies`, `GET /v1/admin/buddies/:id` → `{ contentVersion, buddies|buddy }`
    including archived entries and stage maps.
  - `POST /v1/admin/buddies` creates an **inactive** buddy with a generated slug id and appended
    `sort_order`; `PATCH /v1/admin/buddies/:id` edits bilingual names and colours;
    `PUT /v1/admin/buddies/order` reorders every buddy; `POST /v1/admin/buddies/:id/archive`
    keeps at least one active buddy; `POST .../restore` requires all five stage images.
  - Stage image routes are described under *Buddy stage images* above.
- **Child/owner behaviour:** `POST /v1/me/profile` and `POST /v1/me/buddy/select` accept only
  active (`archived_at IS NULL`) avatars; selecting a new buddy no longer rewrites
  `profiles.character_name` (which feature 76 keeps only as compatibility data alongside the
  separate `profiles.nickname`). New buddy rows store `name = NULL`; buddy display names are resolved
  in the child app from the admin catalogue (`name`/`nameZh` by locale), ignoring legacy
  `buddies.name`. Existing archived buddies remain renderable from `/v1/content`.
- **Content validation callers:** admin topic/word writes continue to validate the full bundle;
  the relaxed avatar rules make an incomplete inactive draft buddy valid until its images are
  uploaded and it is activated.

### Whole-pack daily session commits (feature 67)

Daily sessions can carry a whole pack, so the session commit accepts more rows than the old
five-word plan:

- `POST /v1/me/sessions` reads its body with a **512 KiB** cap (other routes keep the 64 KiB
  default).
- `validateServerSessionPayload` uses **500** progress/introduction rows for `kind = 'daily'`
  (`MAX_DAILY_COMMIT_ROWS`, matching the membership cap); non-daily session commits keep 40, and
  the challenge route keeps its explicit 200-row limit.
- `commitSession` writes the session, profile and metrics plus grouped multi-row statements:
  progress in chunks of 9 rows (90 bound parameters) and introductions in chunks of 22 rows (88
  parameters), all in the same atomic `db.batch`. Word-id and pack-word lookups are chunked under
  D1's 100-bound-parameter cap (`missingWords` 90 ids, `missingPairs` 40 pairs) so a large pack
  cannot fail the lookup with a server error.
- `sessions.local_date` for `kind = 'daily'` is the UTC+8 day (`utc8DayKey`), matching the daily
  tasks and streak; `free`, `monthly` and `challenge` keep the device-local `localDateKey`.
- No schema or route change; a replay with the same session id stays idempotent.

### Draft topics and words import (feature 61)

Feature 61 removes AI drafting and makes every new topic a draft with an import-to-Active
workflow.

- **Schema — migration `0009_topic_drafts`:**
  - `topics.status text NOT NULL DEFAULT 'active'` with `CHECK (status IN ('draft', 'active'))`;
    existing topics are active and `archived_at` remains the archive flag for active topics.
  - `words` fillable content columns (`phonetic`, `part_of_speech`, `meaning_en`, `meaning_zh`,
    `definition_en`, `definition_zh`, `examples`, `emoji`, `tags`) become nullable for draft
    words; `level` stays `INTEGER NOT NULL DEFAULT 1` with the 1–3 CHECK; existing JSON checks,
    the global case-insensitive headword unique index and the shared word/pack membership model
    stay. Imported words insert `NULL` in fillable columns, `level = 1`, `image = NULL`.
- **Public isolation:** `/v1/content` and child content reads filter
  `topics.status = 'active' AND archived_at IS NULL` and include only words in active packs.
  Live-content validation/admin writes ignore draft-only topics/words so incomplete drafts cannot
  block active saves.
- **Admin draft routes:** `POST /v1/admin/topics` creates a draft topic and accepts optional
  `words` headwords plus optional `packSize` (integer 5–20, default 5; invalid values reject with
  `422`) — parse/dedupe rules, up to 200 accepted headwords (new + existing; invalid tokens or
  overflow reject with `422`, duplicate input tokens are skipped), packs in the chosen size
  (5–20) with numbered titles and ordered membership — in one batch without bumping
  `content_version`. For each imported headword the Worker resolves `headwordKey` against all
  `words` rows: an existing headword (live, archived or draft) reuses its word id and inserts only
  the new `pack_words` membership, leaving the shared word row and its other topics untouched;
  a new headword creates an empty draft `words` row (level 1, fillable fields NULL). The response
  keeps the creation shape: `words` lists newly created draft rows and `skipped` lists duplicate
  input tokens. Existing topic, pack, word,
  membership and ordering routes operate on draft rows too; edits to draft topics skip full live
  validation and the version bump. `GET /v1/admin/content` includes drafts with `status`; the
  portal filters draft-only words out of the Words library. Feature 61 adds
  `POST /v1/admin/topics/:id/activate` (re-reads D1, validates every topic word and at least one
  non-empty pack; 422 per-word/field issues on failure; 409 if active; on success sets status
  `active` and bumps `content_version` once in one batch),
  `POST /v1/admin/topics/:id/discard` (deletes the draft topic/packs/membership and draft-only
  words, keeps shared/reused existing and archived words and their other memberships, no version
  bump), and `GET /v1/admin/topics/:id/words-update.sql`
  (authenticated `application/sql` attachment, no-store).
- **UPDATE script:** one `UPDATE words SET <missing fillable columns>, updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = '<wordId>';` per incomplete draft word created by the draft, statements only — no comments, labels or blank lines; an empty file when every draft word is complete. Reused existing/archived words are never scripted, and reused existing words are exempt from the draft-only completeness checks at activation (archived reused words reject with `word-archived`). Text/emoji missing values are `''`, `examples`/`tags` are `'[]'` (valid JSON for the CHECK constraints), `level` is omitted (default 1); complete columns/words are omitted and no status/version is changed.
- **Active validation:** requires non-empty text fields, at least one example with non-empty
  `en`/`zh`, one non-empty `emoji`, level 1–3, valid tags JSON array (empty allowed), `image`
  optional, at least one pack and every pack non-empty. Editorial warnings are returned but do not
  block; structural errors reject before any write.
- **No AI/LLM:** no DeepSeek adapter, `LLM_API_ENDPOINT`, `LLM_API_KEY`, chunking, retries or
  external-service tier exist.

### Admin routes

`src/worker/admin.ts` owns the staff boundary. Every route under `/v1/admin` runs the same ordered
chain **before any handler body**:

1. `Cache-Control: no-store` — set first, so not even an error response is cacheable;
2. `requireAuth` — an anonymous or invalid token is `401`;
3. `requireRole(["teacher", "admin"])` — a valid token without a staff role is `403` with the
   `forbidden` code and message *"This operation requires teacher or admin access."*

The role comes from the **verified token's** `roles` claim (`admin` > `teacher` > `user`).
`profiles.role` is never consulted, so a stale or tampered database row cannot grant access.

| Route | Access | Response |
|---|---|---|
| `GET /v1/admin/access` | teacher, admin | `{ role }` for the signed-in caller |
| `GET /v1/admin/content` | teacher, admin | one content snapshot (see below) |
| `POST /v1/admin/topics` | teacher, admin | create a **draft** topic (optional imported `words`, optional `packSize` 5–20 default 5; max 200 accepted headwords, existing reused by shared row); the id is derived (`201`) |
| `PATCH /v1/admin/topics/:id` | teacher, admin | edit bilingual title, icon, descriptions (draft edits skip the version bump) |
| `POST /v1/admin/topics/:id/archive` · `/restore` | teacher, admin | flip `archived_at` (active topics only) |
| `GET /v1/admin/topics/:id/words-update.sql` | teacher, admin | download the statements-only draft UPDATE script (`application/sql`, attachment, no-store) |
| `POST /v1/admin/topics/:id/activate` | teacher, admin | **Active**: validate current rows and flip draft to active + bump version once |
| `POST /v1/admin/topics/:id/discard` | teacher, admin | delete a draft topic's rows and draft-only words (no version bump) |
| `PUT /v1/admin/topics/order` | teacher, admin | renumber `sort_order` 1..N |
| `POST /v1/admin/packs` | teacher, admin | create a pack under a topic (`201`) |
| `PATCH /v1/admin/packs/:id` | teacher, admin | edit the bilingual title; the topic is immutable |
| `POST /v1/admin/packs/:id/archive` · `/restore` | teacher, admin | flip `archived_at` (pack under an active topic only; draft packs return `409`) |
| `PUT /v1/admin/packs/order` | teacher, admin | renumber within a topic |
| `POST /v1/admin/words` | teacher, admin | create a word; the id is derived (`201`); an optional `packId` adds it to that pack in the same batch |
| `PATCH /v1/admin/words/:id` | teacher, admin | edit the word record; the id and `image` are not accepted |
| `PUT /v1/admin/packs/:id/membership` | teacher, admin | replace the pack's ordered word list (`1..N`) |

The snapshot differs from the public `/v1/content` bundle because the portal must edit what the
child app cannot see:

| Field | Contents |
|---|---|
| `contentVersion`, `dataset` | the same values `/v1/content` reports |
| `topics`, `packs` | **archived rows included**, each with `archivedAt` and topics with `status` (`draft`/`active`); ordered by `sortOrder` (packs grouped by their topic's order) |
| `words` | every word, including words assigned to no pack and nullable draft words, each with `archivedAt`; ordered by id |
| `memberships` | one entry **per pack**, including empty packs, with `wordIds` in `position` order |

The pure mapper is `toAdminSnapshot(rows)` in `src/worker/adminContent.ts`; it shares the row reader,
`toWord`, and the select columns with the public bundle so the two views cannot drift.

**Write mechanics (feature 29).** `src/worker/adminWrite.ts` registers the write routes behind the
same three middleware. The shared mechanics live in `src/shared/adminWrite.ts`, so the portal and
the Worker agree on them:

- **Ids are generated, never accepted.** Topic ids are `slugify(title)`; a collision gets `-2`,
  `-3`, … across live and archived rows. Pack ids are `<topicId>-<n>`, the smallest positive number
  not used by that topic's packs (archived included). A non-Latin title falls back to `topic-1`,
  `topic-2`. Ids are immutable.
- **Body rules run before the database.** The body is parsed against an allowlist of fields; an
  unknown field (including `id` or, on a pack edit, `topicId`) is `422`. A blank required field is
  `422`, and so is an empty patch. Malformed JSON is `400 invalid_json`.
- **Concurrency.** A request may send `If-Match: "<contentVersion>"`. A version that is not the
  stored one is `409 conflict`; the portal refetches the snapshot under the banner. The header is
  optional so a script can write without one.
- **Validation before writing.** The change is applied to the loaded rows in memory, mapped through
  `toContentBundle`, and checked by the shared validator. Structural errors answer `422
  validation_failed` with an `issues` array in the error envelope, and nothing is written.
  Editorial warnings are returned in the successful response. `topic-no-packs` and `pack-no-words`
  are downgraded to warnings because the editor is incremental.
- **Atomic version bump.** For active topics, the row write and
  `UPDATE content_meta SET content_version = <patch+1>` share one `db.batch`, so the public `ETag`
  changes exactly when content does. A rejected or no-op write bumps nothing. Feature 61: writes
  to draft topics skip live validation and do not bump the version; activation bumps it once.
- **Archive is soft and idempotent.** Only `archived_at` changes; a pack under an archived topic
  keeps `archivedAt: null` and is hidden by its ancestor in the read model. Archiving or restoring
  a row already in that state is a no-op. Editing an archived row is `409 archived`.
- **Ordering is a permutation.** The body lists every live id exactly once; a missing or extra id
  is `422`. Renumbering to the current order is a no-op.

**Word library and membership (feature 30).**

- **Word ids.** `w-<slugify(headword)>`, then `w-…-2`, `w-…-3` on collision across active and
  archived rows; a headword with no ASCII slug falls back to `w-1`, `w-2`. The id is read-only and
  never reused.
- **One headword, one word or phrase (feature 68).** `text` is one to five space-separated words
  of ASCII letters with internal apostrophes/hyphens, at most 60 characters; writes normalise
  whitespace and preserve casing, and invalid heads reject with `422` (`invalid-headword`).
  `text` is unique case-insensitively and with collapsed spaces across every word, archived
  included. The route checks it against the loaded rows first, so a duplicate is `409 conflict`
  with the colliding id — not a constraint failure reported as a server error. An edit may keep its
  own headword. An archived word cannot be edited (`409 archived`). Imported words from
  `POST /v1/admin/topics` follow the same headword shape; content validation rejects an invalid
  headword, requires the exact phrase in the first example and skips the Cambridge allowlist for
  multi-word headwords.
- **No delete, no archive.** There is no word delete or archive route, and no such method is
  registered, so `DELETE /v1/admin/words/:id` answers `405` with `Allow: PATCH`. Removing a word
  from every pack is how it stops reaching children; the row and its library entry stay.
- **Create with a pack.** `POST /v1/admin/words` accepts an optional `packId`. The word insert, the
  `pack_words` insert at the next position, and the version bump share one `db.batch`; an archived
  pack or a pack under an archived topic is `409 archived` before anything is written. The response
  carries `word` and, when a pack was named, `membership`.
- **Membership is a full ordered replace.** `PUT /v1/admin/packs/:id/membership` takes
  `{ "ids": [...] }` in the intended order. The write deletes the pack's rows and inserts `1..N` in
  one atomic batch — `(pack_id, position)` is the primary key, so an in-place renumber cannot be
  partial. Inserts are chunked at 33 rows per statement to stay inside D1's 100-parameter cap.
- **Membership rules.** Duplicate ids (`duplicate-id`), unknown words, and archived words are `422
  validation_failed`, as is a list longer than 500. An archived pack or a pack under an archived
  topic is `409 archived`. Saving the current order is a no-op that bumps nothing; any accepted
  change bumps the pack's `updated_at` and the content version.
- **Words and the public bundle.** A word in no live pack is omitted from `/v1/content` but stays
  in `/v1/admin/content` and every pack that still holds it. An edit to a shared word changes every
  pack's appearance, because packs reference the one row. `image` is written only by feature 31's
  upload route; create and edit reject it as an unknown field.

**405 with `Allow`.** `ROUTES` declares the methods for each admin path. `routeMethodsFor` in
`src/worker/errors.ts` matches the exact path first, then registered `:param` patterns, so a wrong
method on `/v1/admin/topics/:id` answers `405` with `Allow: PATCH`, while `POST
/v1/admin/topics/order` answers `405` with `Allow: PUT`, not `404`.

**CORS.** `ALLOWED_METHODS` now includes `PUT`, and `ALLOWED_HEADERS` includes `If-Match` and
`If-None-Match`, so the portal's later conditional writes preflight cleanly. Origins stay
exact-matched. `https://wordsadmin.nioh.uk` and `http://localhost:8444` must be listed in
`ALLOWED_ORIGINS`.

### Debug

- The dev server logs each request and any stack trace to its terminal.
- Probe the routes directly:

  ```bash
  curl http://localhost:8787/health
  curl -sD - -o /dev/null http://localhost:8787/v1/content
  curl -sD - -o /dev/null -H 'Origin: http://localhost:8443' http://localhost:8787/v1/content
  ```

  `/health` returns `{"ok":true,"contentVersion":"..."}`. A `500` means the local database is not
  migrated or `content_meta` is empty — apply migrations. The CORS request must return
  `Access-Control-Allow-Origin: http://localhost:8443`.

- Inspect the local database with `--local` and the same config:

  ```bash
  pnpm exec wrangler d1 execute DB --local --config worker/wrangler.jsonc \
    --command "SELECT * FROM content_meta;"
  pnpm exec wrangler d1 execute DB --local --config worker/wrangler.jsonc \
    --command "SELECT COUNT(*) FROM words;"
  ```

  Use `--remote` only when you mean production, deliberately.

- A `401` from a route the page calls means the access token failed validation. Check that
  `EXPECTED_AUDIENCE` is the **API** client id (not the SPA client id), that `JWKS_URL` is
  reachable, and that the issuer pair agrees: either `TOKEN_ISSUER` names one tenant (as does
  `EXPECTED_TENANT`), or it is the `common` template with the shared key set and `EXPECTED_TENANT`
  still names the home tenant. The SPA must request `VITE_ENTRA_SCOPE` for that same API client
  id. A browser-side CORS failure instead means `ALLOWED_ORIGINS` does not list the page origin —
  `http://localhost:8443` for the child app or `http://localhost:8444` for the portal.

- A `403` on an admin route is correct for a signed-in account whose Entra app role is `user` or
  unassigned. Change the assignment; the next fresh token carries the new role.

- `pnpm worker:typecheck` type-checks the Worker alone. `pnpm test` runs the Worker tests against
  their own temporary D1 directories and never touches this local database.

## Initialise the database from scratch

A fresh D1 is not usable until the migrations have run and the content has been seeded. The
migrations create the schema and seed the avatars and the single `content_meta` row; **they do not
seed vocabulary**. The vocabulary is authored SQL under `docs/develop/content/scripts/`.

### Local

1. From `src`, apply the committed migrations:

   ```bash
   cd src
   pnpm exec wrangler d1 migrations apply DB --local --config worker/wrangler.jsonc
   ```

   `0000_content_schema` creates the content tables, `0001_seed_avatars` inserts the eight avatars
   and the one `content_meta` row (`0.3.0`), and `0002`–`0004` add the user, free-session and exam
   tables.

2. Seed the vocabulary in this order — `pack_words` references the word ids:

   ```bash
   pnpm exec wrangler d1 execute DB --local --config worker/wrangler.jsonc --file=../docs/develop/content/scripts/InitData.sql
   ```

   `InitData.sql` is re-runnable and sets `content_meta` to `0.4.0`/`dev`.

3. Start the Worker (`pnpm worker:dev`) and verify it:

   ```bash
   curl http://localhost:8787/health
   curl -s http://localhost:8787/v1/content | head
   ```

   `/health` reports the version seeded above, and `/v1/content` contains topics, packs and words.

4. To reset, stop the Worker, delete `src/worker/.wrangler/state/`, then repeat the migration and
   seed commands. The earlier “Apply migrations to the local database” section has the same reset
   in more detail.

### Production

1. Create the database and put its id into `src/worker/wrangler.jsonc`:

   ```bash
   pnpm exec wrangler d1 create words-wizard
   ```

   Set `d1_databases[0].database_id`, then configure the Entra vars and R2 buckets as “Before the
   first build” describes.

2. Apply the migrations and vocabulary remotely. The Workers Builds deploy command applies pending
   migrations before every deploy; for a manual run:

   ```bash
   pnpm exec wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --file=../docs/develop/content/scripts/words.sql
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --file=../docs/develop/content/scripts/InitData.sql
   ```

   Alternatively, populate the content through the admin portal or the feature 17 authoring flow.

3. Check the foreign keys, deploy, and verify with the version you seeded:

   ```bash
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --command "PRAGMA foreign_key_check;"
   EXPECTED_CONTENT_VERSION=<seeded-version> pnpm check:deploy
   ```

   See [operations.md → D1](../operations.md#d1) for the production procedure and [Debug](#debug)
   above for the local inspection commands.

### Things that catch people out

- `--local` and `--remote` are different databases; never use the remote command to test a local
  change.
- Migrations are forward-only; never edit an applied migration. Add a new one and bump
  `content_version`.
- `content_meta` must contain exactly one row (`id = 1`). An empty table makes `/health` and
  `/v1/content` return `500`.
- The committed migrations contain no vocabulary; a fresh database serves the avatars and no words
  until the scripts or the portal populate it.
- **Do not** use `docs/develop/content/backup/20261118.sql` as a seed: it is a version-specific
  snapshot that contains real user and profile rows, not a canonical dataset.

## Before the first build

1. Create the production database and note the returned id:

   ```bash
   cd src
   pnpm exec wrangler d1 create words-wizard
   ```

2. Put the id into `src/worker/wrangler.jsonc` at `d1_databases[0].database_id`. The committed
   value is a placeholder, and a deploy against it fails.
3. Replace the `REPLACE_WITH_*` Entra values in the same file. The tenant id, API audience
   (`EXPECTED_AUDIENCE`), issuer, and JWKS URL are the values in [operations.md](../operations.md).
4. Create the avatar bucket and attach its public domain. The `AVATARS` binding already names the
   bucket; the domain is optional if the page reads avatars through the Worker:

   ```bash
   pnpm exec wrangler r2 bucket create words-wizard-avatars
   pnpm exec wrangler r2 bucket domain add words-wizard-avatars \
     --domain avatars.nioh.uk --zone-id <zone-id>
   ```

   [operations.md → R2 and avatars](../operations.md#r2-and-avatars) records the full procedure.
5. Confirm `nioh.uk` is an active zone in the account: the `routes` entry attaches
   `wordsapi.nioh.uk` at deploy time.

Optionally create `words-wizard-test` the same way for the gated remote test tier. Its id is read
from `WORDS_TEST_D1_DATABASE_ID` only and is never committed.

## One-time setup

Connect the Worker to `RhaegarC/words-wizard` with these settings:

| Setting | Value |
|---|---|
| Root directory | `src` |
| Install command | `pnpm install --frozen-lockfile` |
| Deploy command | `npx wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc && npx wrangler deploy --config worker/wrangler.jsonc` |
| Production branch | `master` |
| Preview builds | Off |

`--config worker/wrangler.jsonc` is required. The config lives under `worker/`, and `main`,
`migrations_dir`, and the D1 binding all resolve relative to it.

The deploy command applies migrations before every deploy; after the first build it is a no-op. In
a non-interactive build the confirmation prompt is skipped. Never edit an applied migration — add a
new one and bump `content_version`.

Workers Builds is pre-authenticated by Cloudflare. Do not add a GitHub secret for it.

## Deploy

1. Open a pull request against `develop`, merge it, then promote `develop` → `master`.
2. The merge into `master` triggers a build: install → apply D1 migrations → `wrangler deploy`.
3. Verify with the post-deploy check, which covers Pages and the Worker together:

   ```bash
   cd src
   EXPECTED_CONTENT_VERSION=0.3.0 pnpm check:deploy
   ```

   It also checks the Worker `/health`, the content version and ETag, and both the allowed and
   an unlisted CORS origin. For the raw responses:

   ```bash
   curl https://wordsapi.nioh.uk/health
   curl -sD - -o /dev/null https://wordsapi.nioh.uk/v1/content
   curl -sD - -o /dev/null -H 'Origin: https://words.nioh.uk' https://wordsapi.nioh.uk/v1/content
   ```

   The first returns `{"ok":true,"contentVersion":"0.3.0"}`. The second returns `200` with an
   `ETag` and `Cache-Control: public, max-age=300`. The third also returns
   `Access-Control-Allow-Origin: https://words.nioh.uk`.

   A `500` on `/health` means the database is missing or unmigrated (`content_meta` has no row).

Until the authored vocabulary seed lands (feature 17), `/v1/content` serves the avatars and an
empty vocabulary. That is expected, not a deployment failure.

## Rollback

**Workers & Pages → words-wizard-api → Deployments** → previous deployment → **Rollback**.
Migrations are not rolled back; write a forward migration instead.

## Database restore from remote prd

  **Execute in /src folder**
  ```bash
  pnpm exec wrangler d1 export words-wizard-prd --remote --output=-file=../docs/develop/content/backup/backup.sql
  pnpm exec wrangler d1 execute words-wizard-prd --local --file=../docs/develop/content/backup/backup.sql
  ```