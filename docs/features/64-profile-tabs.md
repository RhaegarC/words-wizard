# Feature 64 — Profile tabs

> Priority: Medium · Mission 10 · **Status: Done — merged in [PR #199](https://github.com/RhaegarC/words-wizard/pull/199)**
> Depends on: 14 (Settings/Profile), 38 (profile link and photo), 42 (dictation history),
> 53 (challenge history), 57 (badges/Profile cleanup).
> Blocks: none (feature 66 displays its score in the Profile Challenges tab; land this first or
> coordinate the list component).
> Source of truth: [Mission 10 sprint](00-mission-10-sprint.md).

## Summary

Replace the single long, scrolling Profile page with **five focused tabs** — **User Info,
Dictations, Challenges, Badges and About** — synced to the URL. The Dictations and Challenges
tabs embed their history lists, loading the first **10** items only when the tab opens and more
on **Load more** (newest first). The legacy standalone `#/dictations`, `#/challenges` and
`#/badges` routes redirect to the corresponding Profile tab.

## User story

As a **child or parent**, I want the Profile page organized into clear tabs for my info, saved
dictations, challenge history, badges and app info, so I can reach each area without scrolling
past everything else and without waiting for histories I did not open.

## Design

### Tabs and URL routes

- The Profile route remains `#/settings`; add a **tab** query parameter:
  `#/settings?tab=user|dictations|challenges|badges|about` (defaults to `user` when omitted or
  unknown; the default is the visible **User Info** tab).
- Five tab buttons in this order, labelled in both locale files:
  1. **User Info** / 用户信息
  2. **Dictations** / 听写
  3. **Challenges** / 挑战
  4. **Badges** / 徽章
  5. **About** / 关于
- Clicking a tab updates the hash (using the router) so browser back/forward and deep links
  work; the selected tab exposes accessible tab/tabpanel semantics (tab buttons with
  `aria-selected`/`role="tab"`, panels with `role="tabpanel"`), and the tab strip is usable on
  phone and desktop widths (wraps or scrolls horizontally without clipping labels).
- **Redirects:** `#/dictations` → `#/settings?tab=dictations`;
  `#/challenges` → `#/settings?tab=challenges`; `#/badges` → `#/settings?tab=badges`. The old
  standalone history/badges screens are removed; `#/dictations/:id` (dictation detail) remains a
  standalone route and its back action returns to `#/settings?tab=dictations`. Route parsing/build
  and `parentOf` metadata are updated so old hashes resolve to the Profile tab and tests cover
  each redirect.
- `#/settings` continues to hide the shell identity chip (feature 38) on every tab. Switching
  tabs does not reload the whole app/boot.

### User Info tab

- Keeps the existing profile controls in the tab: profile photo/avatar upload and remove
  (JPEG/PNG/WebP, 2 MB; existing API and error copy), language toggle, current topic +
  **Change topic** (topic picker returns to `#/settings?tab=user`), and Account (signed-in
  identity/context, privacy notice/link, Sign out with pending-commit warning modal).
- After saving a profile photo the app **stays on Profile → User Info**, updating the displayed
  avatar/profile state in place (no longer navigates to Home); Remove photo behaves the same way.
- Role/email remain server-owned and are not displayed (PRD 50); buddy avatar/name editing stays
  removed (feature 57).

### Dictations tab

- Embeds the owner's dictation history list directly in the tab (reuse the existing list UI/logic
  rather than a card linking away): newest first by creation time descending, **10 items per
  page**.
- **Lazy loading:** no request is made while the tab is inactive; when the tab becomes active the
  first page loads (`limit=10`). **Load more** fetches the next page with the existing keyset
  cursor and appends 10 items; no automatic infinite scroll. Shows loading, empty (“No dictations
  yet…” existing copy/link behavior adapted to the tab), error/retry and load-more states.
- Each row keeps the existing thumbnail/title/date/word-count presentation and opens the existing
  dictation detail route; returning goes back to the Dictations tab.

### Challenges tab

- Embeds the owner's timed-challenge history list directly in the tab: newest first by
  `finishedAt` descending, **10 items per page**, lazy first load on tab activation and **Load
  more** for subsequent pages, with loading/empty/error states. Empty state keeps the link to
  the Practice hub.
- Each row keeps date, correct/incorrect counts, time played and XP earned; feature 66 adds the
  computed score to this row when both features land.
- No API change: existing `GET /v1/me/challenges?limit=10&before=…` and
  `GET /v1/me/dictations?limit=10&before=…` are used by the provider client.

### Badges tab

- Renders the existing `BadgeShelf` catalogue inside the Badges tab (all medals/categories and
  topic trophies, loading/error states as today). The old Badges link beside the Profile title
  and the standalone `#/badges` page are removed; `#/badges` redirects to the tab.

### About tab

- Contains the existing About card copy, app version and content version, licence link, and the
  **Older progress** legacy-import card (`LegacyImportCard`; it still renders nothing when no
  legacy database is present).
- The PWA update-status slot (`UpdateStatusSlot`) remains at the top of the Profile page above
  the tabs so update prompts are visible on every tab.

### No data/API change

No migration, schema or Worker endpoint change. The only API-related change is the web client
requesting list pages with `limit=10` (existing endpoints already accept `limit`); server defaults
may remain unchanged. Shared owner-list logic remains intact.

## Acceptance criteria

- [x] Profile renders five tabs in order — User Info, Dictations, Challenges, Badges, About —
      with URL-synced `#/settings?tab=…` (default `user`), accessible tab semantics and usable
      mobile/desktop layout.
- [x] Old `#/dictations`, `#/challenges` and `#/badges` hashes redirect to the corresponding
      Profile tab; the old Badges header link is gone; dictation detail back returns to the
      Dictations tab.
- [x] User Info contains photo/avatar upload/remove, language, topic with Change topic, and
      account (privacy + sign out); saving the photo stays on User Info with the updated avatar.
- [x] Dictations tab embeds the history list: newest first, 10 per page, first request only when
      the tab becomes active, Load more for the next 10, loading/empty/error states, cards open
      detail.
- [x] Challenges tab embeds the history list with the same lazy 10-per-page newest-first paging
      and states; no history request happens while the tab is inactive.
- [x] Badges tab renders the badge shelf; About contains About copy, app/content versions,
      licence and the Older progress legacy-import card; update status stays above the tabs.
- [x] Both locale files carry the new tab labels/copy with key parity; page/router/API tests are
      updated; no API/schema change beyond `limit=10` requests.

## Test plan

- **Unit / route** — `src/page/test/router/routes.test.ts` and related: build/parse
  `#/settings?tab=…` for all five tabs, default/unknown tab behavior, redirects from
  `#/dictations`/`#/challenges`/`#/badges`, dictation-detail back target, `parentOf`/title behavior
  and all five tab labels in both locales.
- **API/client** — `src/page/test/api/ApiProgressProvider.test.ts` (and provider stub tests):
  `listDictations()`/`listChallenges()` requests carry `limit=10` (including with `before`
  cursors) and page rendering state logic stays intact.
- **Page/build** — no DOM renderer; `pnpm typecheck`, `pnpm build` and `pnpm build:portal` guard
  the tabbed Settings screen, embedded lists, lazy activation and redirects. Manual check:
  all five tabs on phone/desktop, deep-link redirects, browser back/forward, lazy request timing
  (no history calls until tab opens), Load more to >10 items, dictation detail back, photo save
  staying on User Info, language/topic/account/sign-out, badges and legacy card in About.
- **Docs** — docs/script tests and link checks.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (Profile screen: five tabs, URL, lazy history tabs, photo save
  behavior), `docs/prd/23-PRD-TimedChallenge.md` and `docs/prd/22-PRD-Dictation.md` if they name
  the history route/Profile entry.
- `docs/develop/page.md` (routes table/redirects, tab structure, list paging/lazy loading, profile
  photo flow, badges tab).
- Both `src/page/i18n/locales/en.json` and `zh.json` (tab labels, any moved copy; key parity);
  README status only when the feature lands.

## Risks

- **Deep links/back navigation.** Changing route ownership of `#/dictations`, `#/challenges` and
  `#/badges` can break existing links and back behavior; redirects and `parentOf` tests must cover
  every old hash and dictation detail.
- **Lazy-loading state.** Loading only when a tab is active can double-fetch or show stale errors
  on rapid tab switching; guard with an active/mounted check and a request-per-activation policy.
- **Photo save change.** Staying on User Info changes existing behavior/tests that navigate Home;
  update copy/tests and ensure the displayed avatar updates via the refreshed profile.
- **Tab layout on small screens.** Five labels may overflow a phone width; allow wrapping or
  horizontal scrolling without hiding tabs.
- **Feature 66 overlap.** The Challenges list row is also changed by feature 66; coordinate the
  shared list component/row to avoid conflicting implementations.

## Out of scope

Redesigning Profile content beyond moving existing sections into the five tabs; editing display
name/email/role or buddy avatar/name on Profile; changing photo upload limits/validation;
changing dictation review/detail/delete behavior or challenge landing/run behavior beyond route
entry; changing server page-size defaults or history API contracts; adding infinite scroll;
changing badge definitions/shelf content; removing legacy import; new profile fields, tables or
migrations.

## Verification

**Unit / route.** `src/page/test/router/routes.test.ts` covers build/parse for all five
`#/settings?tab=…` tabs, bare `#/settings` and unknown tabs defaulting to `user`, old
`#/dictations`/`#/challenges`/`#/badges` redirects to their Profile tabs, dictation-detail
`parentOf` returning the Dictations tab, and topic-picker settings return to User Info.
`src/page/test/domain/shellChrome.test.ts` keeps the chip hidden on `settings` across tabs;
`src/page/test/scripts/profile-cleanup.test.ts` asserts `BadgeShelf`, `DictationHistory` and
`ChallengeHistory` are embedded in Settings, standalone list/badges screens and old title link
are gone, and all five tab labels exist in both locales. `src/page/test/i18n/keys.test.ts`
keeps locale key parity.

**API/client.** `src/page/test/api/ApiProgressProvider.test.ts` verifies
`listChallenges()`/`listDictations()` request `limit=10` and carry the `before` cursor as
`limit=10&before=…` (returning the paged results).

**Page/build.** Targeted tests (`routes`, `ApiProgressProvider`, `profile-cleanup`, `keys`,
`shellChrome`) passed (5 files, 62 tests); the full page suite passed (45 files, 371 tests).
`pnpm typecheck`, `pnpm build` and `pnpm build:portal` pass, guarding the tabbed Settings screen,
embedded lazy histories, redirects and copy. The manual browser check (tab switching/back/forward,
lazy request timing, Load more past 10, dictation detail back, photo save staying on User Info,
Badges and legacy import in About) was not run in this environment.

**Docs.** PRD 50, 22, 23, 10 and 80 Appendix, and `docs/develop/page.md` describe the five tabs,
URL-synced routes/redirects, lazy 10-per-page history lists, Embedded badges/legacy and photo
save behavior; `page/test/scripts` and link checks passed.
