# Feature 71 — Profile UI enhancement

> Priority: Medium · Mission 11 · **Status: Done — merged in [PR #211](https://github.com/RhaegarC/words-wizard/pull/211) with follow-ups in [PR #213](https://github.com/RhaegarC/words-wizard/pull/213)**
> Depends on: 14 (Settings/Profile), 37–38 (badges and Profile cleanup), 42–43 (dictation history and
> detail), 53 and 64 (challenge history and Profile tabs), 66 (challenge score in history rows).
> Blocks: none.
> Source of truth: [Mission 11 sprint](00-mission-11-sprint.md).

## Summary

Polish the tabbed Profile page picked from the backlog:

1. Keep the Profile title block and the five-tab strip pinned at the top while the active tab
   scrolls.
2. Turn User Info into one two-column table of the four existing rows instead of cards.
3. Dictations and Challenges tabs lose their three-line headers, use a page size of **5**, and
   cache their lists in memory so switching tabs does not re-fetch them.
4. Badges shows only earned badges, with no header.
5. Dictation detail gets a top-left back button and no avatar/name chip.

No new account behaviour, fields, API routes or schema change.

## User story

As a **child or parent**, I want the Profile tabs to stay in place while I scroll, the information
to read as a compact table, the history lists to appear instantly without a network wait on every
tab switch, and the dictation detail to be easy to leave. As a **teacher/parent reviewing badges**,
I want to see only what the child has earned, without a long wall of locked badges.

## Design

### Pinned title and tabs

- Wrap the Profile title block (`.settings-head` with eyebrow/title), the PWA update status slot,
  and the `.settings-tabs` strip in one sticky container (for example `.settings-sticky`) using
  `position: sticky; top: 0` with an opaque background and adequate stacking order, so the title
  and tabs stay visible while the active tab panel scrolls underneath, on desktop and phone.
- The tab strip keeps its horizontal scrolling when tabs do not fit. Content is not clipped under
  the sticky block; anchor/scroll position and browser back/forward tab switching stay as today.
- `UpdateStatusSlot` remains visible above the title inside the sticky region when it has content;
  it adds no extra block when empty.

### User Info table

- Replace the `photoCard`, `languageCard`, `topicCard` and `accountCard` cards in the User Info
  tab with one two-column table (semantic table/row structure or an equivalent accessible labelled
  grid) with these rows, in order:
  1. **Profile photo** — current preview/initials and Choose/Change/Remove controls; the chosen
     file or removal saves immediately (no Save button), with the existing photo validation/save
     errors.
  2. **Language** — the existing English / 中文 toggle and locale-save error.
  3. **Topic** — the current bilingual topic title on the first line with an inline **Change**
     button after it.
  4. **Account** — the signed-in display name, privacy notice link and Sign out (same modal).
- Each row keeps its existing actions, disabled states and error messages; the existing helper
  hints remain as small secondary text in the row value where copy exists. Rows stack vertically
  on narrow screens (label above/beside value) while keeping the table's label→control structure.
- No field is added, removed or made editable; buddy name/avatar remain absent as decided in
  feature 57; About and Legacy import stay in the About tab.

### Dictations and Challenges tabs

- Remove the visible three-line header block (`<header>` with eyebrow, `<h3>` title and lead
  paragraph) from `DictationHistory` and `ChallengeHistory`. Keep any screen-reader heading if
  needed via the tab button's accessible labelling; no new visible copy.
- Change the client history page size from 10 to **5** (`HISTORY_PAGE_LIMIT` used by
  `ApiProgressProvider.listDictations`/`listChallenges`): first request `limit=5`, each Load more
  also requests the next 5. The server limit handling is unchanged.
- Cache the lists in memory for the signed-in app session:
  - a small cache keyed by profile identity and list kind (dictations / challenges) stores the
    loaded items and `nextCursor`; the tab component initialises from the cache when present and
    only calls the provider when there is no cached state;
  - Load more appends to both the component and the cache;
  - invalidate the relevant list when a new dictation is saved (`saveDictation`), a new challenge
    is saved (`saveChallenge`), a dictation is deleted (`deleteDictation`), the profile identity
    changes, or the user signs out; a full page reload starts empty (no `localStorage`/`sessionStorage`);
  - errors still show the existing retry path when no cached list exists; an error on Load more
    leaves the cached items and allows retry.
- Row contents and both empty states stay as they are (challenge rows keep their score from
  feature 66).

### Badges tab

- `BadgeShelf` in the Badges tab drops its header block (eyebrow, subtitle and progress count).
- Render **only earned badges**: filter the catalogue with `isBadgeUnlocked`, keep category
  headings only for categories with at least one earned badge, and show topic trophies only for
  completed topics (no locked medals, locked trophies or empty categories).
- If the child has earned no badge yet, show a short empty-state line (new `badges.empty` copy in
  both locales, e.g. “No badges yet.”) in place of the grids.
- `useBadgeFacts`, catalogue derivation and badge names/descriptions stay unchanged.

### Dictation detail

- Add `dictation-detail` to the chip-hidden routes in `src/page/shell/chrome.ts`, so the shell
  avatar + name chip is not shown on the detail page.
- Add a top-left back button to `DictationDetailScreen` that returns to
  `#/settings?tab=dictations` (the existing `dictationReview.back` copy or a dedicated accessible
  label), separate from the existing delete action. Keep the date, topic title, word count,
  numbered word list, photo/full-screen view and delete behaviour.
- The detail route remains standalone; browser/back navigation and `parentOf` continue to resolve
  to the Dictations tab.

### Data and API

No migration, schema, Worker route or new field. The only client/API-facing change is `limit=5` on
the two existing history list calls and the in-memory cache; badge filtering and Profile layout are
client-only. New copy is limited to the badge empty state and any accessible table/back-button
labels, in both locales.

## Acceptance criteria

- [x] The Profile title block and five-tab strip stay pinned at the top while the selected tab's
      content scrolls, on desktop and phone; the PWA update status remains above/inside the pinned
      region when present.
- [x] User Info is one two-column table with Photo, Language, Topic and Account rows containing
      the same controls, actions, errors and helper text; rows stack on narrow screens.
- [x] Dictations and Challenges have no visible three-line header, request 5 records per page
      (first page and Load more), and reuse the in-memory cache when switching tabs without an API
      request; cache invalidates on a newly saved dictation/challenge, dictation delete, profile
      change and sign-out; reload starts fresh.
- [x] Badges tab has no header, shows only earned medals/trophies under non-empty categories and
      a short empty state when none are earned.
- [x] Dictation detail hides the shell avatar/name chip and has a top-left back button to Profile →
      Dictations; the rest of the detail is unchanged.
- [x] Both locales cover new copy; page tests for the cache/limit/chip/route and existing profile
      and badge tests stay green; no schema/API change.

## Test plan

- **Unit / page** — new/extended tests for the in-memory history cache (hit/miss, append, clear on
  save/delete/profile change/sign-out), `ApiProgressProvider` requests using `limit=5`, and the
  chip-hidden route set including `dictation-detail`; locale parity test for new keys; existing
  badge derivation tests stay green.
- **Manual** — desktop and phone: sticky title/tabs with long User Info/Dictations/Challenges
  content; table rows and controls at both widths; switch tabs repeatedly and confirm no history
  request in the network panel after the first load; save a dictation/challenge and delete a
  dictation to confirm invalidation; earn/lock badges and check only earned ones show; open a
  dictation detail and confirm no avatar/name chip and the back button returns to the Dictations
  tab; reload and confirm lists refetch once.
- **Regression** — About/Legacy import, language/topic/sign-out, dictation detail delete/full-screen
  photo, challenge history score and badges behaviour stay green.

## Verification

2026-12-19 — `pnpm test`: 118 files passed, 1 skipped; 1511 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and
`pnpm check:dist` passed.

New unit coverage: `page/test/api/historyCache.test.ts` (hit/miss keyed by kind and identity,
append, clearing one identity/kind/all); `page/test/api/ApiProgressProvider.test.ts`
(`limit=5` dictation requests and cache invalidation on challenge save, dictation save, dictation
delete and provider removal/sign-out); `page/test/domain/badgeView.test.ts`
(`earnedBadgeGroups`: empty facts, non-empty categories only, completed-topic trophies only);
`page/test/domain/shellChrome.test.ts` (`dictation-detail` hides the profile chip);
`page/test/domain/profileEnhancementCopy.test.ts` (`badges.empty` and `settings.topic` in both
locales). Existing route tests already cover `dictation-detail` returning to the Dictations tab.

**Verification-only (layout/interaction):** the page tier has no DOM renderer, so sticky
positioning, the table's narrow-screen stack, tab cache reuse in the mounted component, the back
button and earn-filtered rendering are guarded by typecheck/build and the unit tests above.
**Manual check remains required** on desktop and phone per the Test plan: sticky title/tabs,
table rows, no history request on repeated tab switches after first load, invalidation by
save/delete/sign-out, earned-only badges and empty state, dictation detail chip/back button, and
reload refetch.

## Documentation impact

- `docs/prd/50-PRD-Profile.md` (and the profile/home navigation notes) for the pinned header, table
  and list behaviour.
- `docs/develop/page.md`: Profile sticky/table, history cache/page size, badge filtering and
  dictation detail chrome.
- No PRD/API/schema change to account or history records.

## Risks

- **Cache staleness.** Device/other-tab changes can make a cached list stale until a run/delete or
  sign-out; accepted for an in-memory session cache. A full reload always refetches.
- **Sticky overlap.** The pinned block must not cover focused controls or hide content when the
  update status or a long tab strip wraps on a narrow screen; test with a visible update prompt.
- **Table responsiveness.** A two-column table can overflow on phones; rows must collapse cleanly
  without losing labels or controls.
- **Empty badges.** A child with no badges now sees a mostly empty tab; the short empty-state copy
  replaces the old full catalogue, as requested.
- **Back-button semantics.** The back button is an explicit navigation to the Dictations tab while
  the browser back still follows history; both should land on the same tab in the normal flow.

## Out of scope

Changing account, privacy, language, topic or sign-out behaviour beyond the table layout; new
Profile fields or editing buddy/name; server-side history caching or pagination changes; deleting
or editing badges; changing badge derivation/thresholds or the badge catalogue; changing
Dictation detail data, photo viewer or delete rules; sticky headers on other pages; a new icon or
visual design system.
