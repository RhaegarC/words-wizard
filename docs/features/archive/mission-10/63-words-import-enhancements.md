# Feature 63 — Words import enhancements

> Priority: High · Mission 10 · **Status: Done — merged in [PR #198](https://github.com/RhaegarC/words-wizard/pull/198)**
> Depends on: 28–31 (admin portal, word library, word writes and images), 61 (draft topics and
> words import).
> Blocks: none.
> Source of truth: [Mission 10 sprint](00-mission-10-sprint.md).

## Summary

Improve the New topic import workflow for larger class lists: raise the per-import new-word limit
from 30 to **200**, add a **words-per-pack** number input (default **5**, range **5–20**) to the
Import words section so teachers can choose how imported words are grouped, and make the
downloaded UPDATE SQL script contain **only SQL statements** — no comments and no blank lines.

## User story

As a **teacher or admin**, I want to paste a longer word list, choose how many words go into each
pack, and download a clean SQL file containing only the `UPDATE words` statements to fill — so I
can prepare a full topic in one import and run the completed script directly against D1.

## Design

### New-word limit: 200

- `WORD_IMPORT_MAX_WORDS` in `src/shared/wordImport.ts` becomes **200** (used for the portal
  preview, shared tests and Worker recheck).
- The cap counts **new valid headwords after dedupe and existing-headword filtering**; existing
  live/archived/draft headwords, repeated input tokens and invalid tokens do not consume it.
- Overflow tokens beyond the first 200 new words remain in `overflow` and are reported in the
  preview (`Over 200 words, not imported: …`); the portal sends only the kept `words`, and a direct
  API request that still has overflow/new words above 200 is rejected with `422 validation_failed`.
- The topic/structure creation stays one atomic D1 batch with the existing id generators; 200
  words produce up to 40 packs when the pack size is 5 (or 10 packs at size 20), all with empty
  draft fields (NULL fillable columns, level 1) and ordered `pack_words` membership.

### Words per pack

- The **New topic → Import words** section gains a number input labelled **Words per pack**
  (portal copy stays English like the rest of the admin portal), default **5**, `min=5`,
  `max=20`, `step=1`. It is only meaningful during New topic import; it is not persisted across
  visits and does not affect existing topics or packs.
- Valid input is a whole number from **5 to 20** inclusive. The portal validates it live; an
  invalid/blank value shows an inline message (for example “Enter a whole number from 5 to 20”)
  and disables **Create draft topic** (while still allowing topic-only creation when no import
  words are entered? The input is part of the Import words section; when the import list is
  empty the value has no effect and does not block creation; the portal keeps the last valid
  value or default for preview).
- Changing the value immediately rebuilds the parse preview's packs using the new size: words in
  preview order split into consecutive chunks of the chosen size; the last pack holds the
  remainder; pack titles remain `Pack N` / `第 N 包` and are ordered under the draft topic.
- `POST /v1/admin/topics` accepts an optional `packSize` field (integer); omitted defaults to
  **5**. The shared parser/request validation rejects a non-integer or out-of-range value with
  `422` (`invalid-pack-size` or `validation_failed`, matching the existing write issue shape).
  The Worker passes the validated size to `buildImportPacks(words, packSize)` and persists packs
  with that grouping. No size value is stored on the topic.
- Topic-only creation with no `words` is unchanged (no packs, no effect from `packSize`).

### UPDATE script: statements only

- `generateWordsUpdateScript(topicId, topicTitle, words)` output becomes the SQL statements only:
  one line per incomplete word, in the draft topic's pack/position order:
  `UPDATE words SET <missing columns>, updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = '<wordId>';`
- **No comments** and **no blank lines**: remove the header comments/command hint, every
  `-- word: <text>` label, the final blank lines and the “No incomplete draft words” comment.
- A draft with no incomplete words produces an **empty file** (`""`, zero bytes).
- The statement content rules stay unchanged: only currently NULL/missing fillable columns are
  set; text fields and `emoji` use `''`; `examples` and `tags` use `'[]'`; `level` is omitted;
  `updated_at` is set; complete columns/words are omitted; no `topics.status` or `content_version`
  change. SQL string escaping remains in effect.
- The HTTP response headers/attachment filename stay
  `Content-Type: application/sql; charset=utf-8`,
  `Content-Disposition: attachment; filename="draft-<topicId>-words.sql"` and `Cache-Control:
  no-store`; the portal download action is unchanged (still authenticated blob download).

### No data change

No migration or schema change; no new Worker settings or external service. Existing draft topics
and complete draft words behave exactly as before; only the import cap, pack grouping input and
generated script text change.

## Acceptance criteria

- [x] New topic import accepts up to **200** new valid headwords in one run; existing, duplicate
      and invalid tokens do not count; overflow beyond 200 is reported and not imported; the
      Worker rejects direct payloads with overflow/new words above 200 with `422`.
- [x] The Import words section shows a **Words per pack** number input defaulting to **5**,
      accepting whole numbers **5–20**; invalid values show an inline validation message and
      block Create; changing the value immediately updates the pack preview and bilingual
      numbered pack titles.
- [x] The create-topic request carries the chosen pack size; the Worker defaults an omitted size
      to 5, rejects invalid sizes with `422`, and creates packs split by that size with the last
      pack holding the remainder and empty draft words/membership atomically.
- [x] The downloaded UPDATE script contains only one `UPDATE words ...;` statement per line for
      incomplete words, with no comment lines and no blank lines; a draft with no incomplete
      words downloads an empty file; the missing-column rules, `updated_at`, attachment headers
      and no-status/version behavior remain unchanged.
- [x] Existing import preview, duplicate/Remove/overflow behavior, draft editing, Active
      validation, Discard and topic-only creation remain working; no migration or settings are
      added.
- [x] Worker/portal docs (`docs/Portal.md`, `docs/develop/portal.md`,
      `docs/develop/worker.md`, `docs/operations.md`) and relevant PRD wording describe the 200
      limit, pack-size option and statements-only script.

## Test plan

- **Unit** — `src/shared/test/wordImport.test.ts`: cap is 200; 201st valid token overflows
  (existing/duplicate/invalid do not count); `buildImportPacks` with sizes 5, 6, 20 and
  remainder; statement-only generator has no `--`/blank lines, one statement per incomplete word
  in order, correct missing columns/`''`/`'[]'`/`updated_at`/SQL escaping and empty string when
  no incomplete words. `src/shared/test/adminWrite.test.ts`: `parseTopicCreate` accepts optional
  `packSize`, defaults omitted, rejects strings/floats/4/21/unknown shapes with the expected
  issue.
- **Host** — `src/worker/test/adminDrafts.test.ts` (or a sibling) creates a draft with 200 new
  words and verifies 40 packs at size 5 (or chosen size), empty words, ordered membership, no
  version bump and public hiding; verifies a custom pack size splits correctly, the last pack
  remainder, omitted defaults to 5, invalid size returns `422` and no rows are written; downloads
  the UPDATE script and asserts no comment/blank lines, one statement per incomplete word and
  empty content for a complete draft.
- **Portal** — `src/portal/test/api.test.ts` checks the create body includes `packSize`; portal
  typecheck/build guards the number input, validation and preview; manual check of paste → choose
  size → preview → create → download script against local D1.
- **Docs** — `pnpm exec vitest run page/test/scripts` and link checks; update docs listed below.
- No model/database tier change is expected because there is no migration; existing schema tests
  remain green.

## Documentation impact

- `docs/Portal.md` (New topic Import words: 200 cap, Words per pack input, updated copy and
  download script expectations) and `docs/develop/portal.md` (payload/preview input, validation,
  download).
- `docs/develop/worker.md` (200 cap, optional `packSize` on `POST /v1/admin/topics`, script
  generator statements-only output) and `docs/operations.md` (script is statements only; running
  it unchanged).
- `docs/prd/60-PRD-Content.md` and/or the Mission 10 sprint notes for the cap/pack-size wording.
  Archived feature 61 remains historical; this feature supersedes its cap/pack-size/script
  details.

## Risks

- **Large atomic create.** 200 words + up to 40 packs + 200 membership rows are written in one
  D1 batch; verify the batch works against local D1 and watch D1 statement/query limits. Do not
  weaken atomicity without an explicit design change.
- **Preview/API drift.** The portal computed preview and Worker validation must share the same
  cap, pack-size range and splitting helper; keep them in `src/shared/wordImport.ts` and test both
  sides.
- **Script compatibility.** Removing comments/blank lines breaks any script-consumer relying on
  `-- word:` labels; statements stay valid SQLite/D1 and preserve one line per word.
- **Pack-size input edge.** Blank/invalid values, changing the size after removing preview words,
  and the last remainder pack must all be covered; do not persist the choice accidentally.
- **Empty script.** A complete draft now downloads an empty file; the portal should still notify
  the download succeeded without implying statements exist.

## Out of scope

Multi-word phrase support; changing the missing-column rule, JSON `'[]'`/empty-string defaults or
`level` handling; changing Active validation or draft lifecycle; importing into an existing
draft/topic; CSV/Excel/JSON upload; re-splitting existing packs after creation; persisting a
preferred pack size; changing the 200 cap; AI/LLM drafting.

## Verification

**Unit.** `src/shared/test/wordImport.test.ts` covers the 200-new-word cap with
existing/duplicate/invalid tokens not counting and 201st+ overflow, preview packs with a chosen
size, default/chosen pack splitting (5, 6, 20 and remainder) with bilingual numbered titles, and
statements-only UPDATE generation (exact one-line-per-incomplete-word output, no `--` or blank
lines, escaping, `''`/`'[]'`, `updated_at`, complete columns/words omitted, empty string for a
complete draft). `src/shared/test/adminWrite.test.ts` covers optional `packSize` acceptance and
rejection of 4, 21, 5.5, strings, null and booleans with `invalid-pack-size`.
`src/portal/test/api.test.ts` covers the create-topic body carrying `words` and `packSize`.
Targeted run: `shared/test/wordImport.test.ts`, `shared/test/adminWrite.test.ts`,
`portal/test/api.test.ts` — 3 files, 87 tests passed.

**Host.** `src/worker/test/adminDrafts.test.ts` (10 tests) and
`src/worker/test/admin.test.ts` (47 tests) passed against the real Worker/local D1:
`adminDrafts` imports 200 new words in 10 packs of 20 with no version bump, splits a custom pack
size 6 into 6+1 (last remainder), rejects invalid sizes (`4`, `21`, `6.5`, `"8"`) with `422` and
no rows/version change, rejects 201 new words with `422`, and downloads a statements-only UPDATE
script with two lines for two incomplete words (no comments/blank lines, missing-column rules
unchanged) and an empty body once both words are completed. Targeted run: 2 files, 57 tests
passed.

**Portal/build.** `pnpm typecheck` (all four projects) and `pnpm build:portal` pass; the portal
typecheck/build guards the Words per pack number input, inline validation/disabled Create and
preview rebuilding. The manual browser check (paste a large list, change pack size, create draft,
download/run the statements-only script against local D1) was not run in this environment.

**Docs.** `docs/Portal.md`, `docs/develop/portal.md`, `docs/develop/worker.md`,
`docs/operations.md` and `docs/prd/60-PRD-Content.md` describe the 200 cap, pack-size option and
statements-only script; `pnpm exec vitest run page/test/scripts` and link/diff checks passed.
