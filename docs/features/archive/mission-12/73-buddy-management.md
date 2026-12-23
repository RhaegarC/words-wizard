# Feature 73 — Buddy Management

> Priority: Medium · Mission 12 · **Status: Done — merged in [PR #219](https://github.com/RhaegarC/words-wizard/pull/219)**
> Depends on: 06 (first run and Character Creation), 17 (avatar catalogue/content), 28–31 (admin
> portal, content writes/R2 image patterns), 57 (buddy collection), 67 (whole-pack daily
> sessions/avatar selection surfaces).
> Blocks: coordinates with 76 on buddy naming vs user nickname and Character Creation.
> Source of truth: [Mission 12 sprint](00-mission-12-sprint.md).

## Summary

Add full **Buddy Management** to the admin portal so teachers/admins own the buddy catalogue:
create, edit, reorder and archive buddies; edit each buddy's bilingual name, colours and sorting;
and upload/replace **five independent stage images** (egg, hatchling, juvenile, adult, legendary).
The admin-managed catalogue is the only source of buddy names: remove the buddy-name input from
Character Creation and retire per-child custom buddy names. Children still choose and collect
buddies through existing onboarding/Legendary rules.

## User story

As a **teacher or admin**, I want to curate the buddy roster — its names, order, colours and
stage artwork — in the portal without shipping an app build. As a **child**, I want all buddies
to have consistent admin-curated names and artwork, with my buddy evolving through the five stage
pictures.

## Design

### Admin portal — Buddies section

- Add a **Buddies** section to the admin sidebar/router, behind the existing teacher/admin gate
  and using the existing portal shell/forms/save/error patterns.
- List all buddies (including archived) in configured order, showing thumbnail (adult stage or
  fallback), bilingual name, active/archived state, order controls and edit action; **New
  buddy** action.
- **Create/edit buddy fields:**
  - server-generated stable `id` (slug from English name with collision suffix, never reused) —
    read-only after creation;
  - required bilingual built-in names `nameEn` / `nameZh` (trimmed non-empty);
  - presentation colours `color` / `pale` (existing avatar tile palette style; editable/validated
    or sensible defaults, keeping fallbacks readable);
  - `sortOrder` (editable/reorderable with move up/down) controlling picker/catalogue order;
  - active/archived state (new buddies start archived/inactive until all five stage images
    exist; admin can archive/unarchive and restoring requires all five stages) — hard delete is
    not offered for buddies referenced by any child or archived history (soft archive is the
    delete behavior);
  - five **independent stage image slots** — `egg`, `hatchling`, `juvenile`, `adult`, `legendary`
    — each upload/replace/remove separately; active buddies require all five images present.
- **Image upload pattern:** multipart JPEG/PNG/WebP detected by magic bytes, max 2 MiB, stored in
  new dedicated R2 bucket/binding **`BUDDY_IMAGES`**; public immutable image route with key
  validation; replace deletes the previous object best-effort; failed row writes clean up the
  new object; URL stored per stage in `avatar_stages.file` (absolute URL). Existing bundled
  relative paths (`art/avatars/...`) remain valid until an admin replaces them; update
  `assetSrc`/artwork resolution to pass through absolute `http(s)` URLs as well as relative
  bundled paths.
- Admin writes are atomic per row/batch and update the live catalogue; catalogue changes bump the
  content version (buddy catalogue is served in `/v1/content`) so child clients refresh. Admin
  uploads/writes use the existing error/version-conflict handling; teacher and admin share
  access, `user` is forbidden, anonymous 401.

### Data and content model

- Existing `avatars` and `avatar_stages` remain the buddy catalogue tables. Add migration
  **`0011_buddy_catalogue`** for the catalogue changes (for example an `archived_at`/active
  column plus any name/file constraints needed; no destructive rewrite of existing rows).
  Existing 8 buddies remain, editable and unarchived; existing relative stages remain usable.
- Relax the content validator's fixed **exactly 8 avatars** rule to the variable catalogue rule:
  at least one active buddy, unique ids, both bilingual names non-empty, valid colours, and every
  stage present/resolved for every buddy (bundled or uploaded URL). `buildBadgeCatalogue`/content
  consumers read the updated avatars/stages.
- `/v1/content` exposes the catalogue including archived state (so existing owners can render an
  archived buddy's name/art). Selection surfaces filter to **active** buddies:
  - initial Character Creation avatar picker lists active buddies;
  - Legendary **Select new buddy** offers active buddies with no existing buddy row for that
    child; archived buddies are never newly selectable;
  - archived buddies already owned/current still render correctly using their catalogue name/art.
- Admin reads use the existing admin snapshot or a dedicated admin buddies read; image upload
  routes under `/v1/admin/buddies/:id/stages/:stage/image` (or equivalent documented route).
  Image delete/replacement follows the word-image admin pattern.
- **Buddy names become catalogue-only:**
  - Remove the first-buddy name input from Character Creation: after choosing an avatar, the
    buddy's initial name is the catalogue's built-in bilingual name. Existing buddy rows with
    legacy custom `buddies.name` values no longer override the catalogue name (clear/ignore
    legacy names in the migration/display path), so admin name edits apply to all children.
  - `profiles.character_name` no longer supplies buddy display names; buddy display/name lookups
    use the `avatars` catalogue (`name`/`nameZh` according to locale). Keep backward-compatible
    API fields where needed during the transition, but the **catalogue name is authoritative**;
    feature 76 introduces the separate child user nickname and is the only child-editable name.
  - Existing children keep their current buddy/avatar assignment; only names move to the
    catalogue's built-in names. New buddy selection continues to set the current avatar and reset
    fed XP/dormancy per feature 57.

### Child app effects

- Home hero, My Buddy, initial Creation/selection candidates and collection display resolve buddy
  names from the catalogue in the active locale (fallback to the other language if needed).
- Stage artwork uses uploaded stage URLs when configured, otherwise the bundled relative path
  (assetSrc must support both). Placeholder tile fallback uses catalogue colors/name initial when
  an image fails/misses.
- No buddy-name editing in the child app; only the separate user nickname in Profile (feature 76)
  is editable.
- No change to stage thresholds (0/50/300/900/2000), feeding, collection/Legendary rules, buddy
  rows, or select-new-buddy eligibility apart from active-only catalogue filtering.

## Acceptance criteria

- [x] Admin portal Buddies section lists all buddies and supports create, edit, reorder and
      archive/unarchive, with bilingual names, colours/order and active state; anonymous 401 and
      signed-in `user` 403.
- [x] Each buddy has five independent stage image slots; admins upload/replace/remove JPEG/PNG/
      WebP ≤2 MiB images served publicly/immutably from `BUDDY_IMAGES`; active buddies require all
      five images; existing bundled paths keep working until replaced.
- [x] `/v1/content` exposes the full catalogue including archived entries; child pickers show
      only active buddies, while existing children owning archived buddies still render their
      name/art; content validation accepts variable catalogue size (≥1 active) and updated
      stage/name rules.
- [x] Character Creation no longer asks for a buddy name and uses the admin catalogue name; all
      buddy displays use admin-managed bilingual catalogue names; per-child custom buddy names
      no longer override names; selecting a new buddy keeps the existing eligibility/threshold/
      feeding rules.
- [x] `0011_buddy_catalogue` applies cleanly on fresh and existing databases, preserving current
      buddy assignments and stage art; admin changes bump content version and refresh child
      content.
- [x] Tests cover model/migration, admin host routes/auth/image handling, content validation and
      child catalogue rendering; locale parity for any new copy; docs/operations updated for the
      new bucket.

## Test plan

- **Unit** — catalogue name resolution/locale fallback, active-only picker filtering, avatar
  asset URL resolution (relative + absolute), admin payload validation (empty bilingual names,
  colours, stage enum, missing stages, archive rules).
- **Model** — schema/migration 0011 assertions: archive/active column/defaults, existing avatars/
  stages preserved, validation constraints; content validator variable-avatar/stage checks.
- **Database** — migration on a fresh DB and scratch legacy-DB upgrade preserves existing 8
  buddies, stage mappings and child buddy rows; archive flag round-trip; stage rows unique per
  (avatar, stage).
- **Host** — admin buddy CRUD/auth (401/403), stage upload replace/delete and public image
  serving with magic-byte/size checks; content version bump; `/v1/content` includes archived
  catalogue; Character Creation without buddy-name input; select-new excludes archived and
  existing child displays archived names/art; legacy custom names ignored.
- **Page/Portal** — typecheck/build guard admin Buddies screen and child Creation/selection/hero
  rendering; locale key parity; manual portal CRUD/image upload, child picker/Legendary flow,
  archived buddy rendering, phone/desktop layouts.
- **Docs/ops** — scripts/link tests; bucket provisioning notes for `BUDDY_IMAGES`.

## Verification

- `cd src && pnpm exec vitest run shared/test/buddies.test.ts` — 8 unit tests for buddy payload
  validation, ids, stage completeness, active filtering and localized name resolution.
- `cd src && pnpm exec vitest run shared/test/content/validate.test.ts shared/test/content/artwork.test.ts`
  — 32 validation tests plus asset URL resolution for absolute and bundled stage paths.
- `cd src && pnpm exec vitest run worker/test/buddyCatalogue.test.ts` — 11 host tests on the real
  Worker, local D1 and emulated R2: admin auth (401/403), catalogue CRUD/order/archive, five stage
  uploads/replacement/removal, public image serving, content version bumps, archived content
  exposure, active-only Creation/selection and stable profile names.
- `cd src && pnpm exec vitest run worker/test/buddy.test.ts worker/test/buddyCatalogue.test.ts`
  — 20 passed (feature 57 feeding/selection plus feature 73 host coverage).
- `cd src && pnpm exec vitest run worker/test/buddyImage.test.ts` — 4 unit tests for stage image
  key/URL rules.
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "buddy catalogue"` — 3 passed:
  archive flag/stage uniqueness, unknown-avatar FK refusal and the `0011_buddy_catalogue` scratch
  migration preserving avatars/stages/assignments while clearing legacy custom names.
- `cd src && pnpm exec vitest run shared/test portal/test page/test worker/test/schema.test.ts worker/test/content.test.ts worker/test/app.test.ts worker/test/adminWrite.test.ts worker/test/buddyImage.test.ts page/test/scripts`
  — 1181 passed across shared, portal, page, schema, content, app, admin gate and docs scripts.
- `cd src && pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` passed.
  Existing admin and user-data host suites (`admin.test.ts`, `userData.test.ts`) were rerun:
  98 passed.

## Documentation impact

- PRD [40-PRD-MyBuddy.md](../../../prd/40-PRD-MyBuddy.md) (catalogue-managed names/art, no child buddy
  name edit), [05-PRD-Onboarding.md](../../../prd/05-PRD-Onboarding.md) (Character Creation no longer
  asks buddy name), [70-PRD-Platform.md](../../../prd/70-PRD-Platform.md) (new bucket/binding),
  [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md) decision log.
- `docs/Portal.md` and `docs/develop/portal.md` (Buddies admin section/routes/API); `docs/develop/page.md`
  (catalogue names/art, asset URL resolution, Creation/selection); `docs/develop/worker.md`
  (migration 0011, admin buddy APIs/image route, content/validation); `docs/operations.md`
  (bucket creation/binding).
- Both locale files where new catalogue/admin copy is needed (child locale names come from
  content).

## Risks

- **Breaking existing names.** Removing per-child buddy names changes displayed names for
  children who named their first buddy; migrate/ignore legacy custom names deliberately and
  document the change (Feature 76 keeps the user's own displayed name via nickname).
- **Content validation assumptions.** Exactly-8 avatars is baked into validation/tests/content
  bundle; update all consumers and fixtures together (badges use topics not avatars).
- **Artwork paths.** `assetSrc` currently prepends `./` to absolute URLs; update carefully so
  bundled relative assets and uploaded R2 URLs both render, with fallback placeholders.
- **Archived buddy resolution.** Archived buddies must remain in `/v1/content` for existing
  owners while excluded from all pickers; test both current buddy and collection rendering.
- **R2 upload races/cleanup.** Follow the word-image upload pattern; missing `BUDDY_IMAGES`
  binding returns the established config error; replacing/deleting stages must not orphan or
  delete in-use objects unexpectedly.

## Out of scope

Per-child buddy management (changing a child's current buddy/collection/fed XP), hard-deleting
buddies referenced by data, changing stage thresholds (0/50/300/900/2000), feeding/XP rules,
new buddy gameplay mechanics, user-editable buddy names, reward stocks/shop items, admin UI
translations, custom per-child stage art, or changing Character Creation's avatar/name flow
beyond removing the buddy-name input.
