# Mission 12 — Sprint Goal: "Coins, a shop, admin catalogues and a friendlier Profile"

> Status: **In progress — features 72–75 are done; feature 76 is in review.** Each feature moves
> to Done as its implementation PR merges, then is archived under `archive/mission-12/`.
> Depends on: Mission 11 (features 67–71) complete; the profile and onboarding (06, 14, 26, 38,
> 50), the admin portal and content writes (28–31, 61), buddy collection and feeding (57), daily
> tasks and their streak (59–60), the Profile tabs (64), the timed challenge and its score (53,
> 66), the shared keyboard/copy surfaces (54, 58, 65) and badges (37, 60, 71).
> Source of truth: [docs/prd/00-PRD.md](../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 12 feature doc disagree, the feature doc wins once its design is
> locked.

## Goal

Turn the classroom reward loop into a child-facing shop, let teachers and administrators curate
the buddy and badge catalogues directly, add a score limit with an early finish to the timed
challenge, and polish the Profile identity and layout.

- **72 Shop and Prop Warehouse (backlog 01):** add a separate **coin** currency (1 coin for every
  fully completed UTC+8 daily-task day, no backfill), an admin-managed shop catalogue of virtual
  cards (image, bilingual title/description, price in coins, stock, active flag), atomic purchases
  by children with unlimited quantity while coins and stock allow, and a child **Prop Warehouse**
  where each purchased card is a separate entry with **Use** → permanently **Used**.
- **73 Buddy Management (backlog 02):** add full buddy catalogue management to the admin portal:
  create/edit/archive buddies, edit bilingual names, order and colours, and upload/replace five
  independent stage images per buddy. The admin-managed catalogue is the single source of buddy
  names; remove the first-buddy naming input and retire per-child buddy names.
- **74 Badge Management (backlog 03):** add an admin **Badges** section to edit every existing
  badge's bilingual name and short description and upload/remove its image; thresholds, facts,
  badge ids and automatic topic trophies stay fixed, and existing emoji/copy are the fallback.
- **75 Timed-challenge score limit (backlog 04):** stop a timed challenge immediately when the
  live score reaches **1000** (even with time left) and convert the remaining whole seconds 1:1
  into final score, which can exceed 1000 as a time bonus; the 60-second clock, +5s/−3s
  adjustments, XP, badges and daily tasks stay unchanged.
- **76 Profile UI enhancement (backlog 05):** remove the “Your profile / Profile” heading lines
  from the Profile page, add an editable **user nickname** as the first User Info row above the
  avatar and use it on every current-user surface (separate from admin-managed buddy names), and
  right-align the User Info left-column labels.

## What already exists to build on

- **Wallet and daily tasks (09, 57, 59–60):** `profiles.xp` is the unspent practice-XP wallet
  spent on buddy feeding; daily tasks are derived per UTC+8 day from existing rows and the streak
  advances when all three are complete; there is no coin balance, coin ledger or shop table.
- **Profile and onboarding (06, 14, 26, 38, 50, 64, 71):** `profiles.character_name` is the
  legacy buddy/display name mirrored by `ServerProfile.name`; the child sees Microsoft account
  display name via `auth.displayName`; Profile has five URL-synced tabs with a sticky title/tabs
  region, User Info is a two-column row table (photo, language, topic, account), and Feature 71
  already uses a right/left row grid. Character Creation still asks for the first buddy's name.
- **Buddy catalogue (17, 57):** `avatars` (`id`, bilingual names, colours, sort order) and
  `avatar_stages` (one file per stage, currently bundled relative paths served by the SPA) are
  seeded with 8 avatars; `avatars`/`avatar_stages` feed `/v1/content`, validation requires exactly
  8 avatars and all five stages, and avatar art resolves through `assetSrc`.
- **Badges (37, 60, 71):** 18 static medals in `src/shared/badges.ts` plus one topic trophy per
  topic; names/descriptions are static i18n copy (`badges.*` keys), the shelf renders only earned
  badges with emoji marks, and no badge table/content override exists.
- **Timed challenge (53, 66):** shared `challengeScore` (100 base, +10 correct, −5 incorrect,
  floor 0) and `challengeResultScore` (0 for zero-answer runs), live HUD/summary/history display,
  and `challenge_sessions` keeps only counts/duration/timestamps (no stored score).
- **Admin portal and R2 patterns (28–31, 42):** teacher/admin Entra gate, portal sidebar/routes,
  atomic D1 batches, top-right staff role, word images/avatar photos/dictation photos in
  dedicated R2 buckets with magic-byte upload checks and immutable public reads.

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Shop currency | A new separate **coin** currency (`profiles.coins`, default 0, `CHECK >= 0`) distinct from the XP wallet. No conversion between XP and coins. |
| Coin earning | A UTC+8 day with **all three daily sub-tasks complete** awards **1 coin once**, idempotently (unique per user + UTC+8 day). Completing the day is the trigger in the existing commit paths. No backfill: every existing child starts at 0. Once awarded, a coin is not clawed back if a task record is later removed. |
| Shop items | Virtual **cards** for real-world privileges (e.g. “No Homework Today”, “One Toy Gift”), extensible to more item types later. Admin edits image upload/replace, bilingual title and short description, coin price, stock count and active flag. |
| Shop inventory | Each item has a stock counter and active/archive flag. Buying requires active + stock > 0 + enough coins, then atomically decrements stock and coins by one and creates one owned card instance. Stock 0 shows Sold out; inactive/archived items are hidden from children. Admin can restock/edit/deactivate at any time. |
| Purchasing and Prop Warehouse | No per-child purchase limit while coins and stock allow. Each purchase creates one owned card entry. Child's **Prop Warehouse** lists each card instance with its **Use** button; confirming marks only that card **Used** permanently, and it stays visible as Used. No un-use, staff approval or admin redemption view. |
| Shop navigation | Child app gains a **Shop** item in the main sidebar/mobile navigation with two URL-synced tabs: **Shop** and **Prop Warehouse** (`#/shop?tab=shop|warehouse`). Coin balance is shown in Shop/Prop Warehouse. |
| Card images | New dedicated R2 bucket/binding **`SHOP_IMAGES`**; admin uploads JPEG/PNG/WebP ≤2 MiB by magic bytes; public immutable image route; replace/remove supported in admin. |
| Buddy Management | Full admin catalogue CRUD for buddies: create/edit/archive (soft archive, no hard delete), bilingual names, colours/order, and **five independent stage image uploads** (egg, hatchling, juvenile, adult, legendary). New dedicated R2 bucket/binding **`BUDDY_IMAGES`**; existing bundled paths remain usable until replaced. Only active buddies appear in the initial avatar picker and new-buddy selection; archived buddies still resolve for children who already own them. The admin catalogue name is the only buddy name: remove the first-buddy name input from Character Creation and retire per-child custom buddy names. |
| Badge Management | New admin **Badges** section covering **every existing badge** — the 18 fixed medals and one trophy per topic (including archived topic overrides) — lets staff edit bilingual name/description and upload/remove an image. Thresholds, facts, ids and automatic trophy generation stay fixed; no badge creation/deletion. New dedicated R2 bucket/binding **`BADGE_IMAGES`**; missing image falls back to the existing emoji mark and existing bilingual copy defaults. |
| Score limit | Timed challenge only (not dictation). Shared limit **1000**: after an accepted answer, if the computed pre-bonus score is `>= 1000` the run stops immediately even with clock time left. Remaining whole seconds are converted 1:1 into final score (final can exceed 1000). Remaining seconds = `max(0, totalClockSeconds − durationSeconds)` with `totalClockSeconds = 60 + 5×correct − 3×incorrect` and stored `durationSeconds = round(elapsed)`; normal timeout gives 0 bonus. Zero-answer result remains 0. No DB column/API change; summary/history compute from counts + duration. |
| Profile UI enhancement | Remove the visible eyebrow “Your profile” and heading “Profile” lines from the Profile page (the sr-only shell h1 remains). Add an editable **user nickname** as the first User Info row above Profile photo, separate from admin-managed buddy names, stored in a new `profiles.nickname` column: existing profiles inherit their current displayed name, new profiles default to the Microsoft account display name captured at creation or “Friend”/“朋友” fallback; inline input + Save, 1–16 code points (trimmed, no line breaks). It replaces the displayed user name across the child app (Home greeting, sidebar mini-profile, shell chip, avatar initials falls back, User Info placeholder); the Account row keeps the Microsoft account name. Right-align the left-column row labels in the User Info two-column table. |
| Data / migrations | Feature 72 adds migration **`0010_shop_coins`** (coin balance, coin awards, shop items, owned cards). Feature 73 adds **`0011_buddy_catalogue`** (buddy archive/active flag and catalogue metadata/legacy name cleanup). Feature 74 adds **`0012_badge_content`** (badge content overrides). Feature 75 adds no migration. Feature 76 adds **`0013_profile_nickname`** (profile nickname and backfill). Apply in number order; no new content vocabulary is added. |
| Deployment | Cloudflare auto-deploys after merge; migrations 0010–0013 apply with the normal Worker deploy. Operator creates three new R2 buckets (`SHOP_IMAGES`, `BUDDY_IMAGES`, `BADGE_IMAGES`) and their bindings before image uploads; no new Worker secrets or settings. |

## Definition of Done

- [ ] A child earns 1 coin for each fully completed UTC+8 daily-task day, can buy active shop
      cards while coins and stock allow, and sees each purchased card in Prop Warehouse with a
      confirm-to-mark-Used action; admin manages shop cards/images/price/stock/active flag.
- [ ] The admin portal manages the full buddy catalogue with bilingual names and five stage
      images per buddy; active/archived state controls pickers while owned archived buddies still
      render, and no child can edit a buddy name (first-run buddy-name input removed).
- [ ] The admin portal edits every existing badge's bilingual name/description and image; child
      badge displays use overrides with existing defaults/emoji fallback; thresholds, facts and
      automatic trophies are unchanged.
- [ ] Timed challenge stops at 1000 score with remaining seconds added 1:1 to final score in
      live/summary/history, while the clock, time adjustments, XP and daily tasks are unchanged
      and no migration is added.
- [ ] Profile loses the “Your profile / Profile” lines, has a working separate user nickname
      first row used on every user surface, and right-aligned User Info left-column labels; buddy
      names remain admin-managed and separate.
- [ ] Each feature has tests in its tier, docs/PRD/developer/operations updates, and all new
      migrations apply cleanly on a fresh database.

## Features

Mission 11 ends at feature 71, so Mission 12 claims **72 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 72 | [Shop and Prop Warehouse](72-shop-and-prop-warehouse.md) — coins from completed daily-task days, admin-managed virtual cards/inventory, purchases and Used cards in Prop Warehouse | Done — [PR #218](https://github.com/RhaegarC/words-wizard/pull/218) merged | 09, 14, 26, 59–60, 64, 71 |
| 73 | [Buddy Management](73-buddy-management.md) — full admin buddy catalogue CRUD, bilingual names/order, five stage image uploads, active/archive, admin-managed buddy names | Done — [PR #219](https://github.com/RhaegarC/words-wizard/pull/219) merged | 06, 17, 28–31, 57, 67 |
| 74 | [Badge Management](74-badge-management.md) — admin edits existing badges' bilingual names/descriptions and images; fixed thresholds/facts and defaults | Done — [PR #220](https://github.com/RhaegarC/words-wizard/pull/220) merged | 28–31, 37, 60, 71 |
| 75 | [Timed-challenge score limit](75-challenge-score-limit.md) — stop at 1000 with remaining seconds converted 1:1 into final score | Done — [PR #222](https://github.com/RhaegarC/words-wizard/pull/222) merged | 53, 66 |
| 76 | [Profile UI enhancement](76-profile-ui-enhancement.md) — remove Profile heading lines, add separate editable user nickname used everywhere, right-align User Info labels | In review | 06, 14, 26, 38, 50, 64, 71, 73 |

## Sequencing caveats

- **Migrations 0010 → 0013** run in order; 72, 73, 74 and 76 each own one migration. Feature 75
  is client/shared only.
- **73 before or with 76 (naming split).** Feature 73 makes the admin buddy catalogue the sole
  source of buddy names and removes first-buddy naming; feature 76 adds the separate user
  nickname field and backfill. Keep `Profile.name`/API compatibility coordinated so no screen
  switches between buddy and user names.
- **72 introduces the coin currency.** Feature 72 owns coin earning in the daily-task completion
  paths (session commit, dictation save, challenge commit) and must be idempotent with the
  existing streak advancement; later features may add more item types but do not change coins.
- **74 depends on the badge catalogue shape** from 37/60/71; content-bundle overrides need client
  rendering updates in `BadgeShelf` and `NewBadgeStrip` without changing derivation.
- **R2 buckets.** Features 72–74 each introduce a dedicated bucket/binding and public image
  route; update `src/worker/wrangler.jsonc`, operations docs and operator provisioning.
- **75 is independent** of all other Mission 12 features and uses existing challenge data
  (counts + duration); land any time after 66.
- No new content vocabulary, avatars assets, buckets beyond the three listed, or deployment
  workflows.

## Out of scope

Shop: new item types beyond virtual cards (extensible later), XP-to-coin conversion, coin
backfill, refunds/cancellations, expiry or transfer of cards, stock reservations, per-child
purchase limits, parent/teacher approval or redemption workflows, staff views of owned/used
cards, equipping cards on profile/buddy. Buddy Management: per-child buddy editing/awarding,
changing stage thresholds (0/50/300/900/2000), user-editable buddy names, hard deletion of
buddies referenced by any child or archived stage art. Badge Management: creating/deleting badges,
editing thresholds/facts/criteria, per-child manual badges, revoking earned badges or changing
badge derivation. Score limit: changing the 60s clock, +5s/−3s adjustments, XP/badges/daily
tasks, persisting a score column, leaderboards or changing the normal timeout behavior. Profile
UI: new profile fields beyond nickname, editing the Microsoft account name/email/role, buddy
name editing, changing Profile tabs/contents beyond the listed layout changes, translations of
admin portal UI.
