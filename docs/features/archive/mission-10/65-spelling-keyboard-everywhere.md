# Feature 65 — Spelling keyboard everywhere

> Priority: Medium · Mission 10 · **Status: Done — merged in [PR #200](https://github.com/RhaegarC/words-wizard/pull/200)**
> Depends on: 07–09 (session engine and progression), 25 (topic exam), 34 (practice hub), 35
> (topic exam implementation), 45 (Free Practice/random deck scaffolding), 53/54 (timed challenge
> keyboard), 58 (shared in-app keyboard), 62 (Random Practice).
> Blocks: none.
> Source of truth: [Mission 10 sprint](00-mission-10-sprint.md).

## Summary

Replace the letter-tile **“Build the word”** spelling exercise with the same read-only answer
field and in-app QWERTY **virtual keyboard** already used by the timed challenge and topic exam —
everywhere a child spells a word: Daily session, Random Practice, Monthly Review and any other
session context. The internal practice mode id stays `spellingBuilder`, but its input and visible
copy become typed spelling; the existing hint/retry/reveal ladder and session accounting stay
unchanged.

## User story

As a **child**, I want to type the spelling with the same on-screen keyboard in every practice
session — not only in the timed challenge and exam — so the system keyboard never covers the
question and I get the same spelling experience everywhere.

## Design

### Scope: every spelling exercise uses the keyboard

- Replace the letter-tile input in the `spellingBuilder` mode wherever it appears:
  - **Daily session** (new-word and comprehensive/review entries),
  - **Random Practice** (`kind = 'free'` sessions),
  - **Monthly Review** (`kind = 'monthly'` sessions),
  - any future/other session plan using the mode.
- **Timed challenge** and **Topic Exam** already use the shared keyboard and keep their current
  behavior, copy and API flows unchanged.
- **No tile input remains** in the spelling mode: remove tile generation/distractors,
  `SpellingTile`/`tiles` from the exercise shape, and tile-specific UI from the exercise host
  (`SpellingBoard` usage for this mode). Keep the internal mode id **`spellingBuilder`** in
  content, session payloads, attempts, tests and stats so existing content/session data stays
  compatible.

### Shared keyboard input

- Reuse `SpellingKeyboard`, `useSpellingKeys` and `src/shared/spellingInput.ts` (append/remove/
  typed-letter mapping) instead of creating a new keyboard. The answer field is read-only with
  `inputMode="none"`, `autoComplete="off"`, `autoCapitalize="none"`, `autoCorrect="off"`,
  `spellCheck={false}`, and is labelled by the spelling prompt/answer label.
- The keyboard renders the 26 lowercase letter keys, Backspace and a confirm/Check key
  (`exercise.spellSubmit` or shared copy with “Check”/“检查” and Chinese equivalent), uses pointer
  presses that preserve focus, and supports physical letter, Backspace and Enter keys while the
  exercise is active; modifier shortcuts are ignored. No system keyboard opens on phone/tablet.
- The typed answer is kept in the exercise host (reset for each new exercise, and cleared after a
  wrong/hint retry per the existing tile behavior). Keyboard and input are disabled while
  feedback (correct/hint/reveal) is shown.

### Answer rules and attempt ladder

- **Empty/whitespace submit does nothing** (no attempt consumed, no feedback).
- Submitted answers are compared **trimmed and case-insensitively** against `word.text` (letters
  as typed by the keyboard; spaces/phrases are out of scope — see backlog item 07).
- Preserve the existing session reducer ladder in `src/shared/session.ts`:
  - wrong submit → `answerAttempt(false)` feedback `hint`; first miss shows the existing
    first-letter hint (`The word starts with “{letter}”.` / Chinese), retry clears the typed
    input and re-enables the keyboard;
  - second miss → meaning hint (hint level 2) as today;
  - third miss → `reveal`; the existing reveal confirmation completes the attempt;
  - correct submit → `answerAttempt(true)` `correct`, advancing/completing with unchanged
    first-try/after-hint XP, `hintLevel`, `wrongTaps`, `correct`, completion bonus and session
    commit payload. No session engine, XP, scheduler, API or schema change.
- Keep the existing `firstLetter` hint source on the exercise (first character of the word) for
  the first-letter hint; the mode builder no longer generates random distractor letters.

### Copy

- Update both `src/page/i18n/locales/en.json` and `zh.json`:
  - `modes.spellingBuilder`: “Spell the word” / “拼写单词” (replacing “Build the word” /
    “拼出单词”);
  - `exercise.spellingPrompt`: “Type the word with the keyboard.” / “用屏幕键盘输入单词。”
    (replacing the letter-tile prompt);
  - add/choose the keyboard confirm key copy (“Check” / “检查”, or reuse an existing shared key)
    used by `SpellingKeyboard` on the session screen;
  - remove or leave harmless any tile-only copy no longer referenced; locale key sets remain in
    parity.
- The `exercise.firstLetter` and hint copy stay; no other mode copy changes.

## Acceptance criteria

- [x] Daily session, Random Practice and Monthly Review spelling exercises show a read-only
      answer field and the in-app QWERTY keyboard (26 letters, Backspace, Check/confirm) instead
      of letter tiles; no system keyboard opens and no tile UI remains.
- [x] Every spelling exercise in every session context uses the same input rules: empty submit
      is a no-op; answer is trimmed and case-insensitive; wrong submit produces the existing
      first-letter/meaning hint and 3-miss reveal flow; retry clears the typed answer; correct
      submit awards the same XP/attempt accounting and advances as before.
- [x] The keyboard is disabled during feedback; hardware letters/Backspace/Enter work while
      active; pointer keys keep focus; modifier shortcuts are ignored; accessibility labels are
      present.
- [x] The internal mode id `spellingBuilder` and session payload/attempt shape stay compatible;
      `SpellingExercise` no longer carries letter tiles/distractors; timed challenge and topic
      exam keyboard behavior is unchanged.
- [x] Both locales carry the typed-spelling mode label, prompt and confirm copy with key parity;
      no phrase/space key is added (tracked in backlog 07).
- [x] Tests cover builder/check/hint behavior, the session host keyboard flow and copy; no API,
      schema or migration change.

## Test plan

- **Unit / page mode** — `src/page/test/modes/exercises.test.ts` updated: `spellingBuilder`
  builds an answer without tiles, checks trimmed/case-insensitive typed strings, empty string is
  rejected/no-op semantics, first-letter hint returns the first character, distractors no longer
  exist; `src/shared/test/session.test.ts` attempt ladder unchanged; `src/shared/test/
  spellingInput.test.ts` shared helpers remain green (including space ignored, matching
  letters-only scope).
- **Page** — no DOM renderer; `pnpm typecheck`, `pnpm build` guard the ExerciseView/session screen
  wiring, `SpellingKeyboard`/`useSpellingKeys` reuse, read-only input attributes and input reset;
  i18n tests assert both locales carry the new labels/prompt/keyboard copy and key parity.
- **Manual** — on phone/tablet/desktop run a Daily session, a Random Practice run and a Monthly
  Review: type with the in-app keyboard, verify no system keyboard, empty submit no-op, wrong
  answer → first-letter hint/retry clears input → second hint → reveal, correct answer advances
  and completes; verify timed challenge and topic exam keyboard behavior is unchanged and
  hardware keyboard works.
- **Docs** — docs/script tests and link checks.

## Documentation impact

- `docs/develop/page.md` (session modes/spelling builder now keyboard input; shared keyboard
  coverage; copy/keys).
- `docs/prd/20-PRD-Practice.md` and/or the relevant session/mode PRD descriptions:
  `spellingBuilder` is typed with the in-app keyboard in all practice contexts; PRD 23/25
  unchanged; PRD 60/feature 61 unaffected.
- Both locale files; `docs/features/archive/mission-9/58-ui-enhancement.md` remains historical
  (it scoped the keyboard to challenge/exam before this mission).
- No API/schema/docs operations change.

## Risks

- **Layout with the keyboard.** The session exercise has feedback/hint panels and progress chrome;
  the keyboard must fit without hiding the prompt/meaning on small screens. Reuse the challenge/
  exam keyboard styling and test responsive layout.
- **Focus and hardware keys.** Read-only input + pointer focus preservation + hardware keys can
  double-append or lose focus if hooks are wired twice; reuse `useSpellingKeys`/`SpellingKeyboard`
  patterns from challenge/exam.
- **Input reset on retry.** The old tiles cleared on retry; the typed input must clear on hint
  retry and on exercise advance without clearing during an active attempt or after reveal.
- **Compatibility.** Keep `spellingBuilder` id and `SessionAttempt.mode` values; removing
  tile-related types/tests must not alter session payload validation or existing saved-data
  readers.
- **Accessibility.** Letter keys and the read-only answer need labels; the keyboard group must be
  announced; the prompt must not reveal the spelling.

## Out of scope

Multi-word phrases and a space key (backlog item 07); converting other practice modes to typed
input; changing challenge/exam keyboard behavior; dictation, character/creation or admin/profile
inputs; changing the session engine, XP, hints ladder, scheduler, completion rules, session
payload, APIs, schema or migrations; adding a virtual keyboard to non-spelling screens.

## Verification

**Unit / page mode.** `src/page/test/modes/exercises.test.ts` covers the typed spelling
exercise (no `tiles` property, answer/firstLetter shape, trimmed/case-insensitive string check,
empty/whitespace and wrong answers rejected, wrong answer-kind rejected, deterministic builder
without random distractors, first-letter hint preserved). `src/page/test/domain/
spellingKeyboardCopy.test.ts` asserts both locales carry “Spell the word”/“拼写单词”, the typed
keyboard prompt/label/Check copy and the unchanged first-letter hint, with no letter-tile prompt;
`src/page/test/i18n/keys.test.ts` keeps locale key parity.

**Page/build.** Full page suite passed: `pnpm exec vitest run page/test` — 46 files, 372 tests.
`pnpm typecheck`, `pnpm build` and `pnpm build:portal` pass, guarding `SpellingExerciseView`,
its read-only input attributes, shared `SpellingKeyboard`/`useSpellingKeys` reuse, retry reset,
`SessionExerciseScreen` empty-answer guard and removal of the tile component/CSS. The manual
phone/tablet/desktop check of Daily session, Random Practice and Monthly Review (keyboard flow,
hints/retry/reveal, no system keyboard, unchanged challenge/exam) was not run in this
environment.

**Docs.** `docs/prd/20-PRD-Practice.md`, `docs/prd/21-PRD-DailySession.md` and
`docs/develop/page.md` describe typed spelling with the shared in-app keyboard everywhere, the
preserved `spellingBuilder` mode id and unchanged attempt ladder; docs/script tests and link
checks passed.
