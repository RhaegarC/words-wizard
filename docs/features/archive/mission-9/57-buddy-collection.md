# Feature 57 — Buddy collection and feeding

> Priority: Medium · Mission 9 · **Status: Done — merged in [PR #185](https://github.com/RhaegarC/words-wizard/pull/185)**
> Depends on: 07–09 (session accounting and XP), 11 (the buddy and Home stage), 38 (Profile and the
> profile link).
> Blocks: none.
> Source of truth: [Mission 9 sprint](../../00-mission-9-sprint.md).

## Summary

Practice XP becomes the child's own **wallet**. On the My Buddy page the child **feeds** the
current buddy from that wallet and watches it grow through the existing stages. When a buddy
reaches **Legendary** (2,000 fed XP) it joins a **collection**, and the child can choose a new,
uncollected buddy to raise next. All eight bundled avatars can be collected, one at a time.

The stage thresholds (0 / 50 / 300 / 900 / 2000), the avatars and the XP awards do not change.
Profile no longer allows changing the buddy avatar or name directly; the collection is protected.

## User story

As a **child**, I want to spend the XP I earned on feeding my buddy, watch the bar fill up and
reach Legendary, then pick a new buddy to grow and see all the Legendary buddies I collected. As
a **parent**, I want the buddy collection to mean something, so changing buddy has to be earned.

## Design

### Two XP pools

- **Wallet:** `profiles.xp` keeps its column but now means **unspent XP**. Practice sessions
  (daily, free practice, monthly review, timed challenge) still compute and award the same XP
  amounts; the commit adds them to the wallet and no longer advances the buddy's stage.
- **Buddy fed XP:** each buddy has its own `fed_xp`. The current buddy's stage and progress are
  derived from `fed_xp` with the unchanged `config.stages` thresholds:
  Egg 0, Hatchling 50, Juvenile 300, Adult 900, Legendary 2,000.
- Home's hero stage/progress, the character screen and the session summary's stage progress read
  the current buddy's fed XP, not the wallet. Session XP increases the wallet; it only reaches the
  buddy when fed.

### Schema — migration 0007_buddy_collection

```sql
CREATE TABLE buddies (
  user_id text NOT NULL,
  avatar_id text NOT NULL,
  name text,                                  -- custom name for the first/legacy buddy; null = avatar's built-in name
  fed_xp integer NOT NULL DEFAULT 0,
  created_at integer NOT NULL,
  legendary_at integer,
  PRIMARY KEY (user_id, avatar_id),
  FOREIGN KEY (user_id) REFERENCES users(oid) ON DELETE cascade,
  CONSTRAINT buddies_fed_xp CHECK (fed_xp >= 0)
);
```

- The current buddy is still `profiles.avatar`; `profiles.characterName` stays the current buddy's
  display name for existing reads (updated to the built-in name when a new buddy is selected).
- **Backfill:** for every existing profile insert one `buddies` row with `avatar_id = profile.avatar`,
  `name = profile.characterName`, `fed_xp = profile.xp`, `created_at = profile.created_at`, and
  `legendary_at` set when the existing XP is already ≥ 2,000. Then set `profiles.xp = 0` (wallet
  starts empty). Existing users therefore keep their current stage and, if already Legendary,
  already see that buddy in the collection.
- Cascade: deleting the user deletes their buddies.

### Feeding

- **My Buddy page:** below the current buddy, show:
  - a progress bar with `fed XP / current stage target` — Egg x/50, Hatchling x/300, Juvenile
    x/900, Adult x/2000, Legendary 2000/2000 — and the stage name;
  - the child's wallet (`XP` balance);
  - a **Feed** button.
- **One click:** `amount = min(target − fed_xp, wallet)`, where `target` is the next stage
  threshold in `config.stages` (50, 300, 900, 2000). Move that amount 1:1 from the wallet to
  `fed_xp`.
  - The click never crosses a stage boundary: at 500/900 (Juvenile) with 1,000 wallet XP it feeds
    400 to reach 900; the remaining 600 stays in the wallet and the next click can feed toward
    2,000. With only 150 wallet XP at 500/900 it feeds 150 (buddy reaches 650, wallet 0).
  - If the wallet is 0 or the buddy is Legendary, the button is disabled and no change is made.
  - Reaching 2,000 sets `legendary_at` if it was null; the stage-up is recorded in the `stage.up`
    metric.
- **Endpoint:** `POST /v1/me/buddy/feed` (authenticated owner). One atomic D1 batch reads the
  wallet and current buddy, applies the capped transfer, sets `legendary_at` on reaching 2,000 and
  records `stage.up`; a no-op (wallet 0 or Legendary) returns the current state unchanged. The
  response carries the updated wallet, current buddy, and collection (the same shape as the
  `/v1/me` buddy read).
- All amounts are whole XP; no negative wallet and no `fed_xp` above 2,000.

### Collection and selecting a new buddy

- **Collection:** every `buddies` row whose `fed_xp >= 2000` (or `legendary_at` is set) is a
  collected Legendary buddy. The My Buddy page shows them as a view-only collection (portrait and
  name; a count out of the 8 bundled avatars, e.g. 2/8). The collection is derived from the rows,
  not stored separately.
- **Unlock:** when the current buddy is Legendary **and** an uncollected avatar remains, My Buddy
  shows **Select new buddy**. The picker lists only avatars that have no row for this child among
  the 8 bundled avatars.
- **Choosing:** selecting an uncollected avatar:
  - creates its `buddies` row with `fed_xp = 0`, `name = null` (the avatar's built-in name in the
    UI language), `created_at = now`;
  - makes it the current buddy (`profiles.avatar`, and `profiles.characterName` set to the built-in
    name for existing reads);
  - starts it **awake with a fresh dormancy clock** at selection time (the profile dormancy anchor
    is reset and `frozenDays` cleared; no XP or practice counters change);
  - keeps the previous Legendary buddy exactly as it was.
- Collected avatars cannot be selected again. When all 8 avatars are collected, the collection is
  complete: no Select action is shown, the last buddy stays current, and the collection card shows
  the complete state.
- **Endpoint:** `POST /v1/me/buddy/select` with `{ avatarId }`; rejects (422) an unknown avatar, an
  avatar that already has a buddy row, or a selection while the current buddy is not Legendary.
- **Initial creation:** Character Creation stays as today (choose one of the 8 avatars and give
  the first buddy a name, max 16 characters). The first buddy's row stores that custom name.

### Profile loses buddy editing

- Remove the avatar picker (`settings.avatars` / `avatarId` state) and the buddy-name field from
  Profile/Settings; the profile save no longer sends `characterName` or `avatar`. The profile patch
  route validation stops accepting buddy changes (initial creation still sets them).
- Keep the user's own display photo controls (`userAvatarKey`), locale toggle and sign-out on
  Profile. Changing the buddy is only possible through Legendary + **Select new buddy**.

### Reading and displaying

- Extend the owner read (`GET /v1/me` and the profile returned by session/challenge commits) with
  the buddy state: current buddy (`avatarId`, name, `fedXp`, stage, progress), wallet XP, and the
  collection (`avatarId`, name for each Legendary buddy). Existing client fields used for the
  current buddy stay available; `xp` remains the wallet.
- Home/Character screens derive the current stage from the buddy's fed XP, not the wallet. The
  stage up from feeding is the only place a buddy changes stage.
- i18n adds both-locale copy for the feeding bar/button, wallet label, collection heading/count,
  Select new buddy, the built-in-name display and the collection-complete state.

## Acceptance criteria

- [x] Practice XP increases the wallet only; the current buddy's stage/progress comes from its
      fed XP with thresholds 0/50/300/900/2000.
- [x] Feed moves `min(target − fed XP, wallet)` from wallet to buddy, never overshoots the current
      stage target, and is disabled/no-op at 0 wallet or Legendary.
- [x] Reaching 2,000 fed XP marks the buddy Legendary and records it in the collection; the
      `stage.up` metric is recorded when feeding crosses a threshold.
- [x] Once the current buddy is Legendary, only uncollected avatars are offered; choosing one
      creates a fresh awake Egg buddy with the built-in name and a new dormancy clock; collected
      buddies cannot be re-selected; when all 8 are collected the collection is complete.
- [x] Migration 0007 creates `buddies`, backfills every existing profile from its avatar,
      characterName and XP (Legendary if ≥ 2,000) and resets the wallet to 0.
- [x] Profile no longer offers buddy avatar/name editing; initial Character Creation still lets
      the first buddy be named; the profile patch rejects buddy changes.
- [x] Deleting a user cascades their buddies; no new avatar art is added.
- [x] Both locales cover the new feeding/collection copy.

## Test plan

- **Unit** — `shared/test/…`: `buddyFeedAmount(fedXp, wallet)` returns the capped amount
  (`min(nextThreshold − fedXp, wallet)`, 0 at Legendary/empty wallet); stage target mapping;
  `deriveStage(fedXp)`; wallet/fed XP arithmetic; buddy selection eligibility (current Legendary,
  uncollected set, all-collected complete); collection derivation.
- **Model** — migration 0007 table/constraints/FK; the SQLite table rebuild/backfill shape.
- **Database** — migration applies; a duplicate `(user_id, avatar_id)` is refused; negative fed XP
  is refused; user delete cascades the buddies; an upgraded profile is backfilled with fed XP and
  wallet 0.
- **Host** — `POST /v1/me/buddy/feed` caps at the stage target, leaves the wallet remainder, sets
  Legendary at 2,000, records `stage.up`, and no-ops at 0 wallet/Legendary; `POST /v1/me/buddy/select`
  allows only uncollected avatars after Legendary and creates the fresh row; `/v1/me` returns the
  buddy, wallet and collection; the Profile patch rejects `avatar`/`characterName`.
- **Page** — no DOM renderer; `pnpm typecheck` guards the My Buddy feeding bar/button, collection
  and Select-new-buddy picker; the manual check feeds across a stage boundary, completes a buddy
  to Legendary and selects the next one.

## Documentation impact

- PRD [40-PRD-MyBuddy.md](../../../prd/40-PRD-MyBuddy.md) (XP/feeding, collection/selection, dormancy),
  [10-PRD-Home.md](../../../prd/10-PRD-Home.md) (stage from buddy fed XP),
  [50-PRD-Profile.md](../../../prd/50-PRD-Profile.md) (no buddy edits), and the Appendix screen list.
- `docs/develop/page.md` (My Buddy feeding/collection), `docs/develop/worker.md` (buddies table,
  endpoints, `/v1/me` shape), `docs/develop/profile.md` (schema reference), both locale files.

## Risks

- **XP migration.** Existing users' XP moves into the current buddy's fed XP and their wallet
  starts at 0, so existing stage is preserved but they must earn more to feed; tests must cover
  both sub-Legendary and already-Legendary profiles.
- **Feeding UX.** One click caps at the stage target, so a large wallet takes several clicks to
  reach Legendary; the button label and wallet remainder must make that clear.
- **Collection lock.** Removing Profile's avatar/name edit could surprise a child who wants to
  change buddy; the My Buddy page and the Legendary rule must explain why.
- **New buddy dormancy.** Selecting a fresh buddy resets the dormancy clock; tests must ensure
  History/streak/Care Token counters are not changed by selection.
- **Concurrency.** Two Feed clicks or a select racing a feed must be atomic so the wallet cannot be
  double-spent or two buddies selected.

## Out of scope

Selling/buying buddies; re-selecting a collected Legendary buddy as current; renaming a buddy after
selection; new avatar art or stages; changing stage thresholds or XP awards; feeding from anything
other than XP (no Care Tokens); changing the buddy photo (`userAvatarKey`) behaviour; changing
Care Token/dormancy rules beyond the fresh selection clock.

## Verification

**Unit.** `shared/test/buddy.test.ts` — stage targets (50/300/900/2000), growth bar, capped feed
amount (0 at Legendary/empty wallet), collection filter, uncollected ids, selection eligibility and
all-collected completion. `shared/test/progression.test.ts` — session XP adds to the wallet, does
not move the stage, and records no `stage.up`; `character.test.ts`/`home.test.ts` derive stage from
`buddyFedXp`.

**Model.** `worker/test/schema.test.ts` — the `buddies` table, `(user_id, avatar_id)` key,
`buddies_fed_xp` check, cascade FK and the 0007 migration SQL/backfill/reset shape.

**Database.** `worker/test/database.test.ts` — duplicate buddy and negative fed XP are refused,
user delete cascades buddies, and a scratch database migrated to 0006 backfills existing profiles
(including `legendary_at` at ≥ 2,000) and resets the wallet to 0 through 0007.

**Host.** `worker/test/buddy.test.ts` — first profile read returns wallet/buddy/collection; feed
caps at the stage target, leaves the wallet remainder, marks Legendary at 2,000, records one
`stage.up` per threshold, no-ops at 0 wallet/Legendary; select rejects before Legendary, unknown or
duplicate avatars and bad bodies, creates a fresh Egg buddy with built-in name and reset dormancy
clock after Legendary; anonymous feed is 401. `worker/test/userData.test.ts` covers creation,
`/v1/me` shape and the Profile patch rejecting buddy fields;
`worker/test/profileInput.test.ts` covers `parseBuddySelect` and the narrowed patch fields.

**Page.** `pnpm typecheck` passes all four projects; `page/test/api/ApiProgressProvider.test.ts`
covers the `feedBuddy`/`selectBuddy` requests and snapshot replacement; the manual check on My
Buddy covers feeding across a stage boundary, reaching Legendary, selecting a new buddy and the
collection/uncollected picker.

**Suite.** `pnpm test`: 99 files passed, 1 skipped; **1,342 tests passed**, 5 skipped.
`pnpm typecheck`, `pnpm build` and `pnpm build:portal` pass.
