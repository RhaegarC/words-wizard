# 21 — Daily Session

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §5, §5.1, §9 (daily builder).

## 5. Core Learning Loop

A daily session is about **10 minutes** and contains **five new words, and no
more for that local day**:

- **Five new words**, each with a word-introduction card followed by **one
  typed spelling exercise** (in-app keyboard).
- Then a **Comprehensive Practice** block: one randomly chosen non-spelling mode
  per word, with the mode pairings and exercise order shuffled.
- Maximum **15 screens** (5 × (1 intro + 1 spelling) + 5 × 1). With no English
  voice, *Listen & choose* leaves the comprehensive pool, but the screen count
  is unchanged.
- Once those five words are learned, the same five are offered as **extra
  practice**: spelling plus the comprehensive block, with no introduction cards
  (10 screens, about 5 minutes). Repeated practice is a normal session and earns
  XP. No new words are introduced until the next local day.
- The daily due-review block is withdrawn; **Monthly Review** remains the
  spaced-repetition surface.

## 5.1 Word Introduction

- English word text with the Chinese translation beside it, for example `box 盒子`
- IPA / phonetic transcription
- Tap-to-hear pronunciation (Web Speech API; no autoplay). Dictation autoplays after its Start
  button, the one deliberate exception (§7.10).
- Bundled illustration
- Meaning (short gloss) and kid-friendly definition in **both English and Chinese**,
  whichever UI language is active
- Example sentence in the current UI language
- Part of speech

The card always shows both language versions of the meaning and definition. The
example follows the UI language, and its translation remains available on Word
Detail. The target word, IPA, image, and audio are always present.

## Daily session builder (from §9)

- Up to `newWords` (5) **unintroduced** words, in `position` order, from the first unlocked pack
  in the selected topic that still has any; the daily plan contains no review entries. A pack
  larger than five spans several days.
- A pack is introduced in order: the first pack is always unlocked; the next unlocks when every
  word of the previous pack has an introduction row for this user. Unlock is computed on the
  client from the introductions returned by `/v1/me`.
- Dedupe by `wordId` within a pack; the same headword may still be introduced again in another
  pack, because introduction is per pack.
- A committed session writes an introduction for each new `(packId, wordId)` pair. If the user
  introduced words in this pack today, the builder returns those words as **repeat** entries
  instead of new ones, so the same five can be practised again until the next local day. They
  carry no introduction card. If today's words are in another pack or topic, the day is **all
  caught up**.
- Mode assignment: the typed spelling builder for each new or repeat entry, then one random
  non-spelling mode per word in a shuffled comprehensive block; deterministic per
  session. The result aggregates both attempts under the word's single row.

## Daily task

A completed daily session (`kind = 'daily'`, including repeat practice) marks the Home **New words
or Random Practice** daily task for its UTC+8 day. When the current topic has no new words left
(every live pack word has an introduction row), a completed Random Practice run (`kind = 'free'`)
also marks that task; while new words remain, Random Practice does not. See [10 Home](10-PRD-Home.md).
