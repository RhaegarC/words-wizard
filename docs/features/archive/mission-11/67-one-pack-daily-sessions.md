# Feature 67 — One-pack daily sessions

> Priority: High · Mission 11 · **Status: Done — merged in [PR #206](https://github.com/RhaegarC/words-wizard/pull/206)**
> Depends on: 07–09 (session engine, modes and progression), 34 (practice hub), 59–60 (daily tasks
> and streak, UTC+8 day), 61 and 63 (pack import and pack sizes), 62 (Random Practice).
> Blocks: 68 and 69 build on the final daily plan shape.
> Source of truth: [Mission 11 sprint](../../00-mission-11-sprint.md).

## Summary

Replace the five-word daily slice with **one whole admin-configured pack per day**. The system
walks the current topic's packs in order: it runs the first pack that still has an unintroduced
word, showing intro cards only for the words not yet introduced, and gives every word in that pack
typed spelling plus one comprehensive exercise. Once a pack is complete, further daily sessions on
the same UTC+8 day repeat that whole pack with no intro cards; the next UTC+8 day advances to the
next pack. When every pack is complete, Random Practice remains the daily-task route when it is
unlocked.

There is no child pack picking, no five-word slicing and no schema change: the existing
`pack_introductions` rows (with `introduced_at`) are the only completion record.

## User story

As a **teacher or parent**, I want a daily session to cover one whole pack in the order I set, so
the child finishes what I assigned that day instead of a hidden five-word slice. As a **child**, I
want to finish the pack in one go and have the same pack come back only if I practise again today.

## Design

### Pack and day rules

- Packs are the current topic's live packs in their existing order (`order` ascending, tie by id).
- A pack is **complete** when every live word in its `wordIds` has a `pack_introductions` row for
  this profile in that pack. A pack with no live words is complete.
- The day boundary is the fixed **UTC+8 day** (`utc8DayKey` / `utc8DayRange` from
  `src/shared/dailyTasks.ts`). It is used for the daily session's plan day, the completed-today
  check, the seed's `localDate` and the committed `sessions.local_date`. Other session kinds
  (`free`, `monthly`, `challenge`) keep the existing device-local `localDateKey` day.
- A pack was **completed today** when it is complete and the latest `introduced_at` among its
  introduction rows falls in today's UTC+8 day. If legacy data has more than one, the pack with the
  latest introduction time wins (tie: later pack order).
- Selection, in order:
  1. **Same-day repeat:** if a live pack in the current topic was completed today, run that whole
     pack as a repeat session.
  2. **Next incomplete pack:** otherwise take the first live pack in topic order that has at least
     one unintroduced live word and run the whole pack.
  3. **Caught up:** otherwise the plan is empty (`caughtUp: true`), as today.
- The selected pack is always unlocked: every earlier pack is complete by the time this pack is
  first, so the existing pack-unlock rule and `pack_introductions` semantics are unchanged.
- A session never introduces words from a later pack, never changes the current topic and never
  picks a pack itself.

### One session's contents

- **First run of an incomplete pack:** every live word in the pack, in pack order. A word without
  an introduction row in this pack is kind `new` (with `packId`) and gets an intro card once before
  its spelling exercise; a word that already has one is kind `repeat` and gets no intro card. Every
  word gets `spellingBuilder` (the existing `config.session.newWordModes`) and one comprehensive
  exercise from the available non-spelling modes (`availableModes(speechAvailable)` minus
  `spellingBuilder`), in the existing shuffled comprehensive block. Only the `new` entries are
  written to `plan.introductions`.
- **Same-day repeat:** every live word in the completed pack, all kind `repeat`, no intro cards;
  `spellingBuilder` plus one comprehensive exercise per word, with the comprehensive block
  shuffled by the seed. No introduction rows are generated.
- **No size cap:** `config.session.newWords = 5` no longer slices a pack. The whole pack runs
  whichever its size; teachers control length through pack membership and order (the import
  default stays 5, range 5–20, and membership keeps its existing limit).
- The existing plan order (`[...per-word entries, ...comprehensive entries]`), reducer phases,
  progress accounting, XP, completion/mastery bonuses, schedule, streak, Care Token cadence,
  metrics, badges and daily-task completion are otherwise unchanged.
- `screenCount` and `estimatedMinutes` already derive from the plan, so Home and the landing show
  the whole pack's real step count and time estimate. **No pack title is added** to the UI.

### Home, daily tasks and Random Practice

- Home's derived view reads `buildSession` as it already does: `newWords` counts the pack's new
  entries, `practiceAgain` counts repeat entries, and `caughtUp` reflects rule 3.
- Daily task 1's rule is unchanged: a completed daily session (`kind = 'daily'`) on the UTC+8 day,
  or a completed Random Practice run (`kind = 'free'`) when every live pack word of the topic is
  introduced. When all packs are complete, the task-1 shortcut goes to Random Practice only when it
  is unlocked (at least two complete packs); otherwise it opens the caught-up daily screen, as
  today. No daily-task or streak record, API or reward changes.

### Server limits for a whole pack

The current session commit validates at most **40 progress rows**, **40 introduction rows** and a
**64 KiB** body (`shared/sessionPayload.ts`, `worker/requestBody.ts`). A whole pack can exceed
those limits — a pack's membership may currently hold up to `MAX_MEMBERSHIP = 500` words.

- Raise the daily session commit bounds so a whole pack up to the existing membership cap is
  accepted: progress and introduction row bounds to at least `MAX_MEMBERSHIP`, and the session
  route's body cap to a size that fits that payload. Keep the existing bounds for non-daily
  commits unless they share the same constant safely.
- Keep one commit per session and the existing accounting; verify in the host tier that a daily
  commit with more than 40 words (for example a pack of 60 words, including introductions and
  progress) succeeds against real D1. If the batch needs to be organised, it must not leave a
  partial committed session.
- No schema or migration change; `sessions` and `pack_introductions` keep their shapes.

## Acceptance criteria

- [x] A daily session runs every live word of the selected pack, in pack order; a pack larger than
      five words is not sliced.
- [x] The selected pack is the first live pack in topic order with an unintroduced word; intro
      cards appear only for the words not yet introduced in that pack; every word gets typed
      spelling and one comprehensive exercise in a non-spelling available mode.
- [x] After a pack is completed, a further daily session on the same UTC+8 day repeats that whole
      pack with no intro cards, no new introductions, and spelling + one comprehensive per word.
- [x] On the next UTC+8 day the daily session advances to the next incomplete pack, or is caught up
      when every pack is complete.
- [x] Daily session plan day and `sessions.local_date` use the UTC+8 day; other session kinds keep
      their existing local-date behaviour.
- [x] With every pack complete, daily task 1 goes to Random Practice when unlocked and otherwise to
      the caught-up daily screen; daily-task and streak rules are unchanged.
- [x] Home and the landing show the whole pack's word/screen/time counts and no pack title.
- [x] A whole-pack session (more than 40 words) commits successfully through the real Worker and
      D1; replay and normal accounting are unchanged; no migration is added.
- [x] Both locales cover any changed copy; unit, worker and page tests cover the new selection and
      day rules.

## Test plan

- **Unit (shared)** — `src/shared/test/session.test.ts` and a new/extended pack-selection test:
  first incomplete pack in order; partial pack shows intro cards only for unintroduced words and
  marks introduced ones repeat; same-day completion repeats the pack with no `plan.introductions`;
  UTC+8 midnight boundary (just before/after) selects repeat vs next pack; all packs complete
  returns caught up; a pack with one word repeats that word; whole pack modes and comprehensive
  shuffle; Home `newWords`/`practiceAgain`/`estimatedMinutes` reflect the whole pack.
- **Host (Worker + real D1)** — a daily session commit with a 60-word pack (progress + 60
  introductions + metrics) succeeds, updates the profile/progress/introductions once, and a replay
  is idempotent; existing session-commit tests stay green.
- **Page** — no DOM renderer; `pnpm typecheck`/build guard Home and landing; manual check a topic
  with several packs: finish one pack, repeat it the same day, advance the next UTC+8 day, and
  confirm Random Practice is the task-1 shortcut once all packs are complete.
- **Regression** — Random Practice, Monthly Review, exam, challenge and daily tasks keep their
  existing tests and accounting.

## Verification

2026-12-19 — `pnpm test`: 114 files passed, 1 skipped; 1467 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and
`pnpm check:dist` passed.

New coverage: `shared/test/onePackDailySession.test.ts` (whole pack, first incomplete pack,
partial-pack intro cards, same-day repeat, UTC+8 midnight advance, all complete, legacy ties, UTC+8
seed day and whole-pack time estimate); `shared/test/session.test.ts` and
`shared/test/home.test.ts` updated to the whole-pack rules; `shared/test/progression.test.ts`
checks the UTC+8 daily `local_date`; `shared/test/sessionPayload.server.test.ts` checks the 500-row
daily bound and the unchanged 40-row non-daily bound; `worker/test/dailySession.test.ts` commits a
60-word pack and a 320-word payload larger than 64 KiB through the real Worker and local D1,
including replay idempotency.

The screens were guarded by typecheck/build; the manual check remains: finish a pack, repeat it
the same UTC+8 day, advance the next day, and confirm Random Practice is the task-1 route once all
packs are complete.

## Documentation impact

- PRD practice/daily-session files (`docs/prd/20-PRD-Practice.md`, `21-PRD-DailySession.md`, the
  daily-tasks and Random Practice sections) and Appendix routes/copy as needed.
- `docs/develop/page.md` (session plan selection and UTC+8 day) and `docs/develop/worker.md`
  (session commit row/body bounds).
- No schema, migration, i18n API or deployment change.

## Risks

- **Long sessions.** A whole 20-word pack is far longer than the old five-word slice; that is the
  requested trade for admin control. `estimatedMinutes` makes the length visible.
- **UTC+8 day change.** Daily sessions move to the fixed UTC+8 day; a child outside UTC+8 will see
  the daily pack advance at UTC+8 midnight, matching the existing daily tasks and streak.
- **Server limits.** Raising validation bounds must not break the atomic commit for a large pack;
  the host test with >40 words is the gate.
- **Legacy or edited packs.** A pack can be partially introduced after an admin edit; intro cards
  show only for the remaining words and every live word still runs. Multiple packs completed in
  one UTC+8 day (legacy data) resolve to the latest completed pack.
- **Import/case interaction.** Phrase headwords from feature 68 can appear in a pack; the whole-pack
  selection is content-agnostic.

## Out of scope

Changing pack unlock, pack membership limits, import pack sizes or admin ordering; child pack
picking; a per-day pack calendar; a pack title in the UI; changing Monthly Review, Random Practice,
dictation, challenge or exam rules; new XP, streak, Care Token or badge rules; daily-task changes;
any migration or table.
