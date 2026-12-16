# Mission 8 — Sprint Goal: "A friendlier timed challenge"

> Status: **In progress — features 54 and 55 are done and archived; feature 56 is in review.** Each
> feature moves to Done as its implementation PR merges, then is archived under `archive/mission-8/`.
> Depends on: Mission 7 (features 49–53) complete; the timed challenge (53), dictation and its
> difficulty selector (42, 52), Home and the profile link (11, 38), the session engine and user API
> (07–09, 21–23), the practice hub (34) and i18n parity.
> Source of truth: [docs/prd/00-PRD.md](../prd/00-PRD.md) as amended by this mission. Where this
> file and a later Mission 8 feature doc disagree, the feature doc wins once its design is locked.

## Goal

Make the timed challenge, the dictation landing and Home comfortable on small screens and retune
the challenge clock. The timed challenge keeps its landing actions on one line, gains an in-app
virtual keyboard in place of the system keyboard, and scores +5 seconds per correct spelling and
−3 seconds per wrong one on the same 60-second base. The dictation landing shows its three
difficulty cards on one line and its Start and Back actions on one line. Home drops the duplicated
top identity chip and keeps the user's avatar square at every width.

The mission is client-only: no content, API, schema, bucket or deployment change.

## What already exists to build on

- **Timed challenge (53):** the Practice hub card, the landing, run and summary routes, the
  `ChallengeProvider`, the shared clock helpers and constants in `src/shared/challenge.ts`, and the
  owner-only history.
- **The run clue and speech:** the word's image/emoji and Chinese meaning, read once with the
  app's English voice; trimmed, case-insensitive grading and an empty submit doing nothing.
- **The keyboard and copy:** `challenge.*` keys in both locales, i18n parity tests, and the
  challenge CSS in `src/page/index.css`.
- **The dictation landing (42, 52):** Beginner, Intermediate and Expert level cards in a radio
  group, the pool count, and the Start dictation and Back to practice actions.
- **Home and the profile link (11, 38):** the Home top bar with its greeting, stats and compact
  avatar link, the shell identity chip in `AppShell`, and the `ProfileLink` avatar/initial styles
  used by both plus the sidebar mini-profile.
- **The docs:** [PRD §7.12](../prd/23-PRD-TimedChallenge.md), the
  [screen inventory](../prd/80-PRD-Appendix.md) and
  [docs/develop/page.md](../develop/page.md).

## Locked scope and decisions

| Decision | Answer |
|---|---|
| Sprint scope | Features 54–56: the timed-challenge UI changes (landing actions, an in-app virtual keyboard, the retuned clock), the dictation landing layout changes (level cards and actions on one line), and the Home header/avatar fixes. |
| Landing actions | **Start challenge** and **Back to practice** sit on one line at every width in a single action row; they never stack. The empty and no-speech states keep their single Back button. |
| Dictation landing | The three difficulty cards (Beginner, Intermediate, Expert) sit side by side on one line with equal widths and wrapped text; **Start dictation** and **Back to practice** share one line. The levels, default, clues and handlers are unchanged. |
| Home identity | On Home only, the shell top bar's identity chip (avatar + display name) is not rendered; Home keeps its greeting name and compact avatar link. Other routes keep the chip; the sidebar mini-profile is unchanged. |
| Home avatar | The user's avatar photo and initial circle never flex-shrink: locked 1:1 at their fixed sizes with `object-fit: cover`, so resizing the viewport cannot distort them on Home or the shared profile chip. |
| Virtual keyboard | Shown only on the challenge run screen. The answer field is read-only and summons no system keyboard; an in-app QWERTY keyboard provides the 26 lowercase letters, Backspace and Check, editing the provider's same answer state. Hardware keyboards still work while the run is active. |
| Clock | Base **60 seconds**; correct **+5 seconds**; incorrect **−3 seconds**; no cap, ends at ≤0. The wall clock, 1.5-second feedback and the rest of the run are unchanged. |
| Data | No migration, API, record or content change. History keeps its existing counts, duration and XP. |
| Deployment | No new binding, bucket or migration. |

## Definition of Done

- [ ] The landing's Start challenge and Back to practice buttons share one line at phone, tablet
      and desktop widths with no horizontal scroll.
- [ ] On the challenge run, the system keyboard never opens; an in-app keyboard shows the 26
      letters, Backspace and Check and edits the same answer state, with empty Check doing nothing.
- [ ] Physical keyboard letters, Backspace and Enter still work during the run; modifier shortcuts
      are ignored.
- [ ] The keyboard is present only in the timed challenge; no other screen changes.
- [ ] The clock starts at 60 seconds, adds 5 on a correct spelling and subtracts 3 on a wrong one,
      ends at ≤0 with no cap, and every rule and feedback line says +5s / -3s in both locales.
- [ ] The dictation landing shows its three difficulty cards on one line with no horizontal scroll,
      and Start dictation and Back to practice on one line at phone, tablet and desktop widths.
- [ ] The dictation levels, radio semantics, default, clue rules, run and saved record are
      unchanged.
- [ ] Home shows one profile identity — its greeting name and compact avatar link — with no shell
      chip above it; other routes keep the chip.
- [ ] The user's avatar photo and initial circle stay square and undistorted at every width and
      while resizing, on Home and the shared chip.
- [ ] The PRD §7.12, screen inventory and `docs/develop/page.md` are updated with the
      implementation; tests cover the new constants and any extracted key-editing helper.

## Features

Mission 7 ends at feature 53, so Mission 8 claims **54 onwards**.

| # | Feature | Status | Depends on |
|---|---------|--------|------------|
| 54 | [Timed challenge UI enhancements](archive/mission-8/54-challenge-ui-enhancements.md) — one-line landing actions, an in-app virtual keyboard, and a 60s/+5/−3 clock | Done — [PR #176](https://github.com/RhaegarC/words-wizard/pull/176) merged | 53 |
| 55 | [Dictation landing UI enhancements](archive/mission-8/55-dictation-ui-enhancements.md) — the three difficulty cards and the Start/Back actions each on one line | Done — [PR #178](https://github.com/RhaegarC/words-wizard/pull/178) merged | 42, 52 |
| 56 | [Home UI enhancements](56-home-ui-enhancements.md) — drop the duplicate top identity chip and keep the user avatar undistorted at every width | In review — [PR #180](https://github.com/RhaegarC/words-wizard/pull/180) | 11, 38 |

Features 54 and 55 now live in `archive/mission-8/`; feature 56 remains beside this index.

## Sequencing caveats

- **54 is self-contained** and builds only on feature 53's challenge screens and shared helpers.
- **55 is self-contained** and changes only the dictation landing layout and styles; it is
  independent of 54, though both may share one one-line action-row style.
- **56 is self-contained** and changes the shell's Home header rendering plus the shared avatar
  CSS; it is independent of 54 and 55.
- **No migrations are ordered or added.** All three features are client-only; 54 is also copy-only.
- The clock constants are shared, so the page, the copy and the tests change in one feature.

## Out of scope

Changing the challenge pool, the read-once clue, the feedback duration, the 1.5-second feedback
window, the starting base time, the history record, the session accounting or the API. A virtual
keyboard for dictation, the exam or any other input; uppercase/shift, numbers, punctuation or space
keys; keyboard layouts other than QWERTY; haptics or key sounds. Changing the dictation levels,
their clues, default or storage; changing the dictation run, readings or writing window; changing
the loading, error, empty or no-speech states. Changing Home's greeting, stats, buddy hero, quest
cards or topic strip; removing the shell chip from other routes; changing the profile page or
style guide.
