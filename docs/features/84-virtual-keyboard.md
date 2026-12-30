# Feature 84 — Virtual Keyboard

> Priority: Medium · Mission 14 · **Status: Specced**
> Depends on: 54 and 58 (in-app spelling keyboard and typed-spelling input), 68 (phrase and
> internal apostrophe/hyphen headword rules), 69 (one-screen practice layout).
> Blocks: none.
> Source of truth: [Mission 14 sprint](00-mission-14-sprint.md).

## Summary

The in-app spelling keyboard currently offers only lowercase letters, Space and Backspace, so
children cannot type capital letters, apostrophes or hyphens — words such as **Monday**,
**children's day** and **T-shirt** cannot be entered with the on-screen keyboard. Add a one-shot
**Shift** key plus **apostrophe (`'`)** and **hyphen (`-`)** keys on every typed-spelling screen,
preserve the typed case in the answer field, and keep answer matching case-insensitive.

## User story

As a **child**, I want to type capital letters and words with apostrophes or hyphens on the
on-screen keyboard so I can answer any spelling question, including names, days and phrases. As
a **teacher**, I want the keyboard to keep the practiced answer readable while still accepting
the correct spelling regardless of case.

## Design

### Shared typed-spelling input rules

- Extend `src/shared/spellingInput.ts` so answer editing accepts letters in either case, space,
  apostrophe and hyphen:
  - `appendSpellingLetter(input, letter)` appends the supplied character without lowercasing it;
    the keyboard and physical keyboard decide the case before calling it.
  - `spellingTypedLetter(key)` maps physical letters to their typed character preserving case,
    maps space to `" "`, accepts `'` and `-`, and rejects other keys/modifier names.
  - Keep `normaliseSpellingAnswer` unchanged: trimming, case-folding and whitespace collapsing
    remain the sole matching rule, so uppercase/apostrophe/hyphen input matches the existing
    lowercase or authored words.
  - Export any small key-shape helper needed by the keyboard (for example whether a character is
    a spelling key) so the virtual keyboard and hardware path share the same accepted set.
- Update the aliases in `src/shared/challenge.ts` (`appendChallengeLetter`,
  `removeChallengeLetter`, `challengeTypedLetter`) so challenge screens inherit the same rules;
  keep existing removal/empty-answer behavior.

### On-screen keyboard

- `src/page/components/SpellingKeyboard.tsx` gains:
  - a **Shift** key with one-shot state: pressing it arms uppercase for the next letter; pressing
    a letter sends its uppercase form and immediately resets the arm. Pressing Shift again while
    armed cancels it; non-letter keys (Space, apostrophe, hyphen) and Backspace clear the armed
    state. The key exposes `aria-pressed`/accessible state and the letter labels can reflect
    uppercase while armed.
  - **apostrophe (`'`)** and **hyphen (`-`)** keys beside the letter rows, using localized
    accessible labels while displaying the literal character.
  - Keep Space, Backspace, Check/submit and the optional feedback action key, disabled states and
    pointer-focus preservation so hardware typing still works.
- Keep the existing three letter rows readable on the compact one-screen layout: place Shift
  before the third letter row and the two punctuation keys beside that row (or in the bottom
  row if width requires), with compact flex sizing so 1024×768 / 1180×820 iPad-landscape and
  phone breakpoints retain the feature 69 no-page-scroll behavior. No literal scrollbars or
  clipped keys.
- Add localized copy keys in both `en.json` and `zh.json` for Shift, apostrophe and hyphen
  (`common.*` namespace, alongside `common.space` / `common.backspace`), with key parity; the
  visible punctuation characters stay `'` and `-`.

### Screen integration

- `SpellingExerciseView` (session spelling), `ChallengeRunScreen` (timed challenge) and
  `ExamPartScreen` (topic exam) all continue to call `appendSpellingLetter`,
  `removeSpellingLetter`, `useSpellingKeys` and `SpellingKeyboard`; they inherit case
  preservation and punctuation without per-screen branching.
- Physical keyboards preserve typed case and accept `'`/`-` through `useSpellingKeys`; existing
  Enter/Backspace behavior, modifier-shortcut ignores, disabled states, retry clearing, feedback
  slots, hints and submit gating remain unchanged.
- No server/API change: the Worker already validates/match answers through shared normalisation
  where relevant and the typed answer display is client-only.

### Data/API summary

- No database migration, schema, API route, Worker variable or content change.
- Shared pure input helpers plus page keyboard/UI, CSS and locale copy; tests at unit and page
  tiers, with manual end-to-end keyboard checks on iPad-landscape and phone widths.

## Acceptance criteria

- [ ] A one-shot Shift key capitalizes the next letter and resets automatically; typed case is
      preserved in the answer field on session spelling, timed challenge and topic exam, while
      matching stays case-insensitive/whitespace-normalised.
- [ ] Apostrophe (`'`) and hyphen (`-`) keys are present on the in-app keyboard, and hardware
      keyboards accept letters in either case plus `'`/`-`; `Monday`, `children's day` and
      `T-shirt` can be typed and submitted.
- [ ] Existing Space, Backspace, Check/action, disabled, focus-retention, retry and feedback
      behavior remains intact; the compact one-screen layout stays usable at iPad-landscape and
      phone breakpoints.
- [ ] Localized Shift/apostrophe/hyphen labels exist in both locales with key parity; no
      schema/API change; tests and docs are updated.

## Test plan

- **Unit** — `shared/test/spellingInput.test.ts` and `shared/test/challenge.test.ts` for
  case-preserving append, apostrophe/hyphen acceptance, space, rejection of other keys,
  case-insensitive answer matching and existing backspace behavior.
- **Page** — keyboard source/copy tests for Shift one-shot state, apostrophe/hyphen keys,
  `aria-pressed`/labels, localized key parity, all three typed-spelling consumers using the
  shared helpers, and compact CSS classes; update `page/test/domain/spellingKeyboardCopy.test.ts`
  expectations.
- **Host/model/database** — none; no Worker, schema or migration changes.
- **Docs/manual** — `docs/develop/page.md`, PRD modules covering typed spelling/timed
  challenge/topic exam, and both locale files; manual E2E on iPad-landscape and phone widths for
  key reachability, Shift reset, `'`/`-` entry and no page overflow.

## Documentation impact

- `docs/prd/21-PRD-DailySession.md`, `docs/prd/23-PRD-TimedChallenge.md` and
  `docs/prd/25-PRD-TopicExam.md` (typed keyboard letters/capitals/punctuation description).
- `docs/develop/page.md` (shared input helper rules, partial keyboard state/copy, compact layout).
- Both locale files; no Worker/portal/operations docs beyond a mention that the keyboard is
  client-only.

## Risks

- **Layout crowding.** Adding Shift plus two punctuation keys to a compact keyboard can squeeze
  keys or cause overflow on small screens; tune flex sizes/breakpoints and verify feature 69
  viewport sizes.
- **Shift state leaks.** Shift must reset after one letter and on non-letter keys, Backspace,
  retry/disabled transitions and screen unmounts; test both armed/off paths.
- **Case preservation regressions.** Existing tests and helpers assume lowercased storage; keep
  matching normalisation unchanged and update tests to reflect display-only case preservation.
- **Hardware/virtual divergence.** Both paths must accept the same characters and preserve case;
  share the key-shape helper and test both.

## Out of scope

Other punctuation keys (comma, period, curly apostrophe), alternate keyboard languages/layouts,
double-tap Caps Lock, auto-capitalization or auto-correct, IME/system keyboard handling,
changing headword validation or answer matching, and adding new spelling modes.
