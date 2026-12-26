# Feature 82 — Import existing words into new topics

> Priority: Medium · Mission 13 · **Status: Done — merged in [PR #235](https://github.com/RhaegarC/words-wizard/pull/235)**
> Depends on: 30–31 (word library and pack membership), 61 (draft topics/word import), 63
> (200-word cap and pack-size preview), 68 (headword/phrase parsing and normalisation).
> Blocks: none.
> Source of truth: [Mission 13 sprint](00-mission-13-sprint.md).

## Summary

Change New topic word import so existing headwords are **included in the new topic** instead of
being skipped. Every accepted imported headword gets a pack membership in the new topic: new
headwords create draft word rows as today, while existing headwords reuse their shared `words`
row (no duplicate row and no content change). A 100-word import containing 20 existing headwords
therefore produces **100 words in 20 packs** at the default 5 words per pack.

## User story

As a **teacher/admin**, I want to paste a topic word list that overlaps the existing word
library and have the new topic contain all the words in that list, reusing the shared library
words for the overlaps. As a **content maintainer**, I want one shared word row per headword so
editing an existing word continues to update every topic that uses it.

## Design

### Import preview and normalisation

- Current behaviour: `previewWordImport` / `previewWordImportTokens`
  (`src/shared/wordImport.ts`) put an imported headword that already exists in the library
  (`live`, `archived` or draft-only) into `skippedExisting`, exclude it from `words`, and build
  packs only from the remaining new headwords. `POST /v1/admin/topics` writes only those new
  draft words and their memberships.
- New behaviour: existing headwords are **accepted imported words**, not skipped. Normalise and
  dedupe tokens with the same `normaliseHeadword` / `headwordKey` rules (case-insensitive,
  collapsed spaces, phrase support) and keep the first-appearance order. `words` is the accepted
  list of all valid unique headwords, capped at **200 imported headwords** total (new + existing);
  tokens past the cap go to `overflow`.
- `duplicateInput` (same headword supplied more than once in the paste) and `invalidTokens`
  remain excluded as today. The existing-headword lookup uses the same library headword set as
  before, but records which accepted headwords already exist (for example a `linkedExisting` /
  `existingHeadwords` preview list) rather than moving them to `skippedExisting`.
- Packs are built from the entire accepted `words` list with the existing pack-size rules (5–20,
  default 5, last pack holds the remainder, bilingual `Pack N` / `第 N 包` titles). A 100-word
  import with 20 existing words and a 5-word pack size produces 20 packs containing all 100
  headwords.
- Preview text/presentation shows all accepted words and their pack grouping; existing
  headwords are labelled as existing/shared words that will be linked to the new topic instead
  of being shown under “skipped existing”. The per-word **Remove** action continues to exclude a
  headword from that import preview (including existing ones) and rebuilds the packs.

### Creating the draft topic

- `POST /v1/admin/topics` (`src/worker/adminWrite.ts`) validates the same token preview: up to
  200 accepted imported headwords (new + existing); invalid tokens or overflow still reject the
  create request with `422`, and input duplicates are deduped before counting.
- For each pack preview word, resolve the normalized headword against the existing `words` rows:
  - **Existing headword:** reuse its existing word id and insert only the `pack_words`
    membership (new pack, next position). Do not insert or update a `words` row and do not change
    the shared word's content or other topics/packs.
  - **New headword:** keep the current behaviour — create one draft `words` row whose fillable
    fields are null/empty (`level = 1`) and insert its `pack_words` membership. Word-id
    generation still uses `wordIdFor` against taken ids.
- Each imported headword appears once in the new topic's pack list (the new topic's packs are
  created in one draft batch, so the existing one-live-pack-per-topic rule is preserved). A word
  still may belong to live/archived packs of other topics through its shared row.
- The new topic remains a **draft**; the created pack memberships do not publish it. Only the
  newly created words are draft-only (hidden from the normal Words library and shown in the
  draft topic). Existing reused words remain in their library/live/archived state and are not
  turned into draft-only rows.
- Draft editing/update-script/activation rules stay unchanged: existing shared words are already
  complete and pass activation validation; new draft-only words still need their fields filled
  before **Active**. Discarding the draft removes the new topic/packs/draft-only new words and
  the draft topic's pack memberships, while reused existing word rows and their memberships in
  other topics remain untouched.
- Admin responses/redirects keep the current draft-topic creation result; no new route, content
  version behavior or child-facing content flow is introduced.

### Data/API summary

- No database migration, schema or table change: `words` remains one shared row per headword and
  `pack_words` remains the many-to-many membership (`(pack_id, word_id, position)`) with the
  existing unique `(pack_id, word_id)` and word/topic indexes.
- Shared: update `WordImportPreview`/preview helpers (`src/shared/wordImport.ts`) to include
  existing accepted words, expose which are reused, count all accepted words toward the 200 cap,
  and build packs from all accepted words.
- Worker: update `POST /v1/admin/topics` (`src/worker/adminWrite.ts`) to reuse existing word ids
  and insert only memberships for them while creating draft rows for genuinely new headwords;
  keep the existing draft-topic response and validation error behavior.
- Portal: update `TopicForm`/import preview copy to show existing words as included/linked (not
  skipped) and render all accepted words in packs; child app/locales are unchanged (admin portal
  copy is English).
- Tests/docs for the import rule, preview counts and draft lifecycle are updated; no Worker
  deployment setting or operations change is required.

## Acceptance criteria

- [x] New-topic import preview no longer skips existing headwords: all valid unique imported
      headwords (new and existing, matched case/space-insensitively) appear in `words` and in the
      pack preview; existing ones are marked/countable as reused; input duplicates and invalid
      tokens remain skipped; the 200-word cap counts all accepted imported headwords.
- [x] Importing 100 words containing 20 existing headwords at pack size 5 previews **20 packs**
      with **100 words**; changing pack size rebuilds packs from all 100 words with the existing
      5–20 range/last-pack rules.
- [x] Creating the draft topic stores **20 packs and 100 `pack_words` memberships**: 80 new draft
      word rows are created and 20 existing word ids are reused, with no duplicate `words` rows
      (including the global headword uniqueness and shared-content preservation). The 200-word
      boundary and invalid/overflow rejection still hold.
- [x] Existing reused words stay in their library/live/archived state (not draft-only) and are
      unchanged; new draft-only words remain hidden from the library until activation. Draft
      editing, update script, **Active** validation and **Discard draft** preserve reused
      existing words and their memberships in other topics.
- [x] Each imported headword appears once in the new topic with the existing one-live-pack-per-
      topic/shared-across-topics rules intact; portal preview copy/UI reflects linked existing
      words and docs/tests are updated with no schema migration.

## Test plan

- **Unit** — `shared/test/wordImport.test.ts` (and any preview helper tests): existing headwords
  are included in `words`/packs, marked as existing/linked, case/space/phrase-normalized;
  duplicate input and invalid tokens excluded; 100-token input with 20 existing at pack size 5
  yields 20 packs/100 words; 200 accepted boundary includes existing words, 201st overflows;
  changing pack size/removing words rebuilds packs correctly.
- **Host/Worker** — admin topic-create tests with a populated word library: 100 tokens where 20
  match existing headwords creates 20 packs, 100 pack memberships, 80 new draft words and reuses
  20 existing ids; assert no duplicate word rows/content edits to shared words; test 200/201
  accepted-token boundary, duplicate/invalid/overflow errors, client-selected Remove tokens,
  archived/draft existing headword reuse consistency, and draft discard/activation preserving
  shared words and other memberships.
- **Model/database** — schema/index checks remain unchanged; existing global headword
  uniqueness/pack membership tests still govern the shared-row model (no new migration).
- **Page/portal/docs** — portal `TopicForm` preview/source and copy tests for included existing
  words, pack preview counts and labels; `docs/Portal.md`, `docs/develop/portal.md`,
  `docs/develop/worker.md`, PRD 60 and Mission 13 sprint/feature docs updated; existing import
  and activation tests stay green.

## Verification

- `cd src && pnpm typecheck` — passed.
- `cd src && pnpm exec vitest run shared/test page/test portal/test worker/test/adminWrite.test.ts worker/test/adminContent.test.ts`
  — 104 files / 1149 tests passed, including preview inclusion/linked labels, 100-word/20-existing
  20-pack preview, 200-headword cap boundary, existing-word removal rebuild, `draftOnlyWordIds`
  reused/archived behavior and activation exemptions.
- `cd src && pnpm exec vitest run worker/test/adminDrafts.test.ts` — 15 host tests passed,
  including 100 words with 20 existing creating 20 packs / 100 memberships / 80 new rows and
  reusing 20 ids, 200/201 boundary, no duplicate rows or shared content changes, archived/draft
  existing reuse, draft membership edit, archived activation rejection, no-pack shared word
  preservation on discard, emoji-less shared word activation/script exclusion and existing
  draft lifecycle/auth tests.
- `cd src && pnpm exec vitest run worker/test/admin.test.ts` — 50 host tests passed
  (admin content snapshot, membership and existing admin write behavior unchanged).
- `cd src && pnpm build && pnpm build:portal && pnpm check:dist` — passed.

## Documentation impact

- `docs/prd/60-PRD-Content.md` (New-topic import existing-word linking, 200-headword cap counting
  all imported words, shared-word reuse).
- `docs/Portal.md` and `docs/develop/portal.md` (import preview copy/behavior, existing words in
  packs, create/draft/discard lifecycle).
- `docs/develop/worker.md` (admin topic-create reuse of existing word ids/memberships).
- `docs/features/00-mission-13-sprint.md` (Feature 82 status/decision/DoD). Archived features
  61/63 remain historical.

## Risks

- **Duplicate rows vs shared words.** Resolving headwords by normalized `headwordKey` must reuse
  the existing id for every existing token; a missed lookup would collide with the global
  headword uniqueness or create a second logical word. Test with mixed case, whitespace and
  phrase headwords.
- **Draft-only classification.** Reused existing words must not be mistaken for draft-only rows;
  otherwise discarding a draft could delete shared library words. Track draft-only status by
  actual existing rows/newly created ids.
- **Cap semantics.** The 200 cap now applies to all accepted imported headwords (new + existing),
  not only new words; update preview, server validation, copy and boundary tests together.
- **Shared content edits.** Creating the new topic must not change existing word fields, images,
  statuses or other pack memberships; only insert new topic packs/memberships and new draft
  rows.
- **Activation validation.** Existing shared words are validated as before but may already be
  complete; new draft words still require filling. Keep the update script/activation behavior
  identical for the mixed set.

## Out of scope

Creating duplicate `words` rows for existing headwords, overwriting or merging existing word
content, changing headword validation/import delimiters/pack-size range/order rules, automatically
linking words outside the New topic import flow, changing activation validation rules for
existing complete words, or adding child-app locale/copy changes.
