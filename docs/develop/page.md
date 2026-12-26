# Deploy the page

The page is a static Vite build: source in `src/page`, output in `src/dist`. Cloudflare Pages
builds it from Git and serves it — no GitHub deployment workflow and no Cloudflare credential are
involved.

## One-time setup

Connect the Pages project to `RhaegarC/words-wizard` with these settings:

| Setting | Value |
|---|---|
| Project name | `words-wizard-user` |
| Production branch | `master` |
| Root directory | `src` |
| Build command | `pnpm build` |
| Build output directory | `dist` |
| Build environment | Node 22, pnpm 10 |
| Preview deployments | Off |

Production URL: <https://words.nioh.uk>. Attach the custom domain under **Custom domains**; TLS
is automatic.

Set these in **Settings → Environment variables → Production** for the build:

- `VITE_ENTRA_CLIENT_ID` — the SPA application (client) id
- `VITE_ENTRA_TENANT_ID` — `common` for any Entra tenant and personal Microsoft accounts, or one
  tenant id to restrict sign-in
- `VITE_ENTRA_SCOPE` — `api://<client-id>/access_as_user`
- `VITE_API_BASE_URL` — `https://wordsapi.nioh.uk`
- `VITE_AVATAR_BASE_URL` — optional; `https://avatars.nioh.uk`. Unset means
  `<VITE_API_BASE_URL>/v1/avatars`.

They are public configuration; there is no client secret. The matching Worker vars and the D1
database are in [worker.md](worker.md); the full topology is in [operations.md](../operations.md).

Do not add a deployment workflow or a `CLOUDFLARE_API_TOKEN` secret: the Git integration owns
deployment, and `src/page/test/scripts/deployment-config.test.ts` asserts it.

**PWA icons.** `src/page/public/icons` is copied verbatim. `/icons/*` is cached for seven days and
the service worker precaches the files, so replacing artwork in place leaves the old image in
browsers. Bump the filename (`icon-192-v3.png`), update `manifest.webmanifest` and
`check-dist.mjs`, and keep `generate-icons.mjs` in step. An installed app can keep its old icon
until it is reinstalled.

The manifest is not precached: it is a `no-cache` network resource, and a worker that pins it would
keep serving the old manifest — and its old icon URLs — after the files behind them change.
`src/page/test/pwa/registration.test.ts` asserts both halves of that contract, and that
`UpdateProvider` sits at the application root so the worker registers on the sign-in screen too.

## Runtime and memory caching (feature 77)

The Workbox runtime cache keeps the existing `/art/`, `/v1/images/` and legacy R2 image rules and
adds cache-first rules for `/v1/shop-images/`, `/v1/buddy-images/`, `/v1/badge-images/`,
`/v1/avatars/` and `/avatars/` (the configured avatar host). Each new cache has separate
`maxEntries` bounds (300; word images 500) and a 30-day expiry. Image responses may be
cross-origin opaque (`status: 0`), so the image rules include
`cacheableResponse: { statuses: [0, 200] }`; without it Workbox would discard those responses and
never populate the cache. No API JSON or personal response is added to the service worker.

Private dictation photos use `src/page/api/dictationPhotoCache.ts`: an in-memory LRU bounded to 20
photos keyed by profile identity + dictation id, with in-flight request sharing so list/detail/
expanded views reuse one fetch. Failed loads are not cached; `DictationPhoto` still owns and
revokes its object URL. `ApiProgressProvider.deleteDictation` clears that photo's entry; profile
identity changes (`AuthProvider`), provider replacement/sign-out (`configureProgressProvider`)
clear all entries. Nothing is persisted to `localStorage`, IndexedDB or CacheStorage.

Daily tasks use `src/page/api/dailyTasksCache.ts`: in-memory entries keyed by profile identity +
UTC+8 day (`utc8DayKey`). `getDailyTasks(force)` returns the cached value on same-day remounts,
shares in-flight reads, and only caches a response whose `day` matches the requested UTC+8 day.
A generation counter plus per-provider in-flight tracking prevents a read started before an
invalidation from repopulating the cache. Successful session/accepted outbox commits, challenge
saves, dictation saves/deletes and profile topic changes invalidate that identity's daily tasks;
provider replacement/sign-out and identity changes clear everything. The card's Retry passes
`force = true` to bypass the cache; failures are never cached and a full reload starts empty.

## Local development

### Configure

The SPA reads four required build-time variables from `src/.env`, plus one optional avatar
variable. Copy the example and fill it in with the Entra SPA registration:

```bash
cd src
cp .env.example .env
pnpm install
```

| Variable | Local value |
|---|---|
| `VITE_ENTRA_CLIENT_ID` | the SPA application (client) id |
| `VITE_ENTRA_TENANT_ID` | `common`, or one tenant id to restrict sign-in |
| `VITE_ENTRA_SCOPE` | `api://<client-id>/access_as_user` |
| `VITE_API_BASE_URL` | `http://localhost:8787` |
| `VITE_AVATAR_BASE_URL` | optional; ignored on localhost/loopback, which always use `<VITE_API_BASE_URL>/v1/avatars` (`http://localhost:8787/v1/avatars`) |

`VITE_API_BASE_URL` points at the local Worker, never at production. With the registration set to
**Accounts in any organizational directory and personal Microsoft accounts**, keep
`VITE_ENTRA_TENANT_ID=common`; a GUID there pins MSAL to that tenant and returns `AADSTS50020` for
every account outside it ([bug 04](../../bugs/archive/04-out-of-tenant-signin.md)). The Entra registration
must list `http://localhost:8443/` as a redirect URI in addition to `https://words.nioh.uk/`, or
sign-in returns to an unregistered origin. It must also expose the
`api://<client-id>/access_as_user` scope and issue v2 access tokens; without those, sign-in
succeeds and the first boot fails with the generic retry screen. The full registration checklist
is in [operations.md → Entra ID](../operations.md#entra-id); the end-to-end sign-in flow and its
failure modes are in [login.md](login.md). `.env` is gitignored; these values are public
configuration, not secrets.

### Run against the local API

The page carries no content of its own: topics, packs, words, and progress all come from the
Worker and D1. Apply the migrations to the local database once, then run both processes in
separate terminals:

```bash
cd src
pnpm exec wrangler d1 migrations apply DB --local --config worker/wrangler.jsonc
pnpm worker:dev   # terminal 1, http://localhost:8787
pnpm dev          # terminal 2, http://localhost:8443
```

The Worker reads its matching vars from `src/worker/wrangler.jsonc`; that side of the setup,
including how to re-apply migrations and reset the local database, is in
[worker.md](worker.md#local-development). The local D1 database persists under
`src/worker/.wrangler/state/` and is gitignored.

### Debug

- Both dev servers print their URL, rebuild errors, and request logs to their terminals. The Vite
  server serves the SPA from `src/page/`, and the service worker is not registered in development
  (`devOptions.enabled` is false), so a stale cache is never the cause of a dev-only bug. Test PWA
  caching with `pnpm build && pnpm preview` instead.
- In the browser DevTools, filter the **Network** tab on `localhost:8787` to see every API call.
  A CORS error means the Worker's `ALLOWED_ORIGINS` does not list `http://localhost:8443`; a `401`
  means the token is missing or rejected — see the auth checks in [worker.md](worker.md#debug).
- `#/__routes` is a dev-only route table. It seeds a server profile through the same provider the
  app uses and clears local state (the unsent outbox, device flags, and the legacy Mission 1
  database), but it cannot reset the D1 profile. Use the `wrangler d1 execute` commands in [worker.md](worker.md#debug) for that.
- The Mission 1 IndexedDB database `WordsWizardDB` is imported once on the first boot after
  sign-in and deleted only after a successful import or an explicit discard in Profile. If this
  browser holds the prototype's incompatible version-1 schema, the import reports it as unreadable
  and Profile can discard it; otherwise clear site data for `http://localhost:8443` once.
- `pnpm typecheck` covers the page, test, and worker projects; `pnpm test` runs the whole suite.
  Neither starts either dev server.

## Shop and Prop Warehouse (feature 72)

The child sidebar/mobile navigation includes **Shop** (`#/shop?tab=shop`, default). The screen has
a pinned title/coin-balance header and tab strip (like Profile, so the tab position does not jump
when switching or scrolling) above two URL-synced tabs: **Shop** lists active reward cards with
image, localized title/description, formatted coin price and stock state; **Prop Warehouse**
(`#/shop?tab=warehouse`) lists one entry per owned purchase with image, localized text,
Available/Used state and **Use** for available cards. The formatted coin balance is shown in both
tab headers, prices and balances use shared `formatCoins` (trimmed decimals such as `1`, `1.5`,
`2.75`), and plural/singular copy comes from localized `shop.price`, `shop.coinsCount` and
`shop.confirmBuy` keys. Buying and using both confirm first, show busy/error/notice states, and
replace the screen state from the returned `ShopState` (`coins`, `items`, `cards`, `profile`);
the provider applies the returned profile snapshot so coins, boosts and the current buddy refresh
together. Empty states are “No rewards in the shop yet.”
and “Your Prop Warehouse is empty.”; all copy exists in both locales. Owned cards render their
stored snapshot, never the live item.

Each active Shop card with `item.stock > 0` shows the remaining stock in its footer beside the
formatted price and Buy button, using `shop.stockLeft` (`{count} left` / `剩 {count} 个`) and an
`aria-label` from `shop.stockLeftLabel` that includes the localized card title (for example
“Gift Card: 12 left”). At `item.stock === 0` the label is omitted and the existing **Sold out**
button state stays visible and disabled; insufficient-coins handling is unchanged. The label
reflects the latest returned `ShopState`, so a successful purchase updates the count immediately
while a failed purchase leaves it unchanged. Prop Warehouse cards and the admin Shop stock
display/edit are unchanged.

## Buddy catalogue (feature 73)

Buddy names and artwork are admin-managed catalogue data, not child input. Character Creation
(`#/create`) no longer shows a name field: it lists only **active** avatars from `getActiveAvatars()`
(in configured order), previews the selected catalogue art, and posts that avatar's English
catalogue name in the compatibility `characterName` field. The worker still stores that field on
the profile for backward compatibility, but buddy display names are resolved everywhere from the
catalogue with `buddyDisplayName(avatar, locale)` (localized name, other-language fallback, then id).

- `getAvatarSet()` returns every catalogue entry including archived buddies so an existing owner's
  current/collected buddy still resolves its name and art; `getActiveAvatars()` filters
  `archivedAt === null` for Creation and the Legendary picker.
- Home, My Buddy and the collection ignore legacy `buddies.name` and `profile.characterName` for
  buddy labels; `AvatarPortrait` / `AvatarStage` use `assetSrc`, which passes absolute
  `http(s)` stage URLs through and resolves bundled relative paths with `./`, falling back to a
  localized initial tile when a stage is missing or fails to load.
- No child screen edits a buddy name. The separate user nickname is feature 76: `profiles.nickname`
  is edited only in Profile → User Info and is never written to buddy rows or catalogue names.

## Profile, avatar, and role

`GET /v1/me` carries `email`, `profile.role`, `profile.userAvatarKey`, and the user's
`profile.nickname` (mirrored by `profile.name`). The page shows the nickname and photo; role and
email are server-owned and are never rendered.

**Nickname (feature 76).** `Profile.nickname` (falling back to `Profile.name`) is the child's own
display name and is used everywhere the child app shows the current user: Home's
`home.welcomeBack` greeting, the sidebar mini-profile name, the `ProfileLink` chip, and every
`avatarInitials(profile.name)` fallback. The Account row continues to show
`auth.signedInAs` with `auth.displayName` (the Microsoft sign-in name). On Character Creation the
screen validates `auth.displayName` with `validateCharacterName` and passes it as
`buildNewProfile({ nickname })`; the pure builder trims/validates it and falls back to
`defaultNickname(locale)` (`Friend` / `朋友`) when absent or invalid. `ApiProgressProvider`
includes `nickname` in the create payload and `toProfilePatch` forwards `nickname` to
`PATCH /v1/me/profile`.

**Profile link.** `AppShell` renders the top-right identity chip as a link to the Profile page
(`#/settings`) on every route except Home and the five main pages — Practice hub (`session-hub`),
My Words (`words`), Shop (`shop`), My Buddy (`character`) and Profile (`settings`) — plus dictation detail
(feature 71), where `hidesProfileChip` in `src/page/shell/chrome.ts` omits the shell chip. On
desktop the empty `.shell-topbar-quiet` bar collapses so those pages show no blank row; the brand
row remains on compact widths. Every other route (session family, word detail, etc.) keeps the
chip. The sidebar mini-profile is the second entry. The avatar photo or initial is a locked square in every
variant: `flex: 0 0 auto`, `aspect-ratio: 1 / 1`, fixed 38 px / 34 px / 46 px sizes and
`object-fit: cover` on photos, so a changing viewport cannot shrink or distort it. All variants
show the stored photo when `userAvatarKey` is set, otherwise the display name's first code point.
`ProfileLink` reuses the helpers in `src/page/avatar.ts`: `avatarUrl(baseUrl, key)` returns `null`
for a missing or malformed key, so a bad value degrades to initials instead of a broken image, and
`avatarInitials(name)` handles CJK and empty names.

**Profile photo.** The photo field accepts JPEG, PNG, or WebP. The browser preview comes from
`URL.createObjectURL` and is revoked when the file changes or the screen unmounts. Choosing a new
file uploads and saves it immediately via `uploadAvatar` (no Save button); **Remove** calls
`removeAvatar` immediately. While saving, the controls show Saving… and are disabled;
`onProfileUpdated(...)` then updates the avatar and the screen **stays on Profile → User Info**
(a refused upload or removal restores the stored photo and shows the error).

**Profile tabs (features 64 and 71).** `#/settings` is a five-tab screen addressed by
`#/settings?tab=user|dictations|challenges|badges|about` (default and unknown fall back to
`user`). `routes.ts` parses/builds the tab query (`SETTINGS_TABS`), and the old
`#/dictations`, `#/challenges` and `#/badges` hashes parse to the matching tab so the App guard
replaces them with the canonical Profile hash; `#/dictations/:id` stays a detail route whose
`parentOf` is the Dictations tab. `AppShell` hides the profile chip for every `settings` tab and
for `dictation-detail`; the detail page adds a top-left back button to
`#/settings?tab=dictations` separate from its Delete action.

`UpdateStatusSlot` and the tab strip are wrapped in `.settings-sticky`
(`position: sticky; top: 0` with an opaque background and `z-index: 15`), so they stay visible
while the active tab panel scrolls on desktop and phone; the slot renders nothing when empty.
Feature 76 removes the visible `.settings-head` eyebrow/title block (and the
`settings.eyebrow`/`settings.heading` locale keys); the shell's sr-only `h1` still uses
`common.screen.settings`. `AppShell` marks the settings route with `content-settings`, which
removes the content slot's vertical auto margin and top padding, hides the mobile brand row, and
disables the screen-in animation there, so the sticky block stays at the same top position across
tab switches and short/long tabs.

- **User Info:** one labelled two-column grid (`.settings-table` with `role="table"/"row"/
  "rowheader"/"cell"`) replaces the old cards. Rows are **Nickname**, Profile photo, Language,
  Topic and Account, with preview/Choose/Change/Remove auto-saved photo controls, language
  toggle, the current topic line with its inline **Change** button on the same line (the picker
  returns to `#/settings?tab=user`), signed-in name, privacy link and sign-out modal. Helper
  hints are small text in each row value; rows stack on narrow screens. Left-column row labels
  are 18px, vertically centred with the row value and right-aligned in the two-column layout
  (`justify-content: flex-end; text-align: right`), reverting to left alignment in the stacked
  `@media (max-width: 650px)` layout.
- **Nickname row (feature 76):** first row above Profile photo, labelled with
  `settings.nickname` and an inline `.settings-nickname-input` plus Save button. The screen
  keeps local `nickname` state initialised from `profile.nickname ?? profile.name` and reset on
  `profile.id` change. `validateCharacterName` drives inline `settings.nicknameError`; Save is
  disabled while unchanged, saving or invalid. A successful submit calls
  `progressProvider.updateProfile(profile.id, { nickname })`, then
  `onProfileUpdated({ ...profile, name: value, nickname: value })` so all current-user
  surfaces update immediately, and shows `settings.nicknameSaved` status for 3 seconds. Server
  failures keep the typed value and show `settings.nicknameSaveError` inline. The Account row
  still shows `auth.displayName`.
- **Dictations / Challenges:** `DictationHistory` and `ChallengeHistory`
  (`src/page/components/`) embed the owner histories with no visible three-line header; the
  standalone list screens are removed. `ApiProgressProvider.listDictations`/`listChallenges` send
  `limit=5` (plus the opaque `before` cursor for Load more). Components mount only while their tab
  is active, and `useHistoryList` initialises from the in-memory `historyCache` keyed by kind and
  profile id (`src/page/api/historyCache.ts`) when present, otherwise loading the first five
  newest-first records. Load more appends the next five to both the component and the cache.
  `ApiProgressProvider.saveChallenge`, `saveDictation` and `deleteDictation` clear the matching
  list (`saveChallenge` → challenges; `saveDictation`/`deleteDictation` → dictations);
  `configureProgressProvider` clears the cache on sign-out/provider replacement and `AuthProvider`
  clears it when the OID changes; a full reload starts empty (no browser storage). Initial errors
  offer Retry; an error on Load more leaves the cached rows and cursor in place for retry. The
  challenge empty state shows only its message in the Profile tab (no shortcut button).
- **Badges:** `BadgeShelf` renders only earned badges via `earnedBadgeGroups` (feature 71): medal
  categories with at least one earned medal and trophies for completed topics only, with no
  header; zero earned badges shows `badges.empty`. The old Badges title link and `BadgesScreen`
  are removed. Feature 74 layers admin overrides from `getBadgeOverrides()` over the defaults:
  `badgeCopy` / `badgeCopyForId` prefer complete bilingual override copy (including archived
  trophies), otherwise keep the existing i18n/template copy; `badgeImageUrlForId` renders an
  uploaded image with `object-fit: contain` in `BadgeShelf` tiles and `NewBadgeStrip`, falling
  back to the existing 🏅/🏆 mark when absent or on image error. Earned-only filtering, category
  order and badge order are unchanged.
- **About:** About card/versions/licence plus `LegacyImportCard`. `UpdateStatusSlot` stays above
  the tabs inside the sticky region.

Feature 57 removed the buddy name and avatar controls from Profile: the buddy can only change
through reaching Legendary and selecting an uncollected avatar on My Buddy. `PATCH /v1/me/profile`
accepts only `currentTopicId`, `locale` and (feature 76) `nickname`; `characterName` and `avatar`
are unknown fields.

Multipart requests deliberately omit `Content-Type`: the browser sets the boundary. The API
client's one `401` refresh-retry applies to them like any other request.

## My Buddy: feeding and collection (features 57/81)

`GET /v1/me` carries `profile.buddyFedXp` and `profile.buddies` (`id` instance id, `avatarId`,
legacy `name` always null, `fedXp`, `createdAt`, `legendaryAt`), `currentBuddyId`, and boost
windows (`doubleXpFrom`, `doubleXpUntil`, `doubleCoinFrom`, `doubleCoinUntil`); `profile.xp` is the
unspent wallet and `avatar` is the current buddy's avatar id. Stage and progress on Home/My Buddy
derive from the current instance (`findCurrentBuddy` by `currentBuddyId`, falling back to
`avatar`) with the existing `config.stages` thresholds (`buddyGrowth` in
`src/shared/buddy.ts`). Buddy display names are the catalogue's localized names (feature 73);
legacy per-child custom names are cleared/ignored.

- **Feeding:** My Buddy shows `feedXp / target` (Egg x/50, Hatchling x/300, Juvenile x/900, Adult
  x/2000, Legendary 2000/2000), the wallet and a **Feed** button. One click calls
  `progressProvider.feedBuddy()` → `POST /v1/me/buddy/feed`, moving
  `min(target − fedXp, wallet)`; the button is disabled when the wallet is empty or Legendary.
  The server sets `legendary_at` at 2,000 and records `stage.up`.
- **Collection/collection grouping:** `groupOwnedBuddies(profile.buddies, avatarIds)` lists all
  owned instances grouped by avatar in catalogue order with a `×count` badge when more than one is
  owned, including non-Legendary, current and archived-owned avatars; the list is view-only and
  an owned archived buddy keeps rendering from the full catalogue.
- **Buddy eggs (feature 81):** the free **Select new buddy** picker, `canSelectNewBuddy`,
  `uncollectedAvatarIds`, `POST /v1/me/buddy/select` and `progressProvider.selectBuddy` are
  removed. Buddy Eggs bought in the Prop Warehouse hatch duplicate instances via **Use** only when
  the current buddy is Legendary; the server switches `avatar`/`currentBuddyId` to a fresh
  `fed_xp = 0` instance without changing `profile.characterName` or the nickname.

## Paper dictation

Feature 42 adds an assessment-only dictation exercise under the session family:

| Hash | Screen |
|---|---|
| `#/session/dictation` | Instructions, clue level and Start |
| `#/session/dictation/run` | Three readings, difficulty countdown (15/10/5s per word), Next |
| `#/session/dictation/summary` | Completion and the required photo |

`parentOf` sends run and summary to the landing, and the landing to `#/session/hub`. The Practice
hub card sits directly after Daily session and is disabled with a reason at zero learned words or
no English voice.

`DictationProvider` (`src/page/dictation/`) is mounted for the three routes, keyed by the current
topic, like `SessionProvider`. It loads `getAllProgress` and the topic's words, builds the pool
(words with a progress row), selects up to 30 distinct words (`DICTATION_WORD_LIMIT`), and owns the
run: the reading and writing phases, the difficulty's wall-clock writing window
(`dictationWritingWindowMs(runDifficulty)` — Beginner 15s, Intermediate 10s, Expert 5s per word),
the retry after a speech failure, the record id, the photo and the save. `DICTATION_DIFFICULTY_RULES`
in `src/shared/dictation.ts` also owns the fixed XP per saved run (20/40/60); the provider sends
the captured `runDifficulty` with the save, the Worker credits that XP once per record, and the
summary/saved screens show `dictationXp(runDifficulty)` via `dictation.xpReward`. It writes no
progress or metric. The leave
guard and a `beforeunload` prompt cover a run in progress or a summary before save.

The landing shows a three-option radio group for the clue level. `difficulty` is the live landing
selection (default `DEFAULT_DICTATION_DIFFICULTY`, Beginner); `start()` copies it into
`runDifficulty`, and the run reads only `runDifficulty`, so changing the landing after a run starts
cannot alter that run. `reset()` returns both to Beginner. `dictationClue(difficulty)` in
`src/shared/dictation.ts` is the visibility matrix: Beginner `{ image: true, meaning: true }`,
Intermediate `{ image: true, meaning: false }`, Expert both false. The run omits the clue block
entirely at Expert; the speech-retry state uses the same captured level. Each level card's copy
states its per-word time and fixed XP reward. The three level cards sit
in one equal-width row (`.dictation-difficulty-options`) whose centred text wraps inside each card,
and
Start dictation and Back to practice share one no-wrap `.dictation-landing-actions` row; both fit a
320 px-wide screen without horizontal scrolling.

Speech uses `speakAsync` in `src/page/speech.ts`, which resolves `ended`, `failed` or `cancelled`
and treats a silent engine as a failure after 10 seconds. The voices-changed hook lives in
`src/page/components/useSpeechAvailability.ts`, shared with `SessionProvider`. The spelling is never
rendered during the run. The current word's clue — the authored image (or emoji) and, at Beginner
only, the Chinese meaning — is shown from the first reading until the window ends or Next; the cue
fields are in memory only, and the saved snapshot remains `{wordId, text}`.

The summary normalises the chosen image in `src/page/domain/photo.ts` (longest edge 1600px, JPEG
quality 0.85) and uploads it through `ProgressProvider.saveDictation`. The record id is generated
once when the run starts, so a retry after a failed upload reuses it. The private bucket is
emulated by `wrangler dev`; see [operations.md](../operations.md) for the production bucket.

The saved record in the child's Dictations history shows the snapshot as one flowing, numbered row
(`1. apple 2. banana 3. grape`) beside the photo. The `<ol>` keeps list semantics while its markers
are removed, so each item's own `n.` text carries the order; the row wraps and never scrolls
horizontally.

Clicking the record photo opens the same object URL in a fixed, dark overlay
(`role="dialog"`, `aria-modal`); clicking the photo, the close control, the backdrop or pressing
Escape closes it. Focus moves to the close control and returns to the photo, and the page behind
does not scroll. The list thumbnails stay non-expandable, and the overlay reuses the fetched bytes
so no second request is made.

## Timed challenge

Feature 53 adds the timed spelling game beside dictation:

| Hash | Screen |
|---|---|
| `#/session/challenge` | Rules (60s, +5/-3, 100-base score, 1000 early finish + time bonus, read once) and Start |
| `#/session/challenge/run` | Clock, live score + 1000 goal hint, picture/meaning clue, in-app keyboard and feedback |
| `#/session/challenge/summary` | Final score (including time bonus), correct/incorrect, time played, XP, badges, save state and Done |
| `#/settings?tab=challenges` | The owner's history embedded in Profile, 5 per page with lazy Load more |

`ChallengeProvider` (`src/page/challenge/`) wraps the three session routes, keyed by
`profile.id`. It loads `getAllProgress` and `getAllWords`, builds the pool across every topic
(`challengePool`) and creates the shuffled cycle queue (`createChallengeQueue`). The pure rules live
in `src/shared/challenge.ts`: the clock deltas (`CHALLENGE_START_SECONDS`,
`challengeDeltaSeconds`, `challengeRemainingSeconds`, `challengeEnded`), the feature 66/75 score
constants/helpers (`CHALLENGE_SCORE_BASE = 100`, `CHALLENGE_SCORE_CORRECT = 10`,
`CHALLENGE_SCORE_INCORRECT = 5`, `CHALLENGE_SCORE_LIMIT = 1000`, `challengeScore`,
`challengeScoreLimitReached`, `challengeTotalClockSeconds`, `challengeTimeBonus`,
`challengeResultScore`), `formatChallengeClock`, `gradeChallengeAnswer`,
`buildChallengeResult`, `challengeDurationSeconds`, and the keyset cursor. The shared spelling-input
helpers live in `src/shared/spellingInput.ts` (`appendSpellingLetter`, `removeSpellingLetter`,
`spellingTypedLetter`); `challenge.ts` re-exports them under its feature 54 names.

The landing wraps Start challenge and Back to practice in one no-wrap `.challenge-actions` row.
On the run, the answer field is read-only with `inputMode="none"` so it never opens the system
keyboard; `SpellingKeyboard` (`src/page/components/SpellingKeyboard.tsx`) renders QWERTY letter
rows, Backspace and the challenge's Check key and edits the provider's same `input` state.
Pointer presses on the keys keep focus on the field; `useSpellingKeys`
(`src/page/components/useSpellingKeys.ts`) handles hardware letters, Backspace and Enter
(Ctrl/Meta/Alt are ignored). The keyboard labels are `common.keyboardLabel` and
`common.backspace`; the confirm key's label comes from the screen. The run HUD shows the live
`challengeScore(correctCount, incorrectCount)` (starting at 100, +10 correct, −5 incorrect, floor
0) with the 1000 goal hint beside the clock. `ChallengeSummaryScreen` and each `ChallengeHistory`
row pass stored duration to `challengeResultScore` so a zero-answer timeout shows 0, a below-limit
run keeps its live score, and a run that reached or crossed 1000 adds the leftover whole-second
time bonus (1:1, possibly above 1000). In `ChallengeProvider.submit`, after an accepted answer
updates the counts and deadline, `challengeScoreLimitReached(...)` finishes the run immediately
before another word is loaded; the existing phase/deadline guards prevent double finish. The
score is computed from counts plus duration only — no API/schema/commit field or persisted column
— so old history rows also show their calculated score.

## Topic Exam part keyboard

The Topic Exam part (`ExamPartScreen`) uses the same shared keyboard (feature 58). Its answer field
is read-only with `inputMode="none"` and keeps the exam's autocomplete/spellcheck attributes; the
letters, Backspace and the confirm key (`exam.submit`) edit the exam answer through
`src/shared/spellingInput.ts`. The confirm key is disabled while submitting or while the trimmed
answer is empty; submitting disables the keys, and hardware letters/Backspace/Enter work while the
part is active through `useSpellingKeys`. The choice-based modes do not use the keyboard.

## Shared keyboard in every session spelling exercise (feature 65)

`SpellingExerciseView` (`src/page/components/SpellingExerciseView.tsx`) replaces the removed
letter-tile `SpellingBoard` in the `spellingBuilder` mode for **every** session context — Daily
session, Random Practice, Monthly Review and any other plan entry — while the internal mode id
`spellingBuilder` stays unchanged for content, attempts and payload compatibility. It renders the
picture/meaning clue, the typed-spelling prompt and first-letter hint, a read-only answer field
(`inputMode="none"`, autocomplete/capitalize/correct off, `spellCheck={false}`) and the shared
`SpellingKeyboard` (26 letters, **Space** from feature 68, Backspace, `exercise.spellSubmit`
Check). Hardware letters, the space bar, Backspace and Enter are handled by `useSpellingKeys`
while the exercise is active; modifier shortcuts are ignored and pointer presses preserve focus.
`SpellingExercise` carries no tiles or distractor letters.

Submitting a trimmed, case-insensitive, whitespace-normalised answer (`kind: "spelling"`), with an
empty/whitespace submit doing nothing, feeds the existing `SessionExerciseScreen` reducer ladder:
first miss shows the `exercise.firstLetter` hint, the keyboard/input disable during feedback, retry
clears the typed answer, the second miss shows the meaning hint and the third reveals the word;
correct answers keep the existing XP, attempts, completion and session payload behavior. Both
locales use `modes.spellingBuilder` “Spell the word” / “拼写单词”, `exercise.spellingPrompt` “Type
the word with the keyboard.” / “用屏幕键盘输入单词。” and the typed answer/Check keys; tile-only
`exercise.letter`/`exercise.removeLetter` keys and CSS are gone.

## Phrase support (feature 68)

`src/shared/headword.ts` owns the shared headword rules: one to five space-separated words of
ASCII letters with internal apostrophes/hyphens, at most 60 characters. Display keeps the typed
casing with collapsed spaces; `headwordKey` is the case-folded comparison key.
`isPhraseHeadword` detects multi-word headwords. `previewWordImport` splits on
newline/comma/semicolon/slash when any appears (spaces stay in phrases), otherwise on whitespace,
and preserves typed casing; admin writes and content validation use the same shape, exact-phrase
example containment and phrase-skipped allowlist. Fill-blank (`extractBlank`) blanks the whole
phrase with flexible whitespace and keeps plural matching only for single-word headwords.
`src/shared/spellingInput.ts` adds `normaliseSpellingAnswer` (trim, case-fold, collapse spaces)
used by `spellingBuilder.check`, `gradeChallengeAnswer` and exam `normalizeSpelling`; the keyboard
always shows a Space key and `spellingTypedLetter(" ")` returns a space. TTS reads the full phrase.

The run uses a wall-clock deadline, so a throttled background tab resumes at the real remaining
time. Each word is read once through `speakAsync`; a failed reading is ignored and never replayed.
On submit the answer is graded (trimmed, case-insensitive; empty does nothing), the deadline moves
by +5s or -3s, the counts and feedback line update, and the next word loads immediately while the
feedback shows the outcome and the correct spelling for 1.5s. Feedback shows the **previous** word's
spelling, never the current word's.

At the deadline **or** when the score limit is reached, the provider builds a normal `SessionResult`
with `kind: "challenge"` through `buildChallengeResult`, turns it into the standard payload with
`buildSessionCommit`, adds the `challenge` block, and saves once through
`ProgressProvider.saveChallenge`. A run with zero submitted answers sends a history-only payload
with the profile values unchanged, so the Worker stores only the session and history rows. The
summary auto-saves, retries with the same id, shows `NewBadgeStrip`, and enables Done only after
the save succeeds. The leave guard and `beforeunload` prompt cover the run and an unsaved summary.

## Daily sessions (feature 67)

`buildSession` (`src/shared/session.ts`) now runs **one whole pack per UTC+8 day** instead of a
five-word slice. `sessionSeed` uses `utc8DayKey(now)` for `kind = 'daily'` (other kinds keep
`localDateKey`), and `buildSessionCommit` writes the same UTC+8 value as `sessions.local_date`.

Pack selection in `selectEntries`:

1. If a live pack in the current topic was completed today — complete (every live word has a
   `pack_introductions` row in that pack) and its latest `introducedAt` falls on today's UTC+8
   day — that whole pack is repeated as `repeat` entries with no intro cards and no introduction
   rows (ties: latest completion, then later pack order).
2. Otherwise the first live pack in topic order (`order`, tie by id) with an unintroduced live
   word runs whole: unintroduced words are `new` (with `packId` and an intro card), words already
   introduced in that pack are `repeat`, and `plan.introductions` lists only the new pairs.
3. Otherwise the plan is empty and `caughtUp` is true.

Every entry gets `spellingBuilder` plus one non-spelling comprehensive mode in the shuffled
comprehensive block; `availableModes` still drops `listenChoose` without an English voice. There
is no word-slice cap and no pack title on Home or the landing; `newWords`, `practiceAgain`,
`screenCount` and `estimatedMinutes` derive from the whole-pack plan. Home's existing daily-task
card and `taskOneRoute` are unchanged by this feature.

## Practice one-screen layout (feature 69)

Feature 69 keeps every exercise screen on one iPad-landscape viewport without a page scrollbar.
`isCompactPracticeRoute` (`src/page/shell/chrome.ts`) marks the five exercise routes
(`session-exercise`, `session-free-exercise`, `review-exercise`, `session-challenge-run`,
`session-exam-part`); `AppShell` adds `content-compact-practice` to the content slot so the
short-landscape media query can tighten the page padding while leaving landings, summaries,
dictation and other routes alone.

The compact breakpoint is `(orientation: landscape) and (min-width: 1000px) and (max-height: 820px)`
in `src/page/index.css`, targeting 1024×768 and 1180×820 including Safari's reduced usable height,
while phone portrait/landscape and tall desktop keep the default spacing. It reduces practice
header/exercise margins, artwork, prompt/option spacing, challenge/exam vertical padding, feedback
panel padding and keyboard key height (44px touch target) while preserving the four-option layout.

For typed-spelling modes, `ExerciseFeedback`
(`src/page/components/exerciseFeedback.ts`) carries the title, detail and current action
(Next/Finish, Try again, Got it) from `SessionExerciseScreen`. `SpellingExerciseView` always
renders the feedback slot at a fixed height above the keyboard (empty until feedback) and passes
the action to `SpellingKeyboard`, whose bottom row
keeps Space and Check and adds the `spelling-key-action` key beside them; the keyboard stays
disabled during feedback except for that action, so the existing hint ladder, retry clearing and
submit rules are unchanged. Choice modes keep the existing `.feedback` panel under the options;
the compact query reduces its padding and margin, and the action button remains in the same panel.
Exam part sections carry `exam-part` (and the challenge loading/run sections carry `challenge-run`)
so the compact rules target only those screens. This is a layout-only change: no exercise logic,
scoring, timing, session accounting, route, copy, locale or API change.

## Random Practice runs

`SessionProvider` builds a Random Practice plan from
`sessionSeed(profile, now, "free", contentVersion, undefined, nonce)`. The nonce is generated once
per mount of the Random Practice family (`session-free`, `session-free-exercise`,
`session-free-summary`), so every entry draws a fresh sample and deck; a re-render or resume keeps
them. `buildRandomPractice` (`src/shared/randomPractice.ts`) unlocks when the current topic has two
fully introduced packs (`completedPacksFor`), pools eligible introduced and learned words from all
completed packs, samples up to 8 distinct words with a seed-derived RNG, and pairs each with every
available mode (five with an English voice; four without `listenChoose`). The 40/32 `(word, mode)`
entries are shuffled as one deck and stored as single-mode `SessionWord` entries; the reducer walks
the deck in order while `buildSessionResult` and `buildSessionCommit` aggregate each word's five
attempts into its one progress row. Daily sessions and monthly reviews pass no nonce and keep their
deterministic plan for the local day.

## Home Daily tasks card (features 59 and 70)

`DailyTasksCard` (`src/page/components/DailyTasksCard.tsx`) is the compact control in Home's
top-stats row, immediately before Streak (order: Daily tasks, Streak, Coins, Profile link);
the old below-practice list section is gone. It calls `progressProvider.getDailyTasks()` on mount
(`GET /v1/me/daily-tasks`); feature 77 serves a per-profile/UTC+8-day in-memory cache on ordinary
Home remounts, invalidated by task-producing saves/deletes or topic changes, while Retry passes
`force = true` for a fresh read. The trigger button shows a compact
check icon and `x/3` once loaded, with the accessible name from `dailyTasks.cardLabel`
(“Daily tasks X of 3”); while the first read is in flight it shows a spinner/placeholder and
`dailyTasks.loadingLabel`, and on failure an error mark with `dailyTasks.errorLabel`. All three
done adds the `is-done` accent (and keeps `3/3`). The button carries `aria-expanded` and
`aria-controls` for the dropdown.

Opening the card shows `.daily-tasks-popover`, absolutely positioned below the `.top-stats` row
anchored to its right edge (not the card, so it expands safely on narrow screens) and above the
rest of Home. The dropdown lists the three `DAILY_TASK_IDS` in order with their done/todo mark,
label, and shortcut button; all three done adds `dailyTasks.complete` inside the dropdown with no
extra reward claim. A shortcut closes the dropdown and navigates through
`dailyTaskRoute` (`src/page/domain/dailyTaskRoute.ts`): task 1 uses `taskOneRoute` in
`src/shared/dailyTasks.ts` (`#/session`, or `#/session/free` when `noNewWords` is true and the
current topic has at least two live packs), Dictation opens `#/session/dictation`, and Timed
challenge opens `#/session/challenge`. Loading shows `common.loading` inside the dropdown; a read
failure shows `dailyTasks.loadError` with Retry inside the dropdown without blocking Home. Document
listeners close it on outside pointer down or Escape (Escape also returns focus to the trigger).
The topbar and `.top-stats` wrap so the card, Streak, Coins and Profile link stay reachable
on phones, and the popover width is capped to the viewport. The copy lives under the `dailyTasks.*`
locale keys in both languages; the shared daily-task rules and API are unchanged.

## Daily-task streak and badges (feature 60)

Home's top streak stat and My Buddy's streak card display the server's effective daily-task streak
from `/v1/me` (`streakCount`/`bestStreak`): consecutive UTC+8 days whose three daily tasks are
complete, ending today or yesterday (0 if older). The client no longer computes a streak in
`buildSessionCommit` and does not send streak fields; the Worker owns advancement. After a session,
challenge or dictation save the page re-reads `/v1/me` (the dictation save refreshes the snapshot
and calls `onProfileUpdated`) so returning to Home shows the new effective streak. Feature 78
removed Care Tokens/dormancy and replaced Home's Care Tokens stat with the coin balance; the
Profile Badges tab renders the six ordered streak tiers
(7/14/30/90/180/365 best-streak days, 18 medals plus topic trophies) from the same `bestStreak`,
filtered by feature 71 to earned entries only.

## Care Token removal (feature 78)

Home's top stats row is now Daily tasks, Streak, Coins and Profile link; the coin stat uses the
shared coin icon and `view.coins` from `buildHomeView`. Home no longer shows a buddy
awake/sleepy/sleeping line, vitality meter or token hint. My Buddy drops the sleep mark, state
line, vitality card, Care Token stats and freeze/wake controls; Session Summary drops Care Token
stats and token progress. `SleepOverlay`, `useCareAction`, `shared/character.ts` and
`shared/dormancy.ts` are removed, `/v1/me/care` and care fields are gone from `/v1/me` and session
commits, and the care/sleep locale keys are deleted. Migration `0014_remove_care_tokens` drops the
four profile care/dormancy columns; old Mission 1 care/wake import fields are accepted and
ignored.

## Coin cent (feature 79)

Server coin values are stored as integer cents, while the page keeps the decimal boundary fields
`coins` and `priceCoins` unchanged. Home's coin stat, the Shop balance header, card price labels,
buy confirmations and the portal list/form all format through `formatCoins` from
`src/shared/coins.ts`, which trims trailing zeros; Home renders `formatCoins(view.coins)` and
Shop passes `{ amount: formatCoins(...), count } ` to its localized copy so English selects
`1 coin` / `1.5 coins` while Chinese uses `1 金币` / `1.5 金币`. The page performs no
floating-point coin arithmetic: purchase eligibility uses the shared `purchaseBlockReason` integer
cents check, and the provider passes decimal values from the API through unchanged (updating the
cached profile's `coins` from the returned balance). The admin Shop price input is a number field
with `min=0` and `step=0.01`, loads through `formatCoins`, and submits numeric `priceCoins`.

## System items, boosts and buddy eggs (feature 81)

`ShopState` now includes the updated `profile` snapshot alongside `coins`, `items` and `cards`.
The provider applies `state.profile` to its cached snapshot and `ShopScreen` calls
`onProfileUpdated({ ...profile, ...state.profile, id: profile.id })` after every purchase/Use so
Home, Shop/Warehouse, the current buddy and boost windows refresh immediately.

- **Shop and Prop Warehouse:** items/cards expose `kind` and `buddyAvatarId`; system copy is
  localized from the API and rendered with `systemItemEmoji(kind)` when no image exists. Buddy egg
  default art resolves through `assetSrc(item.imageUrl)` (or the owned snapshot). System cards show
  a localized kind label. The sticky Shop header shows active **Double XP** / **Double Coins**
  chips with `boostExpiryDay(until)`; active boosts disable **Use** on another card of that kind
  with the `shop.boostActiveBlocked` label, and kind-specific notices/errors cover boosts, eggs and
  Streak Freeze. Custom card/stock behavior is unchanged.
- **Home:** `buildHomeView` reports active `doubleXpUntil`/`doubleCoinUntil` (null when inactive);
  `HomeScreen` renders compact status chips near the top using `home.boostStatus` and the UTC+8
  expiry day.
- **My Buddy:** `findCurrentBuddy` selects the current instance by `currentBuddyId` (fallback
  avatar id); `groupOwnedBuddies(profile.buddies, avatarIds)` lists all owned instances grouped by
  avatar in catalogue order with a `×count` badge for duplicates, including non-Legendary/current/
  archived-owned avatars. The old free **Select new buddy** picker, `canSelectNewBuddy`,
  `uncollectedAvatarIds`, `provider.selectBuddy` and its route/copy are removed; buddy eggs in the
  Prop Warehouse are the only way to start another buddy.
- Both locales carry the system item names/descriptions and boost/egg/streak status and error copy
  under `shop.*`, `home.boost*` and the updated `character.collectionEmpty`.

## Word visuals

The child app renders every word visual through `WordArtwork`: the authored image when one exists,
the emoji as the fallback. The portal's pack history and picker use `wordThumbnail`
(`src/portal/thumbnail.ts`) through one `WordThumb`, with the same image-first rule. Feature 62
removed the Free Practice picker and its word chips; the Random Practice landing shows no word
artwork. The session intro/landing is unchanged; feature 46 did not add artwork there.

## Deploy

1. Open a pull request against `develop`. CI runs `typecheck`, the tests of the
   changed part (`src/page` here), `build` and `check:dist`. A release PR to `master` runs the
   full suite.
2. Merge the pull request, then promote `develop` → `master`. The merge into `master` is the
   release action.
3. Pages rebuilds automatically. Watch it under **Workers & Pages → words-wizard → Deployments**.
4. Verify the deployed build and its API from the repository:

   ```bash
   cd src
   EXPECTED_CONTENT_VERSION=0.3.0 pnpm check:deploy
   ```

   It checks the Pages document and a hashed asset, the Worker `/health`, the content version
   and ETag, the allowed CORS origin, and that an unlisted origin gets no CORS header.

## Rollback

**Workers & Pages → words-wizard → Deployments** → pick the previous successful deployment →
**Rollback**. The page stores no learner data, so D1 is unaffected by an app rollback.
