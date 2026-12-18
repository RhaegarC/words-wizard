# Mission 9 — Sprint Goal: "Feed my buddy, finish daily tasks, import words"

> Status: **In progress — features 57, 58 and 62 are done and archived; feature 59 is done
> ([PR #190](https://github.com/RhaegarC/words-wizard/pull/190)); feature 60 is in review
> ([PR #191](https://github.com/RhaegarC/words-wizard/pull/191)); feature 61 is specced.** Each
> feature moves to Done as its implementation PR merges, then is archived under
> `archive/mission-9/`.
> Depends on: Mission 8 (features 54–56) complete; the session engine and progression (07–09),
> Home and the buddy (11), the profile link (38), dictation (42), the timed challenge (53), badges
> (37), and the admin portal, word library and content writes (28–31).
> Source of truth: [docs/prd/00-PRD.md](../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 9 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Give the buddy a real feeding loop and a collection to complete, give each day three concrete
tasks whose completion drives a redesigned streak, clear the remaining duplicate profile chips,
let teachers import new words with AI-drafted records from the admin portal, and replace Free
Practice with Random Practice.

- **57 Buddy collection and feeding:** practice XP becomes the child's wallet; feeding transfers
  it to the current buddy; reaching Legendary records the buddy and unlocks choosing a new
  uncollected avatar.
- **58 UI enhancement:** the shell avatar/name chip is hidden on the four main pages, every
  “your buddy” becomes “my buddy”, and the shared in-app keyboard serves all typed spelling.
- **59 Daily tasks:** new words or Random Practice (when the current topic has no new words left),
  dictation and timed challenge form the three daily tasks on a UTC+8 day, shown on a Home card.
- **60 Daily-task streak redesign:** a strict consecutive-day streak derived from completed daily
  tasks; six new streak badges replace the three old ones.
- **61 Words import:** paste a word list in the admin portal; existing words are skipped, DeepSeek
  drafts the new records, the teacher reviews and saves them — standalone (library only) or during
  new-topic creation (packs of 5).
- **62 Random Practice:** replaces Free Practice with 8 random words from all completed packs of
  the current topic, all 5 modes in one shuffled 40-puzzle deck (32 without an English voice),
  unlocked after two packs are complete.

The mission is client, Worker and admin portal work. Features 57 and 60 add migrations; feature 61
adds two Worker settings for the LLM API. There is no new content, avatar art or bucket.

## What already exists to build on

- **Session engine and XP (07–09):** `buildSessionCommit`, XP awards (+2/+1 first try,
  +10 mastery, +5 completion), `config.stages` thresholds 0/50/300/900/2000, and the derived stage
  shown on Home and My Buddy.
- **Profile and shell (11, 38, 56):** `profiles.xp`/`avatar`/`characterName`, the profile patch,
  `AppShell` with the shell identity chip hidden on Home since feature 56, the sidebar
  mini-profile and Profile photo/locale controls.
- **Badges (37):** derived `MEDAL_DEFINITIONS` (15 medals in 3 tiers per category) plus topic
  trophies; the streak category currently reads `bestStreak`.
- **Daily activity rows (42, 53):** `sessions` (`kind`, `finished_at`), `dictation_sessions`
  (`created_at`), `challenge_sessions` (`finished_at`, `correct_count`, `incorrect_count`).
- **Admin portal and word writes (28–31):** the teacher/admin-gated `/v1/admin` routes, the word
  library, `parseWordCreate`/content validation, atomic D1 batches and content-version bumps, the
  Topics/Word forms, and the 8 bundled avatars with their built-in names.
- **Worker configuration:** Hono routes, `WorkerEnv` bindings/vars and secrets, and host tests
  backed by `wrangler dev`.
- **Random Practice (34, 45, 62):** the landing, completed-pack pool, sampled words and shuffled
  40/32-puzzle deck, the `kind = 'free'` session with full accounting, and the per-mount nonce that
  reshuffles each run; the session plan/reducer.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Five H/M backlog items in backlog order (Buddy Collection 01, UI Enhancement 03, Daily Tasks 04, Streak 05, Words import 07 → features 57–61) plus the newly requested Random Practice (feature 62). |
| Buddy XP | Practice XP goes into the child's **wallet** (`profiles.xp` becomes unspent XP); every buddy has its own **fed XP**. Stage and progress derive from the current buddy's fed XP with the unchanged thresholds **0 / 50 / 300 / 900 / 2000**. Existing users' XP migrates to their current buddy's fed XP (stage unchanged); their wallet starts at 0. |
| Feeding | The My Buddy page shows a `fed XP / current stage target` progress bar, the wallet XP and a **Feed** button. One click moves `min(target − fed XP, wallet XP)` 1:1 from wallet to buddy, never crossing a stage boundary; disabled at 0 wallet or Legendary. |
| Collection | Reaching 2,000 fed XP marks the buddy **Legendary** and puts it in the view-only collection (portrait + name, out of 8). Once the current buddy is Legendary, **Select new buddy** offers only uncollected avatars; choosing one starts a fresh awake Egg buddy with a new dormancy clock and the avatar's built-in name. Collected buddies cannot be re-selected; when all 8 are collected the collection is complete. |
| Buddy edits | Initial Character Creation keeps avatar + name; Profile loses the buddy avatar picker and buddy-name editing so the only way to change buddy is reaching Legendary. |
| UI enhancement | The shell avatar + display-name chip is hidden on the four main routes — Practice hub, My Words, My Buddy and Profile — as on Home; other routes keep it, and the sidebar mini-profile stays. Every visible “your buddy” becomes “my buddy” in both locales (Chinese “你的伙伴” → “我的伙伴”). |
| Daily tasks | Per **UTC+8** day, derived from existing rows (no new table): a completed daily session (`kind = 'daily'`) or, when the current topic has no new words left (every live pack word introduced), a completed Random Practice run (`kind = 'free'`); a saved dictation record; and a completed timed challenge with at least one answer. All three mark the day done; shown on a Home card with shortcuts; no extra reward beyond the streak. |
| Streak | A streak day is a UTC+8 day with all three daily tasks complete. Current streak is consecutive complete days ending today or yesterday; best streak is the longest run. Strict: no grace pause and no Care Token freeze for streak. Drop the old profile streak columns/data, add daily-task streak columns, start fresh at release (no backfill). Replace the three streak medals with six at **7 / 14 / 30 / 90 / 180 / 365** best-streak days (medal total 15 → 18). |
| Words import | Two entry points: optional import in **New topic** (new words split in order into packs of 5 numbered bilingual titles, atomic with the topic) and **Import words** on the Words screen (library-only). Plain-text input split on spaces, commas or `/`; existing and duplicate headwords ignored; max 30 new words. DeepSeek drafts full bilingual word records and an emoji icon in chunks of 5 with per-row retry; teacher edits/removes drafts and saves atomically through the portal. Two new Worker settings: `LLM_API_ENDPOINT` and secret `LLM_API_KEY`. |
| Random Practice entry | Visible rename of Free Practice to **Random Practice**; the hub card opens a landing with Start/Back and the old pack picker is removed. Internal `session-free*` routes and `sessions.kind = 'free'` stay unchanged. |
| Random Practice unlock | Unlocks for the current topic when at least **two packs are complete** — every word of the pack has a pack-introduction row; fewer than two completed packs disables the card with a reason. |
| Random Practice pool | Every introduced/learned word in **all completed packs** of the current topic; each run samples up to **8 distinct words** at random (all when fewer than 8). |
| Random Practice deck | One puzzle per `(word, mode)` across all 5 modes: **8 × 5 = 40 puzzles**, all uniformly shuffled in one random order, fresh per run and stable on resume; **no English voice drops listen & choose → 32 puzzles** and stays enabled. |
| Random Practice accounting | Full session accounting with `kind = 'free'`: every puzzle is one attempt (standard scheduler deltas, answer XP +2/+1, +5 completion, mastery +10 once), 8 progress rows, no `word.learned`, normal streak/care tokens/badges; every run counts. |
| Data | Feature 57 adds migration **0007** (`buddies` table + backfill). Feature 60 adds migration **0008** (drops old streak columns, adds daily-task streak columns). Features 58, 59, 61 and 62 add no tables or migrations. Feature 61 adds the two LLM settings (no new bucket or binding). |
| Deployment | Cloudflare auto-deploys after merge; apply migrations 0007/0008 with the normal Worker deploy; configure the LLM endpoint/key before using import. |

## Definition of Done

- [x] Practice XP lands in the wallet; feeding moves the capped amount to the current buddy and
      advances stages at 50/300/900/2000; a Legendary buddy joins the view-only collection and a
      fresh uncollected buddy can be selected with built-in name and a new dormancy clock;
      Profile no longer edits buddy avatar/name.
- [x] The shell identity chip is hidden on Practice hub, My Words, My Buddy and Profile; every
      visible “your buddy” is “my buddy” in both locales; docs tests cover the copy.
- [x] Daily tasks show on Home for the UTC+8 day from existing rows, with the three shortcuts and
      the completed state (task 1 accepts a daily session or, when the current topic has no new
      words left, a Random Practice run); no new table; no extra reward.
- [x] The old streak columns/data and old streak medals are gone; daily-task current/best streak
      advances on completed UTC+8 days (fresh at release), ignores Care Token freezes; six new
      streak badges unlock at 7/14/30/90/180/365 best-streak days in both locales.
- [ ] Words import exists in New topic (packs of 5 with numbered bilingual titles) and on Words
      (library-only); parses spaces/commas/slashes, skips existing/duplicate headwords, calls
      DeepSeek with `LLM_API_ENDPOINT`/`LLM_API_KEY`, previews editable drafts with per-row retry,
      and saves atomically with validation and a content-version bump.
- [x] Free Practice is renamed Random Practice with a landing (Start/Back) and no pack picker;
      the card unlocks after two fully-introduced packs of the current topic (locked with a reason
      before that) and samples up to 8 distinct words from all completed packs.
- [x] The run shows 40 shuffled word × mode puzzles with an English voice (32 without, dropping
      listen & choose), every puzzle counts as an attempt under normal full session accounting,
      and the session is saved as `kind = 'free'` with no schema/API change.
- [ ] Each feature has tests in its tier and the PRD and developer docs are updated with its
      implementation.

## Features

Mission 8 ends at feature 56, so Mission 9 claims **57 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 57 | [Buddy collection and feeding](archive/mission-9/57-buddy-collection.md) — wallet XP, feeding progress, Legendary collection, new-buddy selection | Done — [PR #185](https://github.com/RhaegarC/words-wizard/pull/185) merged | 07–09, 11, 38 |
| 58 | [UI enhancement](archive/mission-9/58-ui-enhancement.md) — hide the profile chip on four main pages, rename “your buddy” to “my buddy”, and use the shared in-app keyboard for all typed spelling | Done — [PR #186](https://github.com/RhaegarC/words-wizard/pull/186) merged | 11, 38, 56 |
| 59 | [Daily tasks](59-daily-tasks.md) — new words or Random Practice, dictation and timed challenge per UTC+8 day on a Home card | Done — [PR #190](https://github.com/RhaegarC/words-wizard/pull/190) merged | 42, 53 |
| 60 | [Daily-task streak redesign](60-streak-redesign.md) — strict daily-task streak and six new streak badges | In review — [PR #191](https://github.com/RhaegarC/words-wizard/pull/191) | 37, 59 |
| 61 | [Words import](61-words-import.md) — DeepSeek-drafted word import in the admin portal, with packs of 5 during topic creation | Specced | 28–31 |
| 62 | [Random Practice](archive/mission-9/62-random-practice.md) — replaces Free Practice: 8 random words from completed packs × all 5 modes in a shuffled 40-puzzle deck (32 without voice), unlocked at two complete packs | Done — [PR #188](https://github.com/RhaegarC/words-wizard/pull/188) merged | 07–09, 34, 45 |

Features 57, 58 and 62 live in `archive/mission-9/`; features 59–61 remain beside this index.

## Sequencing caveats

- **59 before 60.** The streak reads the daily-task completion rule; 60 cannot land meaningfully
  before 59.
- **Migrations 0007 then 0008.** Feature 57 owns `0007` (`buddies` + backfill), feature 60 owns
  `0008` (streak column replacement); apply in that order. Both touch the profile/session
  accounting surface, so rebase whichever lands second.
- **57 changes XP semantics** for the buddy and Profile; **60 changes streak semantics** for
  sessions; **58** only touches shell routing and copy; **59** adds a derived read and Home card.
- **61 is independent** of the avatar/daily-task work; it touches the Worker config and admin
  portal and adds no schema.
- **62 is client-only and independent** of 59–61; it replaces the Free Practice picker/flow,
  extends the session plan for 40 puzzle entries, and adds no migration, kind or API change.
- No new content, avatar art, bucket or deployment workflow.

## Out of scope

Buying or purchasing buddies; re-selecting a collected Legendary buddy; buddy renaming after
selection; new avatar art; changing the 0/50/300/900/2000 stage thresholds; a Care Token freeze
covering streak days; tracking daily tasks in a new table or allowing the client day to define
tasks; reminders or push notifications; AI-generated word images (only emoji icons); importing
phrases, pack membership files or spreadsheets; changing the existing word create/edit validation
rules beyond the import path. For Random Practice: keeping the pack picker or one-pack sessions;
  including unintroduced words; changing the five modes' exercise/hint/feedback rules or other
  session kinds; a new `sessions.kind`, migration or API; anti-adjacency ordering; bonus rewards
  or daily limits; changing the two-complete-pack unlock rule.
