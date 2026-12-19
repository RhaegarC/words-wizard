# Mission 11 — Sprint Goal: "Whole packs, phrases, and a calmer screen"

> Status: **Mission 11 is complete.** Features 67–71 are done and archived beside this index.
> Depends on: Mission 10 (features 63–66) complete; the session engine and progression (07–09), the
> practice hub and Random Practice (34, 45, 62), daily tasks and their streak (59–60), words import
> and draft topics (61, 63), the shared spelling keyboard (54, 58, 65), the Profile tabs (64),
> dictation and its review (42–43), the timed challenge (53, 66) and badges (37, 57).
> Source of truth: [docs/prd/00-PRD.md](../../../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 11 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Make daily practice a whole admin-configured pack rather than a five-word slice, let headwords be
multi-word phrases throughout content, dictation and every practice mode, fit each practice screen
on one iPad-landscape screen without scrolling, and tidy the Home and Profile surfaces picked from
the backlog.

The mission is client, shared, Worker-validation and admin-portal work. **No migration, new table,
new Worker setting or secret is added.** Pack introductions and the session record keep their
existing shapes.

## What already exists to build on

- **The daily session builder (07–09):** `buildSession` selects up to five words from the first
  unlocked pack, assigns `spellingBuilder` to each word and one non-spelling comprehensive exercise,
  and `buildSessionCommit` writes progress, introductions, XP, metrics and counters in one commit.
- **Daily tasks and Random Practice (59–60, 62):** three UTC+8 tasks per day; task 1 is a daily
  session, or Random Practice when the topic has no new words left; Random Practice runs on
  `kind = 'free'` and unlocks after two complete packs.
- **Words import and draft topics (61, 63):** `src/shared/wordImport.ts` parses pasted single
  words and builds packs (5–20 per pack); draft words are completed through the portal and an
  UPDATE script, then activated.
- **Content validation and admin writes (29–31):** `validateContent`, `parseWordCreate`/`Patch`,
  `headwordTaken` and `wordIdFor` own the headword and example rules.
- **The shared spelling keyboard (54, 58, 65):** `SpellingKeyboard`, `useSpellingKeys` and
  `src/shared/spellingInput.ts` power every typed-spelling screen (session spelling, timed
  challenge, topic exam) with a read-only answer field and hardware-key support.
- **The Profile tabs and shell (38, 64):** `#/settings?tab=user|dictations|challenges|badges|about`,
  embedded `DictationHistory`/`ChallengeHistory` lists, `BadgeShelf`, `DictationDetailScreen`, and
  `shell/chrome.ts` controlling the avatar+name chip.
- **Home (11, 56, 59):** the top stats row (Streak, Care Tokens, Profile link), the quest card, the
  Daily tasks card and the feature grid.
- **i18n parity and exhaustive routes**, so every new string goes into both locales and every new
  state into the route records.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Backlog items **08** (one-pack daily sessions), **07** (phrase support), **06** (practice one-screen layout), **05** (Home daily-tasks card) and **01** (Profile UI enhancement) → features **67–71**, in that order. |
| Daily pack selection | If a live pack in the current topic was completed today (its latest `pack_introductions.introduced_at` falls in the UTC+8 day), repeat that pack. Otherwise run the first live pack in topic order with an unintroduced word. If none, the daily session is caught up. |
| Daily session contents | The whole selected pack, no word-slice cap. Each unintroduced word gets an intro card; every word in the pack gets typed spelling and one comprehensive exercise in a non-spelling available mode (the comprehensive block stays shuffled by the seed). A same-day repeat has no intro cards. |
| Daily day boundary | Daily sessions use the fixed **UTC+8** day for the plan day, the completed-today check and `sessions.local_date`; other session kinds keep `localDateKey`. |
| Daily task 1 | Unchanged: a daily session, or Random Practice when every live pack word is introduced and Random Practice is unlocked (two complete packs); otherwise the caught-up daily screen. |
| Pack size | No new cap: teachers control length through pack membership and order. The server session commit must accept the whole pack (up to the existing 500-word membership cap) with no migration. |
| Headword shape | One to five words joined by single spaces; each word letters with internal apostrophes/hyphens; up to 60 characters. Trim, collapse spaces and preserve typed casing for display; compare case-insensitively. |
| Import delimiters | If the paste contains a newline, comma, semicolon or `/`, split only on those (spaces stay in phrases); otherwise keep the whitespace split. Imported headwords keep their typed case. |
| Phrase content checks | The first English example must contain the exact phrase (normalised case/space); the Cambridge single-word allowlist check is skipped for multi-word headwords. |
| Phrase answers | The shared keyboard always shows a Space key (and the hardware space bar works); typed answers match trimmed, case-insensitively and with internal spaces collapsed across session spelling, challenge and exam. |
| Phrase modes | All five practice modes, dictation/TTS, the challenge and the exam accept phrases. Fill-blank matches the whole phrase; plural inflection remains for single words only. |
| Practice layout | All exercise screens (Daily, Random Practice, Monthly Review, plus Timed Challenge and Topic Exam) fit one iPad-landscape screen with no scrollbar. For typed spelling, Check and the feedback action (Next/Finish, Try again, Got it) sit side by side in the keyboard's bottom row; the feedback message sits above the keyboard. |
| Compact viewport | A short-landscape layout targets 1024×768 and 1180×820 (including reduced usable height for Safari chrome); phone and tall desktop layouts keep current spacing. |
| Home daily tasks | Replace the Home Daily tasks list with a compact X/3 card immediately left of Streak. Clicking opens a dropdown with the three tasks, their done/todo state, shortcuts and all-done message; loading, error and retry live in the card/dropdown. |
| Profile header | The Profile title block and five-tab strip stay pinned at the top of the viewport while the tab panel scrolls; PWA update status stays above the pinned region; the sticky block keeps the same top position across tab switches and short/long tabs. |
| Profile User Info | One two-column table of the four existing rows with vertically centred 18px left labels: Profile photo (preview/Choose/Change/Remove; auto-saved with no Save button), Language, Topic (current topic line with inline Change button), Account (signed-in name, privacy link, Sign out); rows stack on narrow screens. |
| Profile histories | Dictations and Challenges lose their three-line header; page size is 5; both lists use an in-memory cache for the app session, invalidated on a saved run, dictation delete, profile change or sign-out. |
| Profile badges | Badges tab loses its three-line header; only earned medals/trophies are shown, under non-empty category headings, with a short empty state when none are earned. |
| Dictation detail | The shell avatar/name chip is hidden on the dictation detail route and a top-left back button returns to Profile → Dictations; the rest of the detail stays. |
| Data / API | No migration or schema change. Client requests change `limit=5` for the two history lists; Worker validation bounds for a daily session are raised to fit a whole pack. |

## Definition of Done

- [ ] A daily session runs the whole selected pack: the first incomplete pack in topic order, or the
      pack completed today as a no-intro repeat; no five-word slicing, no pack picker; the daily
      session uses the UTC+8 day for its plan and `sessions.local_date`.
- [ ] The whole pack fits the existing introduction, progress and session accounting and commits
      with a whole-pack payload of any allowed pack size; no schema migration.
- [ ] Multi-word headwords pass import, manual Word entry, admin writes and content validation with
      the agreed shape; the first example contains the phrase; the allowlist is skipped for phrases.
- [ ] Every practice mode, dictation/TTS, the challenge and the exam work with phrases; the shared
      keyboard has a working Space key and typed answers match whitespace-normalised.
- [ ] Daily, Random Practice, Monthly Review, Timed Challenge and Topic Exam fit on one
      iPad-landscape screen without a page scrollbar; Check and the feedback action share the
      keyboard bottom row; the feedback message stays visible.
- [ ] Home shows a X/3 daily-tasks card left of Streak; its dropdown shows the three tasks with
      status, shortcuts and the all-done message; the old list is gone.
- [ ] Profile keeps the title and tabs pinned; User Info is the four-row table; Dictations and
      Challenges have no header, page size 5 and the in-memory cache; Badges shows only earned
      badges with no header; dictation detail has a back button and no avatar/name chip.
- [ ] Both locales cover the new copy, and each feature has tests in its tier with the PRD and
      developer docs updated.

## Features

Mission 10 ends at feature 66, so Mission 11 claims **67 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 67 | [One-pack daily sessions](67-one-pack-daily-sessions.md) — one whole pack per day, UTC+8 day, no 5-word slicing | Done — [PR #206](https://github.com/RhaegarC/words-wizard/pull/206) merged | 07–09, 34, 59–63 |
| 68 | [Phrase support](68-phrase-support.md) — multi-word headwords end-to-end, import delimiters, phrase validation, keyboard space input | Done — [PR #208](https://github.com/RhaegarC/words-wizard/pull/208) merged | 07–09, 29–31, 42, 53, 61, 63, 65 |
| 69 | [Practice one-screen layout](69-practice-one-screen-layout.md) — compact iPad-landscape exercise layout, Check and the feedback action side by side | Done — [PR #209](https://github.com/RhaegarC/words-wizard/pull/209) merged | 07–09, 53, 65, 68 |
| 70 | [Home daily-tasks card](70-home-daily-tasks-card.md) — X/3 card left of Streak with a details dropdown, replacing the list | Done — [PR #210](https://github.com/RhaegarC/words-wizard/pull/210) merged | 11, 59 |
| 71 | [Profile UI enhancement](71-profile-ui-enhancement.md) — pinned title/tabs, table User Info, cached 5-row histories, earned-only badges, dictation-detail back button | Done — [PR #211](https://github.com/RhaegarC/words-wizard/pull/211) merged; follow-ups in [PR #213](https://github.com/RhaegarC/words-wizard/pull/213) | 14, 37–38, 42–43, 53, 64, 66 |

## Sequencing caveats

- **67 first.** It changes the session plan and the daily day boundary that Home, daily tasks and
  the tests read; land it before the practice and Home UI work so the screens can be built against
  the final counts.
- **68 after 67.** Phrase headwords can appear in whole-pack sessions; the space input is shared
  with 69. Raising the session commit bounds for a whole pack and normalising phrase answers are
  independent but both touch the session path, so rebase the later one.
- **69 after 68.** The layout moves the shared keyboard's bottom row and includes its Space key;
  build on the phrase keyboard.
- **70 and 71 are UI-only** and independent of 67–69; they add no API or schema change. If a
  feature touches the same i18n keys, keep both locales in sync.
- **No migration is added** by any feature. The only server change is validation bounds for the
  whole-pack session payload in 67 and phrase headword validation in 68.

## Out of scope

Changing pack unlock rules, admin pack membership limits or the import pack-size range; child pack
picking; per-pack calendar scheduling; showing a pack title on Home/landing; changing Monthly
Review, Random Practice or exam rules; new progress/XP/streak rewards. Phrase punctuation, numbers,
non-Latin scripts or languages other than English; plural/inflection rules for phrases beyond exact
matching; new phrase-specific content fields. Redesigning the keyboard, challenge, exam or practice
modes beyond layout and space input. Changing daily-task definitions or rewards; new Home features.
Account, privacy, language, topic or sign-out behaviour beyond the Profile table layout; new Profile
fields; server-side history caching.
