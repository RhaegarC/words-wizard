# Feature 62 — Random Practice

> Priority: Medium · Mission 9 · **Status: Done — merged in [PR #188](https://github.com/RhaegarC/words-wizard/pull/188)**
> Depends on: 07–09 (session engine and progression), 34 (Free Practice), 45 (random Free
> Practice nonce and mode shuffling).
> Blocks: none.
> Source of truth: [Mission 9 sprint](../../00-mission-9-sprint.md).

## Summary

Replace **Free Practice** with **Random Practice**. The child no longer picks one pack: once
**two packs of the current topic are complete** (fully introduced), Random Practice draws **8
random words from all completed packs of the current topic** and asks **all five practice modes
for each word** — **8 × 5 = 40 puzzles** — shown in one shuffled random order. When the device has
no English speech voice, listen & choose is dropped and the run has 32 puzzles (8 × 4). Every
puzzle is a real attempt under normal session accounting, and every completed run is saved as
`kind = 'free'`.

## User story

As a **child**, I want a varied practice run mixing every kind of question over words I have
already met across my finished packs, so I can practise the current topic without choosing a pack
and without seeing the same question pattern every time.

## Design

### Rename and entry

- The Practice hub card currently named Free Practice is renamed **Random Practice** in both
  locales; every visible "Free Practice" copy in the child app (hub, landing, navigation labels,
  empty/locked/error copy, docs) is updated to Random Practice. Internal route ids/hash keep the
  `session-free*` family and `sessions.kind` stays `'free'` — there is no migration, API or
  schema change.
- Tapping the hub card opens a **Random Practice landing** (the old per-pack picker and its pack
  cards/chips are removed from the child flow): it explains the rules (8 random words from
  completed packs, all 5 modes = 40 puzzles; fewer modes/puzzles without an English voice), shows
  the current pool size when useful, and offers **Start** and **Back to practice** in one action
  row. Start enters the run.
- While locked, the hub card is disabled with a specific reason and does not open the landing.

### Unlock rule

- Random Practice unlocks for the **current topic** when at least **two packs of that topic are
  complete**. A pack is complete when **every word in it has a pack-introduction row** for the
  child — the same fully-introduced completion rule that sequentially unlocks the next pack.
  Mastery is not required.
- The rule is evaluated per current topic from the existing `introductions` (feature 34/45
  helpers); a topic with fewer than two packs, or with fewer than two fully-introduced packs,
  stays locked with a reason ("Complete two packs in this topic to unlock Random Practice" or
  similar, both locales). Changing topic re-evaluates the unlock.
- No English voice does **not** lock the feature (listen & choose is dropped instead, below).

### Word pool and sampling

- Once unlocked, the pool is **every word in every completed pack of the current topic** — all
  completed packs as more packs complete, not just the first two. Packs are the live packs of the
  current topic; words are de-duplicated by id, must exist in live content, and must be
  introduced and learned (progress row) as with today's Free Practice. Unintroduced words are
  never included.
- Each run samples **up to 8 distinct words uniformly at random** from that pool. If the completed
  packs hold fewer than 8 eligible words, all available words are used, yielding a shorter deck.
- The sample is fresh on every entry into the landing/run family (the feature 45 nonce), and a
  resumed run keeps its sample and deck unchanged.

### The 40-puzzle deck

- For each sampled word, build **one puzzle for each available practice mode**:
  `pictureMatch`, `wordToMeaning`, `spellingBuilder`, `fillBlank`, `listenChoose` — so 8 words × 5
  modes = **40 puzzles**, each `(word, mode)` pair exactly once.
- **No English speech voice:** `listenChoose` is not offered; the deck is 8 words × 4 modes =
  **32 puzzles** and the feature stays enabled.
- **Order:** all puzzles in the deck are shuffled uniformly into one random order and shown one at
  a time in that order. It is a pure shuffle — the same word may appear in consecutive puzzles
  with different modes; no anti-adjacency constraint is added. Each fresh run reshuffles the whole
  deck; re-rendering/resuming the same run preserves the deck.
- Puzzles use the existing exercise modules and difficulty/hint/feedback behaviour of daily
  sessions (first/second/third miss, reveal, encouraging copy); the mode chosen for a word is the
  mode shown. If a word's content cannot build fill-blank (the existing editorial gap), the
  existing `buildExercise` fallback to word-to-meaning applies so the run never throws; the deck
  still has 40 puzzle entries.
- There is no timer and no per-word introduction/repeat semantics; every puzzle is answered and
  the run ends after the last puzzle, leading to the normal session summary.

### Session engine and accounting

- Random Practice is a normal **full-accounting session** with `kind = 'free'` and no daily limit:
  - **Every puzzle is one real attempt.** The standard scheduler deltas apply to the puzzle's
    word (correct +0.2, wrong -0.3, clamped); a word's 5 puzzles accumulate into its single
    progress row (8 rows for 8 words — no new progress row, no `word.learned` event).
  - **XP:** standard answer XP per puzzle (+2 correct first try, +1 after a hint, 0 revealed) plus
    the normal **+5 completion** bonus; the one-off mastery +10 still applies once per word.
  - The standard profile commit advances XP, `lastPracticeAt`, streak, `completedSessions`,
    Care Token cadence and the standard metrics/badges. Every completed run counts.
  - Leaving mid-run confirms and discards; no partial commit.
- **Engine extension:** the session plan/state currently holds one entry per word; Random Practice
  needs a plan of up to 40 puzzle entries where the same 8 words repeat once per mode in a
  shuffled order. Extend the plan/reducer to carry puzzle entries `(wordId, mode)` in deck order
  while the result/commit aggregates attempts by `wordId` (the existing `SessionResult` word
  attempts and `buildSessionCommit` grouping). Daily sessions and Monthly Review keep their
  existing plan shape and deterministic behaviour unchanged.
- **Persistence/API:** no schema, Worker endpoint or `sessions.kind` change; the existing session
  commit stores one `kind = 'free'` row, 8 progress rows and the normal profile/metrics updates.

### Copy and docs

- Both locales rename the hub/landing/labels and add the unlock/disabled reasons and landing
  copy (8 words, 5 modes, 40 puzzles / 32 without voice, Start, Back to practice).
- PRD module `24-PRD-RandomPractice.md` is rewritten as Random Practice, and the screen inventory,
  empty states and `docs/develop/page.md` describe the new flow.

## Acceptance criteria

- [x] The Practice hub card and child-facing copy say **Random Practice** (no visible Free
      Practice); internal `session-free*` routes and `sessions.kind = 'free'` stay unchanged.
- [x] Random Practice is locked with a reason until the current topic has at least **two
      fully-introduced packs** (every word has an introduction row); it unlocks at exactly two
      and re-evaluates on topic change.
- [x] The pool is every eligible introduced/learned word in all completed packs of the current
      topic, and each run samples up to **8 distinct words** at random (all when fewer than 8).
- [x] The landing has Start and Back to practice and explains the rule; the old pack picker is
      removed from the child flow.
- [x] With an English voice the run has **40 puzzles** (each of the 8 words × each of the 5
      modes once); without an English voice it has **32 puzzles** (listen & choose dropped) and
      remains enabled.
- [x] The 40/32 puzzles are shown in one uniformly shuffled order, reshuffled fresh each visit
      and preserved across resume; a word may appear consecutively.
- [x] Every puzzle counts as a real attempt (scheduler, answer XP +2/+1, completion +5, mastery
      +10 once), producing 8 progress rows, no `word.learned`, and the normal profile/metrics
      updates; session `kind = 'free'`; leaving discards.
- [x] No migration, API/schema change or change to daily sessions, monthly reviews, dictation,
      timed challenge or topic exam.
- [x] Both locales cover the new copy.

## Test plan

- **Unit** — a pure Random Practice builder in `src/shared/`: unlock requires two fully
  introduced packs of the current topic (0/1/2/3 complete, topic switch, fewer than two packs);
  pool includes all completed-pack introduced/learned words and excludes unintroduced/other-topic
  words; samples up to 8 distinct words with an injected RNG and uses all when fewer; voice
  yields 40 `(word, mode)` puzzles (each pair once), no voice yields 32 and no `listenChoose`;
  pure shuffle is reproducible with the seed and fresh with a new nonce; fill-blank fallback keeps
  a 40-entry deck; session result commits 8 progress rows with all 5 attempts per word
  (`buildSessionCommit` tests: XP, scheduler accumulation, completion +5, no `word.learned`).
- **Page** — no DOM renderer; `pnpm typecheck` guards the hub card lock state, landing, provider
  and session plan wiring; the manual check covers locked/unlocked topics, Start/Back, the
  40-puzzle (and 32 no-voice) run, shuffled order, resume, summary and a saved `free` session.
- **Docs/assertions** — locale key parity and the Random Practice copy scan; existing session
  tests for daily/monthly stay green.
- **Database/API** — none: no schema, Worker or payload change; existing session commit tests
  cover persistence.

## Documentation impact

- PRD [24-PRD-RandomPractice.md](../../../prd/24-PRD-RandomPractice.md) (renamed/rewritten as Random
  Practice), [10-PRD-Home.md](../../../prd/10-PRD-Home.md) copy if it names Free Practice, and
  [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md) screen inventory (Practice hub, Random Practice
  landing/run, empty/locked states, decision log).
- `docs/develop/page.md` (landing, plan/deck, unlock and nonce) and `docs/develop/profile.md` if
  the session history description names the old flow; both locale files.
- The old Free Practice picker/word-chip screens are removed from the child flow; `page.md`
  and PRD references updated.

## Risks

- **Reward acceleration.** 8 words × 5 attempts can raise strength, mastery and XP much faster
  than one attempt per word; accepted because every puzzle counts as a real attempt.
- **No voice.** Dropping listen & choose changes the deck from 40 to 32 puzzles; the landing and
  copy must make the count clear.
- **Word repetition.** A pure shuffle can place the same word in consecutive puzzles; that is
  accepted as genuinely random.
- **Fewer than 8 words.** Small completed packs can yield a shorter deck; the rule uses all
  available words.
- **Fill-blank gaps.** A word whose content cannot build fill-blank falls back to word-to-meaning;
  the run still has 40 entries and never throws.
- **Unlock edge.** Topics with fewer than two packs stay locked; an archived pack or content
  growth can change the completed set — use the live content and introduction rows.
- **Old picker removal.** Features 44/46/47 word-list/icon UI on the picker cards disappears with
  the picker; confirm no other screen depends on it.

## Out of scope

Keeping the pack picker or one-pack sessions; including unintroduced words; adding new practice
modes or changing any mode's exercise/hint/feedback rules; changing daily sessions, monthly
reviews, dictation, timed challenge or topic exam; a new `sessions.kind`, migration or API;
bonus rewards or daily limits; anti-adjacency ordering, theme groups or per-mode selection;
changing the unlock rule beyond two fully-introduced packs or making it global across topics.

## Verification

**Unit.** `src/shared/test/randomPractice.test.ts` covers the unlock rule (0/1/2/3 complete packs,
partial packs, a one-pack topic, topic switching, no topic, mastery not required), the pool across
all completed packs (introduced and learned, deduplicated, missing content, other topic,
unintroduced/incomplete packs), sampling up to 8 distinct words with an injected RNG and using all
words when fewer than 8, the 40-puzzle deck (each `(word, mode)` pair once) and 32-puzzle no-voice
deck (no `listenChoose`, still enabled), fresh per-nonce decks that are stable for one seed, the
one-deck shuffle (not grouped by word), the fill-blank fallback keeping 40 entries, no daily limit,
the reducer walking the shuffled deck and `buildSessionResult` aggregating five attempts per word
with +2/+1/0 XP, abandon discarding, and `buildSessionCommit` producing 8 progress rows, +5
completion, +10 mastery once per word, no `word.learned`, and the normal profile updates with
`kind = 'free'`. `src/shared/test/config.test.ts` asserts `randomPractice: { words: 8,
minCompletedPacks: 2 }`.

**Page.** `src/page/test/domain/randomPracticeCopy.test.ts` checks both locales rename Free
Practice to Random Practice (no visible old label) and carry the landing rules, counts and actions;
`src/page/test/router/routes.test.ts` checks the `session-free*` family landing/exercise/summary
routes and rejects the removed per-pack hashes. No DOM renderer: `pnpm typecheck` passes all four
projects and guards the hub card lock state, landing screen, provider wiring and session plan;
`pnpm build` succeeds.

**Affected tests.** `pnpm exec vitest run page/test shared/test/randomPractice.test.ts
shared/test/config.test.ts shared/test/session.test.ts shared/test/progression.test.ts`: 48 files,
500 tests passed. Per the updated TDD standard the full suite is left to GitHub Actions. The manual
browser check (locked/unlocked topics, Start/Back, 40/32-puzzle run, shuffled order, resume, summary
and saved `free` session) was not run in this environment.
