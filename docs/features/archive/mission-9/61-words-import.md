# Feature 61 — Words import

> Priority: High · Mission 9 · **Status: Done — merged in [PR #193](https://github.com/RhaegarC/words-wizard/pull/193)**
> Depends on: 28–31 (admin portal, word library, word writes and images), 25 (word schema and
> validation).
> Blocks: none.
> Source of truth: [Mission 9 sprint](00-mission-9-sprint.md).

## Summary

Let teachers and admins paste a plain-text word list while creating a **new topic** in the admin
portal. Tokens already in the word library are ignored and reported; the remaining new headwords
are saved into the database with their fillable word fields **empty** and split, in order, into
**packs of 5**. Every new topic is saved as a **draft**: it is not shown to children and does not
bump the public content version.

The portal then offers a download of an **UPDATE SQL script** for the draft topic's incomplete
words. The admin fills the missing word fields in that script, runs it directly against D1, and
returns to the portal to press **Active**. Activation validates every word of the topic (and that
the topic has packs with words); when valid, the topic becomes active and the content version is
bumped once.

There is no AI drafting, no DeepSeek/LLM integration and no standalone library-only import
entry point. The only import entry point is the optional **Import words** section on **New
topic**.

## User story

As a **teacher or admin**, I want to create a new topic from a pasted word list, get empty draft
words grouped into packs of 5, fill their bilingual records offline in a generated SQL script, and
activate the topic only when every word is ready — so I can prepare a topic in bulk without AI
and without exposing incomplete content to children.

## Design

### Entry point and draft lifecycle

- **One entry point:** the New topic form (`TopicForm`) keeps its required bilingual fields
  (English title, Chinese title, icon, English and Chinese descriptions) and adds an optional
  **Import words** section. The Words library screen has **no** Import words action.
- **All new topics are drafts:** submitting New topic (with or without pasted words) creates the
  topic with `topics.status = 'draft'`. Public `/v1/content` and every child-facing content read
  include `status = 'active'` topics only; drafts are invisible to children and never change the
  public content version.
- **Draft visibility in admin:** the admin snapshot includes draft topics (and their packs and
  words) with a **Draft** status so the portal can list, edit, activate and discard them. Draft
  topics are not archived; they are either activated or discarded.
- **Draft editing:** the existing admin topic, pack, word and pack-membership forms work against
  draft rows: the topic's fields, packs, draft words and ordered membership can be edited before
  activation. Draft-only words are hidden from the normal Words library screen and its counts;
  they are seen and edited through the draft topic's Pack contents / Word editor. Words shared
  with a live topic stay visible in the library. Draft edits write the live tables directly but
  do not bump `content_version` and are not validated as live content (see “Live isolation”).
- **Discard draft:** a draft topic offers **Discard draft**, which permanently deletes the draft
  topic, its packs, its pack membership, and any words used only by that draft topic. Words that
  belong to any other topic/pack are kept. No content-version bump; active topics are untouched.
  Archive/restore remains for active topics only.

### Schema — migration `0009_topic_drafts`

- **Topics:** add `status text NOT NULL DEFAULT 'active'` with
  `CHECK (status IN ('draft', 'active'))`. Existing topics are active; `archived_at` remains the
  independent archive flag for active topics. A draft topic has `status = 'draft'` and
  `archived_at IS NULL`.
- **Words:** the fillable content columns become nullable so imported draft words can truly start
  empty: `phonetic`, `part_of_speech`, `meaning_en`, `meaning_zh`, `definition_en`,
  `definition_zh`, `examples`, `emoji`, `tags`. `level` stays `INTEGER NOT NULL DEFAULT 1` with
  the `1..3` CHECK; existing JSON CHECK constraints remain. `text` keeps its global
  case-insensitive unique index and the shared-word model (`pack_words`).
- **Imported draft word shape:** an imported word row is inserted with `id`, `text` (lowercase
  headword), `level = 1`, `created_at`, `updated_at`, `image = NULL` and every fillable content
  column `NULL`. No other fields are generated.
- **Live isolation:**
  - `/v1/content` selects active topics (`status = 'active' AND archived_at IS NULL`), their live
    packs and the words in those packs; draft topics and draft-only words never reach the child
    app.
  - Existing live-content validation and admin writes ignore draft-only topics/words so empty
    draft rows can never block edits to active content.
  - Draft-topic/pack/word/membership writes reuse the existing admin routes and forms but skip
    the content-version bump and do not run full live-content validation; structural draft edits
    stay valid and activation performs the complete validation.
  - Draft-only words are filtered out of the normal Words library listing/counts.

### Parsing, duplicates and parse preview

Shared pure parser (used by the portal preview and rechecked by the Worker):

- Split pasted text on **spaces, commas or `/`** (`[\s,/]+`); trim tokens; drop empties.
- Lowercase each headword for comparison and storage; preserve first-appearance order.
- Remove repeated tokens within the input (case-insensitive).
- Ignore tokens whose lowercase matches an existing headword **case-insensitively across live,
  archived and draft words** (the global unique-headword rule); report them as skipped.
- Report invalid tokens that are not a single English word (for example no letters); never save
  them.
- **Maximum 30 new words per run.** Existing, duplicate and invalid tokens do not count toward the
  cap; overflow tokens are reported.
- **Parse preview:** pasting updates a preview showing the parsed new headwords in order (each
  with a **Remove** action before saving), skipped existing/duplicate words, invalid tokens, cap
  overflow, and the packs of 5 that will be created (titles “Pack 1” / “第 1 包”, “Pack 2” /
  “第 2 包”, …). No word content fields are shown or editable in this preview. Nothing is written
  until the teacher confirms **Create draft topic**.
- **Packs of 5:** the confirmed new words in preview order split into consecutive chunks of 5
  (the final pack holds the remainder); each pack has a numbered bilingual default title and is
  ordered under the draft topic. Topic, packs, empty words and ordered `pack_words` membership are
  written in **one atomic D1 batch**, with ids from the existing id generators (reserving ids and
  headwords across live, archived and draft rows) and **no content-version bump**. Confirming
  with no words creates an empty draft topic (no packs/words); it can be filled via draft editing
  before activation.

### UPDATE script

- A draft topic has a **Download UPDATE script** action (teacher/admin only). The Worker generates
  the SQL from the current draft topic's incomplete words and returns it as an attachment:
  `Content-Type: application/sql` (or `text/plain`), `Content-Disposition: attachment;
  filename="draft-<topicId>-words.sql"`, `Cache-Control: no-store`. The portal fetches it with the
  bearer token as a blob and triggers the browser download (a plain link cannot send the token).
- **Content:** one `UPDATE words` statement per incomplete word belonging to the draft topic's
  packs, in pack/position order, with a `-- word: <text>` comment above each statement and a
  header containing the command hint (for example `wrangler d1 execute words-wizard-prd --remote
  --file=draft-<topicId>-words.sql`).
- **Only missing columns:** each statement sets only the fillable columns that are currently
  `NULL`/missing for that word:
  - text fields (`phonetic`, `part_of_speech`, `meaning_en`, `meaning_zh`, `definition_en`,
    `definition_zh`) and `emoji` → empty string literal `''`;
  - `examples` and `tags` → `'[]'` (valid JSON so the existing JSON CHECK constraints pass;
    `tags = '[]'` is acceptable at activation, `examples = '[]'` is rejected until replaced with a
    real example);
  - `level` is omitted (inserted as 1; editable later in the draft Word form);
  - each statement also sets `updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000`.
  Complete fields/words are omitted, so filled data is never overwritten.
- **Snapshot rule:** the header notes that the script reflects the draft rows at download time and
  should be re-downloaded if the draft was edited in the portal afterwards. The script does not
  change `topics.status` or `content_version`; the admin replaces the empty values with real
  words and runs it directly against D1.

### Active validation and activation

- A draft topic has an **Active** button in the portal; it calls the activation endpoint. The
  Worker **re-reads current D1 rows** and validates every word in the draft topic's packs, plus
  the topic structure:
  - non-empty `text`, `phonetic`, `partOfSpeech`, `meaningEn`, `meaningZh`, `definitionEn`,
    `definitionZh`;
  - at least one example, each with non-empty `en` and `zh`;
  - one non-empty `emoji`;
  - `level` is 1, 2 or 3 (the default 1 is valid);
  - `tags` is a valid JSON string array (empty `[]` allowed);
  - `image` stays optional/null;
  - the topic has **at least one pack**, and **every pack has at least one word**.
- Structural failures reject with `422 validation_failed` and per-word/field details; nothing is
  written and the topic stays draft. Editorial validator warnings (Cambridge allowlist, abstract
  coverage, first example containing the word, forbidden terms) are shown but do not block
  activation.
- On success the Worker sets `topics.status = 'active'` and bumps `content_version` once in one
  D1 batch. No records are copied or deleted. The topic is now in `/v1/content` and visible to
  children. Activating an already-active topic returns a conflict/no-op and changes nothing.
- An empty draft (no packs/words) cannot be activated until it has at least one pack with words.

### API and portal summary

All routes remain under the existing teacher/admin `/v1/admin` gate (`401` anonymous, `403`
signed-in `user`). Existing topic/pack/word/membership read/write routes are draft-aware as above.

- `POST /v1/admin/topics` — creates a draft topic; optional `words` headwords trigger the parse/
  duplicate/cap rules and create packs of 5 + empty words + membership atomically. Returns the
  draft topic/packs/words, warnings and unchanged content version.
- Existing `PATCH /v1/admin/topics/:id`, pack routes, word routes, membership route, topic/pack
  ordering and image upload continue to work for active and draft rows; draft edits do not bump
  `content_version`; image upload for draft words is optional and only after activation is it
  required/visible to children.
- `GET /v1/admin/topics/:id/words-update.sql` — authenticated attachment script for the draft
  topic.
- `POST /v1/admin/topics/:id/activate` — Active action: validate current rows and set active +
  bump content version once.
- `POST /v1/admin/topics/:id/discard` — delete draft topic/packs/membership and orphaned
  draft-only words; reject active topics.
- The admin snapshot includes draft topics with their status; portal copy stays English like the
  rest of the admin portal, with **Draft** chips and **Active** / **Discard draft** / **Download
  UPDATE script** actions. No LLM settings, adapter, chunking, retries or external-service tier
  exist.

## Acceptance criteria

- [x] New topic has an optional Import words section; all new topics (with or without words) are
      created as drafts, hidden from children, and do not bump the public content version.
- [x] Plain-text parsing splits on spaces, commas and `/`, lowercases/trims, removes input
      duplicates, skips existing live/archived/draft headwords, reports invalid tokens and cap
      overflow, and allows at most 30 new words.
- [x] The parse preview lists new words in order with Remove, skipped/invalid/overflow reports,
      and the packs of 5 and numbered bilingual titles to be created.
- [x] Confirming creates the draft topic, packs of 5 (last pack remainder), empty draft words
      (fillable fields NULL, level 1) and ordered membership atomically with no content-version
      bump; the existing id generators cover live, archived and draft ids/headwords.
- [x] Migration `0009_topic_drafts` adds `topics.status` (`draft`/`active`, default active) and
      makes the fillable `words` columns nullable with level default 1; public content includes
      active topics only and draft-only words are hidden from the normal Words library.
- [x] Draft topics show a Draft chip and reuse the existing topic/pack/word/membership editors;
      draft edits do not bump the content version or block live edits; Discard draft removes only
      the draft's topic/packs/membership and draft-only words.
- [x] Download UPDATE script returns an authenticated no-store SQL attachment targeting `words`
      with only missing fields per incomplete word: text/emoji as `''`, examples/tags as `'[]'`,
      level omitted, `updated_at` set, `-- word:` labels and command hint; no status/version
      changes.
- [x] Active re-reads D1, requires every topic word complete (text fields, paired non-empty
      example, emoji, level 1–3, valid tags array) and at least one pack with every pack non-empty;
      rejects with 422 per-word/field issues and writes nothing on failure; on success activates
      and bumps content version once; already-active returns conflict.
- [x] No AI/DeepSeek/LLM adapter, settings or external-service tier; the standalone Words library
      Import words action is removed.
- [x] Worker/portal developer docs, PRD 60, Portal doc and operations notes are updated; tests
      cover parser, script generation, migration, draft isolation, edits, discard and activation.

## Test plan

- **Unit** — parser (separators, trim/lowercase, input duplicates, existing live/archived/draft
  exclusions, invalid tokens, 30-word cap, pack splitting/titles); UPDATE-script generator
  (missing-column selection, text/emoji `''`, JSON `'[]'`, level omitted, `updated_at`, comments,
  complete words omitted, SQL escaping); activation validation (each required field, paired
  examples, emoji, level, tags, image optional, pack/word structure, 422 issue details, editorial
  warnings).
- **Model** — migration `0009_topic_drafts`: `topics.status` column/default/CHECK, nullable word
  columns, level default 1, unchanged unique headword/JSON checks/foreign keys.
- **Database** — migration applies on a scratch DB from head; existing topics active, existing
  words unchanged; draft words can hold NULL fields; admin draft edits/version behavior; discard
  removes draft rows and orphaned words while keeping shared words; activation flips status once.
- **Host / admin API** — teacher/admin allowed, signed-in `user` 403, anonymous 401; New topic
  import creates draft rows/packs/membership/empty words atomically; public `/v1/content` excludes
  drafts and includes topic only after Active; existing admin writes ignore drafts/no version
  bump; draft edit/word edit/membership works; UPDATE-script response headers/content; Active
  rejects incomplete words/empty packs with 422 and writes nothing; Active promotes and bumps
  version once; already-active conflict; Discard deletes draft-only rows only; concurrent
  duplicate headword handled by the unique index/id generation.
- **Portal** — API tests for draft-aware snapshot/fields, import preview/create, blob script
  download, Active/Discard actions; typecheck; manual check of New topic with and without words,
  draft editing, downloading/running script against local D1, Active failure/success, hidden
  drafts in child app and Words library behavior.
- **Docs/operations** — docs assertions that no LLM/DeepSeek/settings remain in active docs;
  migration and D1-script run notes.

## Documentation impact

- PRD [60-PRD-Content.md](../../../prd/60-PRD-Content.md) (draft import path, `topics.status`, nullable
  draft word fields, live isolation, Active validation), PRD [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md)
  decision log if needed.
- [docs/Portal.md](../../../Portal.md) (New topic import/preview, Draft chip/actions, draft editing,
  Active/Discard/script download, remove drafts/bulk import from out-of-scope, copy guidelines).
- `docs/develop/portal.md` (routes/API/snapshot), `docs/develop/worker.md` (migration 0009,
  admin draft routes, script generation, Active/Discard, content isolation; no LLM settings),
  `docs/operations.md` (migration 0009 and running the downloaded SQL against D1).
- README/feature/sprint status lines; portal copy remains English. No LLM settings or Worker
  secrets are added.

## Risks

- **Direct SQL edits.** The admin runs the UPDATE script directly against D1; syntax/value errors
  are caught only at Active validation (or by SQLite constraints), and direct edits do not bump
  `content_version` until Active. The script targets fixed word ids and only missing columns.
- **Stale scripts.** A script downloaded before portal edits is a snapshot; re-download after
  edits. Empty text values/`'[]'` intentionally fail Active until replaced with real data.
- **Draft visibility leaks.** Public content reads must filter `topics.status = 'active'`;
  forgetting a read path would expose incomplete draft words. Admin-only draft words must stay
  filtered from the child-app content bundle and the normal Words library.
- **Live validator contamination.** Existing admin write validation must ignore draft-only
  words/topics; otherwise one incomplete draft could block every live save.
- **Migration constraints.** Making word columns nullable changes the live SQL model; every
  read/writer/validator must continue to require complete active words while allowing NULL draft
  words.
- **Discard data loss.** Discarding a draft permanently removes its packs and draft-only words;
  shared words must never be deleted. This is intended for abandoned drafts only.
- **Concurrency.** Two topics/drafts importing the same headword share the global unique headword
  index; the server rechecks/skips duplicates and reports conflicts per row.

## Out of scope

AI drafting or any DeepSeek/LLM integration, endpoint settings or secrets; standalone Import words
on the Words library screen or library-only imports; CSV/Excel/JSON uploads or multi-word phrases;
generating word images (only the emoji is filled); automatic filling or validation bypass for the
UPDATE script; background retries; changing live word/topic/pack validation rules beyond draft
NULL allowance/Active validation; deleting or archiving live words; changing the content-version
scheme; translations of the admin portal UI.

## Verification

**Unit.** `src/shared/test/wordImport.test.ts` (14 tests) covers the parser (separators, trim and
lowercase, input duplicates, existing live/archived/draft exclusion, invalid tokens, 30-word cap
and overflow, pack splitting and bilingual numbered titles), `missingColumnsForWord` and
`generateWordsUpdateScript` (text/emoji `''`, JSON `'[]'`, level omitted, `updated_at`, `-- word:`
labels, header command hint, complete columns/words omitted, SQL escaping), and
`activationIssues` (text fields, paired examples, emoji, level, tags, pack non-empty/topic
structure checks). `src/shared/test/adminWrite.test.ts` covers optional `words` payload parsing
and rejection; `src/shared/test/adminDrafts.test.ts` covers `draftOnlyWordIds` hiding draft-only
words while keeping shared/live/free words. `worker/test/content.test.ts` asserts public
visibility excludes draft topics, packs, memberships and draft-only words; `worker/test/adminContent.test.ts`
asserts drafts appear in the snapshot with `status` and empty draft fields map to blank values.
`worker/test/adminWrite.test.ts` includes the new draft routes in the anonymous 401 gate.

**Model and database.** `worker/test/schema.test.ts` (30 tests) covers `topics.status`
default/CHECK, nullable fillable word columns with level default 1, and the migration 0009 SQL
shape. `worker/test/database.test.ts` target runs cover default topic status, nullable draft word
fields, migration 0009 on a fresh database and a scratch 0000–0008 → 0009 upgrade preserving
existing topics as active, word fields and all child rows. Full container database suite left to
CI.

**Host.** `src/worker/test/adminDrafts.test.ts` (8 tests) runs against the real Worker, local D1
and RS256 tokens: New topic import creates packs of 5 and seven new empty words with duplicates
and existing headwords skipped, no version bump and public content hidden; empty drafts create
and invalid/over-cap tokens reject with 422; draft topic/pack/word/membership edits skip version
bumps and draft archive returns 409; the UPDATE script returns the authenticated no-store SQL
attachment with only missing fields and complete columns omitted; Active rejects incomplete
words, no packs and empty packs with 422 per-word/field issues and writes nothing; Active
validates a complete draft, activates once, bumps the version and publishes it publicly, with a
second Active returning 409; Discard deletes draft rows and draft-only words while keeping shared
active words and rejects active topics; script/activate/discard routes return 401 anonymous and
403 for signed-in users. Existing `src/worker/test/admin.test.ts` (47 tests) passes after
switching fixtures to create/represent active topics.

**Portal/build.** `src/portal/test/api.test.ts` (19 tests) covers the create-topic `words`
body, `activateTopic`/`discardTopic` paths and version headers, and the authenticated
`words-update.sql` blob download. `pnpm typecheck`, `pnpm build:portal`, and targeted Vitest runs
(shared unit/model, Worker host and portal API suites: 13 files, 194 tests) passed; the full
suite is left to GitHub Actions. The manual browser workflow (New topic import preview, draft
editing, downloading/running the script against local D1 and activation) was not exercised in
this environment.
