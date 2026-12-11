# Feature 48 — Dictation image and meaning

> Priority: High · Mission 6 · **Status: Done — merged in [PR #160](https://github.com/RhaegarC/words-wizard/pull/160)**
> Depends on: 42 (the dictation run and provider).
> Blocks: none.
> Source of truth: [Mission 6 sprint](00-mission-6-sprint.md).

## Summary

Dictation currently exposes a word only by sound. Show the word's picture — the authored image, or
its emoji — and its Chinese meaning for the whole reading and writing window, so the child knows
which word is being asked for without the app spelling it. The English spelling, phonetic and
definitions are still never shown.

This amends Mission 5's display rule: artwork and the Chinese meaning are deliberate clues; the
spelling remains the answer and stays hidden.

## User story

As a **child**, I want to see a picture and the Chinese meaning while I write the word, so I can
connect the sound to what it means without being shown how to spell it.

## Design

### What is shown

On the run screen, for the current word and from the first reading until the 10-second window ends
or **Next word** is pressed:

- the word's authored image when `image` is set, otherwise its emoji, otherwise the neutral 📘
  placeholder;
- the Chinese meaning (`meaningZh`) as text.

Never shown during the run: the English headword, the phonetic, the English meaning/definition, or
any letters of the spelling.

The clue stays on screen through the reading and writing phases. If the speech-failure panel is
shown, the clue remains visible there as well.

### Data

`DictationWord` (shared) gains optional cue fields:

```ts
export interface DictationWord {
  readonly id: string
  readonly text: string
  readonly topicIds: readonly string[]
  readonly image?: string | null
  readonly emoji?: string
  readonly meaningZh?: string
}
```

`DictationProvider` maps them from the topic's `Word` when it builds the pool. The selection,
ordering, cap, saved record (`{ wordId, text }`) and the Worker payload are unchanged; the cue
fields exist only in memory on the run screen.

### Rendering

A small `DictationClue` block renders below the word position and above/next to the countdown:

- image: `<img alt="" loading="lazy">` — decorative, because the visible Chinese meaning carries
  the information and an English alt would reveal the word's spelling;
- emoji/📘: a decorative tile;
- meaning: `<p lang="zh">` with the Chinese text.

The block is visible in both the reading and writing phases and does not render the headword
anywhere.

## Acceptance criteria

- [x] During a run, the image (or emoji/placeholder) and the Chinese meaning are visible from the
      first reading until the window ends or Next is pressed.
- [x] No English spelling, phonetic, or English definition is rendered at any point in the run.
- [x] The saved record, the Worker payload and the review screens are unchanged; the cue fields are
      not persisted.
- [x] The speech-failure retry keeps the clue visible.
- [x] No API, schema, route or content change.

## Test plan

- **Unit** — `shared/test/dictation.test.ts`: the pool/selector preserve the image, emoji and
  `meaningZh` fields; existing selection/order/cap tests unchanged.
- **Page** — no DOM renderer; `pnpm typecheck` guards the run-screen wiring; a manual check reads the
  clue on a word with an image, a word with only an emoji, and a word with neither.
- **Manual** — on desktop and phone, start a dictation, note the clue during all three readings and
  the countdown, press Next early, and confirm there is no spelling anywhere; force a speech
  failure and confirm the clue remains with the retry.

## Documentation impact

The PRD §7.10 dictation display rule is amended: the image/emoji and Chinese meaning are shown
during the run; the spelling is not. `docs/develop/page.md` describes the clue fields and the run
screen. No privacy change: the clue is content, not new personal data.

## Verification

**Unit.** `shared/test/dictation.test.ts` — the pool and selector preserve the image, emoji and
`meaningZh` cue fields; the existing selection/order/cap tests are unchanged.

**Page.** `DictationProvider` maps the cue fields from the topic's `Word`; the run screen renders
`DictationClue` in both the reading/writing and speech-failure states, using the image, else the
emoji, else 📘, with the Chinese meaning and an empty image alt.

**Suite.** `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass; the
frontend suites pass (72 files, 888 tests). `pnpm test`: 93 files passed, 1 skipped; **1,264 tests
passed**, 5 skipped.

**Manual.** On desktop and phone, read the clue through all three readings and the countdown, press
Next early, and force a speech failure; confirm the clue stays and no English spelling, phonetic or
definition appears.

## Risks

- **Answer leakage.** The image or meaning could make the spelling easier; that is the requested
  help, and the spelling is still not shown. The English alt text is deliberately empty to avoid a
  screen-reader spill of the headword.
- **Missing cues.** A word without an image or emoji shows the neutral placeholder rather than the
  headword's first letter, so no spelling hint leaks.
- **Layout.** The clue takes vertical space on a small screen; the existing session layout and the
  countdown must stay visible without scrolling on a phone.

## Out of scope

Any change to the saved dictation record, the review screens, the API, or the scoring (there is
none); showing the spelling after the run; audio replay; translations other than the existing
Chinese meaning.
