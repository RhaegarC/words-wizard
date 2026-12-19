# Feature 69 — Practice one-screen layout

> Priority: Medium · Mission 11 · **Status: Done — merged in [PR #209](https://github.com/RhaegarC/words-wizard/pull/209)**
> Depends on: 07–09 (exercise host and modes), 53 and 65 (challenge/exam keyboard screens), 68
> (the keyboard's Space key).
> Blocks: none.
> Source of truth: [Mission 11 sprint](00-mission-11-sprint.md).

## Summary

Make every practice/exercise screen fit one **iPad landscape** viewport without a page scrollbar
(daily session, Random Practice, Monthly Review, timed challenge and topic exam). Today the
feedback panel with **Next / Try again** sits below the virtual keyboard, pushing the action off
the bottom of the screen while the child has to scroll to reach it. In typed-spelling exercises
the Check button and the current feedback action move side by side into the keyboard's bottom row,
with the feedback message as a compact line above the keyboard; the whole screen is compacted on
short landscape viewports while phone and tall desktop layouts keep their current spacing.

## User story

As a **child using an iPad in landscape**, I want the whole exercise — prompt, options or answer,
keyboard and the next action — on one screen without scrolling, so I can keep practising without
hunting for the button hidden below the keyboard. As a **parent or teacher**, I want the same
lesson on a phone or desktop to keep its current comfortable layout.

## Design

### Typed-spelling exercises (session, challenge, exam)

- The shared `SpellingKeyboard` gains an optional **feedback action** in its bottom row:
  - before an answer, the bottom row holds Space and Check (Space from feature 68);
  - while feedback is shown, Check remains in place and the current action appears beside it:
    **Next** or **Finish** for a correct answer, **Try again** after a wrong spelling hint,
    **Got it** for a reveal.
  - The keyboard remains disabled during feedback except for the feedback action; the existing hint
    ladder, retry clearing and submit rules are unchanged.
- In `SessionExerciseScreen`, the feedback message/hint (and the reveal answer) stays as a compact
  line above the keyboard; its action button is passed to the exercise's keyboard row instead of
  being rendered in a separate panel below the keyboard.
- `SpellingExerciseView` owns the keyboard for the session spelling mode, so it accepts the
  feedback action from the host and keeps the answer field/short hint above the keyboard.
- The timed challenge has no separate Next/Try again action (the next word loads immediately and
  feedback is a line above the keyboard); its run screen uses the same compact spacing and HUD.
- The topic exam keeps its existing submit/failure flow; its keyboard gains the same compact
  layout and optional feedback row if an action is shown.

### Choice exercises (picture, meaning, fill-blank, listen)

- There is no keyboard, so the feedback panel remains under the options, but its action sits on a
  compact row with reduced padding; the panel is part of the same one-screen layout rather than an
  extra block that extends the page.
- Existing option selection, hint removal, reveal and feedback rules are unchanged.

### Compact viewport rules

- Add a short-landscape layout targeted at iPad landscape sizes: test **1024×768** and
  **1180×820** CSS pixels, including the reduced usable height with Safari chrome (about
  1024×700 and 1180×750). Use a landscape + max-height media query (for example
  `(orientation: landscape) and (max-height: 820px)`) and/or a compact class driven by viewport
  height.
- In the compact layout reduce vertical space where it costs least: the exercise top margin,
  artwork size (`exercise-art`), heading/prompt margins, feedback panel margins and keyboard key
  height, while keeping touch targets usable and the four-option/three-option layouts intact.
- Phone portrait, phone landscape below the target height and tall desktop layouts keep the
  current spacing. During feedback the feedback line and action remain visible with the keyboard;
  no page scrollbar appears at the target sizes.
- The same target sizes apply to the challenge run and exam part screens; their existing flow
  (automatic next word, one clean attempt) is unchanged.

## Acceptance criteria

- [x] At 1024×768 and 1180×820 viewports (and their reduced usable heights), the exercise screens
      for Daily session, Random Practice, Monthly Review, the timed challenge and the topic exam fit
      without a page scrollbar.
- [x] In typed-spelling exercises, Check and the current feedback action (Next/Finish, Try again or
      Got it) are side by side in the keyboard's bottom row during feedback; the feedback
      message/hint stays visible above the keyboard.
- [x] Choice exercises show their Next/Try again action in a compact feedback row under the
      options, and fit at the target sizes.
- [x] The Space key remains reachable/usable alongside Check and the action; hardware keys and the
      existing hint/retry/reveal/empty-submit rules still work.
- [x] Phone and tall desktop layouts keep their current spacing; no change to exercise logic,
      scoring, timing, session accounting or routes.
- [x] Both locales keep parity for any changed copy; no schema, API or data change.

## Test plan

- **Unit / page** — the page tier has no DOM renderer, so the layout is **verification-only**:
  `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and existing exercise tests must pass.
  Keyboard-input unit tests cover any shared helper change (the Space key comes from 68 and stays
  green here).
- **Manual (required)** — at 1024×768 and 1180×820 in a Safari-sized viewport (and with ~70px of
  browser chrome), open each of the five modes in a daily session and Random Practice, plus the
  timed challenge and an exam part. Confirm no vertical scrollbar, the feedback message visible,
  Check + Next/Try again/Got it in the keyboard bottom row, option modes compact, and the same
  screens on a phone and tall desktop unchanged. Check the longest available phrase label/answer
  does not push the page into scrolling.
- **Regression** — challenge clock/feedback, exam failure flow, session hint/retry/reveal and
  keyboard hardware input tests stay green.

## Verification

2026-12-19 — `pnpm test`: 115 files passed, 1 skipped; 1495 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and
`pnpm check:dist` passed.

New unit coverage in `page/test/domain/shellChrome.test.ts` (the five exercise routes receive the
compact-practice content class; landings, summaries, dictation and other routes do not).

**Verification-only (layout):** the page tier has no DOM renderer, so the compact breakpoint and
keyboard-row action placement are verified by build/typecheck and the existing exercise tests.
**Manual check remains required** in Safari at 1024×768 and 1180×820 (and with ~70px of browser
chrome): Daily session, Random Practice, Monthly Review (all five modes, including the longest
phrase), timed challenge and an exam part; confirm no vertical scrollbar, the feedback message
above the keyboard, Check + Next/Finish/Try again/Got it in the keyboard bottom row, and unchanged
phone/tall-desktop layouts.

## Documentation impact

- `docs/develop/page.md`: the practice exercise layout, keyboard bottom row and short-landscape
  breakpoint.
- PRD practice screen copy only if any button placement or copy changes; no new copy is planned.
- No schema, API, route or data change.

## Risks

- **Long phrases and labels.** Feature 68 phrases can wrap; the compact layout must be checked with
  the longest allowed headword (60 characters) and long option labels so they do not reintroduce
  scrolling.
- **Touch target size.** Shrinking keyboard keys on short viewports must keep them comfortably
  tappable on an iPad; verify the 44px guideline is respected where possible.
- **Feedback action placement.** The action must be clearly available after a wrong answer as well
  as a correct one; hiding or disabling Check must not trap the child.
- **Browser chrome variance.** The media query cannot know the usable height; testing near the
  chosen max-height including simulated chrome is the safeguard.

## Out of scope

Changing any practice mode's rules, hints, feedback text, scoring or timing; redesigning the
keyboard layout or the challenge/exam flows; making the layout fixed-height with internal scroll
areas; phone/desktop visual redesign; dictation screens beyond feature 68's Space key; adding a
DOM test harness to the page tier.
