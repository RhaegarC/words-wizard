# 20 — Practice

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §5.2–§5.4, §7.6, §9 (shared rules).

## Practice hub

The Practice nav opens the Practice hub. It offers five cards, in this order:

1. Daily session — [21 Daily Session](21-PRD-DailySession.md)
2. Dictation — [22 Dictation](22-PRD-Dictation.md)
3. Timed challenge — [23 Timed Challenge](23-PRD-TimedChallenge.md)
4. Random Practice — [24 Random Practice](24-PRD-RandomPractice.md)
5. Topic Exam — [25 Topic Exam](25-PRD-TopicExam.md)

Each card's eligibility and disabled reason live in its module document. The rules below apply to
every practice session unless a module says otherwise.

## 5.2 Practice Modes (all five ship)

1. **Picture match** — illustration → pick the English word.
2. **Word → meaning** — English word → pick the short meaning in the current UI
   language (`meaningZh` in zh mode, `meaningEn` in en mode; 3–4 options).
3. **Spelling builder** — type the English word with the in-app virtual keyboard
   (feature 65; the legacy mode id stays `spellingBuilder`). The answer field is read-only so the
   system keyboard never opens; the keyboard offers the 26 letters, Space, Backspace and Check,
   and physical letter/space/Backspace/Enter keys work too. Answers (words or phrases) are
   trimmed, case-insensitive and whitespace-normalised; an empty submit does nothing.
4. **Fill the blank** — English sentence with a missing word; choose or build the
   missing word.
5. **Listen & choose** — hear the English word → pick the matching picture or word.

**Mode rotation:** a new word runs only the **spelling builder** while it is being
introduced, and a same-day repeat runs the same spelling exercise without an intro
card. After the learning block, **Comprehensive Practice** gives each word one
randomly chosen mode from the four non-spelling modes — picture match, word →
meaning, fill the blank, listen & choose — and shuffles the exercises. Spelling is
excluded so a comprehensive exercise never repeats the exercise the child has just
done. Both choices are deterministic for a profile, local day, and content version.

The Monthly Review gives each selected word one mode from all five, with a
deterministic rotation.

**Practice hub modes.** The Practice hub adds two entry points beside the daily session.
**Random Practice** (feature 62, replacing the earlier one-pack Free Practice) unlocks when
the current topic has two fully-introduced packs, samples up to eight distinct words from all
completed packs, and asks every available mode for each in one shuffled deck (40 puzzles; 32
without an English voice), as a normal session for XP, scheduling, streak and Care Tokens.
**Exam Mode** is a topic-level, spelling-only assessment: every word in the topic, split into
parts of fewer than 50 words, one typed attempt per word, no hints or reveal, and no progress
or reward accounting. See §7.7–§7.8.

**Speech fallback:** if no English voice is available, *Listen & choose* is removed
from the comprehensive pool and from the monthly rotation. IPA is always visible.

**Daily tasks (features 59 and 70):** Home shows three tasks per fixed **UTC+8** day, derived from
existing activity rows with no new table: **New words or Random Practice** (a completed daily
session, or a Random Practice run when the current topic has no new words left), **Dictation** (a
saved dictation record) and **Timed challenge** (a completed challenge with at least one answer).
The top-bar Daily tasks card shows `x/3` left of Streak and opens a dropdown with the three task
shortcuts; a day is complete only when all three are done, and no extra reward is granted.

## 5.3 Feedback

- Never say "wrong". Use encouraging language ("Not quite — try again!").
- **First miss:** a real hint (eliminate a distractor, or show the first letter).
- **Second miss:** a stronger hint (show the word's shape or meaning).
- **Third miss:** reveal the answer, require a confirming tap, then move on.
- Every wrong tap increments `wrongCount` and applies the SM-2-lite penalty.
- XP: first-try correct **+2**; correct after a hint **+1**; revealed answer **0**.
- A correct answer after any hint still increments `correctCount`.
- The submitted answer stays visible during feedback: a typed spelling remains in its
  answer field and a chosen option keeps its highlight. A retry clears the typed spelling.

## 5.4 Session End

Commit the following in **one idempotent API request**, applied as a single D1
batch:

- per-word progress and the XP earned during the session;
- the session-completion XP (**+5**);
- `completedSessions` and the Care Token cadence counter;
- the streak.

Then show the summary: words practiced, words mastered, XP earned, stage progress,
streak, and Care Token progress.

**No per-answer commit.** Leaving mid-session shows a gentle confirmation; confirming
discards the session. If the commit request cannot reach the API, the finished session
is kept in a small local outbox and replayed on the next boot. A browser kill before the
session ends cannot be intercepted and may lose it; this is accepted.

## 7.6 Mastery & Decay

- **Mastered** at `strength >= 0.8` **and** `correctCount >= 3`.
- **Demoted** to `learning` at `strength < 0.5`.
- There is no `0.3` "needs practice" flag. A mastered word demotes before it could
  reach 0.3, and a learning word is already visibly learning.
- A demoted word remains in Collection (both statuses count); its badge changes from
  "mastered" to "learning again."
- Display rule: Collection shows `mastered` and `learning` counts separately; a demoted
  word moves from the mastered tally to the learning tally but does not reduce the total
  collected count.

## 9. Spaced Repetition

- Not surfaced to the child by name.
- Incorrect words resurface sooner; mastered words resurface occasionally.
- The **Monthly Review** is the surfaced review, not homework. The daily plan
  carries no review entries.

**Scheduler (SM-2-lite):**

- On correct: `strength += 0.2` (cap 1.0).
- On wrong: `strength -= 0.3` (floor 0).
- `nextReviewAt = now + intervalDays(strength)`, where `intervalDays` maps strength to
  **1 / 2 / 4 / 7 / 14 / 30 days**.
- Status becomes `mastered` at `strength >= 0.8` **and** `correctCount >= 3`.
- Status reverts to `learning` at `strength < 0.5`.
