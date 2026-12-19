# Mission 10 — Sprint Goal: "Refine imports, profile, spelling and challenge scoring"

> Status: **In progress — features 63–65 are done; feature 66 is in review.** Each feature
> moves to Done as its implementation PR merges, then is archived under `archive/mission-10/`.
> Depends on: Mission 9 (features 57–62) complete; the admin portal and word import (28–31, 61),
> the profile page and shell (14, 38), dictation (42), the timed challenge (53), the session
> engine and practice modes (07–09, 34, 62), the shared spelling keyboard (54, 58), badges (37,
> 57) and the topic exam (35).
> Source of truth: [docs/prd/00-PRD.md](../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 10 feature doc disagree, the feature doc wins once its design is
> locked.

## Goal

Make the recently shipped import, profile and practice surfaces easier to use in day-to-day
teaching and practice: let teachers import a full class list with a configurable pack size and a
clean SQL file, turn the child Profile into focused tabs with lazy history lists, use the
in-app spelling keyboard everywhere a child spells a word, and give the timed challenge a clear
starting-at-100 score.

- **63 Words import enhancements (backlog 00):** raise the new-word import limit to **200**, add
  a per-pack word-count input (default 5, range 5–20) on New topic import, and make the
  downloaded UPDATE script contain SQL statements only.
- **64 Profile tabs (backlog 01):** replace the single scrolling Profile page with five URL-synced
  tabs — **User Info, Dictations, Challenges, Badges, About** — embedding paged history lists and
  redirecting the old history/badges routes.
- **65 Spelling keyboard everywhere (backlog 05):** replace the letter-tile “Build the word”
  exercise with the shared read-only answer field and in-app virtual keyboard in every session
  context (Daily session, Random Practice, Monthly Review), keeping the existing hint/retry/reveal
  rules.
- **66 Score for Timed Challenge (backlog 06):** add a computed score starting at **100** with
  **+10** per correct and **−5** per incorrect spelling (floor 0), shown live, on the summary and
  in challenge history, while keeping the existing clock and time adjustments.

The mission is client, Worker and admin portal work. **No migration, new table, new Worker
setting or secret is added.** Phrase support for multi-word headwords is recorded in the backlog
(item 07) and is not part of this sprint.

## What already exists to build on

- **Words import (61, 28–31):** `src/shared/wordImport.ts` has the shared parser (`previewWordImport`,
  `previewWordImportTokens`, `buildImportPacks`), the missing-column/UPDATE-script generator
  (`generateWordsUpdateScript`) and Active validation (`activationIssues`); `POST /v1/admin/topics`
  creates a draft topic, packs of 5 with bilingual titles, empty draft words and membership in one
  D1 batch; the portal `TopicForm` shows the parse preview, pack preview and draft actions; the
  downloaded script currently includes header comments, `-- word:` labels and blank lines.
- **Profile and its sub-pages (14, 38, 42, 45, 53, 57):** `SettingsScreen` holds the photo, language,
  topic, dictations/challenges link cards, account, about and legacy import; `BadgeShelf` renders
  the badge catalogue at `#/badges`; `DictationsScreen` and `ChallengesScreen` read the paged
  owner lists (keyset pages with Load more, currently 20 per page); routes are hash-based with
  `parentOf` metadata.
- **Shared spelling keyboard (54, 58):** `SpellingKeyboard`, `useSpellingKeys` and
  `src/shared/spellingInput.ts` power the timed challenge and topic exam with a read-only answer
  field (`inputMode="none"`), QWERTY letter keys, Backspace and a confirm key, plus hardware-key
  handling. The `spellingBuilder` mode still uses letter tiles everywhere else.
- **Session/exercise ladder (07–09, 45, 62):** `SessionExerciseScreen` hosts the mode registry;
  `src/shared/session.ts` `answerAttempt` gives a hint on the first miss, a meaning hint on the
  second and a reveal on the third; `spellingBuilder` builds letter tiles with one-to-three
  distractors and checks assembled letters; `firstLetter` drives the first-letter hint.
- **Timed challenge (53, 59, 60):** `src/shared/challenge.ts` owns constants/rules
  (`CHALLENGE_START_SECONDS = 60`, `challengeDeltaSeconds` +5/−3, `gradeChallengeAnswer`,
  `buildChallengeResult`); `ChallengeProvider` tracks `correctCount`, `incorrectCount`,
  `durationSeconds` and XP; `ChallengeRunScreen`/`ChallengeSummaryScreen`/`ChallengesScreen` render
  the clock, results and history; `challenge_sessions` stores counts, duration and timestamps
  (no score column).

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Backlog items **00** (words import enhancements), **01** (profile tabs), **05** (virtual keyboard for all spelling features) and **06** (timed-challenge score) → features **63–66**. Item 05 was expanded from its old wording to cover the tile spelling mode everywhere. |
| Import cap | **200 new words** per New topic import. Existing live/archived/draft headwords, repeated input tokens and invalid tokens still do not count toward the cap; overflow is reported as before. |
| Import pack size | A number input in the **New topic Import words section only**, default **5**, integer **5–20**, not persisted and with no effect on existing topics/packs. Changing it immediately rebuilds the pack preview/titles (`Pack N` / `第 N 包`). The Worker accepts an optional validated `packSize` (default 5, range 5–20) and rejects invalid values with `422`; the portal shows an inline error and blocks Create while invalid. |
| Import UPDATE script | Downloaded `.sql` contains **statements only**: one `UPDATE words ...;` per incomplete word, one per line, with **no comments** (no header command hint, no `-- word:` labels) and **no blank lines**. No incomplete words → empty file. Only missing columns are set (text/emoji `''`, examples/tags `'[]'`, level omitted, `updated_at` set); no status/version changes. |
| Profile tabs | Five tabs in this order: **User Info, Dictations, Challenges, Badges, About**. URL-synced as `#/settings?tab=user|dictations|challenges|badges|about` (default `user`). Old `#/dictations`, `#/challenges` and `#/badges` routes redirect to their tabs; the old Badges header link is removed. |
| Profile tab contents | **User Info:** photo/avatar (existing upload/remove; Save **stays on User Info** showing the new avatar), language, topic, account (privacy + sign out). **Dictations:** embedded list, newest first, **10 per page**, first page loaded only when the tab becomes active, **Load more**; dictation cards open detail and back returns to the Dictations tab. **Challenges:** same embedded/paged/lazy list (10 per page, newest first, Load more). **Badges:** existing badge shelf. **About:** About copy, app/content versions, licence and Older progress legacy-import card. PWA update status stays above the tabs. |
| Spelling keyboard everywhere | Replace the letter-tile “Build the word” exercise with the shared read-only answer field + in-app QWERTY keyboard in **every** context using `spellingBuilder` (Daily session, Random Practice, Monthly Review, any other session). Timed challenge and topic exam keep their existing keyboard behavior. Keep the internal mode id `spellingBuilder`; update visible copy to typed spelling (“Spell the word” / “拼写单词”, prompt “Type the word with the keyboard.”) and use the shared Check/confirm key. |
| Spelling session rules | Empty submit does nothing; submitted answer is trimmed and case-insensitive; wrong submission triggers the existing hint ladder (first-letter hint preserved, retry clears the input, 3-miss reveal); correct answer/completion/XP/attempt accounting unchanged; keyboard disabled during feedback; hardware letters/Backspace/Enter work; no system keyboard. Remove letter tiles/distractors from `SpellingExercise`. |
| Challenge score | Separate from the unchanged 60-second clock and +5s/−3s time adjustments. Base **100**, **+10** per correct submission, **−5** per incorrect, floor **0** (never negative), computed from correct/incorrect counts — **no DB migration or new API field**. Old history rows also show their calculated score. Shown live on the run HUD (starts at 100), on the summary, and in every history row (now in the Profile Challenges tab), with rules added to the Challenge landing copy. |
| Zero-answer score | A run saved with zero submitted answers (timeout) shows **0** in its saved result/summary/history; the live run HUD still starts at 100. Any run with at least one answer uses `max(0, 100 + 10×correct − 5×incorrect)`. |
| Data / API | No migration or schema change. Feature 63 adds optional `packSize` to `POST /v1/admin/topics` validation and changes the SQL script text; feature 64 changes client list requests to `limit=10` (existing `limit` query supported) and route redirects; features 65 and 66 are client/shared only. No new Worker settings or secrets. |
| Deployment | Cloudflare auto-deploys after merge; no new migration to apply beyond Mission 9's `0009_topic_drafts`. |

## Definition of Done

- [ ] New topic import accepts up to 200 new words, offers a 5–20 per-pack word-count input
      (default 5) that updates the pack preview, and the downloaded UPDATE script contains only
      one-line `UPDATE words ...;` statements without comments or blank lines (empty when no
      incomplete words).
- [ ] Profile has URL-synced User Info, Dictations, Challenges, Badges and About tabs; old
      history/badges routes redirect to the matching tabs; Dictations and Challenges embed lazy
      newest-first lists of 10 with Load more; avatar save stays on User Info; legacy import is in
      About.
- [ ] The letter-tile spelling builder is gone; every session context uses the shared in-app
      keyboard with read-only input, Check key, empty-no-op, trimmed case-insensitive matching,
      preserved first-letter hint/retry/reveal ladder, hardware keys and updated typed-spelling
      copy.
- [ ] Timed challenge shows a computed score (base 100, +10 correct, −5 incorrect, floor 0) live,
      on summary and in history; zero-answer runs show 0; clock/+5/−3 time adjustments, XP,
      badges, daily tasks and APIs are unchanged; landing rules mention the score.
- [ ] Each feature has tests in its tier and the PRD and developer docs are updated with its
      implementation.

## Features

Mission 9 ends at feature 62, so Mission 10 claims **63 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 63 | [Words import enhancements](63-words-import-enhancements.md) — 200-word cap, configurable pack size (5–20), statements-only UPDATE script | Done — [PR #198](https://github.com/RhaegarC/words-wizard/pull/198) merged | 28–31, 61 |
| 64 | [Profile tabs](64-profile-tabs.md) — URL-synced User Info, Dictations, Challenges, Badges and About tabs with lazy paged lists | Done — [PR #199](https://github.com/RhaegarC/words-wizard/pull/199) merged | 14, 38, 42, 53, 57 |
| 65 | [Spelling keyboard everywhere](65-spelling-keyboard-everywhere.md) — replace letter tiles with the shared virtual keyboard in every practice context | Done — [PR #200](https://github.com/RhaegarC/words-wizard/pull/200) merged | 07–09, 25, 34, 35, 45, 53, 54, 58, 62 |
| 66 | [Timed-challenge score](66-challenge-score.md) — computed 100-base, +10/−5 score shown live, on summary and in history | In review — [PR #201](https://github.com/RhaegarC/words-wizard/pull/201) | 53, 59, 64 |

## Sequencing caveats

- **64 before 66 (history display).** Feature 64 moves the challenge history into the Profile
  Challenges tab and removes the standalone list screen; feature 66 adds the score to the history
  row. Land 64 first or coordinate the same list component if working in parallel.
- **65 changes the shared session exercise surface.** It touches `SessionExerciseScreen`, the
  spelling exercise type/builder and both locales; features 59/62/25 consumers must keep their
  mode ids and session payload unchanged so existing sessions and tests stay compatible.
- **63 is independent** of the client features and touches only the admin portal, shared import
  helpers and Worker validation/script generation.
- **66 is client-only** and computed; no commit payload, history API or DB change is needed.
- No new content, avatar art, bucket or deployment workflow.

## Out of scope

Multi-word phrase support (recorded as backlog item 07); changing the 30/200 word cap after
creation or importing into an existing draft; CSV/Excel/JSON uploads; changing the update
script's missing-column rule, Active validation or topic activation; redesigning Profile content
beyond the five listed tabs or adding profile fields/editing; server-side page-size default
changes beyond the client's 10-item requests; online/offline dictation review, badge or legacy
import behavior changes; changing the timed-challenge clock, time bonuses/penalties, XP/badges,
daily-task rules or history API; leaderboards, persisting the score, negative scores, or using
the score to change XP/end conditions; changing the five practice modes' rules or other session
kinds beyond replacing the spelling input; phrase spaces in the keyboard; changing the
challenge/exam keyboard or adding a keyboard to dictation/admin/profile inputs.
