# Mission 7 — Sprint Goal: "Clearer records, bigger pictures, better dictation, a timed challenge"

> Status: **In progress — features 49–52 are done and archived; feature 53 is implemented and
> awaiting review.** Each feature moves to Done as its implementation PR merges, then is archived
> under `archive/mission-7/`.
> Depends on: Mission 6 (features 45–48) complete; paper dictation (42), dictation review (43) and
> the picture/meaning clue (48), the child detail and portal record screens, the shared dictation
> selector, and the session engine, progression and user API (07–09, 21–23).
> Source of truth: [docs/PRD.md](../PRD.md) as amended by this mission. Where this file and a later
> Mission 7 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Make the saved dictation easier to read and review, give its photo the space it needs, let the
child choose how much help a run offers while tuning the run to 30 words and a 5-second writing
window, and add a timed challenge that turns learned words into a spell-against-the-clock game with
full session accounting and saved history.

Features 49–52 are client/portal-only. Feature 53 adds one migration, one Worker endpoint pair, a
new session kind (`challenge`) and a profile history list. The existing saved dictation record
(`{wordId, text}` plus the photo) is unchanged.

## What already exists to build on

- **Dictation run** (42, 48): provider-owned selection, readings, wall-clock window, and a current
  `DictationClue` showing the image/emoji and Chinese meaning.
- **Dictation review** (43): the child detail shows the ordered words in a vertical list and the
  photo; the portal's record detail mirrors it.
- **Private photos:** `DictationPhoto` (child) and `ChildPhoto` (portal) fetch the bytes with the
  bearer token and render an object URL.
- **The shared selector:** `DICTATION_WORD_LIMIT` and `selectDictationWords`.
- **The session engine and progression** (07–09, 34): `SessionKind`, the scheduler, XP, streak,
  `completedSessions`, Care Token cadence, metrics and badges, and the atomic session commit.
- **The user API and D1** (21–23): the owner-scoped `/v1/me` routes, the profile patch, keyset
  pagination and migration 0005.
- **i18n parity and exhaustive routes**, so any new copy goes into both locales.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Five items from the backlog: the numbered dictation word list (02), full-screen photos (03), 30 words with a 5-second window (05), three difficulty levels (06), and timed challenges (09). |
| Word list | Both the child detail and the portal record show the snapshot words inline and numbered — `1. apple 2. banana 3. grape` — wrapping automatically, in snapshot order. |
| Full-screen photo | Clicking the record photo opens a full-viewport overlay with the same object URL. Clicking the photo again (or the close control/Escape) returns to the record. It is a modal, not the browser Fullscreen API. |
| Dictation size/time | A run takes up to **30** distinct learned words (was 20) and allows **5 seconds** to write after the third reading (was 10). Every affected copy and PRD line changes. |
| Difficulty | Chosen on the landing before Start: **Beginner** shows the image/emoji and Chinese meaning; **Intermediate** shows the image/emoji only; **Expert** shows neither. Default Beginner. Per run, not stored. |
| Challenge entry | A Practice hub card directly after Dictation, before Free Practice; disabled at zero learned words or no English voice. Routes `#/session/challenge`, `/run`, `/summary`; a Profile Challenges card opens `#/challenges`. |
| Challenge pool | Every learned word across all topics (progress rows), joined to live content; shuffled and served with no repeats until the queue is exhausted, then reshuffled. |
| Challenge run | Start sets a 60-second wall clock (reading counts). Each word shows its image/emoji and Chinese meaning and is read once with the app's English voice; the child types the spelling. Trimmed, case-insensitive matching; an empty submit does nothing. Correct **+10s**, incorrect **−5s**, no cap, ends at ≤0. Feedback (~1.5s) shows the outcome and correct spelling while the clock runs and the next word loads. |
| Challenge accounting | A full session with `kind = "challenge"`: standard scheduler per attempt, +2 XP per correct, +5 completion, mastery +10, and the standard profile/metrics commit (streak, `completedSessions`, Care Token cadence, badges). Every completed run counts; a zero-answer timeout saves history with no progression; an abandoned run stores nothing. |
| Challenge history | Owner-only rows saved to the profile: date, correct, incorrect, time played and XP; 20 per page with Load more. Counts and times only — no words or typed answers. |
| Data | Features 49–52 change no schema. Feature 53 adds migration **0006**: the `challenge` session kind and `challenge_sessions`, plus `POST`/`GET /v1/me/challenges`. |
| Deployment | No new binding or bucket; migration 0006 applies with feature 53. |

## Definition of Done

- [ ] The child dictation detail and the portal record show the snapshot words inline, numbered and
      wrapped, in order.
- [ ] Clicking a record photo opens and closes a full-viewport view in both apps, reusing the
      fetched object URL; Escape and a close control work.
- [ ] A dictation selects up to 30 words and starts the writing window at 5 seconds; the landing,
      hub and PRD copy state those numbers.
- [ ] The landing offers Beginner, Intermediate and Expert; the run shows the clue the chosen level
      allows and nothing more.
- [ ] The Practice hub card opens a 60-second challenge over every learned word, with +10s/−5s,
       no cap and a read-once clue; the queue has no repeats until exhausted.
- [ ] A completed challenge counts as a full session in XP, streak, `completedSessions`, Care Token
       cadence and badges, and is saved to an owner-only history with date, counts, time and XP;
       leaving discards and a zero-answer timeout saves history only.
- [ ] Both locales cover the new copy. Features 49–52 change no schema, API or content; feature 53
      ships migration 0006 and both `/v1/me/challenges` routes.
- [ ] Each feature has tests in its tier, and the PRD and developer docs are updated with its
      implementation.

## Features

Mission 6 ends at feature 48, so Mission 7 claims **49 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 49 | [Numbered dictation word list](archive/mission-7/49-numbered-dictation-word-list.md) — inline, numbered, auto-wrapped words in both review views | Done — [PR #165](https://github.com/RhaegarC/words-wizard/pull/165) merged | 43 |
| 50 | [Full-screen dictation photo](archive/mission-7/50-fullscreen-dictation-photo.md) — click the record photo to fill the viewport and click again to return | Done — [PR #167](https://github.com/RhaegarC/words-wizard/pull/167) merged | 43 |
| 51 | [Thirty words and five seconds](archive/mission-7/51-dictation-thirty-words-five-seconds.md) — the larger pool and shorter writing window | Done — [PR #169](https://github.com/RhaegarC/words-wizard/pull/169) merged | 42, 48 |
| 52 | [Dictation difficulty levels](archive/mission-7/52-dictation-difficulty-levels.md) — Beginner/Intermediate/Expert clue choices before Start | Done — [PR #170](https://github.com/RhaegarC/words-wizard/pull/170) merged | 42, 48 |
| 53 | [Timed challenge](53-timed-challenge.md) — a 60-second spell-against-the-clock over learned words, fully accounted and saved to the profile history | Implemented | 07–09, 21–23, 34, 42, 43, 48 |

Features 49–52 now live in `archive/mission-7/`; feature 53 remains beside this index.

## Sequencing caveats

- **49 and 50 are independent** UI changes in the same two review screens; either can land first.
- **51 is independent** of the others: one shared constant, one provider constant, and the copy.
- **52 and 53 both build on the feature 48 clue.** 52 should follow 49–51's visual work; 53 reuses
  the clue, the speech module and the session engine.
- **53 owns migration 0006** and must land after any other in-flight migration. It is the only
  feature in this mission that touches the schema, the Worker or the API; it also adds the
  `challenge` session kind, the profile Challenges card and `#/challenges`.
- The session commit and history write share one `db.batch()`, so a failure leaves no partial run.

## Out of scope

Changing the saved dictation record shape, adding a difficulty field to the database, dictation
difficulty history or statistics; photo zoom/pan/rotate/download; changing the dictation readings
or the replay rule; changing the free-practice or exam flows; changing the daily session. For the
challenge: difficulty settings, storing its words or typed answers, staff/portal reads, per-record
delete, leaderboards, sharing, offline/outbox runs, and per-topic pools. No Worker, D1 or R2 change
beyond feature 53's migration and `/v1/me/challenges` routes.
