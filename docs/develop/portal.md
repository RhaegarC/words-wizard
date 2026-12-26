# Deploy the admin portal

The admin portal is a second static Vite build: source in `src/portal`, output in
`src/dist-portal`, served by its own Cloudflare Pages project at **`wordsadmin.nioh.uk`**. It talks
to the same Worker as the child app. Deployment is **two Pages projects and one Worker** — the
portal has no API of its own, no service worker, and no locale bundle.

Feature 28 ships the shell and the staff gate: sign-in, the Topics / Words / Archived navigation,
and a read-only content snapshot. Feature 29 adds the topic and pack write screens. Feature 30 adds
the word library, the word editor, and ordered pack membership. Feature 31 adds the word image
card. Feature 61 adds New topic word import and draft topics: draft creation, the parse preview,
draft-aware editing, the downloaded UPDATE script, **Active** validation/activation, and **Discard
draft**. Feature 72 adds the **Shop** section: the reward-card list, create/edit form, image
upload/replace/remove, stock and active controls. Feature 73 adds the **Buddies** section: the
catalogue list with reorder/archive controls and the create/edit form with five stage image slots.
Feature 74 adds the **Badges** section: the fixed badge catalogue list and the copy/image override
editor.

## One-time setup

Connect a second Pages project to `RhaegarC/words-wizard`:

| Setting | Value |
|---|---|
| Project name | `words-wizard-admin` |
| Production branch | `master` |
| Root directory | `src` |
| Build command | `pnpm build:portal` |
| Build output directory | `dist-portal` |
| Build environment | Node 22, pnpm 10 |
| Preview deployments | Off |

Attach the custom domain `wordsadmin.nioh.uk`; TLS is automatic. Previews stay off for the same
reason as the child app: an unreviewed build must not be publicly reachable.

The portal reads the child app's build-time variables from the same `src/.env`, plus one of its
own:

- `VITE_ENTRA_CLIENT_ID`
- `VITE_ENTRA_SCOPE` — `api://<client-id>/access_as_user`
- `VITE_API_BASE_URL` — `https://wordsapi.nioh.uk`
- `VITE_AVATAR_BASE_URL` — optional; the portal currently renders no avatars
- `VITE_PORTAL_ENTRA_TENANT_ID` — **the home tenant id**, a GUID

The portal is **single-tenant**: it builds its MSAL authority from
`VITE_PORTAL_ENTRA_TENANT_ID`, not from the child app's `VITE_ENTRA_TENANT_ID=common`. Entra
therefore refuses a personal Microsoft account or an account from another tenant at sign-in,
before any token reaches the portal — those accounts can never hold the home tenant's app
roles. The value must be a GUID; `common`, `organizations`, `consumers`, or a domain name leaves
the portal on its "not configured" card naming the key. Access Denied is therefore reserved for
a **home-tenant member without a teacher/admin assignment**. The Worker still trusts app roles
only from the home tenant named by `EXPECTED_TENANT`. There is no client secret. The existing
Entra registration must also list the portal's redirect URIs —
`https://wordsadmin.nioh.uk/` and `http://localhost:8444/` — or sign-in returns to an
unregistered origin. The registration checklist is in
[operations.md → Entra ID](../operations.md#entra-id).

The portal origin must also be in the Worker's `ALLOWED_ORIGINS`
(`https://wordsadmin.nioh.uk`, `http://localhost:8444`); otherwise every API call fails CORS.

## Local development

Use the same `src/.env` as the child app, with `VITE_PORTAL_ENTRA_TENANT_ID` added and set to the
home tenant id. The portal inherits its redirect URI from the page origin at runtime, so running
on `http://localhost:8444` asks Entra for `http://localhost:8444/`.

Start the local Worker first, then the portal:

```bash
cd src
pnpm exec wrangler d1 migrations apply DB --local --config worker/wrangler.jsonc
pnpm worker:dev   # terminal 1, http://localhost:8787
pnpm dev:portal   # terminal 2, http://localhost:8444
```

`pnpm dev` (the child app, 8443) and `pnpm dev:portal` (8444) can run at the same time against one
local Worker. The portal's Vite config is `src/vite.portal.config.ts`: root `portal/`, base `./`,
out dir `src/dist-portal`, port 8444 with `strictPort`.

### States

The shell draws one of four states; the API decides which, not the URL:

| State | Trigger |
|---|---|
| Loading | restoring the MSAL session, or fetching the access role and snapshot |
| Signed out | no Entra account; shows **Sign in with Microsoft**. An expired session says so first |
| Access Denied | signed in to the home tenant, but the token's role is `user`; shows the address and **Sign out** |
| Staff | `teacher` or `admin`; shows the shell and the selected screen |

Role precedence is `admin` > `teacher` > `user`, decoded from the access token's `roles` claim for
**UX only**. `GET /v1/admin/access` confirms it, and every admin route re-checks it server-side. A
token that clearly carries `user` skips the round trip and goes straight to Access Denied. A `403`
from the API also lands on Access Denied; a `401` clears the session and shows the expired message.

### Screens and routes

| Route | Screen |
|---|---|
| `#/topics` (default) | topics list, in curated order, with pack and word counts |
| `#/topics/new` | topic editor, create (required topic fields plus optional Import words parse preview); creates a draft topic |
| `#/topics/:id` | topic editor, edit; the id is read-only; active topics have an archive danger zone, drafts have Draft actions (Download UPDATE script / Active / Discard draft) |
| `#/topics/:id/packs` | packs in the topic, with move up/down that saves immediately |
| `#/topics/:id/packs/new` | pack editor, create |
| `#/packs/:id` | pack editor, edit; the topic is read-only |
| `#/packs/:id/contents` | pack contents: the ordered word draft, add/remove/move, **Save changes** |
| `#/words` | searchable word library: headword, Chinese meaning, phonetic, level, usage |
| `#/words/new` · `#/words/new?pack=:id` | word editor, create (optionally straight into a pack) |
| `#/words/:id` | word editor, edit; the id is read-only and there is no delete or archive control |
| `#/archived/topics` · `#/archived/packs` | archived rows with a Restore action |
| `#/buddies` | buddy catalogue list, including archived buddies, with reorder/archive controls |
| `#/buddies/new` | buddy create (starts archived/inactive) |
| `#/buddies/:id` | buddy edit, names/colours, five stage image slots and active/archive state |
| `#/badges` | fixed badge catalogue grouped by category, with effective copy/image and Edit |
| `#/badges/:id` | badge edit: bilingual copy override, image upload/remove, read-only rule metadata |
| `#/shop` | shop card and system-item list, including inactive items and kind labels |
| `#/shop/new` | custom shop card create (starts inactive) |
| `#/shop/:id` | card/system-item edit; system copy/kind read-only, price/stock/active/image editable |

An unknown fragment lands on Topics rather than a 404 screen; an unknown id shows a "does not
exist" panel. `#/archived` without a tab shows Topics.

Shop writes are immediate and send no `If-Match`; a `422` lists field issues above the form, and
the image route accepts multipart `file` (JPEG/PNG/WebP, ≤2 MiB). The Price (coins) input is a
number field with `min=0` and `step=0.01`, accepting decimal coins up to 2 decimal places
(max 1,000,000) sent as numeric `priceCoins`; the list and form display trimmed decimal values
through shared `formatCoins` (e.g. `1.5`, `2.75`). Creating a card always starts inactive; a
card can be activated only after an image exists, and its image cannot be removed while active.

System items (Double XP, Double Coins, Streak Freeze and one Buddy Egg per avatar) are seeded by
migration `0016_system_items` and shown in the same list with a kind label. Their copy/effect is
read-only: the form shows the derived bilingual copy and sends only price/stock/active for them,
and the Worker rejects title/description/kind edits with `422`. They need no uploaded image to
activate (buddy eggs default to the avatar's egg-stage art); an egg for an archived buddy cannot
be activated. No delete action exists for cards or system items.

Buddy writes send `If-Match` with the content version and bump it on success. Creating a buddy
always starts archived/inactive with no stage images and automatically creates its inactive egg
shop item; archiving a buddy deactivates its egg item (restoring the buddy leaves the egg inactive
for an admin to re-activate). An active buddy requires all five stage slots, and stage images
cannot be removed while active (archive first). Stage uploads accept JPEG/PNG/WebP/GIF up to
5 MiB. A stale version reports `409 conflict` through the shell banner.

Badge copy/image writes also send `If-Match` and bump the content version. Saving sends all four
bilingual copy fields (required together); resetting sends all four empty to clear the copy
override. Image upload is multipart `file`; removing the image restores the emoji mark. There is
no create/delete/threshold control.

Saving a Shop card, Buddy or Badge create/edit form returns to its list screen after a successful
save; image upload/remove, badge reset and archive/activate actions keep the detail screen open.

Every active write sends `If-Match` with the snapshot's `contentVersion`. A `409 conflict` loads
the latest snapshot and shows a banner: the teacher reviews the change and saves again. A `409
archived` means the row must be restored first. A `422` lists the validator's findings above the
form and keeps the entered values. A successful save refetches the snapshot, so counts and order
are never stale; editorial warnings are mentioned in the success notice.

**Draft topics (features 61/63/82).** New topic always creates a draft (`topics.status = 'draft'`):
the form shows the optional Import words textarea plus a **Words per pack** number input (default
5, whole numbers 5–20; invalid values show an inline error and block Create while import words
are entered; not persisted), parses on paste into a preview (all accepted new and existing
headwords in order with Remove and existing/shared labels, repeated input tokens, invalid tokens,
200-word cap overflow counting all accepted words, and packs split by the chosen size with
numbered bilingual titles), and on confirm sends optional `words` and `packSize` to create the
draft topic, packs in that size, empty draft word rows for new headwords (level 1, fillable
fields NULL) and ordered membership for every accepted word — existing headwords reuse their
shared word row and receive membership only — atomically without a content-version change. Draft
topics appear in
`GET /v1/admin/content` with `status: 'draft'` and a Draft chip; the snapshot's words include draft
rows, but the portal filters draft-only words out of the Words library/counts and edits them
through the draft topic's packs and Word editor. Draft saves use the same forms/API but skip
`If-Match` live behavior and do not bump `contentVersion`; the portal warns that the draft is not
visible to children. The draft topic actions use `GET /v1/admin/topics/:id/words-update.sql`
(fetched as a bearer-token blob and saved as `draft-<topicId>-words.sql`; statements only — one
`UPDATE words ...;` per line, no comments or blank lines, empty file for a complete draft),
`POST /v1/admin/topics/:id/activate` (**Active**; 422 per-word/field issues stay on the draft, 409
if already active) and `POST /v1/admin/topics/:id/discard` (confirmation; deletes only the draft
topic/packs/membership and draft-only words).

**Words are shared and kept.** The library lists every word, including one in no pack (marked
*Not in any pack — hidden from children*) and archived history. Creating a word from a pack sends
`packId` with the create and lands back on that pack's contents; the placement is one atomic
batch. An edit changes every pack that holds the word, and the editor says so. There is no delete
or archive action anywhere in the portal.

**The word image card is separate from the form and saves immediately.** It appears only when
editing an existing word (a new word has no id to key an object under). With no image it shows a
drop-zone-style empty state and **Upload image**; with one it shows a preview plus **Replace image**
and **Remove image**. The file picker accepts PNG, JPEG, and WebP. Uploading and removing each send
the snapshot's `contentVersion` and refetch the snapshot on success, so the preview updates without
a Save. A rejected file (wrong type, over 2 MB) stays on the card as an error; a `401`, `403`, or
`409 conflict` goes to the shell, because it is session or stale-editor business rather than
something the card can fix. The form itself never carries an `image` value; the emoji stays a
separate text field and is the fallback whenever no image exists.

**Pack contents is a draft.** The screen edits the whole ordered list locally. **Save changes**
sends the full list (`PUT /v1/admin/packs/:id/membership`); **Discard changes** restores the saved
order. While the draft differs, every in-app exit — sidebar, breadcrumb, back — asks before the
draft is lost, and a reload or close triggers the browser's own prompt. A duplicate or unknown id
is prevented by the picker, and a server `422` is shown above the list with the draft intact.

### Debug

- The portal reads `GET /v1/admin/access` and `GET /v1/admin/content` and writes to
  `/v1/admin/topics`, `/v1/admin/packs`, `/v1/admin/words`, and `/v1/admin/words/:id/image`
  (feature 61 adds draft creation via `POST /v1/admin/topics`, the draft edit routes, script
  download `GET /v1/admin/topics/:id/words-update.sql`, `POST /v1/admin/topics/:id/activate` and
  `POST /v1/admin/topics/:id/discard`). Filter the Network tab on `localhost:8787`; active writes
  carry `If-Match` with the snapshot version; draft writes do not bump it.
- A word image stored locally should start with `http://localhost:8787` (or the dev server's
  origin). If it starts with the production API host, `wrangler dev` was started without
  `--infer-origin-from-routes false`; restart it and re-upload.
- A CORS error means `ALLOWED_ORIGINS` does not list `http://localhost:8444`.
- A `401` means the token failed validation — check the Worker auth values in
  [worker.md](worker.md#debug).
- A `403` means the home-tenant account's Entra app role is `user` (or unassigned). Change the
  assignment under **Enterprise applications → Users and groups**; the next fresh token carries
  the new role.
- A personal or other-tenant account must not complete sign-in at all. If it does, check
  `VITE_PORTAL_ENTRA_TENANT_ID`: a `common` there is the configuration bug this portal refuses to
  start with.
- The portal renders "The portal is not configured" with the missing or invalid key name when a
  required `VITE_*` value is absent.
- `pnpm test` includes the portal's unit tests under `src/portal/test/`; `pnpm build:portal` alone
  checks the production build.

## Tests

The portal's unit tier covers the parts that can be decided offline:

- `role.test.ts` — role precedence and malformed-token handling;
- `router.test.ts` — nested hash parsing, defaults, and href round-trips;
- `order.test.ts` — moving an id up or down, including the edge no-ops;
- `membership.test.ts` — appending without duplicates or mutation, removal, and order-sensitive
  dirtiness for the pack-contents draft;
- `api.test.ts` — the write client's verb, path, `If-Match`, and how 409/422 reach the screen,
  including `createWord`, `updateWord`, `saveMembership`, the multipart image upload (no hand-set
  `Content-Type`), and the image removal; feature 61 adds draft create/import preview, script
  blob download, Active and Discard methods;
- `access.test.ts` — the four-state machine;
- `boundary.test.ts` — the portal imports only `page/auth/{config,msal,token,account,session}` from
  the child app, never a page provider, store, or API client; no child build can contain the
  portal; and the Vite config, scripts, gitignore, and CI wiring stay in place.

The staff gate itself is a Worker concern, covered by `src/worker/test/adminAuth.test.ts` and the
host tier in `src/worker/test/admin.test.ts`. Sign-in, Access Denied, and the shell are verified
manually in the browser, as for the child app.

## Build and deploy

1. Open a pull request against `develop`. CI runs `typecheck`, the tests of the changed part
   (`src/portal` here), `build`, `build:portal` and `check:dist`. A release PR to `master` runs the
   full suite.
2. Merge the pull request, then promote `develop` → `master`. The merge into `master` is the release
   action.
3. Pages rebuilds **both** projects. Watch the portal under
   **Workers & Pages → words-wizard-admin → Deployments**.
4. Open <https://wordsadmin.nioh.uk> and sign in with a staff account. A `user` account must land
   on Access Denied.

## Rollback

**Workers & Pages → words-wizard-admin → Deployments** → previous successful deployment →
**Rollback**. The portal stores nothing; rolling it back affects no data.
