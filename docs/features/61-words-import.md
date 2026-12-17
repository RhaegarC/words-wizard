# Feature 61 — Words import

> Priority: High · Mission 9 · **Status: Specced**
> Depends on: 28–31 (admin portal, word library, word writes and images), 25 (word schema and
> validation).
> Blocks: none.
> Source of truth: [Mission 9 sprint](00-mission-9-sprint.md).

## Summary

Let teachers and admins import new words from a pasted plain-text list in the admin portal. Tokens
already in the word library are ignored, and the rest are drafted by **DeepSeek** into full word
records (including an emoji icon), reviewed and edited in a preview, then saved atomically.

There are two entry points:

1. **New topic** — an optional Import words step: saving creates the topic, splits the newly
   imported words **in order into packs of 5**, gives each pack a numbered bilingual title and
   writes topic + packs + words + membership atomically.
2. **Import words** on the Words library screen — creates **library-only** words (no pack), hidden
   from children until added via Pack contents.

## User story

As a **teacher**, I want to paste a list of new English words and have AI draft the bilingual
meanings, definitions, examples and emoji icons for me, so I can build a topic and its word packs
quickly, review anything questionable, and save it live in one step.

## Design

### Two entry points

- **New topic (`TopicForm`):** the existing required topic fields (bilingual title, icon,
  descriptions) stay. Below them, an optional **Import words** section accepts pasted text, runs the
  parse → AI drafts → editable preview flow, and shows the packs the save will create. Submitting
  with drafts calls the topic-import save (below); submitting with no words calls the existing
  topic-create save unchanged.
  - **Packs of 5:** the new words in preview order are split into consecutive chunks of 5 (the
    final pack holds the remainder). Pack titles are numbered bilingual defaults: “Pack 1” /
    “第 1 包”, “Pack 2” / “第 2 包”, … (editable later in the existing pack editor), ordered under
    the new topic in chunk order with ids from the existing id generators.
  - Saving creates the topic, packs, words and ordered `pack_words` membership in **one atomic
    D1 batch** with one content-version bump; a validation failure writes nothing.
- **Words library (`Words.tsx`):** a new **Import words** action opens the Import words screen.
  Confirming saves the new words through the standalone import endpoint as **library-only** words
  (no pack membership; they show the existing “Not in any pack — hidden from children” state and
  can later be added via Pack contents).

### Input parsing and duplicate validation

Shared pure parser (used by the portal preview and rechecked by the Worker):

- Split the pasted text on **spaces, commas or `/`** (`[\s,/]+`); trim tokens; drop empties.
- Normalise each headword to lowercase for comparison and storage; preserve the order of first
  appearance.
- Remove repeated tokens within the input (case-insensitive).
- Ignore tokens whose lowercase matches an existing word headword — **case-insensitively across
  live and archived words**, using the existing unique-headword rule (`headwordTaken`). These are
  reported as skipped, not errors.
- Reject/report invalid tokens that are not a single English word (for example tokens with no
  letters); they are listed and never sent to AI.
- **Maximum 30 new words per run.** Existing/duplicate/invalid tokens do not count toward the cap.
- The preview reports counts/lists: new words, already in the library, duplicates in the input,
  invalid tokens, and capped overflow. Only new words go to AI generation.

### AI generation (DeepSeek)

- **New Worker settings:**
  - `LLM_API_ENDPOINT` — the DeepSeek chat-completions endpoint URL (e.g.
    `https://api.deepseek.com/chat/completions`), a Worker var/config value.
  - `LLM_API_KEY` — the secret key, set as a Worker secret and available only in the Worker; it is
    never returned to or read by the browser.
  - The model is a Worker constant `deepseek-chat` (no third setting). If either setting is
    missing, the draft endpoint answers a clear configuration error; all other admin routes keep
    working.
- **Request:** the Worker calls the endpoint server-side with `Authorization: Bearer <key>`,
  `Content-Type: application/json` and an OpenAI-compatible chat-completions body
  (`model: "deepseek-chat"`, system prompt requiring strict JSON, user prompt listing the words),
  expecting a JSON array of word records. The call lives in one adapter module (e.g.
  `src/worker/llm.ts`) so tests point `LLM_API_ENDPOINT` at a local stub server.
- **Generated fields per new headword:**
  - `text` (the normalised headword),
  - `phonetic` (IPA),
  - `partOfSpeech`,
  - `meaningEn`, `meaningZh` (short glosses),
  - `definitionEn`, `definitionZh` (kid-friendly definitions),
  - `examples`: at least one `{ en, zh }` pair,
  - **`emoji`**: one emoji icon (stored in `words.emoji`; **no image generation**, `words.image`
    stays null until a teacher uploads one through the existing image flow),
  - `level`: 1–3,
  - `tags`: string array.
- **Chunking and failures:** new words are sent in chunks of about **5 words per LLM request**; the
  Worker parses and validates each returned record. A failed chunk or invalid record marks those
  rows as failed (with the reason) while other chunks continue. The preview offers a **Retry**
  action per failed row (re-requests only the failed words).
- **Preview:** a table/cards showing every draft with all fields editable (including emoji, level,
  tags and example pairs), a Remove action, and failed rows with Retry. **Nothing is saved until the
  teacher confirms.** The preview shows word records, not raw SQL.

### Saving and API

All routes sit under the existing teacher/admin `/v1/admin` gate (`401` anonymous, `403` signed-in
`user`; role is not reapplied per word). Saving reuses the shared word parsing/content validation
(`parseWordCreate`, proposal validation, warnings/errors) and checks duplicates again server-side
across live and archived headwords; duplicates found at save are skipped, not fatal.

- `POST /v1/admin/words/import/drafts` — body `{ words: string[] }` (the parsed new headwords,
  ≤ 30). Rechecks duplicates against current content, calls DeepSeek in chunks, returns validated
  drafts and per-word failures (skipped existing words included). Writes nothing.
- `POST /v1/admin/words/import` — body `{ words: WordDraft[] }` (the confirmed/edited drafts).
  Validates every word with the word-create rules and content validator, skips duplicates, and
  inserts the words with the existing `INSERT INTO words …` shape, id generation
  (`wordIdFor`), timestamps and one content-version bump in one D1 batch. Returns the created
  words, skipped duplicates, validator warnings and the new content version. Library-only (no pack
  membership).
- `POST /v1/admin/topics/import` — body `{ topic: TopicCreatePayload, words: WordDraft[] }`.
  Validates the topic as the existing topic-create route does and the words as above; splits the
  new words in order into packs of 5, generates topic/pack/word ids and numbered pack titles,
  validates the complete proposed content (structural rules/warnings), and writes topic, packs,
  words, ordered `pack_words` and one content-version bump in one D1 batch. Returns the created
  topic/packs/words and content version.
- The Worker builds the validated INSERT statements itself and applies them with `db.batch`;
  no SQL is copied by the teacher. All writes are live immediately (same rule and toast as other
  portal saves).

### Portal UI

- New shared import components (textarea + Parse & Generate, draft preview table/editor with
  fields and Retry/Remove, skipped/invalid summary, Save) used by both the New topic form's
  optional section and the standalone Import words screen.
- Add the Import words button/action on `Words.tsx`, the optional section on `TopicForm.tsx`, API
  client methods in `src/portal/api.ts`, and state/error handling matching existing admin screens
  (loading, empty input, generation in progress, per-row failures, validation warnings, success
  toast + snapshot refresh).
- Copy is English admin-portal copy consistent with the existing portal; new i18n is not required
  unless the portal already localises its strings.

## Acceptance criteria

- [ ] The Words screen offers Import words (library-only save) and the New topic form offers an
      optional Import words step (packs of 5, numbered bilingual titles, atomic with the topic).
- [ ] Plain-text input splits on spaces, commas and `/`; tokens are trimmed/lowercased; repeated
      tokens and headwords already in the library (live or archived) are ignored and reported;
      invalid tokens are reported; at most 30 new words go to AI.
- [ ] The Worker calls DeepSeek using `LLM_API_ENDPOINT` and secret `LLM_API_KEY`, in chunks of
      about 5 words, and generates all required word fields plus one emoji icon; no image is
      generated; the API key never reaches the browser.
- [ ] A failed chunk/record is reported per row and can be retried; drafts are editable and
      removable; nothing is written until the teacher confirms.
- [ ] Confirmed saves use the shared word/content validation, skip duplicates case-insensitively,
      write INSERT statements in one atomic batch with one content-version bump, and are gated to
      teachers/admins.
- [ ] Topic import creates topic, packs of 5 (last pack the remainder), ordered words and
      membership atomically; standalone import leaves words unassigned (hidden from children).
- [ ] Existing admin portal features and word image uploads are unchanged; no new D1 table or
      migration is added.
- [ ] Worker/operations docs record the two new settings and the DeepSeek contract.

## Test plan

- **Unit** — input parser: separators (space/comma/slash/newlines), trimming/lowercasing, input
  duplicates, existing-word exclusion, invalid tokens, 30-word cap; LLM response parser/validator:
  complete drafts accepted, malformed/missing fields rejected per row; draft validation via
  `parseWordCreate`/content validator; chunk splitter (5 per chunk).
- **External service / LLM adapter** — a local stub HTTP server set as `LLM_API_ENDPOINT` checks
  the Bearer header, model `deepseek-chat`, JSON body and chunk contents, returns success and
  malformed/failed responses, and confirms missing settings give a configuration error without
  calling out.
- **Host / admin API** — teacher/admin allowed, signed-in `user` 403, anonymous 401; draft endpoint
  writes nothing and skips existing words; import saves words atomically, bumps the content
  version once, skips duplicates, and rolls back on invalid rows; topic import creates packs of 5
  with numbered bilingual titles/positions/remainder and topic/pack/word/membership rows in one
  batch; standalone import leaves no pack membership; concurrent duplicate headword is skipped.
- **Portal** — `src/portal/test/api.test.ts` for the new endpoints; component/typecheck; manual
  check of both entry points, preview editing/retry and the live-save toast.
- **Docs/operations** — worker/config tests for optional settings; docs assertions for the new
  settings.

## Documentation impact

- PRD [60-PRD-Content.md](../prd/60-PRD-Content.md) (admin import path), the Mission 3 portal doc
  [docs/Portal.md](../Portal.md) (new Import words screen and New topic section), and
  `docs/develop/portal.md`/`docs/develop/worker.md` (endpoints, env settings, DeepSeek adapter).
- [docs/operations.md](../operations.md): `LLM_API_ENDPOINT` var, `LLM_API_KEY` Worker secret,
  DeepSeek endpoint/model/contract, configuration-before-use note.
- README env/config tables; no new D1 table or migration.

## Risks

- **LLM cost/latency.** Up to 30 words with chunks of 5 means several DeepSeek calls; limit the
  cap, show progress and allow per-row retry so a slow/failed chunk does not lose the whole batch.
- **Model output shape.** DeepSeek can return invalid or incomplete JSON; validate every field
  server-side, mark bad rows failed, and never save without teacher confirmation.
- **Secret handling.** `LLM_API_KEY` must live only in Worker secrets/env and never be sent to the
  portal, logged, or committed; tests use a local stub and fake key.
- **Validation parity.** Imported words must pass the same word-create/content rules and
  Cambridge/editorial warnings as manual creation; warnings stay visible for review.
- **Duplicate races.** Two admins importing the same headword could race; server-side recheck skips
  duplicates at save while keeping the batch atomic.
- **Allowlist warnings.** If the content validator reports editorial warnings (Cambridge allowlist,
  abstract words), they are shown as warnings as in manual creation; the teacher decides whether
  to save.

## Out of scope

AI-generated word images (only emoji icons); CSV/Excel/JSON templates or file uploads; phrases or
multi-word headwords (the separator split makes every token a single word); automatic pack
membership for standalone imports; deleting/archiving words; translations of the admin portal UI;
changing the existing word/topic/pack validation rules; changing the content version scheme;
retrying automatically in the background across requests.
