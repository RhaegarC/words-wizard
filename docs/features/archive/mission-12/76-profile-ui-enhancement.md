# Feature 76 — Profile UI enhancement

> Priority: Medium · Mission 12 · **Status: Done — merged in [PR #223](https://github.com/RhaegarC/words-wizard/pull/223)**
> Depends on: 06 (Character Creation/account display name), 14 (Settings/Profile), 26 (profile
> email/role and R2 photo), 38 (Profile cleanup), 50 (Profile PRD), 64 (Profile tabs/User Info
> table), 71 (Profile layout/table polish), 73 (admin-managed buddy names).
> Blocks: none.
> Source of truth: [Mission 12 sprint](00-mission-12-sprint.md).

## Summary

Three focused Profile changes:

1. Remove the top “Your profile” eyebrow and “Profile” heading lines from the Profile page.
2. Add an editable **user nickname** as the first row of User Info, above the profile photo; this
   is the child's/user's own name, separate from admin-managed buddy names, and it is used
   everywhere the child app displays the current user.
3. Right-align the left-column text labels of the User Info table.

## User story

As a **child or parent**, I want to set a nickname for the child (separate from the buddy's
name), see it used in greetings and the sidebar, have Profile open straight to its content
without repeating the page title, and read the User Info table labels neatly aligned to the right
next to their values.

## Design

### Remove Profile heading lines

- Remove the visible `.settings-head` block (the eyebrow “Your profile” / `settings.eyebrow` and
  the title “Profile” / `settings.heading`) from the Profile page.
- Keep the sticky header region containing the PWA update status slot (when present) and the
  five-tab strip; adjust spacing so tabs sit cleanly at the top without a blank title gap. The
  sticky behaviour from feature 71 is preserved and still works on phone/desktop.
- The shell's visually hidden `<h1>` (using the existing `common.screen.settings` title
  “Profile” / “个人资料”) remains for accessibility and document title purposes. Remove the
  now-unused `settings.eyebrow`/`settings.heading` locale keys if nothing else references them;
  update locale tests accordingly. No tab labels or contents change.

### Separate editable user nickname

- Add a new user-owned profile column **`profiles.nickname`** (not the buddy name). Add migration
  **`0013_profile_nickname`**:
  - existing profiles are backfilled with their current displayed user name (the value
    previously shown from `Profile.name`, i.e. the profile's current name) so greetings/sidebar
    do not visibly change on upgrade;
  - new profiles capture the **Microsoft account display name** at profile creation as the
    initial nickname (the client passes `auth.displayName` through the existing create-profile
    request), falling back to **“Friend”** (English locale) / **“朋友”** (Chinese locale) if the
    account has no usable display name;
  - add a NOT NULL/check or validation policy keeping nicknames non-empty.
- **Separate from buddy names:** per feature 73, buddy names are admin-managed catalogue names
  (not child-editable). The nickname belongs to the child/user and never changes buddy data.
- **API/profile shape:** `GET /v1/me` exposes the nickname as the current profile display name
  (`ServerProfile.name` / client `Profile.name`, with an explicit `nickname` field/alias where
  useful); `characterName`/buddy name resolution follows feature 73. `PATCH /v1/me/profile`
  accepts an editable **`nickname`** field (only this user's own profile via the existing
  authenticated owner route; no user id in body/path). Validation: trim, non-empty, max **16
  Unicode code points**, reject control/line-break characters (same rule as
  `validateCharacterName`), return the existing validation error shape on rejection. Nickname
  is not globally unique; no email/role changes.
- **Profile creation:** Character Creation no longer asks for a buddy name (feature 73); it does
  not add a nickname input either. The client sends the account display name (from the existing
  auth session) in the creation payload as the initial nickname; server validates and applies
  the fallback if missing, and the value can be edited later in User Info.

### User Info nickname row and layout

- Add **Nickname** as the **first row** of the User Info table, directly above **Profile photo**
  (order: Nickname, Profile photo, Language, Topic, Account). The row uses the existing
  `role="table"`/row/label/cell structure and styling.
- **Editing:** an inline text input (value loaded from `profile.nickname`/`name`) plus a
  **Save** button; Save is disabled while unchanged, busy or invalid. Success calls the profile
  patch, updates the profile state (`onProfileUpdated`) so Home/sidebar/initials update
  immediately, and shows a brief saved notice; failure keeps the entered value and shows the
  inline validation/server error (conflict/auth errors follow existing shell handling). Reset
  the input when the profile changes/signs out.
- **Where the nickname is used:** all child-app surfaces that show the current user's name:
  - Home welcome greeting (`home.welcomeBack` + profile name);
  - sidebar mini-profile name;
  - shell top-bar profile chip (`ProfileLink` chip variant) when shown;
  - avatar initials fallbacks (Home compact profile link, sidebar mini-profile initial, User
    Info photo placeholder `avatarInitials`);
  - the new User Info nickname value itself.
  The **Account** row continues to show the Microsoft account sign-in name
  (`auth.displayName` / signed-in-as copy) as account context; it is not replaced by the
  nickname. Buddy names / hero / My Buddy / collection are untouched (feature 73 catalogue).
- **Left-column alignment:** in the User Info two-column table, right-align the row labels
  (left column text aligned to the right edge next to the value column, e.g.
  `text-align: right; justify-content: flex-end`), on desktop and narrow two-column widths;
  keep the existing narrow stacked fallback readable (label above value, no clipping). The
  Nickname label follows the same alignment.
- Both locales carry the new “Nickname” label/placeholder/error/saved copy
  (`settings.nickname`, etc.) with key parity; existing settings-account/photo/language/topic
  copy stays.

### Data/API summary

- Migration `0013_profile_nickname`: add `profiles.nickname`, backfill existing rows from current
  profile display name, defaults/handling for new rows; no buddy-name data changes beyond
  feature 73's catalogue naming.
- Worker: `PATCH /v1/me/profile` accepts `nickname` (validated) and returns the updated profile;
  profile creation accepts initial nickname/fallback; profile reads return nickname. No new
  table/routes beyond the migration and existing owner endpoints.
- Page: Profile User Info first row + save handler, removal of `.settings-head`, nickname used
  via `Profile.name` everywhere; CSS right-aligned row labels; locale keys/tests.

## Acceptance criteria

- [x] Profile no longer renders the visible “Your profile” eyebrow or “Profile” heading lines
      while update status + tabs remain sticky and the sr-only shell h1 still labels the page.
- [x] `0013_profile_nickname` applies cleanly; existing profiles keep their current displayed
      name as nickname; new profiles default to the Microsoft account display name captured at
      creation, falling back to “Friend”/“朋友” when unavailable.
- [x] User Info has a Nickname first row above Profile photo with inline input + Save; trimmed
      1–16 code-point validation (no line breaks) rejects invalid/empty values; save persists via
      the authenticated profile patch and updates every user surface immediately; errors are
      shown inline.
- [x] Nickname is separate from admin-managed buddy names and appears in Home greeting, sidebar
      mini-profile, shell profile chip, all avatar initials fallbacks and User Info placeholder;
      the Account row keeps the Microsoft account sign-in name; buddy screens/names are
      unaffected.
- [x] User Info left-column labels (including Nickname) are right-aligned in the two-column
      table and remain usable on narrow stacked layouts.
- [x] Both locales carry the new copy with key parity; old visible heading copy is removed/handled;
      tests cover validation/backfill/profile patch/nickname rendering/CSS source and docs are
      updated.

## Test plan

- **Unit / validation** — profile input validation accepts trimmed nicknames up to 16 code
  points/emoji/CJK and rejects empty, over-16, control/line-break values; fallback selection
  (“Friend”/“朋友”) when account display name is absent; existing profile patch rules/tests
  updated for `nickname`.
- **Model/database** — schema/migration 0013 adds the column/default/backfill; existing
  `character_name`/buddy rows untouched by nickname migration; scratch DB migration preserves
  profile fields; host profile create/patch/get tests cover account-name capture, fallback,
  validation, ownership isolation and persisted restart.
- **Page** — no DOM renderer; typecheck/build guard `.settings-head` removal, sticky update/
  tabs, first-row Nickname input/save handler, `Profile.name` propagation to Home/sidebar/
  ProfileLink/initials, and right-aligned label CSS; locale parity tests for new copy; existing
  Profile/route/photo-tabs tests stay green. Manual check: Profile desktop/phone with/without
  update status, nickname save/reload/error, greeting/sidebar/chip/initials update, account row
  unchanged, narrow stacked rows and right-aligned labels.
- **Docs** — script/link tests; PRD/page docs updated.

## Verification

- `cd src && pnpm exec vitest run page/test shared/test worker/test/profileInput.test.ts worker/test/schema.test.ts`
  — 88 files / 1101 tests passed, covering `validateCharacterName`/fallback selection,
  `buildNewProfile`, CreateScreen display-name capture, profileInput create/patch nickname
  validation (16 code-point boundary, emoji, CJK, blank/control/line-break rejection), provider
  create/patch mapping, schema/migration assertions, locale key parity and the Feature 76
  source/CSS tests (heading removal, sticky slot/tabs, first-row Nickname input/Save/errors,
  user-name surfaces, Account row, right/left label alignment).
- `cd src && pnpm exec vitest run worker/test/userData.test.ts -t "profile creation|profile patch"`
  — 15 host tests passed (40 skipped by the name filter): creation defaults and fallback
  `Friend`/`朋友`, account-name initial nickname, duplicate nicknames allowed, patch trim,
  persistence on later reads, invalid nickname rejection leaving data unchanged, owner isolation
  and nickname preservation across buddy selection.
- `cd src && pnpm exec vitest run worker/test/database.test.ts -t "migration 0013"` — 1 scratch
  database test passed (58 skipped): migration 0013 backfills existing profiles from
  `character_name`, leaves buddy rows untouched, defaults new rows to `Friend` and rejects a
  blank nickname through the CHECK constraint.
- `pnpm typecheck`, `pnpm build` and `pnpm check:dist` passed.

## Documentation impact

- PRD [50-PRD-Profile.md](../../../prd/50-PRD-Profile.md) (Profile page layout, separate editable
  nickname and account row behavior), [05-PRD-Onboarding.md](../../../prd/05-PRD-Onboarding.md)
  (buddy name removal per 73; account-name nickname default), [80-PRD-Appendix.md](../../../prd/80-PRD-Appendix.md)
  decision log.
- `docs/develop/page.md` (Profile header removal, nickname row/save, user-name surfaces, table
  alignment), `docs/develop/worker.md` (migration 0013, profile read/create/patch nickname
  rules), `docs/prd/40-PRD-MyBuddy.md` if it references profile display names.
- Both locale files; no admin portal copy changes beyond buddy names handled by 73.

## Risks

- **Name-source confusion.** Two names exist (user nickname vs admin-managed buddy names);
  keep API/UI mapping explicit and test all surfaces so buddy pages never show the nickname and
  Profile/Home never show a buddy catalogue name as the user's name.
- **Existing-user continuity.** Backfill from the previous displayed name avoids abrupt greeting
  changes; verify migration preserves access/account rows and no unique index blocks duplicate
  nicknames.
- **Account row expectations.** Stating that Account keeps the Microsoft account name avoids
  misleading users; tests/labels should make clear what is editable vs sign-in identity.
- **Layout/right alignment.** Right-aligned long labels and narrow stacked rows can clip or
  overflow; use CSS wrapping/alignment rules and check desktop/phone. Removing the title block
  must not break sticky offsets or leave an empty top gap.
- **Migration/feature overlap.** Feature 73 also touches naming/Character Creation; land in the
  planned order or coordinate migration 0011/0013 and API fields (`name`, `characterName`,
  `nickname`) without losing existing profile data.

## Out of scope

Editing Microsoft account email/name/role on the server; adding other profile fields (bio,
school, etc.); user-editable buddy names (buddy names are admin-managed in feature 73);
changing avatar/photo upload, language, topic, sign-out, tabs, dictations/challenges/badges/About
contents; server-side nickname uniqueness or moderation; translating admin portal UI; changing
the shell identity chip visibility rules or Profile tab URLs.
