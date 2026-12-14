# Feature 51 — Thirty words and five seconds

> Priority: Medium · Mission 7 · **Status: Done — merged in [PR #169](https://github.com/RhaegarC/words-wizard/pull/169)**
> Depends on: 42 (the dictation run), 48 (the picture/meaning clue).
> Blocks: none.
> Source of truth: [Mission 7 sprint](../../00-mission-7-sprint.md).

## Summary

A dictation currently takes up to 20 words and gives 10 seconds to write each one. Make it up to
**30 words** and **5 seconds** per word, so a run is a longer word list with a brisker writing
window.

The readings, the no-replay rule, the clued display and the saved record are unchanged.

## User story

As a **child**, I want a longer dictation with a quicker writing pace, so the exercise matches the
paper practice I do at school.

## Design

### Constants

- `DICTATION_WORD_LIMIT` in `src/shared/dictation.ts`: `20` → `30`. The selector already takes
  `min(pool, limit)`, so a smaller topic uses every learned word.
- The writing window in `DictationProvider`: `10_000` → `5_000` ms. Move the value to a named
  `DICTATION_WRITING_WINDOW_MS` in `src/shared/dictation.ts` so the screen, provider and tests
  share one source.
- The countdown reads the new window; the deadline-based timer is unchanged.

### Copy

- `dictation.landingLead` in both locales: "up to 20 words … 10 seconds" → "up to 30 words … 5
  seconds".
- Any other copy that names 20 or 10 is checked and updated; the hub card has no numbers.
- PRD §7.10's **Run** bullet changes to 30 words and a 5-second window.

### Data

No record, API, schema or content change. The snapshot still stores the words actually dictated,
whether 1 or 30.

## Acceptance criteria

- [x] A pool of 30 or more learned words selects 30; a smaller pool selects all of it.
- [x] The writing window starts at 5 seconds and the countdown reaches zero after 5 seconds.
- [x] The landing and PRD copy say 30 words and 5 seconds in both locales.
- [x] The readings, no-replay rule, clue display and saved record are unchanged.
- [x] No API, schema or content change.

## Test plan

- **Unit** — `shared/test/dictation.test.ts`: a 40-word pool returns 30; a 4-word pool returns 4;
  the limit constant is the single source for both.
- **Page** — no DOM renderer; `pnpm typecheck` guards the provider; the manual check reads the
  countdown and the landing copy.
- **Manual** — start a dictation with at least 30 learned words, confirm the count and the 5-second
  window, and start one with fewer to confirm it uses all of them.

## Documentation impact

PRD §7.10, `docs/develop/page.md` (the run window and limit) and both locale files. No API or
schema change; the backlog item is removed when this feature doc is created.

## Risks

- **Longer runs.** Thirty words with three readings each is a longer session; the run is still
  assessment-only and can be left at any time.
- **Faster writing.** Five seconds is tighter; the Next control and the difficulty levels (52) let
  the child and parent choose the support level. No timing is added to the record.

## Out of scope

Changing the readings, the pause between them, the no-replay rule or the Next control; storing the
window or word count in the record; difficulty (feature 52); per-child speed settings.

## Verification

**Unit.** `shared/test/dictation.test.ts` — `DICTATION_WORD_LIMIT` is 30 and takes 30 from a
40-word pool; a 4-word pool returns all 4; `DICTATION_WRITING_WINDOW_MS` is 5,000 ms.

**Host (Worker).** `worker/test/dictation.test.ts` — a dictation of 30 learned words is accepted
(201, `wordCount` 30); 31 words are rejected at the validation boundary.

**Suite.** `pnpm test`: 93 files passed, 1 skipped; **1,267 tests passed**, 5 skipped.
`pnpm typecheck` passes all four projects, and both i18n locale files pass parity.

**Manual (for the reviewer).** Start a dictation with at least 30 learned words and confirm it
selects 30 and the countdown starts at 5; start one with fewer to confirm it uses every learned
word; check the landing copy in English and Chinese.
