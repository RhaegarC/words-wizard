# 24 — Random Practice

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.7, §9 (Random Practice builder).

## 7.7 Random Practice

- **Entry:** the Practice nav opens a hub with Daily session, Dictation, Timed challenge, Random
  Practice and Topic Exam. Random Practice targets the **current topic**. Its hub card opens a
  landing that explains the rules and offers **Start** and **Back to practice**; the old one-pack
  picker is removed. Internal routes remain the `session-free*` family (`#/session/free`,
  `#/session/free/exercise`, `#/session/free/summary`).
- **Unlock:** Random Practice is enabled when the current topic has at least **two completed
  packs**. A pack is complete when every word in it has a pack-introduction row (the same
  fully-introduced rule that unlocks the next sequential pack); mastery is not required. A topic
  with fewer than two completed packs shows the card disabled with a reason. The rule is evaluated
  per current topic. No English voice does not lock the feature.
- **Pool:** every eligible word in **all completed packs** of the current topic: live content,
  distinct by id across packs, introduced and learned (a progress row). Unintroduced words are
  never included. Each run samples up to **8 distinct words** uniformly at random; when fewer than
  8 are eligible, all are used.
- **Deck and modes:** for each sampled word, one puzzle for each available practice mode:
  `pictureMatch`, `wordToMeaning`, `spellingBuilder`, `fillBlank`, `listenChoose` — **8 × 5 = 40
  puzzles**, each `(word, mode)` pair once. **Without an English speech voice**, `listenChoose` is
  dropped: **8 × 4 = 32 puzzles**, and the feature stays enabled. All puzzles form one deck shuffled
  uniformly into a random order; pure shuffle allows the same word consecutively with different
  modes. Each run draws a fresh sample and deck (per-mount nonce); a resumed run keeps them.
- **Exercise rules:** puzzles use the existing exercise, hint and feedback modules. The existing
  `fillBlank` fallback to word-to-meaning applies so the deck still has 40 entries. There is no
  timer, intro card or per-word repeat semantics; the run ends after the last puzzle with the
  normal summary.
- **Accounting:** a normal full-accounting session. **Every puzzle is one real attempt** on its
  word (correct +0.2, wrong tap −0.3, both clamped to 0–1). A word's five puzzles accumulate into
  its single existing progress row — **8 rows** for 8 words, no new row, no `word.learned` event.
  Answer XP is +2 first try, +1 after a hint, 0 revealed, plus the normal +5 completion bonus; the
  one-off mastery +10 applies once per word. The standard profile commit updates XP,
  `lastPracticeAt`, streak, `completedSessions`, Care Token cadence and metrics/badges. Every
  completed run counts with no daily limit; leaving mid-run confirms and discards.
- **Kind:** the session is stored as `kind = 'free'` so history distinguishes it from a daily
  session. No migration, Worker endpoint or schema change.

## Random Practice builder (from §9)

The builder in `src/shared/randomPractice.ts` unlocks on two fully-introduced packs of the current
topic, pools introduced and learned words from every completed pack, samples up to eight distinct
words with a seed-derived RNG, and pairs each with every available mode. The resulting plan carries
up to 40 one-mode `(wordId, mode)` entries in shuffled deck order; the reducer walks that order and
`buildSessionResult` / `buildSessionCommit` aggregate each word's attempts into one progress row.
Daily sessions and Monthly Review keep their existing plan shape and deterministic behaviour.

## Daily task

A completed Random Practice run marks the Home **New words or Random Practice** daily task only
when the current topic has no new words left (every live pack word introduced). While any
current-topic word remains unintroduced, the run counts for progress, XP and history but not for
the daily task. See [10 Home](10-PRD-Home.md).
