# 25 — Topic Exam

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.8, §9 (Exam Mode).

## 7.8 Exam Mode and Topic Status

**Exam availability.** A topic exam is available only when **every distinct word in the topic
has been introduced** to the user (all packs unlocked, including the final pack's words). The
exam targets the current topic; its state is per topic and resumes across sittings and topic
switches.

**Coverage and parts.** The exam covers **every word in the topic**, spelling only. Words are
ordered deterministically by pack order and pack position, deduplicated by word id, and split
into parts of **fewer than 50 words**, as evenly as possible (for example 60 → 30 + 30). Parts
are taken in order. A passed part stays passed; a reload resumes at the next unpassed part.

**Attempt.** The child types the spelling once, with no letter tiles, hints or reveal, using the
same in-app spelling keyboard as the timed challenge (letters, Space, Backspace, Check; no system
keyboard). Answers for a word or a phrase are matched trimmed, case-insensitively and with
whitespace normalised. Any wrong submission fails the part immediately. The fail screen shows the
missed word and its correct spelling, then offers Retake; the part restarts from its first word,
while earlier parts stay passed. The server compares the answer and stores only the pass/fail
result and the missed word id, never the typed spelling.

**Accounting.** The exam is assessment only: it changes no progress, strength, next-review date,
XP, streak, `completedSessions`, Care Token state or `lastPracticeAt`.

**Completion.** Passing every part marks the topic **Completed** on first pass; a later retake is
allowed and keeps it Completed. Completion is sticky: adding words to the topic later does not
clear it. An unfinished exam whose content version changes resets its part progress and must be
started again on the new word set.

**Topic status.** Each topic is **None**, **Learning**, or **Completed**:

- **None:** no word in the topic has been introduced.
- **Learning:** at least one introduction exists and the exam is not completed.
- **Completed:** the exam has been passed; persisted and never cleared by demotion, a retake or
  content growth.

The status appears on the topic picker and on the Practice hub's exam card. Exam state is stored
in `topic_exam_progress` and `exam_attempts` (§8.3); completion is the only status fact that is
persisted.

## Exam Mode and the scheduler (from §9)

Spelling-only, one clean typed attempt per word, and **no scheduler updates at all**. Exam answers
neither raise nor lower strength; the exam records only part pass state, topic completion and its
metrics.
