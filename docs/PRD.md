# Product Requirements Document
## Bilingual English Word Learning PWA for Children (Ages 9–12)

**Version:** 0.3 (Mission 2 online architecture)
**Status:** Approved for implementation
**Last Updated:** 2026-11-19

> This version supersedes the exploratory notes in `docs/sample_data/Init/`. Where they
> disagree, this document governs. Amended by Mission 4 (features 34–38, 2026-11-19/2026-11-23):
> free practice, exam mode, topic status, and badges are added without changing the online
> architecture; feature 38 consolidates the profile page and removes the in-app export and
> diagnostics views.

> **Mission 2 supersedes the offline-first, no-backend posture of v0.2.** The app is
> online-only, signs in with Microsoft Entra ID, and stores content and learner data in
> Cloudflare D1 behind a Worker API. Mission 1's Dexie/IndexedDB schema and offline
> practice are historical; the app reads that database once to import a device's old
> progress (feature 27), and it is not part of the current runtime otherwise.

---

## 1. Overview

A lightweight Progressive Web App (PWA) that helps Chinese-speaking ESL children aged
9–12 learn English vocabulary through short, game-like practice sessions. The interface
and learning content are bilingual (English + 中文): Chinese is the meaning layer,
English is the target language.

Learning is framed around a virtual character ("word buddy") that the child creates
whenever no character exists, grows stronger as the child practices, and falls asleep
after 7 days without practice.

The app is **online-only**. A child signs in with Microsoft Entra ID; content and
learner data live in Cloudflare D1 behind a Worker API, so the same profile follows the
identity across devices. The PWA is still installable, but there is no offline practice
or cached-content fallback (§8.5).

---

## 2. Goals & Non-Goals

### Goals
- Make bilingual vocabulary practice short (5–10 min), repeatable, and fun for
  Chinese-speaking ESL learners aged 9–12.
- Work online-only, with a clear retry surface when the API is unavailable.
- Give children ownership and motivation via a virtual character they create and grow.
- Let children see what they have learned (Collection + Word Book) and check retention
  monthly.
- Keep the product technically small: one SPA, one Worker, one D1 database, no
  third-party analytics.
- Structure content and data so future features (phrases, speaking, stories,
  facilitator tools) can be added without redesign.

### Non-Goals (v1)
- Offline practice, cached content fallback, or a guest profile.
- Multiple profiles per identity or a profile switcher.
- Social features, leaderboards, or class/teacher dashboards.
- Speech recognition or pronunciation scoring.
- Native app packaging (Capacitor/React Native).
- Parent accounts, remote dashboards, or notifications.
- A content CMS or admin portal (Mission 3).
- Custom word lists or JSON import.
- Tricky Words, story mode, or timed challenges. (Badges are Mission 4, §7.9.)

---

## 3. Target Users

| User | Description |
|------|-------------|
| **Primary learner** | Chinese-speaking ESL child aged 9–12, roughly Cambridge Starters–Flyers level. Uses iPad (installed PWA) or desktop/Edge. |
| **Secondary (facilitator)** | Parent or teacher who sets up the device and may review the profile and progress. Not a daily user. |

One Entra identity maps to one profile. The same identity on another device sees the
same buddy, XP, streak, progress, and profile settings. There is no guest mode and no profile
switcher; two siblings need two accounts.

---

## 4. Key Product Decisions

1. Word library is static content; progress is dynamic per learner. Words are never
   mutated by learning.
2. Themes are kid-chosen vocabulary topics drawn from real-world categories (the starter
   word list's categories), never game IP. The topic count is open.
3. Storage: Cloudflare D1 behind the Worker API. The browser keeps only the Entra
   session, an outbox for an unsent session, and device flags. Mission 1's IndexedDB
   database is read once to import legacy progress and then deleted; it is never a
   live progress store.
4. PWA + Add to Home Screen is the primary delivery model. Installation is a strong,
   repeated prompt, not a hard gate. The app is online-required either way.
5. The character is created whenever no character exists, before any practice.
   Creation = name + avatar from built-in avatars.
6. The 7-day dormancy is a feature: the character falls asleep after 7 days without
   practice and is revived by practicing. The clock starts at creation and never kills
   the character.
7. Growth is driven by XP and shown as stages. XP is internal; stage is visible.
   Stage is derived from XP, not stored.
8. The child can see learned words via one **My Words** destination with two tabs:
   **Collection** (countable, filterable) and **Word Book** (illustrated,
   mastered-only).
9. A single unified **Care Token** covers both streak freeze and character care.
10. There is no in-app JSON export or diagnostics view. The API remains the source of
    record; feature 38 removed both facilitator surfaces from the profile page.
11. Pronunciation uses the **Web Speech API** (`speechSynthesis`), with an IPA fallback.
    No bundled audio files in v1. If no voice is available, the app shows IPA and
    substitutes a non-audio mode.
12. Word images are uploaded by teachers through the admin portal and served from a dedicated R2
    bucket through the Worker; `words.image` holds that URL, and an emoji/first-letter tile fills
    in until one exists. Buddy portraits remain bundled with the app.
13. The UI and content are **fully bilingual (EN/中文)**. Chinese is the default on
    zh-CN devices; a Profile toggle switches languages.
14. The app is hosted on **Cloudflare Pages** at `words.nioh.uk`; the API is a
    **Cloudflare Worker** at `wordsapi.nioh.uk`. Navigation uses hash routes, so every
    route is a fragment and no server rewrite is required.
15. **All five practice modes** ship in the MVP: picture match, word → meaning,
    spelling builder, fill-the-blank, listen & choose.
16. Product metrics are **per-user counters in D1**, used for badges and server-side
    rules. No telemetry, third-party analytics, diagnostics view, or in-app export.
17. Identity is **Microsoft Entra ID** through a SPA registration using authorization
    code + PKCE and no client secret. The Entra `oid` is the only user key the API
    stores or accepts.
18. The API is a **Hono Worker** that validates the bearer token against the tenant
    JWKS, enforces a CORS allowlist, and serves content with an `ETag`.
19. **Online-only** is a product decision, not a temporary limitation: there is no
    offline practice, and a failed call shows retry rather than cached progress.

---

## 5. Core Learning Loop

A daily session is about **10 minutes** and contains **five new words, and no
more for that local day**:

- **Five new words**, each with a word-introduction card followed by **one
  spelling-building exercise**.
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

### 5.1 Word Introduction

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

### 5.2 Practice Modes (all five ship)

1. **Picture match** — illustration → pick the English word.
2. **Word → meaning** — English word → pick the short meaning in the current UI
   language (`meaningZh` in zh mode, `meaningEn` in en mode; 3–4 options).
3. **Spelling builder** — drag letter tiles to spell the English word.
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

**Mission 4 modes.** The Practice hub adds two entry points beside the daily session.
**Free Practice** revisits the introduced words of one unlocked pack of the current
topic and rotates all five modes; it is a normal session for XP, scheduling, streak and
Care Tokens. **Exam Mode** is a topic-level, spelling-only assessment: every word in the
topic, split into parts of fewer than 50 words, one typed attempt per word, no hints or
reveal, and no progress or reward accounting. See §7.7–§7.8.

**Speech fallback:** if no English voice is available, *Listen & choose* is removed
from the comprehensive pool and from the monthly rotation. IPA is always visible.

### 5.3 Feedback

- Never say "wrong". Use encouraging language ("Not quite — try again!").
- **First miss:** a real hint (eliminate a distractor, or show the first letter).
- **Second miss:** a stronger hint (show the word's shape or meaning).
- **Third miss:** reveal the answer, require a confirming tap, then move on.
- Every wrong tap increments `wrongCount` and applies the SM-2-lite penalty.
- XP: first-try correct **+2**; correct after a hint **+1**; revealed answer **0**.
- A correct answer after any hint still increments `correctCount`.
- The submitted answer stays visible during feedback: a built word remains in its
  slots and a chosen option keeps its highlight. A retry clears the spelling board.

### 5.4 Session End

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

### 5.5 Character Creation Gate

After sign-in, check for a profile with a character. If none exists, route to **Character
Creation** before practice.

- **Name:** free text with suggestions, maximum 16 characters. This names the buddy;
  `profile.name` defaults to the same value.
- **Avatar:** choose one of eight bundled buddy portraits; the file name is the
  character's name (Alex, Cody, Creeper, Malenia, May, Radahn, Steve, Warden).
- Confirm sets `createdAt = lastPracticeAt = now` and starts the dormancy clock.
- Re-customization in Profile does not reset the clock.

Creation is the only blocking gate. Install guidance and topic selection are separate,
non-fused steps that follow.

---

## 6. Vocabulary & Themes

### 6.1 Structure

Mission 2 moves this model into D1 (feature 22). The physical tables are `topics`, `packs`,
`words`, and `pack_words`; there is no separate word-topic or word-example table.

```
Topic
  └── Pack (a day-sized sub-category; no fixed size)
        └── Word        (via pack_words, ordered by position)
```

- **Topics are the starter word list's categories:** Animals, The body and the face, Clothes, Colours,
  Family & friends, Food & drink, Health, Numbers, The home, Materials, Names, Places &
  directions, and School. The list is open; content may add topics later.
- **Packs have no fixed size.** A pack is a sub-category of about five words for one day's
  practice; a longer pack simply spans several days.
- **A word may belong to packs of several topics.** It is introduced anew in each pack;
  mastery and scheduling stay at word level, keyed by `wordId`.
- **Within one topic, a word belongs to at most one live pack.** The topic sequence introduces it
  once; the admin write path and the content validator both enforce the rule. Sharing the same
  word across different topics remains allowed.
- All topics are choosable from the start unless archived.
- Within a topic, packs are ordered by `packs.sort_order` (the API calls it `Pack.order`). The
  first is open; each later pack unlocks when **every word of the previous pack has been
  introduced to that user**. Mastery counts are not used.

### 6.2 Theme / Topic Rules

- Topics are the real-world categories of the starter word list
  (`docs/sample_data/vocab.json`), never a game genre or a game IP.
  - Examples: Animals, Food & drink, The home, School, Places & directions.
- **Forbidden anywhere in content:** game names, logos, characters, or game-specific slang
  (e.g., "Minecraft," "creeper," "redstone").
- **Usefulness test:** each topic must yield enough genuinely useful English words for its packs.
  There is no fixed count; coverage is an editorial decision.
- Word mix per topic is reviewed, not counted: mostly core useful words, with a smaller share of
  thematic flavour words that are still real words.
- **Abstract/emotional words are required** in every topic (e.g., brave, proud, together,
  careful), and each pack's final third includes one.
- Each pack starts concrete and ends with abstract/emotional words.

### 6.3 Vocabulary Source

- The **Cambridge English Starters/Movers/Flyers 2025** word list in
  `docs/sample_data/` is the allowlist; the generated copy lives at
  `src/shared/content/rules/cambridge-allowlist.json`.
- App level 1/2/3 maps to Starters/Movers/Flyers. A word's level is its Cambridge band,
  not its pack order.
- The topic usefulness test and 80/20 mix are applied within the allowlist.
- Words outside the list require a documented exception reviewed with the content lead.

### 6.4 Word Schema

```ts
Word {
  id: string
  text: string                     // English target word
  phonetic: string                 // IPA
  partOfSpeech: string
  meaningEn: string                // short English gloss
  meaningZh: string                // short Chinese gloss
  definitionEn: string             // kid-friendly, one sentence
  definitionZh: string             // kid-friendly Chinese, one sentence
  examples: { en: string; zh: string }[]   // stored as a JSON column
  image: string | null             // <origin>/v1/images/word-images/…; null until uploaded
  emoji?: string                   // transitional placeholder / fallback
  level: 1 | 2 | 3                 // Starters | Movers | Flyers
  tags: string[]                   // stored as a JSON column
  topicIds: string[]               // derived from active pack membership, never stored
}
```

- One row per headword; `text` is unique case-insensitively. `partOfSpeech` and the meanings are
  free text and may list several senses.
- `audioUrl` is removed. Pronunciation is synthesized from `text`.
- Future recorded audio can add `audioUrl?: string` without breaking existing records.
- v1 words are single words; phrases and sentences are Phase 3.

### 6.5 Topic & Pack Schema

```ts
Topic {
  id: string                       // immutable slug
  title: string                    // kid-facing category label
  titleZh: string
  icon: string
  description: string
  descriptionZh: string
  sortOrder: number
  createdAt: number
  updatedAt: number
  archivedAt: number | null
}

Pack {
  id: string                       // immutable slug
  title: string
  titleZh: string
  topicId: string
  wordIds: string[]                // derived from pack_words.position
  order: number                    // packs.sort_order; the API keeps this name
  createdAt: number
  updatedAt: number
  archivedAt: number | null
}
```

- `Topic.packIds` is not stored; a topic's packs are the rows whose `topicId` matches.
- There is no unlock rule column. Unlock is sequential completion, computed from the user's
  introductions (see §6.1 and §9).
- Ids are immutable and never reused. Display text is editable; removal is `archivedAt`, never a
  hard delete.
- `sortOrder` need not be unique; ordering is `(sortOrder, id)`.

### 6.6 Content Storage & Authoring

- Cloudflare D1 is authoritative for topics, packs, words, and pack membership. The SPA
  loads one bundle from the public `GET /v1/content` at boot and reads it through a
  data-access layer (`getWordsByTopic()`, `getPack()`, etc.); nothing is bundled as JSON.
- The data-access layer is abstracted so a future admin portal or CMS can manage content
  without changing UI code.
- Content updates ship as reviewed D1 migrations; the API's `ETag` and `contentVersion` make a
  stale cache detectable, and a content correction needs no app rebuild.
- **Authoring:** AI-assisted generation from a fixed prompt and the Cambridge allowlist,
  followed by full review by a Chinese-speaking English teacher. The reviewed rows are committed
  as migration SQL.
- **Validation** runs against the assembled D1 bundle. Structural rules always apply: unique
  ids, unique case-insensitive headwords, resolving references, non-empty bilingual fields,
  paired examples, levels 1–3, every served word in at least one pack, contiguous positions, and
  one live pack per word per topic.
  Editorial rules apply at `dataset = 'final'`: Cambridge allowlist, abstract/emotional coverage,
  first example containing the headword, forbidden IP terms. There are no fixed topic, pack, or
  word counts.
- **Admin portal (Mission 3):** a second front end at `wordsadmin.nioh.uk`, source
  `src/portal`, lets teachers and admins manage topics, packs, and words and own artwork approval.
  Feature 28 delivers the shell, the staff gate, and the admin read model. Feature 29 adds the
  first write surface — topics and packs can be created, edited, ordered, archived, and restored,
  with every accepted change live for children and atomic with the content-version bump that drives
  the public `ETag`. Feature 30 adds the word library and pack membership: a word is one shared
  master record that any number of packs reference, so an edit changes every appearance, and
  membership is replaced as a full ordered list (`1..N`) in one atomic batch. Words are never
  deleted or archived — removing a word from every pack hides it from children while it stays in
  the library. Word images (31) and artwork approval (32) follow. It is scoped in the
  [Mission 3 sprint](features/archive/mission-3/00-mission-3-sprint.md).

---

## 7. Progression, Motivation & Character System

### 7.0 Character Creation

- Triggered whenever a signed-in identity has no profile or character (first sign-in,
  or a profile that no longer exists — see §8.4).
- Fields: `characterName` (string), `avatar` (id from bundled `avatars[]`).
- `createdAt` is set at creation and is the origin of the dormancy clock.
- Re-customization (name, avatar) is available in Profile; it does not reset the clock.

### 7.1 Collection & Progress

- **Word Book:** every mastered word, illustrated, browseable, emotional. A tab of
  My Words.
- **Collection:** every word with status `learning` or `mastered`, countable and
  filterable. A tab of My Words.
- **Streaks:** a gentle counter.
  - A missed day pauses the streak.
  - Return within **7 days** and it continues.
  - After 7 days, the current streak ends and a new one starts; `bestStreak` is kept.
  - A Care Token can cover one missed day (§7.5).
- **Pack unlocks:** sequential by completion, as in §6.1 — the next pack opens when every word of
  the previous pack has been introduced to this user. Mastery counts do not gate packs.
- **Badges:** Mission 4 (§7.9).
- **Topic status:** None / Learning / Completed, with Completed earned by the topic exam (§7.8).
- **Character customization:** avatar re-selection in Profile. The stage name and
  progress bar are the growth layer; the buddy portrait does not change per stage.

### 7.2 Virtual Character

**Purpose:** the character grows stronger with word practice; inactivity makes it
sleep. This is the emotional anchor of the product.

**Derived state (not stored):**

```js
// Day counts are local calendar days, matching the streak (§8.5).
const daysSince = (from, now) => {
  const a = startOfLocalDay(from);
  const b = startOfLocalDay(now);
  return Math.round((b - a) / 86_400_000); // Math.round absorbs DST shifts
};

const anchor = Math.max(createdAt, lastPracticeAt, lastWakeAt ?? 0);
const effectiveDaysIdle = Math.max(0, daysSince(anchor, Date.now()) - frozenDays);
const vitality = clamp(100 - 15 * effectiveDaysIdle, 0, 100);
const state =
  effectiveDaysIdle >= 7 ? 'sleeping' :
  effectiveDaysIdle >= 4 ? 'sleepy'   : 'awake';
const stage = stageForXp(xp); // thresholds in config (§12)
```

Using elapsed 24-hour periods instead would make a child who practices at 23:00 and
returns at 08:00 two days later look one day idle, while the streak counted two. Both
use local calendar days.

**Stored facts on the profile:**

```
characterName
avatar
xp
createdAt
lastPracticeAt
lastWakeAt
frozenDays
careTokens
sessionsSinceLastToken   // 0–5
completedSessions
streakCount
bestStreak
lastStreakDate           // local date key, e.g. '2026-10-21'
lastMonthlyReviewAt      // timestamp | null
currentTopicId
locale                   // 'en' | 'zh'
```

No stored `characterStage` or `vitality`.

**Growth model: XP drives stage; stage is the visible growth.**

- XP is a cumulative counter, earned from learning quality. It is not surfaced as a raw
  number; it appears only as stage progress.
- Stage thresholds: `Egg (0) → Hatchling (50) → Juvenile (300) → Adult (900) →
  Legendary (2000)`.
- No separate level system. Between stages, the child sees a filling progress bar.
- The chosen avatar is the character's identity; stage is a growth layer on top of it.
  Each stage currently shows the same bundled portrait because no stage art exists.

**XP sources (quality over frequency):**

| Action | XP | Rationale |
|---|---|---|
| Correct answer, first try | +2 | Rewards getting it right, not tapping |
| Correct after a hint/retry | +1 | Still progress, less reward |
| Word reaches `mastered` (first time only) | +10 | The real milestone |
| Completing a session | +5 | Keeps short sessions worthwhile |
| Opening the app / browsing / changing profile settings | 0 | Prevents idle farming |

Wrong answers cost nothing. Re-mastering a demoted word does not award the +10 again;
`Progress.masteryXpAwarded` prevents farming.

**Sleep rules (computed on app open, no server job):**

- The dormancy clock is anchored at `createdAt`, `lastPracticeAt`, or `lastWakeAt`,
  whichever is latest, minus any frozen days.
- **Activity means completing a session.** Opening the app, browsing, or changing
  profile changes do not reset `lastPracticeAt` or earn XP.
- Completing a session resets `lastPracticeAt`, restores vitality, clears `frozenDays`,
  and updates the streak.
- Day 4–5: the character shows a **sleepy** warning in-app.
- Day 7+: the character is **asleep / hibernating** (never dead).
- It can be revived by completing one short practice session (free) or by spending
  1 Care Token on a quick wake.
- No notifications; warnings are in-app only.

### 7.3 My Words (Collection + Word Book)

**Purpose:** show how much the child has earned.

- **Collection tab:** every word with status `learning` or `mastered` (`new` excluded).
  - Total count ("You've collected 47 words!")
  - Breakdown by topic/pack
  - Status counts: `learning` vs `mastered`
  - Filters: topic, status, recently learned
  - Per-word strength as a simple bar (not a number)
- **Word Book tab:** mastered-only, illustrated, browseable, emotional.
- **Word Detail:** word, IPA, tap-to-hear, image, meaning and definition in **both
  English and Chinese** regardless of UI language, example EN + ZH, strength bar,
  status badge.
- **Learned rule:** a word leaves `new` on its **first exercise attempt in a session
  that completes** — right, wrong, or revealed. Merely seeing the introduction card
  does not earn it, and an abandoned session commits nothing.
- **Demotion:** a demoted word stays in Collection, moves from the mastered tally to the
  learning tally, and leaves the Word Book. The total collected count does not decrease.
- No word is ever removed once earned.

### 7.4 Monthly Review

**Purpose:** a scheduled, comprehensive review of learned words, separate from the
daily spaced-repetition queue.

- **Trigger:** due when **at least 28 days** have passed since `lastMonthlyReviewAt`
  **and** at least 5 words are learned. If no review has ever run, the clock starts at
  the `firstSeenAt` of the **fifth learned word**, derived from `Progress` (no extra
  stored field). Not blocking; offered as a prominent card on Home.
- **Scope:** up to **20** learned words. If 5–19 words are learned, review all.
  If ≥20, select:
  1. Lowest `strength` first.
  2. Then oldest `lastSeenAt`.
  3. Add up to 3 high-strength confirmations (strength ≥ 0.8) not already selected.
  4. Fill any remainder from the oldest `lastSeenAt`.
- **Format:** reuses the five practice modes. Same encouraging tone.
- **Outcome:**
  - Each word's `strength` is updated using SM-2-lite (§9).
  - Words dropping below `strength < 0.5` are demoted (§7.6).
  - Words passing cleanly have `nextReviewAt` pushed out.
  - Summary: "You reviewed 20 words. 16 still strong, 4 want another visit."
- **Storage:** `lastMonthlyReviewAt`.
- **Session accounting:** completing a Monthly Review counts as a completed session — the same
  answer XP rules and the +5 completion bonus apply, and it updates `lastPracticeAt`, the streak,
  and the Care Token cadence. Abandoning it commits nothing.
- **Tone guardrail:** never say "you forgot X words." Use "X words want another visit."

### 7.5 Care Tokens

One token type, one currency, two spend options.

> **Care Tokens.**
>
> **Earning:** +1 Care Token per **5 completed sessions**. Cap: **3** held at any time.
> `sessionsSinceLastToken` counts 0–5. If the child is at the cap, the counter holds at
> 5 and grants the token as soon as one is spent.
>
> **Spending (two uses, same currency):**
> 1. **Freeze** — spend 1 while `state === 'awake' || 'sleepy'`. Covers **one day of
>    both** dormancy and streak:
>    - `frozenDays += 1`, extending the dormancy clock by one day.
>    - If the covered day is a missed day within the 7-day grace window,
>      `streakCount += 1` and `lastStreakDate` is set to the covered day.
>    - Not usable while sleeping; that is quick-wake's job.
> 2. **Quick wake** — spend 1 while sleeping. Sets `lastWakeAt = now` and clears
>    `frozenDays`. It does **not** change `lastPracticeAt`, XP, streak, session count,
>    monthly-review clock, or `completedSessions`.
>
> **Free revival:** completing one short practice session always revives a sleeping
> character at no token cost. Quick wake is a convenience, not a requirement.
>
> **Rationale:** both actions are "caring for the character." One currency, two choices,
> no double bookkeeping. The child learns a single resource.

### 7.6 Mastery & Decay

- **Mastered** at `strength >= 0.8` **and** `correctCount >= 3`.
- **Demoted** to `learning` at `strength < 0.5`.
- There is no `0.3` "needs practice" flag. A mastered word demotes before it could
  reach 0.3, and a learning word is already visibly learning.
- A demoted word remains in Collection (both statuses count); its badge changes from
  "mastered" to "learning again."
- Display rule: Collection shows `mastered` and `learning` counts separately; a demoted
  word moves from the mastered tally to the learning tally but does not reduce the total
  collected count.

### 7.7 Free Practice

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

### 7.8 Exam Mode and Topic Status

**Exam availability.** A topic exam is available only when **every distinct word in the topic
has been introduced** to the user (all packs unlocked, including the final pack's words). The
exam targets the current topic; its state is per topic and resumes across sittings and topic
switches.

**Coverage and parts.** The exam covers **every word in the topic**, spelling only. Words are
ordered deterministically by pack order and pack position, deduplicated by word id, and split
into parts of **fewer than 50 words**, as evenly as possible (for example 60 → 30 + 30). Parts
are taken in order. A passed part stays passed; a reload resumes at the next unpassed part.

**Attempt.** The child types the spelling once, with no letter tiles, hints or reveal. Any wrong
submission fails the part immediately. The fail screen shows the missed word and its correct
spelling, then offers Retake; the part restarts from its first word, while earlier parts stay
passed. The server compares the answer and stores only the pass/fail result and the missed word
id, never the typed spelling.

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

### 7.9 Badges and Achievements

- **Twenty badges**, built on the progression facts the app already records. There is no badge
  currency, no second level system, and no `achievements` table.
- **Fifteen medals** in five categories with bronze / silver / gold tiers:
  - Collection: 10 / 50 / 100 words learned (cumulative `word.learned`).
  - Mastery: 1 / 10 / 50 words mastered (cumulative `word.mastered`).
  - Streak: 3 / 7 / 30 best streak days.
  - Sessions: 10 / 50 / 100 completed sessions.
  - Reviews: 1 / 5 / 12 completed Monthly Reviews.
- **Five trophies**, one per current topic, earned when that topic is Completed. A future topic
  adds a trophy; it never re-locks an earned one. A completed topic keeps its trophy if the topic
  is later archived.
- **Derived, not stored.** A pure evaluator reads monotonic facts; no earned dates or seen state
  are kept, so a badge cannot un-earn. "Latest" is a presentation choice (highest unlocked tier),
  not a chronology.
- **Surfaces:** the full catalogue lives on a dedicated Badges page, reached from the link beside
  the Profile title. Session and exam summaries show badges newly earned by that result; Home has
  no badge card.

### 7.10 Dictation

- **Entry:** a fourth Practice hub card directly after Daily session. It is disabled with a
  reason when the current topic has no learned word (a progress row) or the device has no English
  speech voice.
- **Run:** up to **30 distinct learned words** from the current topic, chosen at random on every
  run; all of them when the pool is smaller. Each word is read **three times** with a short pause,
  then a **5-second** writing window; the run advances automatically, and **Next word** skips only
  the remaining window. There is no replay, and the spelling is never shown. The visible clue
  follows the chosen difficulty: **Beginner** (the default) shows the authored image (or its emoji)
  and the Chinese meaning; **Intermediate** shows the picture only; **Expert** shows neither. The
  English spelling, phonetic and definitions are never rendered.
- **Difficulty:** chosen on the landing before **Start** from a three-option radio group
  (Beginner / Intermediate / Expert). The choice is captured for that run, is not remembered across
  runs and is not stored in the record; the review screens are unchanged.
- **Assessment only:** dictation writes no progress, XP, streak, completed-session count, Care
  Token cadence or badge fact. Its only output is a dictation record.
- **Photo:** a photo of the paper is **required** after the last word. The browser normalises it
  (longest edge 1600px, JPEG) and uploads it with the exact ordered word list. The photo is private:
  the owner and staff may read it, and it is never publicly addressable.
- **Record:** one row per completed run, keyed by a client-generated id, with a frozen topic title
  and `{wordId, text}` snapshot. A repeated save with the same id returns the same record.
- **Speech:** dictation autoplays speech; the Start tap is the user gesture. This is the one
  deliberate exception to the tap-to-hear/no-autoplay rule.

### 7.11 Dictation Review

- **Child and parent:** Profile links to **Dictations**. The list is newest first, 20 per page
  with **Load more**, showing the date, the topic title in the UI language, the word count and a
  private-photo thumbnail. A detail shows the ordered word snapshot beside the photo and offers
  **Delete this dictation**. The owner's delete removes the row first, then the R2 object
  best-effort; the operator prefix cleanup is the backstop. An empty history points to the Practice
  hub.
- **Staff:** the admin portal gains a read-only **Dictations** section. Search a child by character
  name (at least two characters), open the child's list and a record with its photo. Only teachers
  and admins may read; a signed-in `user` is refused and anonymous is unauthenticated. Staff
  cannot delete; owner deletion is the only per-record delete.
- **Interim access scope:** any teacher or admin can read any child's dictations. There is no class
  scoping because classes do not exist; this is a recorded privacy decision to narrow when Class
  Mode or a parent dashboard lands.
- **Photo delivery:** the bucket has no public address. The app and portal fetch the bytes with the
  bearer token and render an object URL that is revoked on unmount. The photo response carries
  `Cache-Control: private, no-store`, the stored content type, `Content-Disposition: inline`, and
  `X-Content-Type-Options: nosniff`. A record id owned by another user answers `404`, never `403`.

### 7.12 Timed Challenge

- **Entry:** a fifth Practice hub card directly after Dictation, before Free Practice. It is
  disabled with a reason when the profile has no learned word across any topic or the device has no
  English speech voice. Routes: `#/session/challenge` (rules and Start), `/run` (the timed run),
  `/summary` (result, save state and Done), and `#/challenges` (the history, opened from a
  **Challenges** card on Profile).
- **Pool:** every learned word across all topics (a progress row), joined to live content,
  de-duplicated by id. The queue serves a shuffled cycle without repeats until exhausted, then
  reshuffles; a one-word pool repeats that word.
- **Run:** Start sets a 60-second wall-clock deadline. Each word shows its image (or emoji/📘) and
  Chinese meaning and is read once with the app's English voice; the English spelling is never
  shown before the answer. The child types the spelling: trimmed and case-insensitive, with an
  empty submit doing nothing. A correct answer adds 10 seconds, a wrong one subtracts 5 (no cap),
  the counts increment, and feedback shows the outcome and the correct spelling for about 1.5
  seconds while the next word loads and the clock runs. The run ends when the deadline is reached;
  a submit racing the end is ignored. A TTS failure is non-fatal and never replayed.
- **Accounting:** a normal practice session with `kind = 'challenge'`. Each appearance is one
  attempt for the standard scheduler; +2 XP per correct spelling, the normal +5 completion bonus
  and the one-off +10 mastery bonus still apply; the standard profile commit updates XP,
  `lastPracticeAt`, completed sessions, streak and Care Token cadence, and the standard metrics
  feed badges. It never introduces a word, changes the topic or unlocks a pack. Every completed run
  with at least one submitted answer counts fully, with no daily limit. A timeout with zero
  submitted answers saves a history row only — no profile, progress or metric change. Leaving
  mid-run discards the run.
- **History:** the owner's `challenge_sessions` rows, newest first, 20 per page with **Load more**:
  date, correct count, incorrect count, time played and XP earned. Only counts and times are
  stored — no words or typed answers. History cascades with the account; there is no staff read
  and no per-record delete.

---

## 8. Technical Architecture

Mission 2 moved content and learner data from the browser to Cloudflare D1 behind a
Worker API, and made the app online-required. The SPA is a thin client: it renders what
the API returns and commits finished sessions back to it. See the
[Mission 2 sprint](features/archive/mission-2/00-mission-2-sprint.md) and features 22–24.

### 8.1 Stack

| Layer | Choice |
|-------|--------|
| App type | PWA (installable, online-only) |
| Framework | React 19 + Vite 8 + TypeScript + Tailwind CSS 4 (promoted from `figma/`) |
| Storage | Cloudflare D1 behind the Worker API; the browser keeps only the session, outbox, and device flags |
| Content | D1, served as one bundle by `GET /v1/content` |
| Pronunciation | **Web Speech API** + IPA fallback |
| Routing | Hash routes (`#/home`, `#/practice`, …) |
| Hosting | Cloudflare Pages (app) + Cloudflare Workers (API) |
| Sync | Server-side; one profile per Entra `oid` |
| Backend | Hono Worker on Cloudflare Workers |

### 8.2 Storage Rules

- **D1 is authoritative** for content and user data. The browser is not a progress
  store.
- localStorage holds only the Entra session, the pending-session outbox, and device
  flags (install status, speech availability, last boot). The locale lives on the
  profile.
- **Do not** use IndexedDB, Dexie, SQLite, or WA-SQLite for live progress. The only
  IndexedDB access is the one-time Mission 1 import (feature 27), which reads
  `WordsWizardDB`, posts it to `POST /v1/me/import`, and deletes the database only
  after a successful import or an explicit discard.
- Every authenticated request carries the Entra access token. The Worker derives the
  `oid` from the validated token and never trusts a client-supplied user id.

### 8.3 Data Model

| Group | Tables |
|---|---|
| Content | `topics`, `packs`, `words`, `pack_words`, `avatars`, `avatar_stages`, `content_meta` |
| User | `users`, `profiles`, `progress`, `pack_introductions`, `sessions`, `session_metrics`, `metrics`, `metric_events`, `topic_exam_progress`, `exam_attempts`, `dictation_sessions`, `challenge_sessions` |

`users.oid` is the Entra object id and the only user key. Every user-owned table
declares `ON DELETE cascade` to `users(oid)`. `profiles` has one row per user;
`progress` has one row per `(user_id, word_id)`; `pack_introductions` has one row per
`(user_id, pack_id, word_id)` and drives pack unlock.

`dictation_sessions` has one row per completed handwriting run, keyed by a client-generated id:
the frozen topic titles, the ordered `{ wordId, text }` snapshot, the private R2 `photo_key` and
its detected `photo_type` and `photo_bytes`. It cascades from `users.oid`; the photo object lives
outside D1 and is removed by the operator procedure.

`challenge_sessions` has one row per completed timed challenge, keyed by the session id, with the
correct/incorrect counts, elapsed duration and start/finish timestamps. It cascades from
`users.oid` and stores no words or typed answers.

`sessions.kind` is `daily`, `monthly`, `free`, or `challenge`. `topic_exam_progress` has one row per
`(user_id, topic_id)`: `passed_parts`, `part_count`, `content_version`, `attempts`,
`last_attempt_at`, `completed_at` (sticky) and `updated_at`. `exam_attempts` has one row per
submitted part keyed by `(user_id, attempt_id)`, recording the topic, part index, pass flag and
missed word id for idempotency; **the typed spelling is never stored**. Badges are derived from
the existing counters and add no table.

**Identity facts** are copied from the verified access token on every authenticated
request and are never writable from a request body:

- `users.email` is nullable. It is the `email` claim, else `preferred_username`; a
  token with neither stores nothing, and a later token without one never clears a
  stored address.
- `profiles.role` is `user`, `teacher`, or `admin`, default `user`, with a database
  check constraint. The token's `roles` claim maps `admin > teacher > user`; an
  absent, malformed, or unknown claim means `user`. The token is authoritative, so a
  removed role downgrades on the next fresh token.
- `profiles.user_avatar_key` is a nullable R2 object key shaped
  `avatars/<oid>/<uuid>.<ext>`. The photo is the user's own upload, distinct from the
  buddy id in `profiles.avatar`.

**Profile facts** (v0.2 fields, keyed by `users.oid`):

```ts
Profile {
  userId: string                // users.oid
  name: string
  characterName: string
  avatar: string
  currentTopicId: string | null // null until the topic picker completes
  xp: number
  createdAt: number
  lastPracticeAt: number        // set to createdAt at character creation
  lastWakeAt: number | null
  frozenDays: number
  careTokens: number
  sessionsSinceLastToken: number
  completedSessions: number
  streakCount: number
  bestStreak: number
  lastStreakDate: string | null
  lastMonthlyReviewAt: number | null
  locale: 'en' | 'zh'
  role: 'user' | 'teacher' | 'admin'  // token-derived; default 'user'
  userAvatarKey: string | null        // R2 key; null until a photo is uploaded
}
```

**Progress record** is the v0.2 shape with `userId` in place of `profileId`:

```ts
Progress {
  userId: string
  wordId: string
  status: 'new' | 'learning' | 'mastered'
  strength: number          // 0–1, drives spacing
  nextReviewAt: number      // timestamp
  correctCount: number
  wrongCount: number
  firstSeenAt: number
  lastSeenAt: number
  masteryXpAwarded: boolean // prevents re-awarding the +10 mastery XP
}
```

`sessions`, `session_metrics`, `metrics`, and `metric_events` carry session history and
the per-user counters used by badges and server-side rules. The API computes them; the
client does not write an `oid` of its own, and there is no diagnostics view.

**Legacy import** (feature 27) merges Mission 1 IndexedDB rows into these tables and is
never additive:

- **Progress** — the row with the higher status rank (`new < learning < mastered`) wins;
  equal rank breaks on higher `strength`, then earlier `nextReviewAt`, then the cloud
  row. The winner is written whole, and `masteryXpAwarded` is `incoming OR cloud`.
- **Profile counters** — `xp`, session and streak counters, care tokens, and frozen days
  take the larger value; `lastPracticeAt`, `lastWakeAt`, and `lastMonthlyReviewAt` take
  the later timestamp; `lastStreakDate` takes the lexicographically later date. Identity
  fields (`name`, `characterName`, `avatar`, `currentTopicId`, `locale`, `createdAt`,
  `role`, `userAvatarKey`) are never imported.
- **Metrics** — `value` takes the larger of the two.

The same payload can therefore be replayed without changing a row. Unknown word ids and
metric names are skipped and counted, not failed.

The Profile screen edits `Profile.locale`, `Profile.characterName`, and
`Profile.avatar`, and can upload or remove the photo behind
`Profile.userAvatarKey` (JPEG/PNG/WebP, 2 MiB, stored in R2). `role` and `email` are
server-owned and are not displayed. Install-prompt dismissal is per-session UI state
and is not persisted.

**Browser state (not progress):** `localStorage` holds the Entra session, the unsent
session outbox, and device flags such as `installed`, `speechAvailable`, and
`lastBootAt`. Sign-out clears all three.

### 8.4 Startup

After sign-in, the app calls `GET /v1/me`.

- **Profile present:** normal flow. Boot drains the pending-session outbox before reads.
- **Profile absent:** route to Character Creation. The same copy covers first sign-in
  and a profile that no longer exists ("Let's make a new friend!").
- **API unreachable or `401`:** show the retry surface or return to sign-in. A `401`
  never falls through to Character Creation. There is no local fallback.
- A light post-session check re-reads `/v1/me`; if the profile is gone, show the
  graceful recovery entry point rather than a blank or broken screen.

### 8.5 Persistence & Data Safety (Online)

- **D1 is the source of truth** for content and progress. A device holds no progress
  and cannot drift from the server.
- The session commit is idempotent by session id. If the request fails, the finished
  session goes into the local outbox and is replayed on the next boot; the outbox is
  cleared when it is applied or when the user signs out.
- A browser kill or cleared storage loses only the session in progress and the outbox;
  it does not lose committed progress.
- **Mission 1 upgrade:** on the first boot of the new version after sign-in, the app reads
  the legacy `WordsWizardDB` and imports it automatically, then deletes it. A failed
  import leaves the database untouched and retries on the next boot; Profile carries a
  fallback card with Retry and Discard. Nothing is deleted before a successful import or
  an explicit discard.
- The install prompt remains a strong onboarding step, but installation is not a
  durability requirement: the profile follows the Entra account.
- Clock tampering and timezone changes are accepted: the client computes local day
  boundaries from the device clock.
- There is no in-app JSON export or diagnostics view (feature 38). The API remains the
  source of record; import is Phase 3.

### 8.6 Platform Notes

- **iPad Safari / installed PWA:** primary target. Online required. Web Speech voices
  vary by device; use tap-to-hear and IPA fallback.
- **Edge (desktop/Android):** primary development and debugging target.
- **No offline mode on any platform.** A missing network shows the retry surface, not
  cached progress.

### 8.7 App Shell & Service Worker

- Precache the app shell only: built JS/CSS/HTML, locales, manifest, and icons. Content
  comes from `/v1/content` and is never precached.
- Avatar art is cache-first at runtime; word images are cache-first with a bounded cache,
  whether served from `/v1/images/` or an older R2 URL. API responses are never cached by the
  service worker.
- A new service worker **does not** silently `skipWaiting`; the app shows "A new pack is
  ready!" and refreshes on confirmation.
- Content updates are server-side: a new `contentVersion` and `ETag` make a stale cache
  detectable without an app rebuild. The app still needs the network to read it.

### 8.8 Internationalization

- UI strings live in `locales/en.json` and `locales/zh.json`. A test asserts key
  completeness between the two files.
- Default locale: `navigator.language` starting with `zh` → `zh`; otherwise `en`.
  Stored per profile and editable in Profile.
- Word content uses `definitionEn` / `definitionZh` and paired examples. The
  introduction card and Word Detail show both language versions of the meaning and
  definition; the example follows the UI language, and Word Detail shows both example
  languages.
- **Bilingual meaning rule:** meaning and definition are never hidden by the UI
  language. This applies to the learning card and Word Detail (feature 20), replacing
  feature 19's English-only detail rule.
- Audio: English words use an English voice; Chinese UI read-aloud uses a Chinese voice.
- Chinese font: system CJK fallback stack; do not bundle a font in v1.

### 8.9 Hosting & Deployment

- **Cloudflare Pages** serves the child SPA at `words.nioh.uk` from `src/dist/` and the
  admin portal at `wordsadmin.nioh.uk` from `src/dist-portal/` — two Pages projects, one per
  app. **Cloudflare Workers Builds** deploys the API to `wordsapi.nioh.uk`; the Worker serves
  both front ends.
- All three are connected to the GitHub repository through Cloudflare's Git integration; a
  push to `master` builds and deploys. There is no deploy workflow and no Cloudflare
  deploy token in GitHub Actions.
- The admin portal reuses the child app's Entra registration. Both origins are listed in the
  Worker's `ALLOWED_ORIGINS`, and the Worker gates every `/v1/admin` route on the token's
  `roles` claim: anonymous is `401`, a signed-in `user` is `403 forbidden`, and only `teacher`
  or `admin` proceeds. The portal's Access Denied screen is presentation, not enforcement.
- The Worker deploy command applies pending D1 migrations before `wrangler deploy`, so
  production cannot run ahead of its schema.
- Hash routing means every route is a fragment (`#/home`), so `index.html` is the only
  document the server returns. No SPA rewrite or `_redirects` file is used; a missing
  file is a real 404.
- `_headers` (shipped from `src/public/`) carries the cache policy: hashed `assets/*`
  immutable for a year, artwork and icons for 7 days, locale JSON for 1 hour, and
  `index.html`, the service worker, and the manifest `no-cache`.
- **CI (GitHub Actions)** runs on pull requests to `develop`: frozen install, typecheck,
  tests, both builds (`build` and `build:portal`), and dist check. A separate gated job runs the
  remote D1 tier when the `WORDS_TEST_*` secrets exist; it never uses production credentials.
- Rollback is a Cloudflare deployment rollback for either project. Database migrations
  are forward-only; fix a bad migration with a new one.
- The `words.nioh.uk` and `wordsapi.nioh.uk` custom domains are attached in Cloudflare
  with automatic TLS. Setup is recorded in [operations.md](operations.md).

---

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

**Daily session builder:**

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
- Mode assignment: the spelling builder for each new or repeat entry, then one random
  non-spelling mode per word in a shuffled comprehensive block; deterministic per
  session. The result aggregates both attempts under the word's single row.

**Monthly Review builder:** separate; up to 20 learned words, selected per §7.4.

**Free Practice builder:** one unlocked pack of the current topic, introduced words only, in pack
order, capped at 40, rotating all five modes. It applies the same scheduler deltas and completion
accounting as a daily session, and creates no new progress row.

**Exam Mode:** spelling-only, one clean typed attempt per word, and **no scheduler updates at all**.
Exam answers neither raise nor lower strength; the exam records only part pass state, topic
completion and its metrics.

---

## 10. Accessibility & Age-Appropriateness

- Large touch targets; clear fonts; high contrast; works on tablets.
- **Read-aloud everywhere:** UI text and word audio use Web Speech, with Chinese and
  English voices.
- IPA is shown whenever audio is unavailable.
- Semantic HTML and labels remain the fallback for screen readers when no voice exists.
- Minimal reading-heavy screens; lean on image, audio, and interaction.
- Short sessions; no punishing default timers.
- Encouraging tone throughout; never punitive language.
- Bilingual UI reduces comprehension barriers.
- Animations respect `prefers-reduced-motion`.

---

## 11. Facilitator (Parent/Teacher) Features

The app is child-facing. There is no facilitator panel, JSON export, or diagnostics view;
feature 38 removed the export and diagnostics cards. Data access and deletion follow the
operator procedure in [privacy.md](privacy.md) and [operations.md](operations.md).

**Phase 2:**
- Tricky Words view for the child.

**Phase 3:**
- Focus list, mute/skip a word, custom words, import.

No parent accounts, remote dashboard, or notifications in v1.

---

## 12. Extensibility & Configuration

- Practice modes are **pluggable exercise modules**.
- The content model supports future phrases/sentences (`examples`, `tags`,
  `partOfSpeech`, paired translations).
- Progress data is separated from UI so new features reuse it.
- Topic/pack groupings live in data, not code.
- **Built-in avatars live in bundled data (`avatars[]`), not code.**
- Storage is accessed through a `ProgressProvider` interface; the API provider is one
  implementation, so transport changes do not touch screen code.
- All tunables live in a single config module:

```ts
export const config = {
  xp: { firstTry: 2, afterHint: 1, mastered: 10, sessionComplete: 5 },
  stages: [
    { id: 'egg', minXp: 0 },
    { id: 'hatchling', minXp: 50 },
    { id: 'juvenile', minXp: 300 },
    { id: 'adult', minXp: 900 },
    { id: 'legendary', minXp: 2000 },
  ],
  dormancy: { sleepyDay: 4, sleepDay: 7, vitalityPerDay: 15 },
  streak: { graceDays: 7, tokenCoversDays: 1 },
  careTokens: { sessionsPerToken: 5, cap: 3 },
  session: {
    newWords: 5,
    newWordModes: ['spellingBuilder'],
    secondsPerScreen: 25,
  },
  scheduler: {
    correctDelta: 0.2,
    wrongDelta: -0.3,
    masteredStrength: 0.8,
    masteredCorrect: 3,
    demoteStrength: 0.5,
    intervals: [1, 2, 4, 7, 14, 30],
  },
  monthlyReview: {
    intervalDays: 28,
    minLearned: 5,
    cap: 20,
    highStrengthConfirmations: 3,
  },
  speech: { rate: 0.85, pitch: 1.0 },
};
```

---

## 13. Phased Delivery

| Phase | Scope |
|-------|-------|
| **MVP** | Character creation gate; strong install prompt; topics and day-sized packs with no fixed counts; bilingual content and UI; all 5 practice modes; per-pack word introductions; escalating hints; Collection + Word Book tabs; streaks with 7-day grace; derived character with XP/stage and sleep/wake; Care Tokens (freeze and quick wake); SM-2-lite and daily session builder; Monthly Review (28 days, cap 20); D1 content and user storage; Web Speech + IPA fallback; word images (R2 URL) with emoji fallback and 8 buddy portraits; per-user metrics for badges; Cloudflare Pages and Worker hosting; hash routing; Vitest domain, model, database, and host tiers. |
| **Mission 4** | Free Practice (feature 34), Exam Mode (35), Topic Status (36), and Badges (37) per this amendment. |
| **Mission 5** | Session and Home defects (39–40), pack validation (41), paper dictation with its review (42–43), and Free Practice word lists (44) per this amendment. |
| **Mission 6** | Random Free Practice (45), quiz word images (46), Free Practice word icons (47), and dictation picture/meaning clues (48) per this amendment. |
| **Mission 7** | Numbered dictation word lists (49), full-screen dictation photos (50), thirty words and five seconds (51), dictation difficulty levels (52), and the timed challenge (53) per this amendment. |
| **Phase 2** | Tricky Words; additional topics/packs; richer stage animations; spaced-repetition refinements; notification-free reminders. |
| **Phase 3** | Facilitator panel (focus list, custom words, import); story mode; timed challenges; speaking practice; phrases and sentences; native packaging. |
| **Future** | Co-op/team mode; parent/teacher reporting over the Mission 3 admin portal. |

---

## 14. Decision Log (resolves v0.1 §14)

| # | Question | Resolution |
|---|---|---|
| 1 | Character stakes | Sleep + free revival; never dead. |
| 2 | Care Token cadence | +1 per 5 completed sessions, cap 3; freeze and quick wake. |
| 3 | Session length | 5 new words (intro + spelling) + one comprehensive exercise per word = 5 unique words / 15 screens, about 10 min. The daily review block is withdrawn. Supersedes feature 18's 10-new / 65-screen shape in feature 20. |
| 4 | Word audio | Web Speech API + IPA fallback; no bundled audio. |
| 5 | Topic count | Superseded by decision 18: topics are the starter word list's categories, and packs have no fixed size or count. |
| 6 | ESL support | Bilingual EN + 中文, full UI and content; toggle; zh default on zh-CN. |
| 7 | iPad onboarding | Strong, repeated install prompt; never a hard gate. |
| 8 | Never-practiced dormancy | In-app only; no notifications. |
| 9 | Avatar set and stage art | 8 buddy portraits (filename = character name); each stage maps to the portrait. Replaced the 3 × 5 stage set in feature 19; Radahn and Warden added 2026-10-27. |
| 10 | XP tuning | First-try 2, hint 1, mastery 10, session 5; 50/300/900/2000. |
| 11 | Monthly Review cadence | Rolling 28 days; ≥5 learned; cap 20. |
| 12 | Mastery demotion | Strength < 0.5. |
| 13 | Repository visibility | Child-facing; no facilitator UI. |
| 14 | Multi-profile | One profile per Entra identity; no profile switcher. `users.oid` is the key. |
| 15 | Streak reset | 7-day grace; token covers one missed day; best streak kept. |
| 16 | Word Detail language | Meaning and definition appear in both English and Chinese; surrounding labels follow the UI language. Feature 20 reverses feature 19's English-only detail. |
| 17 | Daily word limit | One five-word set introduced per local day **per pack**; after it commits, the same five can be practised again until midnight, but no new words from that pack. A pack larger than five continues on later days. Feature 20; per-pack scope in decision 18. |
| 18 | Vocabulary model (Mission 2, 2026-10-29) | Four D1 tables (`topics`, `packs`, `words`, `pack_words`); one row per headword; a word may belong to packs of several topics and is introduced anew per pack; sequential pack unlock when the previous pack is fully introduced; soft delete via `archivedAt`; no fixed counts; `image` is a URL (R2 later) with `emoji` fallback. Replaces the bundled JSON and 20-slot shape. |
| 19 | Identity (Mission 2, 2026-10-29; amended 2026-11-05, 2026-11-06) | Microsoft Entra ID SPA registration with authorization code + PKCE and no client secret. The `oid` is the only user key. The token-derived email and app role are now stored (`users.email`, `profiles.role`), and a user-uploaded photo is stored in R2 behind `profiles.user_avatar_key`; the Entra display name is still not stored. Role authorised nothing until Mission 3; from feature 28 it gates every `/v1/admin` route. |
| 20 | Online-only (Mission 2, 2026-10-30) | No offline practice, cached content fallback, or guest profile. A failed API call shows retry. Installation remains a prompt, not a durability gate. |
| 21 | API (Mission 2, 2026-10-29) | Hono Worker; bearer token validated against the tenant JWKS; CORS allowlist; versioned content with `ETag`; idempotent session commit; one D1 batch per commit. |
| 22 | Deployment (Mission 2, 2026-10-30) | Cloudflare Git integration for Pages and Workers Builds. The Worker deploy applies migrations first. CI checks but never deploys, and the remote D1 job uses only `WORDS_TEST_*` credentials. |
| 23 | Admin portal foundation (Mission 3, 2026-11-06) | A second Cloudflare Pages app at `wordsadmin.nioh.uk` (source `src/portal`, output `src/dist-portal`) reuses the child app's Entra registration. The Worker enforces `teacher`/`admin` from the verified token's `roles` claim on every `/v1/admin` route before any handler body (`401` anonymous, `403 forbidden` for a signed-in `user`); `profiles.role` is not consulted. `GET /v1/admin/content` returns a `no-store` snapshot that includes archived rows and words in no pack; `GET /v1/admin/access` returns the caller's role. |
| 24 | Admin write model (Mission 3, 2026-11-06) | Topics and packs are created, edited, ordered, archived, and restored through `/v1/admin` routes. Ids are server-generated (`slugify(title)`; packs `<topicId>-<n>`) and immutable; a collision suffixes `-2`, `-3`, … across live and archived rows. The body is parsed against an allowlist before any database access. A request may send `If-Match: "<contentVersion>"`; a stale version is `409 conflict`. The change is validated against the shared validator in memory before writing — structural errors are `422` with an `issues` array, and `topic-no-packs`/`pack-no-words` are warnings because editing is incremental. The row write and the `content_version` bump share one `db.batch`, so the public `ETag` changes exactly when content does; a rejected or no-op change bumps nothing. Archive is soft and idempotent, and an archived row refuses edits (`409 archived`). Ordering is a full permutation of the live ids renumbered 1..N. |
| 25 | Word library and membership (Mission 3, 2026-11-06) | Words are master records shared by every pack: `POST /v1/admin/words` (optional `packId` places the word in that pack in the same atomic batch) and `PATCH /v1/admin/words/:id` (rejects `id` and `image`). Word ids are `w-<slugify(headword)>`, suffixed on collision across live and archived rows and never reused. The headword is unique case-insensitively across all words including archived ones; a duplicate is `409 conflict` naming the colliding id, not a server error. Words are never deleted or archived — no such route exists — and a word in no live pack is omitted from `/v1/content` while remaining in the admin snapshot. `PUT /v1/admin/packs/:id/membership` takes the full ordered id list and replaces membership delete-then-insert at positions `1..N` in one atomic batch; duplicate ids, unknown or archived words, an archived pack or topic, and a list over 500 are rejected with nothing written. Every accepted change bumps the pack's `updated_at` and the content version; a no-op save bumps nothing. |
| 26 | Word images (Mission 3, 2026-11-06) | Word pictures live in a dedicated R2 bucket, `words-wizard-images` (`WORD_IMAGES`), separate from avatars. `POST /v1/admin/words/:id/image` takes multipart `file` (JPEG/PNG/WebP by magic bytes, ≤2 MiB), stores `word-images/<wordId>/<uuid>.<ext>`, sets `words.image` to `<request origin>/v1/images/<key>`, deletes the previous object after the row update, and bumps the content version; `DELETE` clears the field and removes the object (a no-op without one). `GET /v1/images/*` is public, validates the key shape before reading R2, and serves the stored type with a one-year immutable cache. Create and edit still reject `image`, so only these routes write it. The child app caches `/v1/images/` cache-first. |
| 27 | Free Practice (Mission 4, 2026-11-19) | The Practice nav opens a hub: Daily, Free Practice, Topic Exam. Free Practice selects **one unlocked pack of the current topic**, uses only its **introduced** words (no introductions, no daily-quota effect), rotates all five modes, caps at 40 words, and stores `sessions.kind = 'free'`. It counts fully: strength and next review, XP including +5 completion, streak, completed sessions and Care Token cadence. Home keeps a one-tap daily Practice button. |
| 28 | Exam Mode (Mission 4, 2026-11-19) | One exam per topic over **every topic word**, spelling only, gated on **every distinct word having an introduction** (all packs unlocked). Parts hold **fewer than 50 words**, balanced and deterministically ordered; parts are taken in order and resume server-side. **One clean typed attempt per word**, no tiles, hints or reveal; a wrong spelling fails the part, which restarts from its first word, while earlier parts stay passed. **Assessment only**: no progress, scheduling, XP, streak, completed sessions or Care Token change. Passing every part marks the topic Completed (sticky); retakes are allowed and keep it Completed. A completed topic survives content growth; an unfinished exam resets when the content version changes. State lives in `topic_exam_progress`/`exam_attempts`; typed answers are never stored. |
| 29 | Topic Status (Mission 4, 2026-11-19) | Topics are **None**, **Learning**, or **Completed**. None and Learning are derived from introductions; Completed is the exam's sticky `completed_at`. No status column or second table. The status appears on the topic picker and the hub exam card. |
| 30 | Badges (Mission 4, 2026-11-19) | **Twenty badges**: 15 medals (Collection 10/50/100, Mastery 1/10/50, Streak 3/7/30, Sessions 10/50/100, Reviews 1/5/12) plus **one trophy per topic** (currently five), earned when the topic is Completed. Derived from monotonic counters and sticky completion — **no achievements table, earned dates or badge currency**. Session and exam summaries show newly earned badges. Per-topic trophies mean content growth adds a trophy and never re-locks one. |
| 31 | Profile cleanup (Mission 4, 2026-11-23) | Settings is presented as **Profile** (the `#/settings` route and `settings.*` keys stay). **Export my data** and **Diagnostics** are removed with their implementation. Home's settings gear is replaced by a top-right photo/initial link, and the shared shell chip becomes the same link. worker.md gains a database-initialisation section. |
| 32 | Badges page (2026-11-24) | The full badge catalogue lives on a dedicated `#/badges` page, reached from the link beside the **Profile** title. Profile no longer embeds the shelf; Home has no badge card, and `NewBadgeStrip` stays on session and exam summaries. |

**Additional v0.3 decisions:**

- Stage and vitality are derived; no stored duplicates.
- Learned status begins on the first exercise attempt in a session that completes.
- Progress commits at session end; confirm-on-exit; an unsent commit waits in the local
  outbox; a browser kill before the session ends is accepted.
- All five practice modes ship.
- One My Words screen with Collection and Word Book tabs.
- Hash routing; Pages + Worker hosting.
- Per-user counters in D1; no telemetry.
- Vitest unit, model, database, host, and remote tiers; manual E2E.
- Flat bilingual word schema.
- Content is AI-assisted and teacher-reviewed.

---

## 15. Success Metrics (per-user)

There is no telemetry pipeline: counters live in D1 per `oid` and are shown only to the
signed-in user. Product decisions rely on moderated testing and observed evidence.

| Per-user counter | What it tells you |
|---|---|
| Session starts / completions / abandons | Loop completion and mid-session drop-off. |
| Install status and content version | Whether the device is current and running installed. |
| Words learned / mastered per week | Progression pace. |
| Stage-ups and days-to-stage | Whether the XP curve fits. |
| Collection and Word Book opens | Whether "seeing what you earned" motivates. |
| Monthly Reviews offered / completed | Checkpoint engagement. |
| Strength delta after Monthly Review | Whether the review catches decay in time. |
| Free practice sessions | Whether children revisit packs beyond the daily plan. |
| Exam parts passed / failed | Where the spelling gate bites, and how often a part is retried. |
| Topics completed | How many topics have been proved by exam. |
| Revivals (session vs quick wake) | Dormancy recovery rate. |
| Speech unavailable | Web Speech coverage on real devices. |

Badges are derived from these counters and topic completion; they add no stored metric of their
own.

**Not measurable in v1:** global install rate, retention cohorts, and class/teacher
reporting. There is no aggregate view across users.

---

## Appendix A — Screen Inventory & Navigation

### A.1 Screen list

| # | Screen | Purpose | Entry points | Phase |
|---|--------|---------|--------------|-------|
| 0 | **Sign-in** | Microsoft Entra sign-in | Boot; expired session | MVP |
| 1 | **Character Creation** | Name + avatar | No profile after sign-in | MVP |
| 2 | **Install Prompt** | Add to Home Screen | After creation; each boot until installed | MVP |
| 3 | **Topic Picker** | Choose a topic; shows None/Learning/Completed (Mission 4) | After install; Home "change topic" | MVP |
| 4 | **Home** | Hub: character, streak, today's session, cards | After setup / boot | MVP |
| 5 | **Session Intro** | Preview of today's session | Home "Practice" or the Practice hub | MVP |
| 6 | **Word Introduction** | Card: word, IPA, audio, image, bilingual meaning/example | Within session | MVP |
| 7 | **Practice Exercise** | One of the five exercise modules | Within session | MVP |
| 8 | **Feedback** | Encouraging overlay + hint | After each answer | MVP |
| 9 | **Session Summary** | XP, words practiced, stage progress, streak | End of session | MVP |
| 10 | **My Words — Collection** | Learned-word count, filters, per-word detail | Home card | MVP |
| 11 | **My Words — Word Book** | Illustrated, mastered-only, browseable | My Words tab | MVP |
| 12 | **Word Detail** | Word, IPA, audio, image, definitions, example, strength | Collection / Word Book | MVP |
| 13 | **Character Screen** | Avatar, stage, stage progress, vitality, Care Tokens | Home avatar tap | MVP |
| 14 | **Sleepy / Sleeping** | Gentle wake screen + how to wake | Auto when `state !== 'awake'` | MVP |
| 15 | **Monthly Review Intro** | "20 words want a visit" | Home card, when due | MVP |
| 16 | **Monthly Review Summary** | Strong vs needs-a-look counts | End of Monthly Review | MVP |
| 17 | **Profile** | Locale toggle, badge shelf, re-customize, sign out | Top-right profile link or sidebar mini-profile | MVP |
| 18 | **Tricky Words** | Auto-populated from mistakes | Home card or Profile | Phase 2 |
| 19 | **Facilitator Panel** | Focus list, custom words, import | Profile (gated) | Phase 3 |
| 20 | **Practice Hub** | Choose Daily session, Dictation, Timed challenge, Free Practice, or Topic Exam | Practice nav | Mission 4 |
| 21 | **Free Practice Picker** | Choose one unlocked pack of the current topic | Practice hub | Mission 4 |
| 22 | **Exam Part** | Typed spelling, one clean attempt per word | Practice hub / resume | Mission 4 |
| 23 | **Exam Summary** | Parts passed, topic status, newly earned badges | End of exam | Mission 4 |
| 24 | **Badges** | Medals by category and one trophy per topic | Link beside the Profile title | Mission 4 |
| 25 | **Dictation** | Instructions, clue level and Start; up to 30 learned words | Practice hub | Mission 5 |
| 26 | **Dictation Run** | Three readings, a 5-second countdown, Next; no spelling shown | Dictation | Mission 5 |
| 27 | **Dictation Summary** | Completion and the required photo | End of run | Mission 5 |
| 28 | **Dictations** | The owner's saved records, newest first, with Load more | Profile | Mission 5 |
| 29 | **Dictation Detail** | Ordered words beside the private photo; owner delete | Dictations | Mission 5 |
| 30 | **Staff Dictations** | Child search and read-only review of records and photos | Portal sidebar | Mission 5 |
| 31 | **Timed Challenge** | Rules (60s, +10/-5, read once) and Start | Practice hub | Mission 7 |
| 32 | **Challenge Run** | Clock, picture/meaning clue, typed spelling, feedback | Timed Challenge | Mission 7 |
| 33 | **Challenge Summary** | Correct/incorrect, time played, XP, newly earned badges, save state | End of run | Mission 7 |
| 34 | **Challenges** | The owner's challenge history, newest first, with Load more | Profile | Mission 7 |

There is no profile switcher in v1.

### A.2 Navigation model

```
Boot
 └─ signed in? ──no──> [0] Sign-in
                    │
                    └─yes─> GET /v1/me
                              ├─ profile? ──no──> [1] Character Creation ──> [2] Install Prompt
                              │                                      └──> [3] Topic Picker ──> [4] Home
                              └─yes─> [4] Home

#/home ──> #/topics
        ──> #/session/hub ──> #/session ──> #/session/intro ──> #/session/exercise ⇄ feedback
        │                                                        └──> #/session/summary ──> #/home
        ├──> #/session/free ──> #/session/free/:packId ──> exercise ⇄ feedback ──> summary
        ├──> #/session/dictation ──> #/session/dictation/run ──> #/session/dictation/summary
        ├──> #/session/challenge ──> #/session/challenge/run ──> #/session/challenge/summary
        ├──> #/dictations ──> #/dictations/:id
        ├──> #/challenges
        └──> #/session/exam ──> #/session/exam/part/:index ──> #/session/exam/summary
        ──> #/words?tab=collection | #/words?tab=wordbook ──> #/words/:wordId ──> back
        ──> #/character
        ──> #/review (when due) ──> #/review/summary
        ──> #/settings (Profile) ──> #/badges (from the title link)
        ──> #/settings ──> re-customize / locale / sign out
```

Hash routes only; no server rewrite. Signing out or a rejected token returns to `[0]`
Sign-in; it never falls through to Character Creation.

### A.3 Empty states

| Screen | Empty state | Copy | Behavior |
|--------|-------------|------|----------|
| Collection | 0 learned words | "Your word collection is waiting! Practice to add your first word." | CTA → start session |
| Collection | 1–4 words | "You've collected X words. Keep going!" | Show list |
| Word Book | 0 mastered | "Mastered words appear here." | CTA → session |
| Monthly Review | <5 learned | Card hidden | Do not offer |
| Monthly Review | 5–19 learned | "Time for a monthly check-in!" | Review all, cap 20 |
| Monthly Review | ≥20 learned | "Time for a monthly check-in!" | 20-word sample per §7.4 |
| Session | Today's five already learned | "Practice again" | Replay the same five words |
| Session | No new words left in the topic | "You're all caught up!" | CTA → My Words or change topic |
| Free Practice | No introduced words in the chosen pack | "Practise this pack in a daily session first." | Daily session CTA |
| Free Practice | No unlocked pack | "A daily session unlocks your first pack." | Daily session CTA |
| Topic Exam | Gate not met | "Learn every word in this topic to unlock the exam." | Show introduced / total; card disabled |
| Dictation | No learned word in the topic | "Learn some words in this topic first." | Card disabled with the reason |
| Dictation | No English speech voice | "This device has no English voice." | Card disabled with the reason |
| Dictations | No saved records | "No dictations yet. Start one from the Practice hub." | Link to the Practice hub |
| Challenges | No saved records | "No challenges yet. Start one from the Practice hub." | Link to the Practice hub |
| Badges | No badge unlocked | "Your first medal is one session away." | Badges page invites practice |
| Speech | No English voice | "Listen is unavailable on this device." | Show IPA; substitute a non-audio mode |
| Tricky Words (P2) | 0 | "No tricky words yet — nice!" | — |

### A.4 Modal / blocking rules

- **[0] Sign-in** — blocking; the app cannot load a profile without a token.
- **[1] Character Creation** — blocking; no way past without creating.
- **[2] Install Prompt** — prominent; dismissible once per session; re-shown each
  session until installed; never blocks practice.
- **[14] Sleepy / Sleeping** — overlay card on Home; does not block practice; the wake
  path is always visible.
- **Monthly Review** — never blocking; a card the child can ignore.
- **Mid-session exit** — confirmation; confirming discards the session.
