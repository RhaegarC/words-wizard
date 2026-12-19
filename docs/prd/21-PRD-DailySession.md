# 21 — Daily Session

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §5, §5.1, §9 (daily builder).

## 5. Core Learning Loop

A daily session runs **one whole admin-configured pack per UTC+8 day**, not a
five-word slice. Its length follows the pack's size and order:

- **Whole next incomplete pack:** every live word in the first pack of the
  current topic (in pack order) that still has an unintroduced word. Each word
  without a pack-introduction row gets a **word-introduction card**; every word
  in the pack gets **one typed spelling exercise** (in-app keyboard).
- Then a **Comprehensive Practice** block: one randomly chosen non-spelling mode
  per word in the pack, with the mode pairings and exercise order shuffled.
- Screens = pack size × (1 typing + 1 comprehensive) + the unintroduced words'
  intro cards (for example a 20-word new pack is 60 screens; a repeat of it is
  40). With no English voice, *Listen & choose* leaves the comprehensive pool,
  but the screen count is unchanged. Home and the landing estimate the time
  from this plan.
- Once the pack is complete, further daily sessions on the same **UTC+8** day
  repeat that whole pack as **extra practice**: typed spelling plus the
  comprehensive block, with no introduction cards. Repeated practice is a normal
  session and earns XP. No new words are introduced until the next UTC+8 day.
- The next UTC+8 day advances to the next incomplete pack; when every pack of
  the topic is complete, the daily session is caught up and Random Practice
  serves daily task 1 when unlocked.
- There is no child pack picker and no word-slice cap; teachers control session
  length through pack membership and order.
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

- Packs are the current topic's live packs in `order` (tie by id). A pack is **complete** when
  every live word in its `wordIds` has a `pack_introductions` row for this user in that pack.
- The day boundary is the fixed **UTC+8** day, matching daily tasks and the streak: it decides
  the plan day, "completed today", the session seed's `localDate` and `sessions.local_date`.
  Other session kinds (`free`, `monthly`, `challenge`) keep the device-local `localDateKey`.
- A pack is **completed today** when it is complete and its latest `introduced_at` falls in
  today's UTC+8 day (legacy ties resolve to the latest completion time, then later pack order).
- Selection:
  1. if a live pack was completed today, run that **whole pack** as repeat entries (no intro
     cards, no introduction rows);
  2. otherwise run the first live pack in topic order with an unintroduced live word — the whole
     pack, with `new` entries (and intro cards) only for words lacking this pack's introduction
     and `repeat` entries for words already introduced in it;
  3. otherwise the daily plan is empty (`caughtUp`).
- A pack is introduced in order: the first pack is always unlocked; the next unlocks when every
  word of the previous pack has an introduction row for this user. The first incomplete pack is
  therefore always unlocked. Dedupe by `wordId` within a pack; the same headword may still be
  introduced again in another pack, because introduction is per pack.
- A committed session writes an introduction for each new `(packId, wordId)` pair. A repeat
  session writes none.
- Mode assignment: the typed spelling builder for each new or repeat entry, then one random
  non-spelling mode per word in a shuffled comprehensive block; deterministic per session. The
  result aggregates both attempts under the word's single row.
- There is no five-word slice and no pack-size cap. The Worker session commit accepts a whole
  pack up to the existing 500-word membership cap (progress/introduction row bounds and session
  body size raised for daily commits); other session kinds keep the 40-row bound. The session,
  profile, progress and introduction writes stay in one `db.batch`, with multi-row statements
  keeping each batch under D1's statement/parameter limits.

## Daily task

A completed daily session (`kind = 'daily'`, including repeat practice) marks the Home **New words
or Random Practice** daily task for its UTC+8 day. When the current topic has no new words left
(every live pack word has an introduction row), a completed Random Practice run (`kind = 'free'`)
also marks that task; while new words remain, Random Practice does not. See [10 Home](10-PRD-Home.md).
