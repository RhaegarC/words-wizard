# Mission 7 — Sprint Goal: "Clearer records, bigger pictures, better dictation"

> Status: **Specced — features 49–52 are ready for implementation.** Each feature moves to Done as
> its implementation PR merges, then is archived under `archive/mission-7/`.
> Depends on: Mission 6 (features 45–48) complete; paper dictation (42), dictation review (43) and
> the picture/meaning clue (48), the child detail and portal record screens, and the shared
> dictation selector.
> Source of truth: [docs/PRD.md](../PRD.md) as amended by this mission. Where this file and a later
> Mission 7 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Make the saved dictation easier to read and review, give its photo the space it needs, and let the
child choose how much help a run offers while tuning the run to 30 words and a 5-second writing
window.

The mission is client/portal-only: no content, API, schema, bucket or deployment change. The
existing saved record (`{wordId, text}` plus the photo) is unchanged.

## What already exists to build on

- **Dictation run** (42, 48): provider-owned selection, readings, wall-clock window, and a current
  `DictationClue` showing the image/emoji and Chinese meaning.
- **Dictation review** (43): the child detail shows the ordered words in a vertical list and the
  photo; the portal's record detail mirrors it.
- **Private photos:** `DictationPhoto` (child) and `ChildPhoto` (portal) fetch the bytes with the
  bearer token and render an object URL.
- **The shared selector:** `DICTATION_WORD_LIMIT` and `selectDictationWords`.
- **i18n parity and exhaustive routes**, so any new copy goes into both locales.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Four M items from the backlog: the numbered dictation word list (02), full-screen photos (03), 30 words with a 5-second window (05), and three difficulty levels (06). |
| Word list | Both the child detail and the portal record show the snapshot words inline and numbered — `1. apple 2. banana 3. grape` — wrapping automatically, in snapshot order. |
| Full-screen photo | Clicking the record photo opens a full-viewport overlay with the same object URL. Clicking the photo again (or the close control/Escape) returns to the record. It is a modal, not the browser Fullscreen API. |
| Dictation size/time | A run takes up to **30** distinct learned words (was 20) and allows **5 seconds** to write after the third reading (was 10). Every affected copy and PRD line changes. |
| Difficulty | Chosen on the landing before Start: **Beginner** shows the image/emoji and Chinese meaning; **Intermediate** shows the image/emoji only; **Expert** shows neither. Default Beginner. Per run, not stored. |
| Data | No migration, API, record or content change. |
| Deployment | No new binding, bucket or migration. |

## Definition of Done

- [ ] The child dictation detail and the portal record show the snapshot words inline, numbered and
      wrapped, in order.
- [ ] Clicking a record photo opens and closes a full-viewport view in both apps, reusing the
      fetched object URL; Escape and a close control work.
- [ ] A dictation selects up to 30 words and starts the writing window at 5 seconds; the landing,
      hub and PRD copy state those numbers.
- [ ] The landing offers Beginner, Intermediate and Expert; the run shows the clue the chosen level
      allows and nothing more.
- [ ] Both locales cover the new copy; no schema, API or content change.
- [ ] Each feature has tests in its tier, and the PRD and developer docs are updated with its
      implementation.

## Features

Mission 6 ends at feature 48, so Mission 7 claims **49 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 49 | [Numbered dictation word list](49-numbered-dictation-word-list.md) — inline, numbered, auto-wrapped words in both review views | Specced | 43 |
| 50 | [Full-screen dictation photo](50-fullscreen-dictation-photo.md) — click the record photo to fill the viewport and click again to return | Specced | 43 |
| 51 | [Thirty words and five seconds](51-dictation-thirty-words-five-seconds.md) — the larger pool and shorter writing window | Specced | 42, 48 |
| 52 | [Dictation difficulty levels](52-dictation-difficulty-levels.md) — Beginner/Intermediate/Expert clue choices before Start | Specced | 42, 48 |

## Sequencing caveats

- **49 and 50 are independent** UI changes in the same two review screens; either can land first.
- **51 is independent** of the others: one shared constant, one provider constant, and the copy.
- **52 last.** It builds directly on the feature 48 clue and should follow the visual work; it adds
  the landing selection and the visibility matrix.
- **No migrations are ordered or added.** Every feature is client/portal-only.

## Out of scope

Changing the saved record shape, adding a difficulty field to the database, difficulty history or
statistics; photo zoom/pan/rotate/download; changing the readings or the replay rule; changing the
free-practice or exam flows; any Worker, D1, R2 or routing change beyond the listed screens.
