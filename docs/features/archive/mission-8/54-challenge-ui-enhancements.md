# Feature 54 — Timed challenge UI enhancements

> Priority: Medium · Mission 8 · **Status: Done — merged in [PR #176](https://github.com/RhaegarC/words-wizard/pull/176)**
> Depends on: 53 (the timed challenge landing, run screen, provider, shared clock helpers and tests).
> Blocks: none.
> Source of truth: [Mission 8 sprint](00-mission-8-sprint.md).

## Summary

Three refinements to the timed challenge only:

1. The landing's **Start challenge** and **Back to practice** buttons share one line.
2. The challenge run uses an **in-app virtual keyboard** instead of the system on-screen keyboard.
3. The clock scores **+5 seconds** for a correct spelling and **−3 seconds** for an incorrect one,
   on the same 60-second base.

The word pool, clue, speech, grading, feedback, history and accounting do not change.

## User story

As a **child**, I want the challenge's start buttons side by side and a keyboard built into the
game, so I can start quickly and spell on a tablet without the system keyboard covering the clue.

## Design

### Landing actions

- `ChallengeLandingScreen` wraps the **Start challenge** (`challenge.start`) and **Back to practice**
  (`challenge.backHome`) buttons in one action row.
- The row is `display: flex; flex-wrap: nowrap; justify-content: center; align-items: center` with a
  gap; both buttons stay on the same line at every width, wrapping their own labels rather than
  stacking. It never scrolls horizontally.
- The button order, labels, handlers and the disabled/loading/error states are unchanged. The empty
  and no-speech states keep their single Back button.

### Virtual keyboard

Rendered only by `ChallengeRunScreen` during the run; no other screen or text input changes.

- **No system keyboard.** The answer field becomes read-only and requests no system keyboard
  (`readOnly`, `inputMode="none"`), keeping `autoComplete="off"`, `autoCapitalize="off"`,
  `autoCorrect="off"` and `spellCheck={false}`. It still shows the provider's `input` state and is
  labelled by `challenge.typeAnswer`.
- **In-app keyboard.** A new `ChallengeKeyboard` component renders below the field, in a group
  labelled by a new `challenge.keyboardLabel` key:
  - three QWERTY letter rows: `q w e r t y u i o p`, `a s d f g h j k l`, `z x c v b n m`;
  - **Backspace** at the end of the third row, labelled `challenge.backspace`;
  - a **Check** key (`challenge.submit`) that submits through the existing form path.
- **Shared answer state.** Letter keys append the lowercase letter to the provider's `input`;
  Backspace removes the last character and does nothing on an empty field; Check calls the existing
  submit, so trimmed, case-insensitive grading and the empty-submit no-op are unchanged. No new
  answer state is stored.
- **Keys.** Every key is a `<button type="button">` with a touch target at least 44 px tall, styled
  with the existing tokens and laid out so the columns flex to fit a 320 px-wide screen without
  horizontal scrolling. Pointer presses on a key do not move focus away from the answer field, so
  physical typing continues to work; keyboard users can still Tab to a key and activate it
  normally.
- **Hardware keyboard.** While the run is active, letter keys append (lowercased), Backspace
  removes, and Enter submits. Shortcuts with Ctrl, Meta or Alt are ignored.
- The keyboard stays visible for the whole run, including the 1.5-second feedback; the next word is
  already active, so the child can begin typing it immediately.
- The answer field and keyboard never expose the correct spelling; the existing clue rules apply.
- New copy in both locales: `challenge.keyboardLabel` (“On-screen keyboard” / “屏幕键盘”) and
  `challenge.backspace` (“Backspace” / “退格”).

### Clock rules

- `CHALLENGE_START_SECONDS` stays **60**.
- `CHALLENGE_CORRECT_BONUS_SECONDS` becomes **5** (was 10).
- `CHALLENGE_WRONG_PENALTY_SECONDS` becomes **3** (was 5).
- `challengeDeltaSeconds` returns **+5** or **−3**; `challengeRemainingSeconds`, the ≤0 end
  condition, the uncapped clock, the wall-clock deadline and the 1.5-second feedback are unchanged.
- Copy changes in both locales:
  - `challenge.ruleCorrect`: “Correct spelling: +5 seconds” / “拼对：+5 秒”;
  - `challenge.ruleWrong`: “Wrong spelling: -3 seconds” / “拼错：-3 秒”;
  - `challenge.feedbackCorrect`: “Correct +5s — {word}” / “答对了 +5 秒 —— {word}”;
  - `challenge.feedbackWrong`: “Not quite -3s — {word}” / “差一点 -3 秒 —— {word}”.
  - The 60-second base copy (`challenge.landingLead`, `challenge.ruleClock`, `challenge.hubBody`)
    stays.
- The stored history, session accounting, XP and APIs are unchanged; only the in-run clock changes.

## Acceptance criteria

- [x] On the challenge landing, **Start challenge** and **Back to practice** are on one line at
      phone, tablet and desktop widths, with no horizontal scroll.
- [x] The challenge run never opens the system keyboard; the answer field is read-only with
      `inputMode="none"`.
- [x] The in-app keyboard renders the 26 letters, Backspace and Check; keys append, remove and
      submit into the existing answer state; an empty Check does nothing.
- [x] Hardware letter, Backspace and Enter keys work during the run; Ctrl/Meta/Alt shortcuts do
      nothing.
- [x] The keyboard appears only on the challenge run; no other screen's input changes.
- [x] The clock starts at 60 seconds, adds 5 seconds per correct spelling and subtracts 3 per
      wrong one, ends at ≤0 and has no cap.
- [x] The landing rules and feedback lines say +5s / -3s in both locales.
- [x] No API, schema, record, history or session-accounting change.

## Test plan

- **Unit** — `shared/test/challenge.test.ts`: constants 60 / 5 / 3; `challengeDeltaSeconds` +5 and
  −3; `challengeRemainingSeconds` arithmetic and the ≤0 end condition unchanged.
- **Unit (if extracted)** — a pure key-editing helper appends letters and removes the last
  character, with Backspace on empty returning empty; the screen and tests share it.
- **Page** — the page tier has no DOM renderer; `pnpm typecheck` guards the screens; the manual
  check covers the landing row, no system keyboard on a tablet/phone, virtual and hardware keys,
  the clock values and both locale strings.
- **Manual** — on a phone and a tablet: start a run and confirm the system keyboard never opens;
  type, Backspace and Check with the in-app keys; confirm a correct answer adds 5 s, a wrong one
  subtracts 3 s, and the feedback and rules read +5s / -3s.

## Documentation impact

- [PRD §7.12](../../../prd/23-PRD-TimedChallenge.md): the clock line changes to +5 seconds / −3 seconds
  and the run notes the in-app keyboard.
- [PRD Appendix A.1](../../../prd/80-PRD-Appendix.md) screen 31: rules become `60s, +5/-3, read once`.
- [docs/develop/page.md](../../../develop/page.md): the run screen's keyboard, the landing action row and
  the updated constants.
- Both locale files. No API, schema or content change.

## Risks

- **Narrow phones.** Three QWERTY rows plus Backspace must fit 320 px; keys shrink to a usable
  touch size and rows never scroll.
- **System keyboard suppression.** iOS and Android behaviour differs; the field combines `readOnly`,
  `inputMode="none"` and the existing autocomplete attributes, verified manually on device.
- **Double handling.** Focus staying on the field could double-enter a letter from a physical key
  and a focused key button; keys are standard buttons and pointer presses keep focus on the field.
- **Game difficulty.** A wrong answer now costs 3 seconds instead of 5, and a correct answer gives
  5 instead of 10, so the clock moves more slowly in both directions; copy and tests must agree.
- **Accessibility.** The keyboard group and Backspace key need accessible names; letter keys use
  their own glyphs.

## Out of scope

Changing the 60-second base, the feedback duration, the word pool, the read-once clue, the speech,
the grading rule or the 1.5-second feedback; the challenge history, XP, scheduler or API; a virtual
keyboard for dictation, the exam or any other input; uppercase/shift, numbers, punctuation, space
keys, other layouts, haptics or key sounds.

## Verification

**Unit.** `shared/test/challenge.test.ts` — clock constants 60 / 5 / 3; `challengeDeltaSeconds`
+5 / −3; `challengeRemainingSeconds` and the ≤0 end condition; `appendChallengeLetter` (lowercases
and appends), `removeChallengeLetter` (drops the last character, empty stays empty) and
`challengeTypedLetter` (physical letters lowercase, other keys rejected).
`page/test/domain/challengeCopy.test.ts` — both locales carry the exact +5 / −3 rules and feedback
lines and the new keyboard labels, with no +10 / −5 copy left.

**Page.** The page tier has no DOM renderer; `pnpm typecheck` passes all four projects and guards
the landing, the provider's `setInput` type, the run screen and `ChallengeKeyboard`.

**Suite.** `pnpm test`: 98 files passed, 1 skipped; **1,321 tests passed**, 5 skipped.
`pnpm build` and `pnpm build:portal` pass.

**Manual (for the reviewer).** On a phone and a tablet: confirm Start challenge and Back to practice
share one line, the system keyboard never opens, the in-app keys type/backspace/submit (empty
Check does nothing), hardware letters/Backspace/Enter work and Ctrl/Meta/Alt do not, a correct
answer adds 5 s, a wrong one subtracts 3 s, and the rules and feedback read +5s / -3s in both
locales. At 320 px the keyboard fits without horizontal scrolling.
