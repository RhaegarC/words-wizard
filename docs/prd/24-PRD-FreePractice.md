# 24 — Free Practice

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.7, §9 (Free Practice builder).

## 7.7 Free Practice

- **Entry:** the Practice nav opens a hub with Daily session, Dictation, Timed challenge, Free
  Practice and Topic Exam. Free Practice targets the **current topic**.
- **Selection:** the child chooses exactly **one unlocked pack** of that topic.
- **Word set:** only words already introduced in that pack. Free Practice never introduces a
  word, shows no intro card, and does not consume the daily new-word quota.
- **Modes:** all five practice modes rotate, one per word, deterministically.
- **Accounting:** a normal session. Strength and next review update; answer XP and the +5
  completion bonus apply; the streak, `completedSessions` and Care Token cadence advance.
  It creates no new progress row and no `word.learned` event.
- **Cap:** up to 40 words per free session (currently one pack is 20), matching the session
  commit's row limit.
- **Kind:** the session is stored as `kind = 'free'` so history distinguishes it from a daily
  session.

## Free Practice builder (from §9)

One unlocked pack of the current topic, introduced words only, in pack order, capped at 40,
rotating all five modes. It applies the same scheduler deltas and completion accounting as a daily
session, and creates no new progress row.
