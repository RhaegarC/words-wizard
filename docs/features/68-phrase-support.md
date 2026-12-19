# Feature 68 — Phrase support

> Priority: Medium · Mission 11 · **Status: Done — merged in [PR #208](https://github.com/RhaegarC/words-wizard/pull/208)**
> Depends on: 07–09 (session engine and modes), 29–31 (admin content writes and validation), 42
> (dictation/TTS), 53 (timed challenge), 61 and 63 (words import and draft topics), 65 (shared
> spelling keyboard).
> Blocks: 69 builds on the Space key.
> Source of truth: [Mission 11 sprint](00-mission-11-sprint.md).

## Summary

Support **multi-word headwords** such as `New Zealand` and `Eiffel Tower` end to end: the paste
import's delimiter rule, manual Word entry, admin writes, content validation, dictation and TTS,
and all five practice modes including typed spelling in sessions, the challenge and the exam. A
headword may be one to five words joined by single spaces, with typed capitalisation preserved, and
typed answers gain a Space key and whitespace-normalised matching.

## User story

As a **teacher or parent**, I want to add phrases as headwords and have them behave exactly like
single words in every practice mode, so children can learn and spell proper nouns and set phrases
such as "New Zealand" or "Eiffel Tower". As a **child**, I want to type phrases with a space key
and have extra spaces ignored.

## Design

### Headword rules (shared)

Create one pure headword helper (for example `src/shared/headword.ts`) used by import, admin
writes, content validation and answer checking:

- **Shape:** one to five words joined by single spaces. Each word is one or more ASCII letters with
  optional internal apostrophes or hyphens (`[A-Za-z]+(?:['-][A-Za-z]+)*`), matching the existing
  import token rule extended to both cases. Total length at most **60** characters.
- **Normalisation for storage:** trim, collapse runs of whitespace to one space, and preserve the
  teacher's casing (`New Zealand`, `Eiffel Tower`, `apple`).
- **Normalisation for comparison:** trim, collapse whitespace to one space and case-fold
  (`toLocaleLowerCase("en")`). Duplicate checks, existing-headword checks and answer matching use
  this key; display uses the stored casing.
- **Word ids:** `wordIdFor` keeps its slug rule; spaces become hyphens (`w-new-zealand`,
  `w-eiffel-tower`), with the existing suffix fallback for collisions.
- Existing single-word content remains valid; the existing sample content contains no headword
  outside this shape. A headword failing the shape is a validation error on manual entry, admin
  writes and content validation (structural/422 for writes; a content issue for validation).

### Import parsing

- `previewWordImport` currently splits on whitespace, commas and `/` and lowercases tokens. Change
  it to:
  - if the pasted text contains **any newline, comma, semicolon or `/`**, split only on those
    (`[\r\n,;/]+`) — spaces stay inside a headword, so `New Zealand, Eiffel Tower` and one phrase
    per line both work;
  - otherwise keep the existing whitespace split, so `apple banana cherry` still imports three
    single words.
- Trim each token and collapse internal spaces, preserve the typed casing (do **not** lowercase),
  and validate with the shared headword shape. Existing, duplicate and overflow checks compare the
  normalised key; the preview lists the preserved display spelling.
- Pack building, the 200-word cap, the 5–20 pack-size input and the UPDATE-script generation are
  unchanged; a phrase's text is written like any other headword (the SQL script already quotes
  text).

### Manual entry, admin writes and content validation

- Admin portal `WordForm` accepts phrases in the Text field with the same shape; its inline error
  and the Worker `parseWordCreate` / `parseWordPatch` reject an invalid headword with the existing
  validation envelope.
- `worker/adminWrite` stores the trimmed, single-spaced display form; `headwordTaken` compares
  normalised keys, so `New Zealand` and `new  zealand` are the same headword.
- `shared/content/validate.ts`:
  - validates the headword shape;
  - `containsTerm` matches the phrase as a whole word sequence, case-insensitively and with
    whitespace normalised, so the first English example must contain the exact phrase (for example
    `I want to visit New Zealand.` satisfies `New Zealand`);
  - the Cambridge single-word allowlist check is **skipped** for multi-word headwords, so phrases
    do not raise `word-not-in-allowlist`;
  - the forbidden-IP scan still checks all fields as today.

### Practice modes, dictation and typed answers

- **Option/clue modes** (`pictureMatch`, `wordToMeaning`, `listenChoose`): option labels and
  prompts show the phrase text; the listen voice reads the full phrase. Existing exercise logic is
  unchanged.
- **Fill blank:** `extractBlank` matches the whole phrase (case-insensitive, whitespace-normalised,
  on word boundaries) and blanks the entire phrase. For a multi-word headword only the exact phrase
  is matched — no plural suffix variants on the whole phrase; the existing `-s`/`-es`/`-ies` plural
  handling stays for single-word headwords. If an example has no extractable phrase, the example
  search/fallback already handles it.
- **Typed spelling** (session `spellingBuilder`, timed challenge, topic exam):
  - the shared `SpellingKeyboard` always shows a **Space** key (in the keyboard's bottom row),
    and the hardware space bar inserts one space through `useSpellingKeys`/`spellingInput`;
  - the answer field stays read-only and the in-app keyboard remains the only text input;
  - answers are compared using one shared normaliser: trim, case-fold and collapse internal
    whitespace to single spaces. `spellingBuilder.check`, `gradeChallengeAnswer` and the exam
    matcher all use it (the exam already trims/collapses/case-folds); an empty or whitespace-only
    submit still does nothing;
  - the first-letter hint remains the first character of the headword.
- **Dictation:** TTS reads the full phrase; the clue and 30-word selection are unchanged; the saved
  snapshot stores the phrase text and the review shows it.
- **Challenge:** the clue shows the phrase's image/emoji and Chinese meaning; the typed answer
  uses the space-enabled keyboard and shared normaliser; scoring, clock and history are unchanged.
- **Exam:** spelling-only parts keep one clean typed attempt; the keyboard's Space key and shared
  normaliser let a phrase be answered; a wrong phrase still fails the part as today.
- **Review/collection/library surfaces** (My Words, Word Detail, Dictation review, challenge and
  admin lists) render phrase text with normal wrapping; no separate phrase layout is required.

### Data and API

No migration, column or schema change: `words.text` is already text, word ids are slugs, and the
practice/dictation/exam payloads already carry word text and ids as strings. The only Worker change
is the headword validation/normalisation on admin writes; the client and shared helpers change
accordingly.

## Acceptance criteria

- [x] A headword of one to five words, each letters with internal apostrophes/hyphens, up to 60
      characters, is accepted by import, manual Word entry, admin writes and content validation;
      invalid shapes are rejected; casing is preserved for display and compared
      case-insensitively with collapsed spaces.
- [x] Paste import splits on newline/comma/semicolon/slash when any appears, otherwise on
      whitespace; phrases containing spaces import as one headword and keep their typed casing.
- [x] The first English example must contain the exact phrase (normalised); the allowlist check is
      skipped for multi-word headwords.
- [x] Every practice mode, dictation/TTS, the challenge and the exam accept a phrase headword.
- [x] The shared in-app keyboard always includes a working Space key and hardware space input works;
      session spelling, challenge and exam answer matching trims, case-folds and collapses inner
      spaces.
- [x] Fill-blank blanks the whole phrase; single-word plural handling is unchanged.
- [x] Existing single-word content and behaviour stay green; both locales cover the new copy and
      validation messages; no schema/API data change.

## Test plan

- **Unit (shared)** — new/extended headword tests: valid/invalid shapes (one through five words,
      61 characters, double spaces, punctuation, digits), casing preserved, normalised keys;
      import parser cases (newline/comma/semicolon/slash vs whitespace fallback, phrase tokens,
      case preserved, existing/duplicate checks); content validation for phrase example
      containment and skipped allowlist; answer normaliser and fill-blank phrase extraction;
      spelling/challenge/exam matching with extra spaces and casing.
- **Page** — typing tests for `spellingInput`/`useSpellingKeys` space handling and the shared
      keyboard's Space key behavior; existing challenge/exam/spelling tests updated for the shared
      normaliser; `pnpm typecheck` and build guard the UI.
- **Worker/portal** — host/admin tests for creating a phrase word, a normalised duplicate
      rejection, a malformed headword rejection, and the activate/validation path; portal tests for
      the import preview and Word form.
- **Manual** — import `New Zealand, Eiffel Tower` and a newline list, create a phrase manually,
      complete a session, dictation, challenge and exam with a phrase, typing spaces with the
      on-screen and hardware keyboards.

## Verification

2026-12-19 — `pnpm test`: 115 files passed, 1 skipped; 1493 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck` passed.

New coverage: `shared/test/headword.test.ts` (shape, length, word count, casing and keys);
`shared/test/wordImport.test.ts` (explicit-separator vs whitespace splitting, phrase tokens,
preserved case, normalised duplicates/invalid phrases); `shared/test/content/validate.test.ts`
(phrase acceptance, skipped allowlist, exact-phrase example, invalid headword, normalised
duplicate); `shared/test/adminWrite.test.ts` (phrase create/patch normalisation, invalid headword,
normalised uniqueness); `shared/test/spellingInput.test.ts` and `shared/test/challenge.test.ts`
(space key/typing and whitespace-normalised matching); `page/test/modes/exercises.test.ts`
(phrase spelling matching and fill-blank extraction); `worker/test/admin.test.ts` (host: phrase
create, normalised duplicate 409, malformed 422); `page/test/domain/spellingKeyboardCopy.test.ts`
(Space key copy). Existing admin/host fixtures were corrected to valid alphabetic headwords.

The absence of a DOM renderer means the keyboard Space button and portal forms are guarded by
typecheck/build; manual checks remain: import `New Zealand, Eiffel Tower` and a newline list,
create a phrase manually, and run a session, dictation, challenge and exam with spaces.

## Documentation impact

- PRD content (`docs/prd/60-PRD-Content.md` and the practice/dictation/exam sections), Page and
  Worker developer docs, admin portal docs.
- No migration; no new API route; no new environment setting.

## Risks

- **Space key always visible.** Adding Space to every spelling keyboard slightly widens the bottom
  row; feature 69 lays it out with Check and the feedback action. It does not reveal which
  headwords are phrases.
- **Import ambiguity.** A single line with no comma/newline/semicolon/slash still splits on
  spaces, so a teacher pasting only that format gets single words; the hint must state the
  separators.
- **Case change in import.** Preserving typed casing changes the display of previously lowercased
  pasted words; duplicate comparisons remain case-insensitive.
- **Phrase matching limits.** Only the exact phrase (case/space normalised) is accepted; plural or
  other inflected phrases are not matched by fill-blank or typed spelling.
- **TTS pronunciation.** The browser voice reads the phrase as written; device voice variance is
  unchanged.

## Out of scope

Punctuation beyond apostrophes/hyphens (periods, commas, ampersands, digits), non-Latin or
accented headwords, headwords longer than five words or 60 characters; phrase-specific fields
(article, plural forms, audio files); phrase inflection beyond exact matching; changing dictation,
challenge or exam scoring/time rules; a different keyboard layout or phrase-specific keyboard.
