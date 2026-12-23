# 23 — Timed Challenge

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.12.

## 7.12 Timed Challenge

- **Entry:** a fifth Practice hub card directly after Dictation, before Random Practice. It is
  disabled with a reason when the profile has no learned word across any topic or the device has no
  English speech voice. Routes: `#/session/challenge` (rules and Start), `/run` (the timed run),
  `/summary` (result, save state and Done), and the Profile **Challenges** tab
  (`#/settings?tab=challenges`; the embedded history).
- **Pool:** every learned word across all topics (a progress row), joined to live content,
  de-duplicated by id. The queue serves a shuffled cycle without repeats until exhausted, then
  reshuffles; a one-word pool repeats that word.
- **Run:** Start sets a 60-second wall-clock deadline. Each word shows its image (or emoji/📘) and
  Chinese meaning and is read once with the app's English voice; the English spelling is never
  shown before the answer. The child types the spelling on an in-app virtual keyboard: the answer
  field is read-only and opens no system keyboard, and the keyboard offers the 26 letters, Space,
  Backspace and Check (physical keyboards still type letters, space, Backspace and Enter).
  Matching is trimmed, case-insensitive and whitespace-normalised (words or phrases), with an
  empty submit doing nothing. A correct answer adds 5
  seconds, a wrong one subtracts 3 (no cap), the counts increment, and feedback shows the outcome
  and the correct spelling for about 1.5 seconds while the next word loads and the clock runs. The
  run ends when the deadline is reached; a submit racing the end is ignored. A TTS failure is
  non-fatal and never replayed. Separately from the clock, the run HUD shows a live **score**
  starting at 100: +10 per correct answer, −5 per incorrect answer, floored at 0 (a wrong answer
  at 0 keeps it at 0). **Score limit (feature 75):** reaching or crossing **1000** after an
  accepted answer ends the run immediately even if time remains; no next word loads and the
  answer that reached/crossed the limit counts. The landing rules list the 60s/+5/−3 rules, the
  score rule, the 1000-point early finish and the leftover-seconds bonus; the HUD shows the goal.
- **Accounting:** a normal practice session with `kind = 'challenge'`. Each appearance is one
  attempt for the standard scheduler; +2 XP per correct spelling, the normal +5 completion bonus
  and the one-off +10 mastery bonus still apply; the standard profile commit updates XP,
  `lastPracticeAt`, completed sessions, streak and Care Token cadence, and the standard metrics
  feed badges. It never introduces a word, changes the topic or unlocks a pack. Every completed run
  with at least one submitted answer counts fully, with no daily limit. A timeout with zero
  submitted answers saves a history row only — no profile, progress or metric change. Leaving
  mid-run discards the run. The score is computed from counts plus stored duration — it is not
  stored, sent to the Worker or included in the commit/history payloads, and changes no XP,
  badges, daily-task or streak behavior. A zero-answer run shows **0**. An answered run whose
  pre-bonus score `max(0, 100 + 10×correct − 5×incorrect)` is below 1000 keeps that score. A run
  whose pre-bonus score reached 1000 adds the **time bonus**: let
  `totalClockSeconds = 60 + 5×correct − 3×incorrect` and
  `durationSeconds = round((finishedAt − startedAt)/1000)`; add
  `max(0, totalClockSeconds − durationSeconds)` points at 1 second = 1 point, so an early-stopped
  final score may exceed 1000. A normal timeout has no leftover time, so its bonus is 0.
- **History:** the owner's `challenge_sessions` rows, newest first, 10 per page with **Load more**,
  embedded in the Profile **Challenges** tab and loaded lazily when the tab opens: date, computed
  score, correct count, incorrect count, time played and XP earned. The row score uses the same
  counts-and-duration rule (including any time bonus for runs that reached 1000, and 0 for
  zero-answer rows) and is calculated for old records too. Only counts and times are stored — no
  score column, words or typed answers. History cascades with the account; there is no staff read
  and no per-record delete.

## Daily task

A completed challenge with at least one submitted answer marks the Home **Timed challenge** daily
task for its UTC+8 day; a zero-answer timeout does not count. See [10 Home](10-PRD-Home.md).
