# Feature 43 — Dictation review

> Priority: Low · Mission 5 · **Status: Done — merged in [PR #148](https://github.com/RhaegarC/words-wizard/pull/148)**
> Depends on: 42 (the records and the private photo bucket), 26 (Profile), 28 (admin portal), 23
> (user API and role gate).
> Blocks: none.
> Source of truth: [Mission 5 sprint](../../00-mission-5-sprint.md).

## Summary

Read the dictations that feature 42 saved. The child or parent sees their own history in the child
app — word list beside the handwriting photo — and can delete a record. Teachers and admins see the
same records from the admin portal, read-only.

This feature adds **read and delete** paths only. It does not change the dictation write, the
schema, or the photo bucket.

## User story

As a **child or parent**, I want to look back at a dictation with the exact words and my handwriting,
so I can see what I wrote and remove it if I want. As a **teacher**, I want to find a child and open
their dictation photos with the word list, so I can review handwriting without asking for the paper
again.

## Design

### Child and parent app

- The Profile page gains a **Dictations** card linking to `#/dictations`.
- Routes:
  - `#/dictations` — the signed-in user's history, newest first.
  - `#/dictations/:id` — one record: the ordered word list and its photo side by side on wide
    screens, stacked on narrow ones; the topic and date; a **Delete this dictation** action.
- The list shows, per record: date, topic title in the UI language, word count, and a small
  thumbnail. An empty state explains that a dictation starts from the Practice hub.
- Pagination is keyset on `(created_at, id)`, 20 per page, with a "Load more" control. The list is
  not cached across visits.
- Delete: owner only, confirmed, then `DELETE /v1/me/dictations/:id`; on success return to the list.
  The row is removed; the R2 object is deleted best-effort, with the operator prefix cleanup as the
  backstop. A failed photo delete does not leave a row behind pointing at nothing — the row is
  removed first, and the orphan is reported to the console for operations.
- Route records: `Route` union, `ROUTE_SAMPLES`, `SIMPLE_HASHES`, `TITLE_KEYS`, `parseHash`,
  `parentOf` (detail → list, list → `settings`), App dispatch, placeholder record. The screen is not
  a nav item; it opens from Profile.
- i18n adds `common.screen.dictations` and a `dictationReview.*` namespace in both locales.

### Photo delivery in the app

The bucket is private, so the app cannot use an `<img src>` to a public URL.

- The provider gains `getDictationPhoto(id): Promise<{ blob: Blob; contentType: string }>`, built on
  a new `ApiClient.requestBlob(path)` that sends the bearer token and returns the bytes.
- A `DictationPhoto` component fetches, creates an object URL, revokes it on unmount, and renders
  loading, error and retry states. The list thumbnails use the same component lazily
  (`loading="lazy"` on the `<img>`); photos are not fetched for rows scrolled out of view.
- The Worker answers the photo route with:
  - `Content-Type` from the stored `photo_type`;
  - `Cache-Control: private, no-store`;
  - `Content-Disposition: inline`;
  - `X-Content-Type-Options: nosniff`.

### Owner API

All routes use the existing `/v1/me` bearer authentication; the owner is the token's `oid`.

| Route | Behaviour |
|---|---|
| `GET /v1/me/dictations?limit=20&before=<cursor>` | The caller's records, newest first. Each item: `id`, `topicTitle`, `topicTitleZh`, `wordCount`, `createdAt`, `photoType`. `nextCursor` is opaque. |
| `GET /v1/me/dictations/:id` | One record: the item fields plus `topicId`, the ordered `words` array, and `photo: { contentType, bytes }`. |
| `GET /v1/me/dictations/:id/photo` | The bytes, under the headers above. |
| `DELETE /v1/me/dictations/:id` | Removes the caller's row, then deletes the object best-effort. `204`. |

A record id owned by another user answers `404`, never `403`, so its existence is not disclosed.

### Staff API and portal

The admin portal has no child directory today. This feature adds the smallest one the review needs.

- New section `dictations` in `PORTAL_SECTIONS`, with routes:
  - `#/dictations` — a child search.
  - `#/dictations/:oid` — that child's history.
  - `#/dictations/:oid/:id` — the record detail with photo.
- Sidebar item **Dictations**.
- Search:
  - `GET /v1/admin/profiles?q=<text>&limit=20` returns
    `{ profiles: [{ oid, name, characterName, createdAt, lastSeenAt }] }`.
  - `q` must be at least two characters; matches `profiles.name` or `character_name`
    case-insensitively; capped at 20. No email address is returned.
  - The result is a child picker only; there is no child edit surface.
- Reads:
  - `GET /v1/admin/profiles/:oid/dictations` — same list shape as the owner route, for that child.
  - `GET /v1/admin/profiles/:oid/dictations/:id` — detail, and the record must belong to `:oid`.
  - `GET /v1/admin/profiles/:oid/dictations/:id/photo` — the bytes, under the same private headers.
- All staff routes sit behind the existing `/v1/admin` middleware: a verified `teacher` or `admin`
  app role; `401` anonymous, `403` for a signed-in `user`. `profiles.role` is not consulted.
- Staff are **read-only**: there is no staff delete. Owner deletion is the only per-record delete;
  account deletion remains the operator procedure.
- The portal fetches photos with `requestBlob` and renders them through the same object-URL pattern.
  No photo URL is ever rendered into an `<img src>` directly.

### Access matrix

| | Owner | Teacher | Admin | Other user |
|---|---|---|---|---|
| List/detail own records | Yes | via admin routes | via admin routes | No |
| Read photo | Yes | Yes | Yes | No |
| Delete a record | Yes | No | No | No |
| Search the child directory | No | Yes | Yes | No |

There is no class scoping yet: any teacher/admin can read any child's dictations. That follows from
the current role model (there are no classes), is recorded as a risk, and must be revisited when
backlog Class Mode or Parent dashboard lands.

### Schema and storage

No migration and no new bucket. This feature reads the table and prefix created by 42 and relies on
the existing `(user_id, created_at)` index. The `(created_at, id)` cursor uses the same index; if
the planner refuses the tie-break, add a covering index in a later migration rather than changing
42.

## Acceptance criteria

- [x] The Profile page links to `#/dictations`; the list shows the owner's records newest first with
      pagination and an empty state.
- [x] A detail shows the exact ordered word list from the snapshot and the photo.
- [x] Photos are fetched with the bearer token, rendered from an object URL, and revoked on unmount;
      no public or unsigned URL is used.
- [x] The owner can delete a record; the row disappears from the list and the object is removed.
- [x] Another user's id answers `404` on every owner route.
- [x] A teacher/admin can search a child by name and read that child's records and photos from the
      portal; a signed-in `user` gets `403`; anonymous gets `401`.
- [x] Staff cannot delete.
- [x] Photo responses carry `private, no-store`, the stored content type and `nosniff`.
- [x] Both locales cover the namespace; route round-trips and parent chains are tested.

## Test plan

- **Host (Worker + local D1 + local R2)** — `worker/test/dictationReview.test.ts`:
  - seed two users' records; owner list/detail/photo succeed and exclude the other user;
  - another user's id is `404`;
  - `DELETE` removes the row and the object; a second delete is `404`;
  - staff list/detail/photo succeed for `teacher` and `admin` tokens; a `user` token is `403`;
  - anonymous is `401`; a record under the wrong `:oid` is `404`;
  - staff `DELETE` is `405`/`404` (no route);
  - headers on the photo response;
  - pagination walks two pages without repeating or skipping.
- **Unit (page/portal)** — cursor encoding/decoding, list date and word-count formatting, the
  portal route parser for the new section, and the API client paths/bodies.
- **Database** — none beyond 42's migration; the cascade is already covered there.
- **Manual** — child list/detail/delete on phone and desktop; teacher search and photo review in the
  portal; Access Denied for a `user` account; confirm no photo URL appears in the network panel as a
  public request.

## Documentation impact

- `docs/privacy.md`: staff can read handwriting photos; owner deletion; account deletion; no public
  URL.
- PRD §7.9 (or the review section) and the Portal docs: the child directory and the read-only staff
  surface.
- `docs/operations.md`: the owner delete and the orphan-object cleanup note.
- README and the backlog: item 15 is removed when the feature lands.

## Privacy review

This feature is the first staff-facing view of child data, so the scope is recorded explicitly:

- A teacher or admin can search by character name and read any child's dictation records and
  handwriting photos. There is no class or teacher scoping because the role model has no classes.
- Staff are read-only. Owner deletion is the only per-record delete; account deletion remains the
  operator procedure.
- The child search returns only the oid, character name and timestamps — no email address — and
  offers no edit surface.
- Photos are never publicly addressable. Every response is authenticated, `private, no-store`,
  with the stored content type and `nosniff`.
- There is no application-level audit trail beyond Cloudflare's platform logs.

**Decision:** accepted as an interim scope for Mission 5; it must be narrowed when Class Mode or a
parent dashboard lands. The published privacy notice and `docs/privacy.md` state the staff read
access and the owner delete.

## Verification

**Host.** `worker/test/dictationReview.test.ts` (15 tests): the owner list is newest first and
excludes another user; detail returns the ordered snapshot; the photo carries the private headers
and exact bytes; another user's id is `404` on list detail, photo and delete; pagination walks
25 records in two pages without repeats; a malformed cursor is `422`; delete removes the row and the
object and a second delete is `404`; staff search returns the child without email; a short query is
`422`; teacher and admin reads succeed; a record under the wrong oid is `404`; anonymous is `401`
and a signed-in `user` is `403`; staff delete is absent.

**Unit.** Cursor encode/decode round-trips, is URL-safe and rejects malformed input.
`formatDictationDate` formats a local date in both languages. The child and portal route
round-trips and parent chains are updated; the word count uses the i18n plural keys in both
catalogs.

**Suite.** `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass; the
frontend suites pass (71 files, 872 tests). `pnpm test`: 91 files passed, 1 skipped; **1,247 tests
passed**, 5 skipped. Two `host.test.ts` checks timed out at their 5-second bound under full-suite
load and pass on an isolated re-run (12 tests).

**Manual.** Child list/detail/delete on phone and desktop; teacher search and photo review in the
portal; Access Denied for a `user` account; confirm the network panel never shows a public photo
request.

## Risks

- **Staff access without class scoping.** Any teacher can search any child by name and read their
  photos. This is a deliberate interim decision, not an oversight; it needs a privacy review before
  release and must be narrowed when classes exist.
- **Child names in a portal search.** The directory exposes names and oids to staff. The API omits
  email and any content beyond the picker.
- **Deletion ordering.** The row is deleted first, so a failed object delete leaves an unreferenced
  object. It is never publicly readable, and the operator prefix cleanup removes it. The alternative
  (object first) can leave a row whose photo is gone, which is worse for the child.
- **Photo fetch cost.** Each photo is a separate authenticated request. Thumbnails are the same
  bytes; no server-side thumbnail exists. The 1600px cap keeps this acceptable for the expected
  volume; lazy loading limits concurrency.
- **No audit trail.** The Worker has no request audit log, so staff reads are not recorded beyond
  platform logs. A future privacy requirement may add one.

## Out of scope

Grading, marking, comments or annotations on a dictation; class or teacher scoping; parent accounts
beyond the child's own login; bulk export or printing; notifications; automatic photo expiry;
staff deletion; editing a saved word list.
