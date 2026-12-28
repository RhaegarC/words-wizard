# 80 — Appendix

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §11–§15, Appendix A.

## 11. Facilitator (Parent/Teacher) Features

The app is child-facing. There is no facilitator panel, JSON export, or diagnostics view;
feature 38 removed the export and diagnostics cards. Data access and deletion follow the
operator procedure in [privacy.md](../privacy.md) and [operations.md](../operations.md).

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
  session: {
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
| **Mission 9** | Random Practice (62) replaces the Free Practice picker with a landing and a shuffled 40-puzzle (32 without voice) word × mode deck unlocked at two complete packs. |
| **Mission 11** | One-pack daily sessions (67), phrase support (68), the practice one-screen layout (69), the Home daily-tasks card (70), and the Profile UI enhancement (71) per this amendment. |
| **Mission 12** | Shop and Prop Warehouse (72), Buddy Management (73), Badge Management (74), timed-challenge score limit (75), and Profile UI enhancement (76) per this amendment. |
| **Mission 13** | Caching (77), Care Token removal (78), Coin Cent (79), Shop inventory (80), System Items (81) and Import existing words (82) per this amendment. |
| **Mission 7** | Numbered dictation word lists (49), full-screen dictation photos (50), thirty words and five seconds (51), dictation difficulty levels (52), and the timed challenge (53) per this amendment. |
| **Phase 2** | Tricky Words; additional topics/packs; richer stage animations; spaced-repetition refinements; notification-free reminders. |
| **Phase 3** | Facilitator panel (focus list, custom words, import); story mode; timed challenges; speaking practice; phrases and sentences; native packaging. |
| **Future** | Co-op/team mode; parent/teacher reporting over the Mission 3 admin portal. |

---

## 14. Decision Log (resolves v0.1 §14)

| # | Question | Resolution |
|---|---|---|
| 1 | Character stakes | Superseded by decision 47 (feature 78): no dormancy/sleep/wake state; the buddy is always present. |
| 2 | Care Token cadence | Superseded by decision 47 (feature 78): Care Tokens, freeze and quick wake are removed. |
| 3 | Session length | 5 new words (intro + spelling) + one comprehensive exercise per word = 5 unique words / 15 screens, about 10 min. The daily review block is withdrawn. Supersedes feature 18's 10-new / 65-screen shape in feature 20. |
| 4 | Word audio | Web Speech API + IPA fallback; no bundled audio. |
| 5 | Topic count | Superseded by decision 18: topics are the starter word list's categories, and packs have no fixed size or count. |
| 6 | ESL support | Bilingual EN + 中文, full UI and content; toggle; zh default on zh-CN. |
| 7 | iPad onboarding | Strong, repeated install prompt; never a hard gate. |
| 8 | Never-practiced dormancy | Superseded by decision 47 (feature 78): dormancy is removed. |
| 9 | Avatar set and stage art | 8 buddy portraits (filename = character name); each stage maps to the portrait. Replaced the 3 × 5 stage set in feature 19; Radahn and Warden added 2026-10-27. |
| 10 | XP tuning | First-try 2, hint 1, mastery 10, session 5; 50/300/900/2000. |
| 11 | Monthly Review cadence | Rolling 28 days; ≥5 learned; cap 20. |
| 12 | Mastery demotion | Strength < 0.5. |
| 13 | Repository visibility | Child-facing; no facilitator UI. |
| 14 | Multi-profile | One profile per Entra identity; no profile switcher. `users.oid` is the key. |
| 15 | Streak reset | Superseded by decision 35: the streak is a strict daily-task streak with no grace or token cover; best streak kept. |
| 16 | Word Detail language | Meaning and definition appear in both English and Chinese; surrounding labels follow the UI language. Feature 20 reverses feature 19's English-only detail. |
| 17 | Daily word limit | One five-word set introduced per local day **per pack**; after it commits, the same five can be practised again until midnight, but no new words from that pack. A pack larger than five continues on later days. Feature 20; per-pack scope in decision 18. |
| 18 | Vocabulary model (Mission 2, 2026-10-29) | Four D1 tables (`topics`, `packs`, `words`, `pack_words`); one row per headword; a word may belong to packs of several topics and is introduced anew per pack; sequential pack unlock when the previous pack is fully introduced; soft delete via `archivedAt`; no fixed counts; `image` is a URL (R2 later) with `emoji` fallback. Replaces the bundled JSON and 20-slot shape. |
| 19 | Identity (Mission 2, 2026-10-29; amended 2026-11-05, 2026-11-06, feature 76) | Microsoft Entra ID SPA registration with authorization code + PKCE and no client secret. The `oid` is the only user key. The token-derived email and app role are now stored (`users.email`, `profiles.role`), and a user-uploaded photo is stored in R2 behind `profiles.user_avatar_key`; the Entra display name is not an identity claim, but feature 76 captures it once as the editable initial `profiles.nickname`. Role authorised nothing until Mission 3; from feature 28 it gates every `/v1/admin` route. |
| 20 | Online-only (Mission 2, 2026-10-30) | No offline practice, cached content fallback, or guest profile. A failed API call shows retry. Installation remains a prompt, not a durability gate. |
| 21 | API (Mission 2, 2026-10-29) | Hono Worker; bearer token validated against the tenant JWKS; CORS allowlist; versioned content with `ETag`; idempotent session commit; one D1 batch per commit. |
| 22 | Deployment (Mission 2, 2026-10-30) | Cloudflare Git integration for Pages and Workers Builds. The Worker deploy applies migrations first. CI checks but never deploys, and the remote D1 job uses only `WORDS_TEST_*` credentials. |
| 23 | Admin portal foundation (Mission 3, 2026-11-06) | A second Cloudflare Pages app at `wordsadmin.nioh.uk` (source `src/portal`, output `src/dist-portal`) reuses the child app's Entra registration. The Worker enforces `teacher`/`admin` from the verified token's `roles` claim on every `/v1/admin` route before any handler body (`401` anonymous, `403 forbidden` for a signed-in `user`); `profiles.role` is not consulted. `GET /v1/admin/content` returns a `no-store` snapshot that includes archived rows and words in no pack; `GET /v1/admin/access` returns the caller's role. |
| 24 | Admin write model (Mission 3, 2026-11-06) | Topics and packs are created, edited, ordered, archived, and restored through `/v1/admin` routes. Ids are server-generated (`slugify(title)`; packs `<topicId>-<n>`) and immutable; a collision suffixes `-2`, `-3`, … across live and archived rows. The body is parsed against an allowlist before any database access. A request may send `If-Match: "<contentVersion>"`; a stale version is `409 conflict`. The change is validated against the shared validator in memory before writing — structural errors are `422` with an `issues` array, and `topic-no-packs`/`pack-no-words` are warnings because editing is incremental. The row write and the `content_version` bump share one `db.batch`, so the public `ETag` changes exactly when content does; a rejected or no-op change bumps nothing. Archive is soft and idempotent, and an archived row refuses edits (`409 archived`). Ordering is a full permutation of the live ids renumbered 1..N. |
| 25 | Word library and membership (Mission 3, 2026-11-06) | Words are master records shared by every pack: `POST /v1/admin/words` (optional `packId` places the word in that pack in the same atomic batch) and `PATCH /v1/admin/words/:id` (rejects `id` and `image`). Word ids are `w-<slugify(headword)>`, suffixed on collision across live and archived rows and never reused. The headword is unique case-insensitively across all words including archived ones; a duplicate is `409 conflict` naming the colliding id, not a server error. Words are never deleted or archived — no such route exists — and a word in no live pack is omitted from `/v1/content` while remaining in the admin snapshot. `PUT /v1/admin/packs/:id/membership` takes the full ordered id list and replaces membership delete-then-insert at positions `1..N` in one atomic batch; duplicate ids, unknown or archived words, an archived pack or topic, and a list over 500 are rejected with nothing written. Every accepted change bumps the pack's `updated_at` and the content version; a no-op save bumps nothing. |
| 26 | Word images (Mission 3, 2026-11-06) | Word pictures live in a dedicated R2 bucket, `words-wizard-images` (`WORD_IMAGES`), separate from avatars. `POST /v1/admin/words/:id/image` takes multipart `file` (JPEG/PNG/WebP by magic bytes, ≤2 MiB), stores `word-images/<wordId>/<uuid>.<ext>`, sets `words.image` to `<request origin>/v1/images/<key>`, deletes the previous object after the row update, and bumps the content version; `DELETE` clears the field and removes the object (a no-op without one). `GET /v1/images/*` is public, validates the key shape before reading R2, and serves the stored type with a one-year immutable cache. Create and edit still reject `image`, so only these routes write it. The child app caches `/v1/images/` cache-first. |
| 27 | Free Practice (Mission 4, 2026-11-19) | Superseded by decision 33 (Random Practice). The Practice nav opens a hub: Daily, Free Practice, Topic Exam. Free Practice selects **one unlocked pack of the current topic**, uses only its **introduced** words (no introductions, no daily-quota effect), rotates all five modes, caps at 40 words, and stores `sessions.kind = 'free'`. It counts fully: strength and next review, XP including +5 completion, streak, completed sessions and Care Token cadence. Home keeps a one-tap daily Practice button. |
| 28 | Exam Mode (Mission 4, 2026-11-19) | One exam per topic over **every topic word**, spelling only, gated on **every distinct word having an introduction** (all packs unlocked). Parts hold **fewer than 50 words**, balanced and deterministically ordered; parts are taken in order and resume server-side. **One clean typed attempt per word**, no tiles, hints or reveal; a wrong spelling fails the part, which restarts from its first word, while earlier parts stay passed. **Assessment only**: no progress, scheduling, XP, streak, completed sessions or Care Token change. Passing every part marks the topic Completed (sticky); retakes are allowed and keep it Completed. A completed topic survives content growth; an unfinished exam resets when the content version changes. State lives in `topic_exam_progress`/`exam_attempts`; typed answers are never stored. |
| 29 | Topic Status (Mission 4, 2026-11-19) | Topics are **None**, **Learning**, or **Completed**. None and Learning are derived from introductions; Completed is the exam's sticky `completed_at`. No status column or second table. The status appears on the topic picker and the hub exam card. |
| 30 | Badges (Mission 4, 2026-11-19) | Superseded in part by decision 35 (six streak medals). **Twenty badges**: 15 medals (Collection 10/50/100, Mastery 1/10/50, Streak 3/7/30, Sessions 10/50/100, Reviews 1/5/12) plus **one trophy per topic** (currently five), earned when the topic is Completed. Derived from monotonic counters and sticky completion — **no achievements table, earned dates or badge currency**. Session and exam summaries show newly earned badges. Per-topic trophies mean content growth adds a trophy and never re-locks one. |
| 31 | Profile cleanup (Mission 4, 2026-11-23) | Settings is presented as **Profile** (the `#/settings` route and `settings.*` keys stay). **Export my data** and **Diagnostics** are removed with their implementation. Home's settings gear is replaced by a top-right photo/initial link, and the shared shell chip becomes the same link. worker.md gains a database-initialisation section. |
| 32 | Badges page (2026-11-24) | The full badge catalogue lives on a dedicated `#/badges` page, reached from the link beside the **Profile** title. Profile no longer embeds the shelf; Home has no badge card, and `NewBadgeStrip` stays on session and exam summaries. |
| 33 | Random Practice (Mission 9, feature 62) | Free Practice is renamed **Random Practice**: the hub card opens a landing with **Start** and **Back to practice**, and the old one-pack picker is removed. It unlocks when the current topic has at least **two fully-introduced packs** (every word has a pack-introduction row); the pool is every introduced and learned word in all completed packs of the current topic. Each run samples up to **8 distinct words** uniformly at random and builds one puzzle per available mode for each — **8 × 5 = 40 puzzles** in one pure-shuffled deck, or **32** without an English voice (listen & choose dropped; the feature stays enabled). Every puzzle is one real attempt under normal session accounting: **8 progress rows**, no `word.learned`, answer XP +2/+1, completion +5, mastery +10 once per word, and normal streak/Care Token/badge updates; `kind = 'free'` and the internal `session-free*` routes stay, with no schema, API or migration change. |
| 34 | Daily tasks (Mission 9, feature 59) | Home shows three tasks per fixed **UTC+8** day, derived from existing rows with no new table: **New words or Random Practice** (a completed daily session `kind = 'daily'`, or a completed Random Practice run `kind = 'free'` only when every live pack word of the current topic is introduced), **Dictation** (a saved dictation record), and **Timed challenge** (a completed challenge with at least one answer). Each row has a shortcut and mark; the header shows `x/3`, all three done shows a completed state, and no extra reward is granted. `GET /v1/me/daily-tasks` returns `day`, the three booleans, `completedCount`, `done` and `noNewWords`; deleting a dictation stops counting; zero-answer challenges never count. |
| 35 | Daily-task streak (Mission 9, feature 60) | The streak is now a strict **daily-task streak**: a streak day is a fixed **UTC+8** day with all three daily tasks of feature 59 complete. Current streak is consecutive complete days ending today or yesterday (0 if older); best streak is the longest ever; no 7-day grace and no Care Token freeze cover (freeze changes buddy dormancy `frozenDays` only). Migration `0008_daily_task_streak` drops `profiles.streak_count`/`best_streak`/`last_streak_date` and adds `daily_streak_count`, `daily_best_streak` and `daily_last_complete_date`, starting every profile at 0/0/null with no backfill. Saving the day's third task (daily or Random Practice session commit, dictation save, challenge commit with answers) advances the streak atomically in the same D1 batch using the pure `advanceDailyStreak` helper, checking only that activity's day; same-day saves are idempotent, consecutive days add one, a gap resets to 1. Session commit payloads no longer send or accept streak fields; `GET /v1/me` returns effective `streakCount` and `bestStreak`. The old 3/7/30 streak medals and copy are replaced by six ordered streak tiers at 7/14/30/90/180/365 best-streak days (18 medals total, 23 badges with five topic trophies). |
| 36 | Profile tabs (Mission 10, feature 64) | Profile (`#/settings`) becomes five URL-synced tabs — User Info, Dictations, Challenges, Badges and About — addressed as `#/settings?tab=user|dictations|challenges|badges|about` (default/unknown `user`). Old `#/dictations`, `#/challenges` and `#/badges` hashes redirect to the matching tab; `#/dictations/:id` stays a detail route returning to the Dictations tab. Dictations and Challenges embed their owner histories, newest first, 10 per page via `limit=10`, loading the first page only when the tab becomes active and more on Load more. User Info holds photo/avatar (saving stays on User Info), language, topic and account; Badges embeds the shelf (no standalone page/title link); About holds versions, licence and legacy import; update status sits above the tabs. No API/schema change. |
| 37 | One-pack daily sessions (Mission 11, feature 67) | A daily session runs **one whole pack per fixed UTC+8 day** instead of a five-word slice. If a live pack was completed today (latest `pack_introductions.introduced_at` in the UTC+8 day), it repeats whole with no intro cards; otherwise the first live pack in topic order with an unintroduced word runs whole (intro cards only for unintroduced words, typed spelling plus one comprehensive exercise for every word in pack order, comprehensive shuffled). Every pack complete and none completed today → caught up; daily task 1 keeps Random Practice when unlocked. No pack-size cap; daily sessions use UTC+8 for plan day and `sessions.local_date` (other kinds keep `localDateKey`). Worker daily session commits accept up to the 500-word membership cap with a 512 KiB body cap; no schema change. |
| 38 | Phrase support (Mission 11, feature 68) | A headword may be a **phrase of one to five words** (ASCII letters with internal apostrophes/hyphens, ≤60 characters, typed casing preserved, compared case-insensitively with collapsed spaces; ids slug to `w-new-zealand`). Paste import splits only on newline/comma/semicolon/slash when present (spaces stay inside phrases) and otherwise on whitespace; imported casing is preserved. Manual Word entry, admin writes and content validation enforce the shape; the first example must contain the exact phrase and the Cambridge single-word allowlist is skipped for phrases. Every practice mode, TTS/dictation, challenge and exam support phrases; the shared in-app keyboard always has a **Space** key, hardware space works, and answers use one whitespace-normalised matcher. No migration or schema change. |
| 39 | Practice one-screen layout (Mission 11, feature 69) | Daily session, Random Practice, Monthly Review, timed challenge and topic exam fit one iPad-landscape viewport without a page scrollbar via a compact breakpoint for 1024×768 and 1180×820 (including Safari chrome), leaving phone and tall desktop spacing unchanged. In typed spelling, Check and the current feedback action (Next/Finish, Try again, Got it) share the keyboard bottom row with Space; the feedback message stays above the keyboard. Choice modes keep a compact feedback panel under the options. No rule, scoring, timing, copy, API or data change. |
| 40 | Home daily-tasks card (Mission 11, feature 70) | Home's daily-tasks list is removed. A clickable `x/3` card immediately left of Streak in the top stats row opens an anchored dropdown listing the three tasks in order with done/todo state, their existing shortcuts and the all-done message. Loading, read error and Retry live in the card/dropdown; outside click, Escape and choosing a shortcut close it, and Escape returns focus to the card. Same daily-task rules, API and UTC+8 read on Home mount; no schema change. |
| 41 | Profile UI enhancement (Mission 11, feature 71) | The Profile title, update slot and five-tab strip stay sticky while the tab panel scrolls; User Info becomes one two-column table of Photo, Language, Topic and Account rows (stacked on narrow screens). Dictations and Challenges drop their visible headers, load 5 records per page (`limit=5`), and use an in-memory session cache keyed by profile identity and kind, invalidated by save/delete/identity change/sign-out (full reload starts empty). Badges shows only earned medals and completed-topic trophies under non-empty categories with a short empty state and no header. Dictation detail hides the shell identity chip and adds a top-left back button to the Dictations tab. No schema or Worker change. |
| 42 | Shop and Prop Warehouse (Mission 12, feature 72) | A separate `profiles.coins` balance (default 0, non-negative) earns **1 coin** once per fully completed UTC+8 daily-task day, awarded in the same atomic batch as the daily-task streak via the unique `(user_id, day)` `coin_awards` ledger; no backfill and no clawback. Migration `0010_shop_coins` adds coins, `coin_awards`, `shop_items` (bilingual title/description, nullable image, coin price, stock, active) and `owned_cards` (per-purchase snapshot, `used_at`, user cascade). Admins manage cards in a new **Shop** portal section with `SHOP_IMAGES` R2 uploads (JPEG/PNG/WebP ≤2 MiB served at `/v1/shop-images/*`); active cards require an image, new cards start inactive, and cards are deactivated rather than deleted. Children see active cards, confirm **Buy** (atomic conditional coin/stock deduction and snapshot insert at `POST /v1/me/shop/purchase`; repeat purchases allowed), and use `#/shop?tab=shop|warehouse`; **Use** confirms and permanently marks one owned card Used, another child's card is 404. Owned snapshots survive item edits/deactivation. Coin earning is hooked into the session/dictation/challenge daily-completion paths; XP, feeding, streak rules and challenge behavior are unchanged. |
| 43 | Buddy catalogue management (Mission 12, feature 73) | Migration `0011_buddy_catalogue` adds nullable `avatars.archived_at` and clears legacy `buddies.name` values. A new portal **Buddies** section lists and edits the catalogue (bilingual names/order, `color`/`pale`, archive/unarchive) and uploads five independent stage images (`egg`/`hatchling`/`juvenile`/`adult`/`legendary`) to the `BUDDY_IMAGES` R2 bucket with a public immutable `/v1/buddy-images/*` route (JPEG/PNG/WebP/GIF ≤5 MiB; GIF and the 5 MiB cap are the hotfix for buddy stage uploads). New buddies start archived/inactive; an active buddy requires all five stages, at least one active buddy is required, and archived buddies stay in `/v1/content` for existing owners while pickers (Character Creation and Legendary selection) offer active buddies only. The catalogue name is authoritative in the active locale; Character Creation no longer asks for a buddy name and child screens never edit buddy names; `profiles.character_name` no longer supplies buddy display and buddy selection preserves it for the future user nickname (feature 76). All buddy admin writes bump `content_version`; stage/file/bundled relative paths and absolute uploaded URLs both resolve. |
| 44 | Badge content management (Mission 12, feature 74) | Migration `0012_badge_content` creates `badge_content` keyed by fixed medal/topic-trophy badge id with nullable complete bilingual copy, nullable `image_url` and `updated_at` (all-or-none non-empty copy CHECK). A new portal **Badges** section lists the 18 fixed medals and one trophy per live topic (plus archived topics with stored overrides) and edits bilingual names/descriptions and an optional image in the new `BADGE_IMAGES` R2 bucket (JPEG/PNG/WebP ≤2 MiB, public immutable `/v1/badge-images/*`). Admin routes (`GET/PATCH /v1/admin/badges...`, image POST/DELETE) use staff auth, `If-Match` and content-version bumps; clearing copy/image restores defaults/emoji. `/v1/content` includes `badgeOverrides`; BadgeShelf and NewBadgeStrip prefer override copy/image with default i18n copy/emoji fallback, including archived trophies. Thresholds, facts, badge ids, derivation, earned state and automatic trophy generation are unchanged; no create/delete/manual award controls. |
| 45 | Timed-challenge score limit (Mission 12, feature 75) | Shared `CHALLENGE_SCORE_LIMIT = 1000`; the live score stays `max(0, 100 + 10×correct − 5×incorrect)`. After an accepted answer, reaching/crossing 1000 finishes the run immediately in the provider (no next word; normal commit/history with answers so far). Final score is computed from counts + stored rounded duration with no schema/API change: zero answers 0; pre-bonus <1000 keeps the pre-bonus score; pre-bonus ≥1000 adds `max(0, (60 + 5×correct − 3×incorrect) − durationSeconds)` at 1 second = 1 point, so early-stop scores may exceed 1000. HUD shows the 1000 goal; summary/history pass duration; landing copy in both locales explains early finish and time bonus. Clock, +5s/−3s, XP, badges, streak, daily-task rules and API payloads are unchanged. |
| 46 | Profile UI enhancement (Mission 12, feature 76) | Remove the visible Profile eyebrow/title lines while keeping `UpdateStatusSlot` and the five-tab strip sticky; the shell sr-only `h1` remains. Migration `0013_profile_nickname` adds `profiles.nickname` (NOT NULL, non-empty trimmed CHECK, default `Friend`) and backfills existing rows from the previously displayed `character_name`. New profiles capture the signed-in Microsoft account display name as initial nickname, falling back to `Friend`/`朋友`; `GET /v1/me` mirrors it in `profile.name` and `profile.nickname`; `PATCH /v1/me/profile` accepts `nickname` validated as trimmed 1–16 Unicode code points with no control/line breaks (not unique, owner-only, buddy data untouched). User Info adds **Nickname** as its first row above Profile photo with inline input + Save, disabled while unchanged/busy/invalid, inline errors, a brief saved status and immediate `onProfileUpdated` update of Home greeting, sidebar, chip and avatar initials; the Account row keeps `auth.displayName`. Desktop labels are right-aligned with a left-aligned stacked fallback. Both locales carry nickname copy with key parity. |
| 47 | Care Token removal (Mission 13, feature 78) | Remove Care Tokens, freeze/quick-wake actions, `/v1/me/care`, care event constants/parser/client method, buddy sleep/sleepy/awake and vitality derivations/UI, SleepOverlay/useCareAction, dormancy config and revival metric issuance. Migration `0014_remove_care_tokens` rebuilds `profiles` without `last_wake_at`, `frozen_days`, `care_tokens` and `sessions_since_last_token` while preserving all other columns/constraints/data (including `last_practice_at`). Home's top-stats row replaces Care Tokens with the child's coin balance; My Buddy/Session Summary lose care/sleep UI. Old Mission 1 care/wake fields remain accepted by legacy import and are ignored; historical metric rows stay readable. No conversion/refund of retired tokens. |
| 48 | Coin Cent (Mission 13, feature 79) | Store all coin balances, prices, awards and purchase snapshots as SQLite INTEGER cents (1 coin = 100 cents) via migration `0015_coin_cents`: rebuilds `profiles` (`coin_cents >= 0`, default 0), rebuilds `coin_awards` (`amount_cents > 0`), and renames/scales `shop_items.price_cents` and `owned_cards.price_cents`; existing integer data migrates ×100 with all other columns/constraints/FKs/data preserved. Daily-task completion awards 100 cents once per UTC+8 day. API/UI keep decimal `coins`/`priceCoins` (≤2 decimals, max 1,000,000 coins) through shared `shared/coins.ts` exact string-based parse/format helpers; displays trim trailing zeros (`1`, `1.5`, `2.75`) and use localized coin labels in both locales with key parity. Purchases compare/deduct integer cents atomically and snapshots keep cents. Admin Shop price input uses `step=0.01`; create/patch validation rejects negative/non-finite/>2-decimal/over-max values. |
| 49 | System items (Mission 13, feature 81) | Add built-in system item kinds (`double_xp`, `double_coin`, `streak_freeze`, `buddy_egg`) with fixed/derived bilingual copy and optional admin image/price/stock/active controls; copy, kind and effect are read-only and system items cannot be deleted. Migration `0016_system_items` adds item/owned-card kind and buddy-avatar snapshot fields, seeds the three global items and one egg item per avatar inactive at 0/0, adds profile boost/streak-repair/current-buddy columns, and rebuilds `buddies` with an instance id allowing duplicate avatars. Double XP/Coins run seven UTC+8 days including today, do not stack, may run together, and respectively double session XP totals and the 100-cent daily award (200 cents); active status/expiry appears on Home and Shop/Warehouse and active boosts block Use. Buddy Eggs hatch a fresh duplicate instance only from a Legendary current buddy; the free buddy picker/route is removed and My Buddy groups owned instances by avatar with `×count`. Streak Freeze repairs one missed yesterday before or after today's completion, restoring the pre-break count after an exact one-day reset, without stacking; rejected uses write nothing. |

**Additional v0.3 decisions:**

- Stage is derived; no stored duplicates.
- Learned status begins on the first exercise attempt in a session that completes.
- Progress commits at session end; confirm-on-exit; an unsent commit waits in the local
  outbox; a browser kill before the session ends is accepted.
- All five practice modes ship.
- One My Words screen with Collection and Word Book tabs.
- Hash routing; Pages + Worker hosting.
- Per-user counters in D1; no telemetry.
- Vitest unit, model, database, host, and remote tiers; manual E2E.
- Flat bilingual word schema.
- Content is authored and reviewed by teachers in the admin portal and validated against the Cambridge allowlist.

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
| Random Practice sessions (`kind = 'free'`) | Whether children revisit completed packs beyond the daily plan. |
| Exam parts passed / failed | Where the spelling gate bites, and how often a part is retried. |
| Topics completed | How many topics have been proved by exam. |
| Revivals (historical only) | Retired with Care Tokens (feature 78); old metric rows remain historical. |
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
| 4 | **Home** | Hub: character, streak, today's session, Daily tasks card (`x/3` with three task shortcuts), cards | After setup / boot | MVP |
| 5 | **Session Intro** | Preview of today's session | Home "Practice" or the Practice hub | MVP |
| 6 | **Word Introduction** | Card: word, IPA, audio, image, bilingual meaning/example | Within session | MVP |
| 7 | **Practice Exercise** | One of the five exercise modules | Within session | MVP |
| 8 | **Feedback** | Encouraging overlay + hint | After each answer | MVP |
| 9 | **Session Summary** | XP, words practiced, stage progress, streak | End of session | MVP |
| 10 | **My Words — Collection** | Learned-word count, filters, per-word detail | Home card | MVP |
| 11 | **My Words — Word Book** | Illustrated, mastered-only, browseable | My Words tab | MVP |
| 12 | **Word Detail** | Word, IPA, audio, image, definitions, example, strength | Collection / Word Book | MVP |
| 13 | **Character Screen** | Buddy, feeding progress and wallet, collection, new-buddy picker | Home buddy tap | MVP |
| 14 | **Sleepy / Sleeping** | Removed by feature 78; no sleep/wake state | — | Retired |
| 15 | **Monthly Review Intro** | "20 words want a visit" | Home card, when due | MVP |
| 16 | **Monthly Review Summary** | Strong vs needs-a-look counts | End of Monthly Review | MVP |
| 17 | **Profile** | Five tabs: User Info (locale, photo, topic, account), Dictations, Challenges, Badges, About | Top-right profile link or sidebar mini-profile | Mission 10 |
| 18 | **Tricky Words** | Auto-populated from mistakes | Home card or Profile | Phase 2 |
| 19 | **Facilitator Panel** | Focus list, custom words, import | Profile (gated) | Phase 3 |
| 20 | **Practice Hub** | Choose Daily session, Dictation, Timed challenge, Random Practice, or Topic Exam | Practice nav | Mission 4 |
| 21 | **Random Practice** | Rules (8 words × all 5 modes = 40 puzzles; 32 without an English voice) with Start and Back to practice, then a shuffled word × mode run | Practice hub | Mission 9 |
| 22 | **Exam Part** | Typed spelling, one clean attempt per word | Practice hub / resume | Mission 4 |
| 23 | **Exam Summary** | Parts passed, topic status, newly earned badges | End of exam | Mission 4 |
| 24 | **Badges** | Medals by category and one trophy per topic | Profile → Badges tab | Mission 10 |
| 25 | **Dictation** | Instructions, clue level and Start; up to 30 learned words | Practice hub | Mission 5 |
| 26 | **Dictation Run** | Three readings, a 5-second countdown, Next; no spelling shown | Dictation | Mission 5 |
| 27 | **Dictation Summary** | Completion and the required photo | End of run | Mission 5 |
| 28 | **Dictations** | The owner's saved records, newest first, 10 per page with lazy Load more | Profile → Dictations tab | Mission 10 |
| 29 | **Dictation Detail** | Ordered words beside the private photo; owner delete | Dictations | Mission 5 |
| 30 | **Staff Dictations** | Child search and read-only review of records and photos | Portal sidebar | Mission 5 |
| 31 | **Timed Challenge** | Rules (60s, +5/-3, read once) and Start | Practice hub | Mission 7 |
| 32 | **Challenge Run** | Clock, picture/meaning clue, in-app keyboard, feedback | Timed Challenge | Mission 7 |
| 33 | **Challenge Summary** | Correct/incorrect, time played, XP, newly earned badges, save state | End of run | Mission 7 |
| 34 | **Challenges** | The owner's challenge history, newest first, 10 per page with lazy Load more | Profile → Challenges tab | Mission 10 |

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
        ├──> #/session/free ──> exercise ⇄ feedback ──> summary
        ├──> #/session/dictation ──> #/session/dictation/run ──> #/session/dictation/summary
        ├──> #/session/challenge ──> #/session/challenge/run ──> #/session/challenge/summary
        ├──> #/settings?tab=dictations ──> #/dictations/:id
        ├──> #/settings?tab=challenges
        └──> #/session/exam ──> #/session/exam/part/:index ──> #/session/exam/summary
        ──> #/words?tab=collection | #/words?tab=wordbook ──> #/words/:wordId ──> back
        ──> #/character
        ──> #/review (when due) ──> #/review/summary
        ──> #/settings?tab=user|dictations|challenges|badges|about (Profile tabs)
        ──> #/settings?tab=user ──> locale / topic / photo / sign out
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
| Session | Today's pack already completed | "Practice again" | Replay the whole completed pack without intro cards |
| Session | No new words left in the topic | "You're all caught up!" | CTA → My Words or change topic |
| Random Practice | Fewer than two completed packs in the current topic | "Complete two packs in this topic to unlock Random Practice." | Card disabled with the reason |
| Random Practice | No eligible words in completed packs | "Random Practice is not ready for this topic yet." | Landing with Back to practice |
| Daily tasks | One or two of three done | Top-bar card shows "x/3"; dropdown lists Done/To do marks and shortcuts | Each shortcut opens its activity and closes the dropdown |
| Daily tasks | All three done | "All done for today!" in the dropdown | Completed accent on the card; no extra reward |
| Daily tasks | Read fails | "Could not load today's tasks." in the dropdown | Card shows the error state; Retry in the dropdown; rest of Home unaffected |
| Topic Exam | Gate not met | "Learn every word in this topic to unlock the exam." | Show introduced / total; card disabled |
| Dictation | No learned word in the topic | "Learn some words in this topic first." | Card disabled with the reason |
| Dictation | No English speech voice | "This device has no English voice." | Card disabled with the reason |
| Dictations | No saved records | "No dictations yet. Start one from the Practice hub." | Link to the Practice hub |
| Challenges | No saved records | "No challenges yet. Start one from the Practice hub." | Link to the Practice hub |
| Badges | No badge unlocked | "Your first medal is one session away." | Badges tab invites practice |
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
