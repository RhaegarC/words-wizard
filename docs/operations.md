# Operations

How to run Words Wizard in production: the Entra tenant, the Cloudflare
Worker and D1 database, the Pages app, the test database, and the operator-only
deletion procedure.

This document describes the Mission 2 topology. Entra ids and Worker vars are
public configuration; the only secrets are the test D1 credentials held by CI
and your shell.

**Verification:** the local commands in this document were run on 2026-10-30
(`pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm check:dist`,
`pnpm worker:dev` with `GET /health` returning `{"ok":true,"contentVersion":"0.3.0"}`,
and `wrangler d1 migrations apply --local`). Feature 26 re-ran `pnpm typecheck`,
`pnpm test`, `pnpm build`, and `pnpm check:dist` on 2026-11-05; the host tier
boots the real Worker in `wrangler dev` with a local D1 and a local R2 under a
temporary `--persist-to` directory, and covers avatar upload, replacement,
removal, and public serving. Feature 31 re-ran those commands on 2026-11-06; its
host tier additionally covers word-image upload, replacement with the old object
gone, removal, rejection without a write, and public serving against the second
emulated bucket. Feature 28 re-ran those commands plus
`pnpm build:portal` on 2026-11-06; its host tier boots the same Worker with real
RS256 tokens and covers the admin staff boundary and snapshot. The custom
domains, production D1 database, R2 bucket, Workers Builds connection, both
Pages projects, Entra sign-in and app roles, and production `pnpm check:deploy`
are configured by the operator and were not run from the repository.

## Topology

| Piece | Value |
|---|---|
| App | `https://words.nioh.uk` — Cloudflare Pages, hash routes |
| Admin portal | `https://wordsadmin.nioh.uk` — a second Cloudflare Pages project, hash routes |
| API | `https://wordsapi.nioh.uk` — Cloudflare Worker, serving both front ends |
| Production D1 | `words-wizard`, binding `DB` |
| Test D1 | `words-wizard-test`, used only by the gated remote tier |
| Avatars | Cloudflare R2 `words-wizard-avatars`, binding `AVATARS`, public read at `https://avatars.nioh.uk` |
| Word images | Cloudflare R2 `words-wizard-images`, binding `WORD_IMAGES`, read through `<api>/v1/images/...` |
| Shop images | Cloudflare R2 `words-wizard-shop-images`, binding `SHOP_IMAGES`, read through `<api>/v1/shop-images/...` |
| Buddy images | Cloudflare R2 `words-wizard-buddy-images`, binding `BUDDY_IMAGES`, read through `<api>/v1/buddy-images/...` |
| Badge images | Cloudflare R2 `words-wizard-badge-images`, binding `BADGE_IMAGES`, read through `<api>/v1/badge-images/...` |
| Auth | Microsoft Entra ID, SPA redirect + PKCE, no client secret |
| Deploy | Cloudflare Git integration for both Pages and Workers Builds |
| CI | GitHub Actions: checks on PRs, gated remote D1 run, no deploy |

## Entra ID

1. Register a **single-page application** in the home tenant. Under **Supported account types**,
   choose **Accounts in any organizational directory and personal Microsoft accounts**
   (`AzureADandPersonalMicrosoftAccount`), matching the `common` authority the child app uses.
   The admin portal is single-tenant and names the home tenant instead (step 5).
   Add all four redirect URIs under **Authentication → Single-page application**:
   - `https://words.nioh.uk/`
   - `http://localhost:8443/`
   - `https://wordsadmin.nioh.uk/`
   - `http://localhost:8444/`

   The child app and the admin portal share this one registration: same client
   id, same scope, same app roles.
2. Under **Expose an API**, set the Application ID URI to
   `api://<client-id>` and add an enabled delegated scope named
   `access_as_user` (`type: User`). The browser requests `openid`, `profile`,
   and that scope.
3. Under **Expose an API → Edit application manifest**, set
   `api.requestedAccessTokenVersion` to `2`. The Worker verifies the v2
   issuer (`…/v2.0`) and the client id as `aud`; a v1 token fails both.
4. Grant admin consent for the tenant so no user hits a consent prompt.
5. Put the tenant and client ids into the Worker vars and the Pages build
   environment. The child app's Pages project sets `VITE_ENTRA_TENANT_ID`
   (`common`); the admin portal's sets `VITE_PORTAL_ENTRA_TENANT_ID` to the
   **home tenant id** and ignores the child app's tenant variable. There is
   **no client secret**: the browser app is public and uses authorization code
   + PKCE.
6. Define the **app roles** `user`, `teacher`, and `admin` in the application
   manifest (`appRoles`, one entry each, `allowedMemberTypes` `User`), and
   assign the role to the account through **Enterprise applications →
   Users and groups**. The Worker maps the token's `roles` claim to the stored
   profile role (`admin` beats `teacher`, which beats `user`); a token without
   the claim — or with an unassigned role — stores `user`. The Worker also
   enforces the role on every `/v1/admin` route directly from the verified
   token: `teacher` and `admin` pass, a signed-in `user` gets `403 forbidden`,
   and an anonymous caller gets `401`. The admin portal's sign-in is restricted
   to the home tenant, so only a home-tenant `user` reaches Access Denied; the
   portal is not the enforcement point.
   To change a role, update the assignment in Entra. The next request carrying
   a fresh token syncs it; the old token keeps its old role until it expires
   (MSAL caches tokens for up to an hour).

**The supported account types and all six steps are load-bearing.** A
registration that signs users in but exposes no API on the configured
Application ID URI produces a valid redirect
and then fails the silent token request with `invalid_scope`; the page shows
the generic retry screen because the failure happens before any API call. That
symptom was reported as [bug 02](bugs/archive/02-token-cache-after-login.md) and
required this registration to be corrected; check it before debugging the
client. Verify the registration with:

```bash
az ad app show --id <client-id> \
  --query '{uris:identifierUris, scopes:api.oauth2PermissionScopes, version:api.requestedAccessTokenVersion, spa:spa.redirectUris, roles:appRoles}'
```

`identifierUris` must contain `api://<client-id>`, the scope list must contain
`access_as_user` with `isEnabled: true`, `version` must be `2`, both redirect
URIs must be present, and `roles` must contain `user`, `teacher`, and `admin`.

The `roles` claim is only emitted for an app role that is defined **and
assigned**. A sign-in with no assignment is valid and stores role `user`, so a
missing assignment shows up as "everything is a user", not as a login failure.

The Worker validates the access token against the tenant's JWKS endpoint:

| Worker var | Value |
|---|---|
| `JWKS_URL` | `https://login.microsoftonline.com/common/discovery/v2.0/keys` |
| `TOKEN_ISSUER` | `https://login.microsoftonline.com/common/v2.0` |
| `EXPECTED_AUDIENCE` | the API application (client) id |
| `EXPECTED_TENANT` | the **home tenant** id — the only tenant whose app roles are trusted |
| `ALLOWED_ORIGINS` | `https://words.nioh.uk,http://localhost:8443,https://wordsadmin.nioh.uk,http://localhost:8444` |

The `common` issuer selects multi-tenant validation: a token from any Entra
tenant or personal Microsoft account is accepted when its `tid` is a GUID and
its issuer is the template with that `tid` in place of `common`. Roles are
honoured only from `EXPECTED_TENANT`, so a customer tenant's administrator
cannot assign itself the admin portal. A tenant-specific `JWKS_URL`, or a
non-GUID `EXPECTED_TENANT`, beside a `common` issuer is refused at startup.
To restrict sign-in to one tenant, name that tenant in `TOKEN_ISSUER` and
`JWKS_URL` instead. The admin portal does this on the client side with
`VITE_PORTAL_ENTRA_TENANT_ID`; the child app remains multi-tenant by design.

`src/worker/wrangler.jsonc` holds these vars (the client id and home tenant are
placeholders until the operator replaces them). They are configuration, not
secrets.

## D1

### Production database

Create the database and copy its id into
`src/worker/wrangler.jsonc` at `d1_databases[0].database_id`:

```bash
cd src
pnpm exec wrangler d1 create words-wizard
pnpm exec wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc
pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
  --command "PRAGMA foreign_key_check;"
```

The Worker Builds deploy command applies migrations before every deploy, so a
forgotten manual apply cannot leave production behind:

```bash
wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc && wrangler deploy --config worker/wrangler.jsonc
```

Migrations are **forward-only**. D1 has no down migrations; fix a bad migration
with a new one. Do not edit an applied migration. Migration `0016_system_items` (feature 81) adds
system item/owned-card kind and avatar columns, seeds the inactive system items and one egg per
avatar, adds profile boost/streak-repair/current-buddy columns and rebuilds `buddies` with an
instance id while preserving existing rows; no new Worker variables, secrets or buckets are needed.

Migration **0006_timed_challenge** (feature 53) rebuilds `sessions` to add the
`challenge` kind and creates `challenge_sessions`. Apply it before deploying a
Worker that accepts challenge sessions; the Worker Builds deploy command does
this automatically.

### Test database

Create `words-wizard-test` the same way. Its id is never committed. The remote
tier reads only these variables:

- `WORDS_TEST_CLOUDFLARE_API_TOKEN`
- `WORDS_TEST_CLOUDFLARE_ACCOUNT_ID`
- `WORDS_TEST_D1_DATABASE_ID`

The test name and the `WORDS_TEST_` prefix are deliberate: a developer with a
production `CLOUDFLARE_API_TOKEN` in their shell must not be able to make
`pnpm test` migrate or write production. The remote tier skips visibly when the
three variables are absent.

## R2 and avatars

User photos live in an R2 bucket, not in D1 or the repository. The Worker
writes through the `AVATARS` binding and serves `GET /v1/avatars/*` from the
same bucket; a custom domain makes that route public read-only.

Create the bucket and attach its public domain:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-avatars
pnpm exec wrangler r2 bucket domain add words-wizard-avatars \
  --domain avatars.nioh.uk --zone-id <zone-id>
```

`--zone-id` is the Cloudflare zone that owns `nioh.uk`; copy it from the
dashboard's zone **Overview** page.

`src/worker/wrangler.jsonc` declares the binding (committed as configuration,
not a secret):

```jsonc
"r2_buckets": [
  { "binding": "AVATARS", "bucket_name": "words-wizard-avatars" },
  { "binding": "WORD_IMAGES", "bucket_name": "words-wizard-images" },
  { "binding": "SHOP_IMAGES", "bucket_name": "words-wizard-shop-images" },
  { "binding": "BUDDY_IMAGES", "bucket_name": "words-wizard-buddy-images" },
  { "binding": "BADGE_IMAGES", "bucket_name": "words-wizard-badge-images" },
  { "binding": "DICTATION_PHOTOS", "bucket_name": "words-wizard-dictation-photos" }
]
```

The page reads avatars from `VITE_AVATAR_BASE_URL` when it is set; otherwise it
builds the URL as `<VITE_API_BASE_URL>/v1/avatars`. Point that variable at
`https://avatars.nioh.uk` to bypass the Worker and let R2 serve the object
directly. Both addresses return the same bytes with
`Cache-Control: public, max-age=31536000, immutable`; object keys include a
random UUID, so a replaced photo gets a new URL and never needs revalidation.

Objects are written under `avatars/<oid>/<uuid>.<png|jpg|webp>`. An avatar
route whose `AVATARS` binding is missing fails with `config_missing` naming
`AVATARS`, and the public route checks the key shape before reading R2, so
`GET /v1/avatars/../…` or an arbitrary key answers `404`.

Local development and the host tier get an emulated bucket from
`wrangler dev --persist-to <dir>`; no credentials or real bucket are needed.

### Word images

Word pictures live in a **second** bucket, so the avatar bucket and its keys
stay untouched. Create it and confirm the `WORD_IMAGES` binding in
`src/worker/wrangler.jsonc`:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-images
```

No custom domain is needed: the Worker serves the bucket at
`GET /v1/images/*`, and the stored `words.image` URL is built from the request
origin, so the public API host is correct with no separate configuration.
Objects are written under `word-images/<wordId>/<uuid>.<png|jpg|webp>` by the
two staff routes; the public route validates the key shape before reading R2
and answers `404` for anything the upload route could not have written.
Images are capped at 2 MiB and stored with
`Cache-Control: public, max-age=31536000, immutable`; replacing one writes a
new key, so a stale cache never serves the old picture. A missing binding
fails the route with `config_missing` naming `WORD_IMAGES`.

When running `wrangler dev` locally, pass `--infer-origin-from-routes false`
if you upload images (`pnpm worker:dev` already includes it). Otherwise
wrangler rewrites the request origin to the configured production route, and
the stored URL points at the live host instead of the local server; locally
stored images from before this flag was added need re-uploading or resetting
the local persistence directory.

### Shop card images

Shop reward cards use a **third** bucket so their uploads and deletions never
touch avatars or word pictures. Create it and confirm the `SHOP_IMAGES` binding
in `src/worker/wrangler.jsonc`:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-shop-images
```

No custom domain is needed: the Worker serves the bucket at
`GET /v1/shop-images/*`. Objects are written under
`shop-images/<itemId>/<uuid>.<png|jpg|webp>` by the two staff routes and capped
at 2 MiB with magic-byte type detection; public responses carry
`Cache-Control: public, max-age=31536000, immutable`. The public route
validates the key shape before reading R2 and answers `404` for anything the
upload route could not have written. An item cannot be activated without an
image, and its image cannot be removed while active. A missing binding fails
with `config_missing` naming `SHOP_IMAGES`; upload from local `wrangler dev`
with `--infer-origin-from-routes false` for the same reason as word images.

### Badge images

Badge artwork uses a **fifth** bucket so badge uploads/deletions never touch
the other image buckets. Create it and confirm the `BADGE_IMAGES` binding in
`src/worker/wrangler.jsonc`:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-badge-images
```

No custom domain is needed: the Worker serves the bucket at
`GET /v1/badge-images/*`. Objects are written under
`badge-images/<badgeId>/<uuid>.<png|jpg|webp>` (badge ids include dots such as
`collection.bronze` and `topic.forest`), capped at 2 MiB with magic-byte type
detection; public responses carry
`Cache-Control: public, max-age=31536000, immutable`. The public route validates
the key shape before reading R2 and answers `404` for anything the upload route
could not have written. Removing an image restores the built-in emoji mark. A
missing binding fails with `config_missing` naming `BADGE_IMAGES`; upload from
local `wrangler dev` with `--infer-origin-from-routes false` for the same reason
as word images.

Buddy artwork uses a **fourth** bucket so stage uploads/deletions never touch
the other image buckets. Create it and confirm the `BUDDY_IMAGES` binding in
`src/worker/wrangler.jsonc`:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-buddy-images
```

No custom domain is needed: the Worker serves the bucket at
`GET /v1/buddy-images/*`. Objects are written under
`buddy-images/<avatarId>/<stage>/<uuid>.<png|jpg|webp|gif>` with the stages `egg`,
`hatchling`, `juvenile`, `adult` and `legendary`, capped at 5 MiB with magic-byte
type detection (JPEG/PNG/WebP/GIF); public responses carry
`Cache-Control: public, max-age=31536000, immutable`. The public route validates
the key shape before reading R2 and answers `404` for anything the upload route
could not have written. Active buddies require all five stage images and cannot
have a stage removed until archived. A missing binding fails with
`config_missing` naming `BUDDY_IMAGES`; upload from local `wrangler dev` with
`--infer-origin-from-routes false` for the same reason as word images.

Deleting a word's image through the portal removes both the row value and the
object. Deleting rows by hand does **not**: R2 has no foreign key to D1, so
inspect `words.image`, derive the key after `/v1/images/`, and remove the
object explicitly if a manual rollback retires a picture.

### Dictation photos

Handwriting photos live in a **private** bucket with no public domain and no
custom host. Create it and keep the binding in `src/worker/wrangler.jsonc`:

```bash
cd src
pnpm exec wrangler r2 bucket create words-wizard-dictation-photos
```

```jsonc
{ "binding": "DICTATION_PHOTOS", "bucket_name": "words-wizard-dictation-photos" }
```

Objects are written as `dictation/<oid>/<recordId>` with **no extension**; the
detected content type and byte count are stored in `dictation_sessions`. The
bucket must never be given a public domain: feature 43 streams an object through
the Worker for the owner or staff. Uploads are capped at 5 MiB and only JPEG,
PNG, and WebP magic bytes are accepted. A missing binding fails
`POST /v1/me/dictations` with `config_missing` naming `DICTATION_PHOTOS`.

The owner can delete a record from the child app. The Worker removes the D1 row
first, then the object best-effort; a failed object delete leaves an
unreferenced object that is never publicly readable. The operator prefix
cleanup under `dictation/<oid>/` is the backstop. Staff can read but never
delete.

## Workers Builds

Connect `RhaegarC/words-wizard` to the Worker:

| Setting | Value |
|---|---|
| Root directory | `src` |
| Install command | `pnpm install --frozen-lockfile` |
| Deploy command | `wrangler d1 migrations apply DB --remote --config worker/wrangler.jsonc && wrangler deploy --config worker/wrangler.jsonc` |
| Production branch | `master` |
| Preview builds | off |

Workers Builds is pre-authenticated by Cloudflare. Do not add a Cloudflare
deploy token to GitHub. The only GitHub secrets are the test-only
`WORDS_TEST_*` values used by the optional remote job.

The Worker has the custom domain `wordsapi.nioh.uk` in
`src/worker/wrangler.jsonc`; deploy attaches it and Cloudflare issues the
certificate.

## Pages

Connect the Pages project to the same repository:

| Setting | Value |
|---|---|
| Project | `words-wizard-user` |
| Production branch | `master` |
| Root directory | `src` |
| Build command | `pnpm build` |
| Output directory | `dist` |
| Build environment | Node 22, pnpm 10 |
| Preview deployments | off |

Set these production environment variables:

- `VITE_ENTRA_CLIENT_ID`
- `VITE_ENTRA_TENANT_ID` — `common` (any Entra tenant and personal Microsoft
  accounts), or one tenant id to restrict sign-in
- `VITE_ENTRA_SCOPE` — `api://<client-id>/access_as_user`
- `VITE_API_BASE_URL` — `https://wordsapi.nioh.uk`
- `VITE_AVATAR_BASE_URL` — optional; `https://avatars.nioh.uk`. Leave it unset
  to serve avatars through the Worker at `<VITE_API_BASE_URL>/v1/avatars`.

Attach the custom domain `words.nioh.uk`. TLS is automatic. Previews stay off:
a preview URL would publish the dev dataset and its service worker.

### Admin portal

The portal is a **second Pages project** connected to the same repository. It
builds a different output directory from a different Vite config; neither app's
build contains the other.

| Setting | Value |
|---|---|
| Project | `words-wizard-admin` |
| Production branch | `master` |
| Root directory | `src` |
| Build command | `pnpm build:portal` |
| Output directory | `dist-portal` |
| Build environment | Node 22, pnpm 10 |
| Preview deployments | off |

It reads the same production environment variables as the child app
(`VITE_ENTRA_CLIENT_ID`, `VITE_ENTRA_SCOPE`, `VITE_API_BASE_URL`, optionally
`VITE_AVATAR_BASE_URL`) **plus** `VITE_PORTAL_ENTRA_TENANT_ID`, the **home
tenant id**; it does not read `VITE_ENTRA_TENANT_ID=common`. The portal is
single-tenant: Entra refuses a personal Microsoft account or an account from
another tenant at sign-in. A home-tenant member without a teacher/admin app
role is stored as `user` and shows Access Denied. Attach the custom domain
`wordsadmin.nioh.uk`; sign-in requires the redirect URI
`https://wordsadmin.nioh.uk/` on the shared registration. The portal never
stores data of its own — it reads the same D1 database through the Worker.

### Draft topic word imports

Feature 61 stores new topics as drafts (`topics.status = 'draft'`) until they are activated in the
admin portal. Apply migration `0009_topic_drafts` with the normal Worker migration run. A teacher
or admin downloads the draft topic's statements-only `UPDATE words` SQL script (one statement per
incomplete word, no comments or blank lines; missing fields only, text/emoji empty strings, JSON
columns `'[]'`, `level` omitted, `updated_at` set), replaces the empty values, and runs it directly
against the target D1 database, for example:

```bash
cd src
pnpm exec wrangler d1 execute words-wizard-prd --remote \
  --file=draft-<topicId>-words.sql
```

Direct SQL edits do not bump `content_version`; the portal **Active** action re-reads D1, validates
every word and pack, and only then flips the topic to active and bumps the content version once.
Drafts and draft-only words are hidden from children while in draft.

### Pack content checks

A word may appear in at most one live pack of a topic; the same word in packs
of different topics is allowed. The rule is enforced when a proposal is
validated, so a pre-existing duplicate would block unrelated admin saves. Run
this read-only audit against production **before** the rule is enabled, and
again after any bulk content import:

```sql
SELECT t.id AS topic_id, pw.word_id, COUNT(*) AS pack_count,
       GROUP_CONCAT(p.id) AS pack_ids
FROM pack_words pw
JOIN packs p ON p.id = pw.pack_id
JOIN topics t ON t.id = p.topic_id
JOIN words w ON w.id = pw.word_id
WHERE p.archived_at IS NULL
  AND t.archived_at IS NULL
  AND w.archived_at IS NULL
GROUP BY t.id, pw.word_id
HAVING COUNT(*) > 1;
```

```bash
cd src
pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
  --command "<the SELECT above>"
```

An empty result is the expected state. For each returned row, open the named
packs in the admin portal and remove the word from all but one; membership is
saved as a full ordered list. Record the audit date and result in the change
that enables or re-checks the rule.

## CI

Pull requests run `.github/workflows/ci.yml`:

1. `changes` — computes which of `src/page`, `src/portal`, `src/shared` and
   `src/worker` the PR touched. A change under `src/` outside those four (the
   package manifest, lockfile, tsconfig or vitest config) counts as all four.
2. `verify` — frozen install and `pnpm typecheck` always. On a PR to `develop`
   it runs only the matching suites (`page/test`, `portal/test`, `shared/test`,
   `worker/test`); on a PR to `master` (a release) it runs the full `pnpm test`.
   It still runs `pnpm build`, `pnpm build:portal` and `pnpm check:dist`. With no
   changed part it reports a visible notice and runs no tests.
3. `remote-d1` — runs `pnpm test:db:remote` only when the three
   `WORDS_TEST_*` secrets exist; otherwise the job reports a visible skip.

There is no deploy workflow. Cloudflare's Git integration owns Pages and
Workers Builds, so a GitHub workflow never needs a Cloudflare deploy token.

## Health and logs

```bash
curl https://wordsapi.nioh.uk/health
curl -sD - -o /dev/null https://wordsapi.nioh.uk/v1/content
curl -sD - -o /dev/null -H 'Origin: https://words.nioh.uk' https://wordsapi.nioh.uk/v1/content
```

`/health` returns `{ "ok": true, "contentVersion": "..." }`. A `500` means the
database is missing or unmigrated (`content_meta` has no row). `/v1/content`
returns an `ETag` and `Cache-Control: public, max-age=300`; the CORS request
returns `Access-Control-Allow-Origin: https://words.nioh.uk`. An unlisted
origin receives no CORS header.

Post-deploy smoke check:

```bash
cd src
EXPECTED_CONTENT_VERSION=0.3.0 pnpm check:deploy
```

It checks the Pages document and a hashed asset, the Worker `/health`, the
content endpoint's version and ETag, the allowed CORS origin, and that an
unlisted origin gets no CORS header. It fails on a stale content version.

Wrangler logs:

```bash
cd src
pnpm exec wrangler tail --config worker/wrangler.jsonc
```

## Rollback

- **Worker:** Workers & Pages → `words-wizard-api` → Deployments → previous
  deployment → Rollback.
- **Pages:** Workers & Pages → `words-wizard-user` → Deployments → previous
  deployment → Rollback.
- **Database:** migrations are not rolled back. Write a forward migration and
  redeploy. A rollback that crosses a bad migration still needs that forward
  fix.

## Admin-only deletion

There is no delete endpoint and no reset control. Deletion is an operator
procedure, run against production only with explicit approval.

1. Confirm the request belongs to the account holder. The only user key is the
   Entra `oid`; never accept an email address or display name as the key.
2. Read the rows first. Capture `user_avatar_key` and every dictation
   `photo_key` before deleting anything; the R2 objects are outside D1 and are
   not covered by the cascade:

   ```bash
   cd src
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --command "SELECT u.oid, u.created_at, u.last_seen_at, p.user_avatar_key,
       (SELECT GROUP_CONCAT(d.photo_key, '|') FROM dictation_sessions d
         WHERE d.user_id = u.oid) AS dictation_keys
       FROM users u LEFT JOIN profiles p ON p.user_id = u.oid
       WHERE u.oid = '<oid>';"
   ```

3. Delete the user row. Every user-owned table declares
   `ON DELETE cascade` to `users(oid)`, so this is the single cascade delete:

   ```bash
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --command "DELETE FROM users WHERE oid = '<oid>';"
   ```

4. Delete the recorded photo objects, if there are any:

   ```bash
   pnpm exec wrangler r2 object delete \
     words-wizard-avatars/<user_avatar_key> --remote

   pnpm exec wrangler r2 object delete \
     words-wizard-dictation-photos/<dictation_photo_key> --remote
   ```

   Run the second command once per key in `dictation_keys`. Only keys under
   `avatars/<oid>/` and `dictation/<oid>/` belong to this account. If the avatar
   key is empty or the object was already replaced, list the account's prefix and
   delete any object still under it. Never delete a key taken from client input.

5. Confirm no orphan rows remain:

   ```bash
   pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc \
     --command "PRAGMA foreign_key_check;"
   ```

6. Record the date, the `oid`, the operator, and the approval in the operations
   log. Do not record the child's name, email address, photo key, or any other
   personal data in the log.

The cascade covers `profiles`, `progress`, `pack_introductions`, `metrics`,
`sessions`, `session_metrics`, `metric_events`, `topic_exam_progress`,
`exam_attempts`, `dictation_sessions`, and `challenge_sessions`. Content tables
are not user-owned and are not touched. R2 has no foreign key to D1, which is
why step 4 is a separate manual action.

## Secrets

- No secret is committed to the repository.
- Entra ids and Worker vars are public configuration.
- The only GitHub secrets are `WORDS_TEST_CLOUDFLARE_API_TOKEN`,
  `WORDS_TEST_CLOUDFLARE_ACCOUNT_ID`, and `WORDS_TEST_D1_DATABASE_ID`.
- The production Cloudflare credentials live in Cloudflare's Git integration,
  not in GitHub.
