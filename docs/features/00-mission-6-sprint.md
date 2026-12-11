# Mission 6 — Sprint Goal: "Fresh practice, visible words"

> Status: **In progress — features 45–47 are done and archived; feature 48 is in review.** Each
> feature moves to Done as its implementation PR merges, then is archived under
> `archive/mission-6/`.
> Depends on: Mission 5 (features 39–44) complete; the session builder and Free Practice (34, 44),
> `WordArtwork` and the content word record (12, 31), the dictation run (42), and the admin portal
> pack contents (30).
> Source of truth: [docs/PRD.md](../PRD.md) as amended by this mission. Where this file and a later
> Mission 6 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Make Free Practice feel fresh on every run, and put the words' pictures and meanings where they
help the child — in quizzes, on the Free Practice cards, and during dictation — without ever
showing the spelling the child is being asked to produce.

The mission adds no content, no API, no schema and no deployment target. It changes the child app's
session seeding and rendering, plus one direct-emoji surface in the admin portal.

## What already exists to build on

- **The session builder** (07–09): `sessionSeed` fixes a run by profile, local date, kind, content
  version and optional scope; `buildFreePractice` (34) uses it to assign modes deterministically.
- **Free Practice cards** (34, 44): one card per unlocked pack, now with the introduced words as
  text chips.
- **Word artwork** (12, 31): `WordArtwork` renders an authored image and falls back to the emoji;
  the child app already goes through it wherever it renders a word visually.
- **The dictation run** (42): audio-only today, with the spelling deliberately hidden; the provider
  selects up to 20 learned words and the Worker snapshots `{wordId, text}` only.
- **The portal pack contents** (30): rows show the word's emoji directly, even when an image exists.
- **Exhaustive routing and i18n parity**, so any new string still goes into both locales.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Four H items from the backlog: random Free Practice (06), quiz word images (02), Free Practice word icons (03), and dictation image/meaning (05). |
| Deferred | Duplicate user identities (backlog 08) stays in the backlog and is **not** part of Mission 6. |
| Random practice | Every new Free Practice run re-samples its mode assignment; daily and monthly sessions stay deterministic per local day. |
| Word visuals | Authored image first, emoji fallback, through `WordArtwork`; never add artwork to the session intro/starting screen. |
| Free Practice icons | Each introduced-word chip from feature 44 gains the word's image or emoji icon; text, order and count stay. |
| Dictation clues | The word's image (or emoji) and **Chinese meaning** are visible from the first reading until the window ends or Next; the English spelling, phonetic and definitions are never shown. |
| Data | No migration, API or content change. The dictation record still stores only `{wordId, text}`. |
| Deployment | No new binding, bucket or migration. |

## Definition of Done

- [ ] Two consecutive Free Practice runs for the same profile, pack and day show a different mode
      assignment; a re-render or resume of one run keeps its own.
- [ ] Daily sessions and monthly reviews keep their deterministic plan for the local day.
- [ ] Every quiz/practice surface shows an authored image when one exists and the emoji only as the
      fallback; the session intro/starting screen is unchanged.
- [ ] The admin portal's pack contents rows show the image when one exists, otherwise the emoji.
- [ ] Every Free Practice word chip shows its word's image or emoji beside the text; disabled cards
      show none.
- [ ] During a dictation run the image/emoji and Chinese meaning are visible for the whole reading
      and writing window, and no spelling, phonetic or English definition is ever shown.
- [ ] Both locales still pass parity; no schema, API or content change.
- [ ] Each feature has tests in its tier, and the PRD and developer docs are updated with its
      implementation.

## Features

Mission 5 ends at feature 44, so Mission 6 claims **45 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 45 | [Random Free Practice](archive/mission-6/45-random-free-practice.md) — a fresh mode assignment on every run | Done — [PR #154](https://github.com/RhaegarC/words-wizard/pull/154) merged | 07–09, 34 |
| 46 | [Quiz word images](archive/mission-6/46-quiz-word-images.md) — authored images in quizzes and portal pack rows, emoji only as fallback | Done — [PR #155](https://github.com/RhaegarC/words-wizard/pull/155) merged | 12, 31, 30 |
| 47 | [Free Practice word icons](archive/mission-6/47-free-practice-word-icons.md) — an image/emoji icon on each word chip | Done — [PR #158](https://github.com/RhaegarC/words-wizard/pull/158) merged | 34, 44 |
| 48 | [Dictation image and meaning](48-dictation-image-meaning.md) — show the picture and Chinese meaning during the run, never the spelling | In review — [PR #160](https://github.com/RhaegarC/words-wizard/pull/160) | 42 |

Features 45–47 live in `archive/mission-6/`; feature 48 remains beside this index.

## Sequencing caveats

- **45 first.** It is isolated to the free-practice seed and builder; it can land before any visual
  work.
- **46 and 47 are independent** of each other and of 48; both reuse the image-first rule.
- **48 last.** It amends Mission 5's dictation display rule and should land after the visual
  conventions are settled by 46/47.
- **No migrations are ordered or added.** Every feature is client/portal-only; the Worker read and
  write shapes are untouched.

## Out of scope

Duplicate user identities (backlog 08); changing which words a pack or a free session uses;
changing the free-practice cap or counts; a new image pipeline or generated artwork; showing
English spellings, phonetics or definitions as dictation clues; artwork on the session
intro/starting screen; changing the daily session or monthly review; any Worker, D1, R2 or routing
change beyond the listed screens.
