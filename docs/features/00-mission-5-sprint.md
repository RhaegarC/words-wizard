# Mission 5 — Sprint Goal: "Right counts, clean content, paper practice"

> Status: **In progress — features 39–43 are done and archived; feature 44 is in review; the
> mission close is pending.** Each feature moves to Done as its implementation PR merges, then is
> archived under `archive/mission-5/`.
> Depends on: Mission 4 (features 34–38) complete; the session engine (07–09), the practice hub
> (34), the Worker and D1 (21–23), R2 image handling (30–31), and the admin pack editors (29–30).
> Source of truth: [docs/PRD.md](../PRD.md) as amended by this mission. Where this file and a later
> Mission 5 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Clear the two visible Home and session defects, make "one word, one place in a topic" a rule the
admin portal enforces, and add a paper dictation mode that turns words the child has already
learned into handwriting practice with a photo record staff and parents can review later.

The mission adds no new content and no new deployment target. It extends the child SPA, the admin
portal, the Worker API, D1 and R2. It deliberately does **not** add another progression currency:
dictation is assessment-only.

## What already exists to build on

- **The practice hub** (34): a card grid under the Practice nav with Daily session, Free Practice
  and Topic Exam; the exam card already demonstrates a disabled state with a reason.
- **The session plan** (07–09): `SessionPlan.words` carries the per-word entries and one
  comprehensive entry per word; the daily landing renders artwork from it.
- **Speech** (08): `src/page/speech.ts` picks an English voice, detects availability and speaks one
  utterance. It is the single module that touches `speechSynthesis`.
- **Learned words** (09, 12, 23): a progress row means the word was learned, and `/v1/me` answers
  the rows; `getWordsByTopic` supplies the current topic's content.
- **Worker, D1 and R2** (21–23, 30–31): bearer authentication, the error envelope, the
  `users.oid` cascade, and two existing multipart image pipelines with magic-byte detection.
- **The admin pack editors** (29–30): `PackContents` edits a pack's ordered membership and the
  content validator rejects a proposal with a structural finding.
- **Profile and badges** (37–38): the signed-in surfaces that a review history can extend.
- **Exhaustive routing and i18n parity**: new routes join every route record; every new string is
  added to both `en.json` and `zh.json`.
- **The documentation convention**: a live sprint index, one design-locked feature doc per
  feature, per-feature archival after merge, and a mission-close PR.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Six features: the two reported UI bugs, pack validation, dictation, dictation review, and the Free Practice word list. |
| Feature order | Bugs first (39, the H one, then 40), content integrity (41), the dictation pair (42, 43), then the Free Practice word list (44). |
| Free Practice cards | Every enabled pack card lists its introduced words — the exact set its count and the builder use. |
| Session artwork | One icon per distinct planned word, capped at six; comprehensive entries never add an icon. |
| Home hero | The buddy art and the buddy copy must never overlap at any width; the stacked layout stays for narrow screens. |
| Pack rule | A word may appear in at most one pack of a given topic. The same word in packs of different topics remains allowed. |
| Pack enforcement | Every admin write that can make a duplicate live is rejected; the picker does not offer an assigned word. |
| Dictation entry | A Practice hub card directly after Daily session; disabled with a reason at zero learned words or no English voice. |
| Dictation words | Up to 20 random learned words from the current topic; all of them when fewer than 20; fresh sample each run. |
| Dictation run | Three readings with short pauses, then a 10-second writing window, then auto-advance; a Next control skips the wait; no replay. |
| Dictation display | The spelling is never shown during the run. |
| Dictation accounting | Assessment-only: no XP, streak, completed sessions, Care Tokens or badges. |
| Dictation photo | One **required** photo per completed run, taken or chosen after the last word; upload must succeed before the run is saved or the screen closes. |
| Dictation record | One row per completed run: topic snapshot, ordered `{wordId, text}` snapshot, and photo metadata. Abandoned runs save nothing. |
| Photo storage | A private R2 bucket; owner, teacher and admin may read; no public URL. |
| Photo retention | Deleted with the profile; per-record deletion arrives with feature 43. |
| Review | Feature 43 adds child/parent and staff read screens; nothing in 42 reads the records back. |
| Deployment | One new migration (0005) and one new R2 bucket. Both are operator steps recorded in `operations.md`. |

## Definition of Done

- [ ] The daily session landing shows exactly one artwork per planned word, capped at six, and
      never more icons than distinct words.
- [ ] The Home buddy artwork and buddy information never overlap at any tested viewport width; the
      stacked layout below 650px is unchanged.
- [ ] A word cannot be placed in two packs of the same topic by any admin save or restore, the
      existing content has been audited and is clean, and the pack picker does not offer a word
      already assigned in that topic.
- [ ] Dictation appears directly after Daily session and is disabled with a reason when no word has
      been learned or no English voice exists.
- [ ] A run uses up to 20 random learned words from the current topic, reads each three times,
      gives 10 seconds to write, and never shows a spelling.
- [ ] A completed run requires a photo; the record contains the topic snapshot, the ordered word
      snapshot and the photo metadata; an abandoned run stores nothing.
- [ ] Dictation writes no progress, XP, streak, completed-session count, Care Token cadence or
      badge fact.
- [ ] Photos live in a private bucket readable by the owner, teachers and admins, and are removed
      with the profile following the operations procedure.
- [ ] Feature 43 reads the saved records in the child/parent app and the admin portal, with the
      owner-or-staff authorization matrix.
- [ ] Every enabled Free Practice pack card lists the words its session will use, matching its
      introduced count.
- [ ] Each feature has tests in its tier, and the PRD, privacy notice, operations docs and feature
      docs are updated with its implementation.

## Features

Mission 4 ends at feature 38, so Mission 5 claims **39 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 39 | [Session intro icon count](archive/mission-5/39-session-intro-icon-count.md) — one artwork per planned word, capped at six | Done — [PR #138](https://github.com/RhaegarC/words-wizard/pull/138) merged | 07, 11, 34 |
| 40 | [Home hero overlap](archive/mission-5/40-home-hero-overlap.md) — the buddy art and copy never collide across breakpoints | Done — [PR #140](https://github.com/RhaegarC/words-wizard/pull/140) merged | 11 |
| 41 | [Pack validation](archive/mission-5/41-pack-validation.md) — one word per pack sequence within a topic, enforced on save and restore | Done — [PR #142](https://github.com/RhaegarC/words-wizard/pull/142) merged | 29–30 |
| 42 | [Dictation](archive/mission-5/42-dictation.md) — hub card, 20 learned words, three readings and 10 seconds, required private photo | Done — [PR #146](https://github.com/RhaegarC/words-wizard/pull/146) merged | 08–09, 12, 22–23, 30–31, 34 |
| 43 | [Dictation review](archive/mission-5/43-dictation-review.md) — child/parent and staff review of saved dictations | Done — [PR #148](https://github.com/RhaegarC/words-wizard/pull/148) merged | 42 |
| 44 | [Free Practice word lists](44-free-practice-word-list.md) — each enabled pack card lists the words its session will use | In review — [PR #150](https://github.com/RhaegarC/words-wizard/pull/150) | 12, 34 |

Features 39–43 now live in `archive/mission-5/`; feature 44 remains beside this index.

## Sequencing caveats

- **39 first.** It is the H bug, independent of everything else, and small enough to land alone.
- **40 second.** Another independent UI fix with no schema, API or i18n dependency.
- **41 next.** It has no dependency on 39–40, but it must run the existing-content audit **before**
  the rule is enabled; otherwise every proposal save fails on pre-existing duplicates. It is a
  shared-validator change, not a migration.
- **42 after the bugs.** It owns migration 0005 and the `DICTATION_PHOTOS` bucket. It is
  independent of 41 and can run in parallel with it, but the dictation pool assumes a topic's
  sequence is not duplicated, so 41 should land first.
- **43 after 42.** It reads what 42 writes and adds no schema. Its staff surface is the first
  admin portal view of child data and needs the privacy review recorded with it.
- **44 last.** It is a picker-only enhancement with no schema, API, route or i18n namespace
  change; it can follow once the mission's other features have landed.
- **Migrations are ordered.** 42 adds the single `dictation_sessions` table. No other Mission 5
  feature changes the schema.

## Out of scope

Removing or changing Buddy; daily check-in; timed challenges; words import and AI authoring; class
management; a parent dashboard; notifications; leaderboards or sharing; grading or annotating a
dictation; dictation in a language other than English; offline dictation or an offline save queue;
changing the daily plan, the exam or the badge catalogue; any new deployment target.
