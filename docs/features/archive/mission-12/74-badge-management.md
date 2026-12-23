# Feature 74 — Badge Management

> Priority: Medium · Mission 12 · **Status: Done — merged in [PR #220](https://github.com/RhaegarC/words-wizard/pull/220)**
> Depends on: 28–31 (admin portal/content writes and R2 image patterns), 37 (badges and
> achievements), 60 (streak badge tiers), 71 (earned-only Badge shelf and copy keys).
> Blocks: none.
> Source of truth: [Mission 12 sprint](00-mission-12-sprint.md).

## Summary

Add a **Badges** section to the admin portal so teachers/admins can edit every existing badge's
bilingual **name** and **short description** and upload/remove its **image**. All badges already
in the system are covered — the 18 fixed medals and one trophy per topic — while badge ids,
categories, facts, thresholds and automatic topic-trophy creation stay fixed. Edited copy and
images flow to the child app; badges without an override keep today's names/descriptions and
emoji mark.

## User story

As a **teacher or admin**, I want to customize the badge names, descriptions and pictures for
our class rewards without changing how badges are earned. As a **child**, I want my earned badges
to show the school's wording and artwork.

## Design

### Admin portal — Badges section

- Add a **Badges** section to the admin sidebar/router behind the existing teacher/admin gate.
  The list shows every badge that exists in the system:
  - the **18 fixed medals** grouped/in ordered by category (Collection, Mastery, Streak,
    Sessions, Reviews);
  - **one topic trophy per topic** (live topics; archived topics with existing trophy ids may
    also be listed with an archived indicator so stored overrides remain editable), identified
    by their topic.
- Each badge row/card shows its current effective name/description (override or default) and
  image/emoji preview, with **Edit** action.
- **Editable fields:**
  - bilingual name (`nameEn`, `nameZh`) — required non-empty trimmed strings when saving an
    override;
  - bilingual short description (`descriptionEn`, `descriptionZh`) — required non-empty trimmed
    strings;
  - badge **image** upload/replace/remove (optional; absent falls back to the existing emoji
    mark). JPEG/PNG/WebP detected by magic bytes, ≤2 MiB, uploaded to new dedicated R2
    bucket/binding **`BADGE_IMAGES`**, served through a public immutable image route with key
    validation; replace deletes the previous object best-effort; failed writes clean up the
    uploaded object.
- Thresholds, facts, category/tier, badge ids and trophy generation are read-only and not
  editable; admins cannot create new badges, delete badges, revoke earned badges or assign
  badges manually. An admin can clear overrides back to defaults (or leave fields empty to use
  defaults) and remove the custom image to restore the emoji.
- Admin reads/writes use the existing staff auth/role model (anonymous 401, signed-in `user`
  403, teacher/admin allowed), atomic save/error and unsaved-change patterns. Saving an override
  updates the child-visible badge content and bumps `content_version` so clients refresh.

### Data and content delivery

- Add migration **`0012_badge_content`** with a badge-content override table keyed by badge id
  (`collection.bronze`, …, `topic.<topicId>`), storing optional bilingual name/description and
  image URL overrides plus updated timestamp. Rows are created lazily when an override is saved;
  no existence/locking of the fixed 18 ids or topic trophy ids is required beyond validation.
- The child app reads badge overrides from the public content bundle (`GET /v1/content`) with
  the existing content version/ETag invalidation; server/admin validation ensures override ids
  resolve to known fixed medals or existing topics, bilingual override fields are complete when
  present, and image URLs are valid. Defaults remain in `src/shared/badges.ts`,
  `src/page/domain/badgeView.ts`/`badges.ts`, and locale keys to preserve all existing copy when
  no override exists.
- Content bundle/types/validation and admin reads include the override data; no badge earned
  state is stored (badges remain derived from facts as before), and evaluation/threshold logic
  in `src/shared/badges.ts` is unchanged.
- `/v1/admin/badges` (or equivalent documented routes) exposes the effective catalogue for the
  portal and PATCH/image routes for overrides; route/method/auth documentation updated.

### Child app rendering

- `BadgeShelf` (earned-only Profile Badges tab) and `NewBadgeStrip` (session/exam summaries)
  resolve each badge's localized name/description from the content override when present,
  otherwise the current default i18n/template copy (topic trophies keep `{topic}`-based default
  names when not overridden).
- Badge tiles/strips show the uploaded image when present (object contain, accessible alt/name),
  otherwise the existing emoji mark (🏅 medal, 🏆 trophy). Missing override or image failure keeps
  the current emoji/default copy without breaking layout; category headings, earned-only
  filtering and badge order stay unchanged.
- Both locales use override text as entered (admin supplies both languages); default copy
  remains unchanged for non-overridden badges; locale parity for any new portal/shared copy.

## Acceptance criteria

- [x] Admin portal has a Badges section listing all 18 fixed medals and each topic's trophy,
      with current effective name/description/image preview; teacher/admin access only (401
      anonymous, 403 signed-in `user`).
- [x] Admins can edit bilingual name and short description and upload/replace/remove a badge
      image for any existing badge; saving validates required bilingual text/image type/size,
      updates only that badge, bumps content version, and clearing reverts to defaults.
- [x] `0012_badge_content` applies cleanly on fresh/existing databases; overrides round-trip
      keyed by fixed medal/topic-trophy ids; thresholds, facts, badge derivation, earned state
      and automatic trophy generation are unchanged; no create/delete/threshold editing.
- [x] `BADGE_IMAGES` uploads are served publicly/immutably with key validation and cleanup on
      failure/replace; missing image uses the existing emoji mark.
- [x] Child Badges tab and NewBadgeStrip show overridden bilingual names/descriptions and images
      in both locales, with default copy/emoji fallback for non-overridden or archived items;
      earned-only filtering and ordering unchanged.
- [x] Tests cover model/migration, host admin/auth/image/content-version routes, content
      bundle/validation, badge copy/rendering fallbacks and locale parity; docs/operations
      updated for the bucket.

## Test plan

- **Unit** — override merge/fallback helpers (medals + topic trophies, missing fields/partial
  override policy, locale selection, image fallback), admin request validation (empty bilingual
  fields, unknown badge id, image type/size).
- **Model** — schema/migration 0012 table shape/key constraints/defaults; existing badge ids
  unchanged; content validation accepts valid overrides and rejects unknown/invalid entries.
- **Database** — migration applies on fresh/legacy scratch DB; override upsert/update/clear
  round-trips; unique badge id key; no effect on progress/topic completion rows.
- **Host** — admin badge list/edit/image routes with 401/403/teacher/admin; content version bump
  and `/v1/content` serving overrides; public image serving headers; validation failures write
  nothing; archived topic trophy override still resolves for earned trophy.
- **Page/Portal** — typecheck/build guard admin Badges screen and child BadgeShelf/NewBadgeStrip
  override/image rendering; locale parity test; manual portal editing/upload/clear and child
  earned badge/summary display with images and emoji fallback, mobile/desktop.
- **Docs/ops** — scripts/link tests; bucket provisioning notes for `BADGE_IMAGES`.

## Verification

- `cd src && pnpm exec vitest run shared/test/badgeContent.test.ts` — 7 unit tests for override
  merge/fallback, default copy, id/image URL validation and copy patch parsing.
- `cd src && pnpm exec vitest run shared/test/content/validate.test.ts` — override content
  validation (valid medals/trophies, unknown/duplicate ids, incomplete copy, invalid image URL).
- `cd src && pnpm exec vitest run worker/test/badgeImage.test.ts` — 4 unit tests for key/URL/cap
  rules including traversal rejection.
- `cd src && pnpm exec vitest run worker/test/badgeAdmin.test.ts` — 10 host tests on the real
  Worker, local D1 and emulated R2: admin auth (401/403), catalogue listing/effective defaults,
  copy overrides/clear, content version + `/v1/content`, image upload/replace/remove/public
  serving, bad uploads, archived-topic trophy overrides and public 404s.
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "badge content"` — 2 passed:
  round-trip/constraints and the `0012_badge_content` scratch migration preserving topics and
  profiles.
- `cd src && pnpm exec vitest run shared/test portal/test page/test worker/test/schema.test.ts worker/test/content.test.ts worker/test/app.test.ts worker/test/adminWrite.test.ts worker/test/badgeImage.test.ts page/test/scripts`
  — 1202 passed across shared, portal, page, schema, content, app, admin gate and docs scripts,
  including badge override fallback/image tests and shared/locale default-copy parity.
- `cd src && pnpm typecheck`, `pnpm build`, `pnpm build:portal`, `pnpm check:dist` passed.
  Existing related host suites (`badges`, `host`, `clientSeam`, `adminContent`, `adminWrite`)
  were rerun: 40 passed.

## Documentation impact

- PRD [50-PRD-Profile.md](../../../prd/50-PRD-Profile.md) (admin-managed badge content and fixed
  derivation), [70-PRD-Platform.md](../../../prd/70-PRD-Platform.md) (new bucket/table) and
  [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md) decision 44.
- `docs/Portal.md` and `docs/develop/portal.md` (Badges admin section/routes/API);
  `docs/develop/worker.md` (migration 0012, admin badge content/image routes, content bundle/
  validation); `docs/develop/page.md` (override/image rendering in badges/summaries);
  `docs/operations.md` (bucket provisioning).
- Locale files only for new admin/shared copy; existing badge default keys remain.

## Risks

- **Static defaults vs overrides.** Keeping default copy in shared/i18n while admin edits live
  in D1 can drift if keys/ids change; centralize lookup and test both override and fallback for
  all 18 medals and trophy templates, including archived topics.
- **Content schema change.** Adding badge overrides to the content bundle must keep old clients/
  cached bundles safe (fallback when absent) and update content validation/ETag tests.
- **Image lifecycle.** Replacing/removing a badge image must not leave orphan objects or break
  layout when missing; follow word-image upload pattern and upload-before-row cleanup.
- **Topic trophies.** Trophy ids are derived from topic ids; archived/topic-deleted cases need
  deterministic defaults and override visibility in admin/child views.
- **Admin scope creep.** UI must clearly keep thresholds/facts/ids read-only and omit create/
  delete/manual award controls.

## Out of scope

Creating/deleting badges or categories; editing thresholds, facts, tiers, badge ids or
evaluation rules; manual per-child badge awards/revocation; storing earned dates/seen state;
changing badge earning notifications/NewBadgeStrip behavior logic; changing topic completion;
custom admin portal translations; non-badge images; bulk image uploads.
