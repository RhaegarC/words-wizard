# Feature 58 — UI enhancement: profile chip and My buddy

> Priority: Medium · Mission 9 · **Status: Done — merged in [PR #186](https://github.com/RhaegarC/words-wizard/pull/186)**
> Depends on: 11 (Home and the shell), 38 (the profile link), 56 (Home's hidden shell chip).
> Blocks: none.
> Source of truth: [Mission 9 sprint](../../00-mission-9-sprint.md).

## Summary

Three UI changes:

1. Hide the shell top-bar **avatar + user name chip** on the four main pages — Practice hub, My
   Words, My Buddy and Profile — as Home already does.
2. Rename every visible “your buddy” to **“my buddy”** in both locales, including the page/nav
   label.
3. Use the **in-app virtual keyboard from the timed challenge for every typed-spelling feature** —
   the timed challenge run and the topic exam part — instead of the system keyboard.

No data, API or route structure changes.

## User story

As a **child**, I do not need to see my avatar and name repeated on the main pages, I want my
buddy page called “My buddy” everywhere, and I want the same in-app spelling keyboard wherever I
type a spelling so the system keyboard never covers the question. As a **parent**, I want Profile
still easy to reach from Home and the desktop sidebar.

## Design

### Hide the shell identity chip on the four main pages

Today `AppShell` renders a `.shell-topbar` containing the brand and a `ProfileLink` chip (avatar or
initial + `profile.name`); feature 56 already omits the chip on Home and collapses the empty bar on
desktop. Extend that rule to the four main routes:

| Page | Route id(s) |
|---|---|
| Home (already) | `home` |
| Practice hub | `session-hub` |
| My Words | `words` |
| My Buddy | `character` |
| Profile | `settings` |

- On these routes `AppShell` does not render the `ProfileLink` chip in `.shell-topbar`.
- On desktop widths (> 900 px, where the brand is hidden in that bar) the empty bar collapses and
  adds no blank row, as on Home; on compact widths (≤ 900 px) the brand row stays.
- Every other route (session family, word detail, badges, dictations, challenges, etc.) keeps the
  chip unchanged.
- The sidebar mini-profile keeps its avatar + name and remains a Profile entry on desktop; Home's
  compact avatar/initial link remains the Profile entry on mobile and desktop. The editable user
  photo and locale controls inside Profile stay (buddy avatar/name editing is removed by feature 57,
  not this one).
- No copy, labels, route or handler changes; the chip remains labelled Profile where it is shown.

### Rename “your buddy” to “my buddy”

- Replace **every visible occurrence** of “your buddy” with “my buddy” in
  `src/page/i18n/locales/en.json`, preserving capitalisation (sentence-start “Your buddy” →
  “My buddy”, mid-sentence “your buddy” → “my buddy”), and every Chinese equivalent “你的伙伴” →
  “我的伙伴” and “你的单词伙伴” → “我的单词伙伴” in `zh.json`.
- This includes the nav/screen label and page title (`common.screen.character`, `character.title`:
  “My buddy”), the eyebrow (`character.eyebrow`: “My word buddy”), create-flow copy (“Create my
  buddy”, “Choose my buddy”, error copy), Home growth copy, sleepy/sleeping/wake/revival sentences
  and Profile save-error copy. All locale keys stay the same; only values change.
- Run a scan over both files (a unit/i18n test) asserting no value contains “your buddy” (any case)
  or “你的伙伴” after the change, and that the page/nav label is “My buddy” / “我的伙伴”.

### Shared virtual keyboard for every typed-spelling feature

The timed challenge (feature 54) already has an in-app keyboard: a read-only answer field with
`inputMode="none"`, a QWERTY letter keyboard with Backspace and a submit key, pointer presses that
keep focus on the field, and hardware letter/Backspace/Enter handling. Generalise that keyboard
and use it on **all typed-spelling screens**:

- **Typed-spelling scope:** the **Timed challenge run** (already uses the keyboard; behaviour is
  unchanged) and the **Topic Exam part** (Feature 35, the other screen where the child types one
  English spelling). The letter-tile **spelling builder** and the choice-based **fill-the-blank**
  modes do not open a system keyboard and are unchanged; all other inputs (character creation,
  Profile, admin import) are unchanged.
- **Shared component and helpers:**
  - extract `SpellingKeyboard` (same QWERTY rows, Backspace, 44 px-tall keys, pointer focus
    preservation, disabled state) and a shared hardware-key hook/helper from the challenge's
    `ChallengeKeyboard`; both challenge and exam use it;
  - move the input editing helpers (`append`, `remove`, typed-letter mapping) into a shared
    spelling-input module so both screens use the same rules; the challenge's existing exports
    stay as thin aliases so feature 54's tests keep passing;
  - the keyboard's confirm key uses the **screen's submit label** (`challenge.submit` on the
    challenge, `exam.submit` on the exam) and is disabled while the screen is submitting or the
    exam answer is empty.
- **Topic Exam part (`ExamPartScreen`):**
  - the answer field becomes read-only with `inputMode="none"`, keeping `autoComplete="off"`,
    `autoCapitalize="none"`, `autoCorrect="off"`, `spellCheck={false}` and `lang`; it still shows
    the typed value and stays labelled by the answer label;
  - `SpellingKeyboard` renders below the field; letter keys append to the same exam answer state,
    Backspace removes, and the submit key calls the existing `submitWord` path (trimmed/empty
    guard, one attempt per word, no hints). The separate native submit button is replaced by the
    keyboard's confirm key; the form still prevents default submit;
  - while submitting or showing the pass/fail outcome the input and keys are disabled. Hardware
    letters/Backspace/Enter work while the part is active; modifiers are ignored; pointer presses
    on keys keep focus on the answer field;
  - no system keyboard opens on a phone or tablet; the exam question remains visible above it.
- **Copy:** generalise the keyboard labels to `common.keyboardLabel` (“On-screen keyboard” /
  “屏幕键盘”) and `common.backspace` (“Backspace” / “退格”) in both locales, replacing the
  challenge-only `challenge.keyboardLabel`/`challenge.backspace` keys.

## Acceptance criteria

- [x] The shell avatar + display-name chip is not rendered on Practice hub, My Words, My Buddy and
      Profile (Home already hides it); it remains on other routes.
- [x] At desktop widths those pages have no empty top-bar gap; at compact widths the brand row
      remains.
- [x] The sidebar mini-profile and Home's compact profile link are unchanged; Profile opens from
      them and the user photo/locale controls still work.
- [x] Every visible “your buddy” in both locales reads “my buddy”, and the page/nav label is
      “My buddy” / “我的伙伴”; the locale key sets stay identical.
- [x] The Topic Exam part answer field is read-only with `inputMode="none"` and shows the shared
      in-app keyboard (26 letters, Backspace, submit labelled “Submit”/`exam.submit`); keys edit the
      exam answer, empty submit does nothing, submitting disables the keys, and no system keyboard
      opens.
- [x] Hardware letters/Backspace/Enter work on the exam part; modifier shortcuts are ignored.
- [x] The timed challenge run uses the same shared keyboard unchanged; the letter-tile spelling
      builder, fill-blank choices and all non-spelling inputs are unchanged.
- [x] No API, schema, route or data change.

## Test plan

- **Unit** — shared spelling-input helpers: append lowercase, remove/empty, physical-letter
  mapping; shell-chrome helper: `hidesProfileChip` is true for Home, Practice hub, My Words, My
  Buddy and Profile and false for session/word-detail/badge/dictation/challenge routes.
- **Unit / i18n** — a locale assertion scans `en.json` and `zh.json` for “your buddy”/“your” cases
  and “你的伙伴”, checks the renamed nav/title/eyebrow/examples, checks `common.keyboardLabel` /
  `common.backspace` in both locales and confirms both locale key sets stay identical.
- **Page** — no DOM renderer; `pnpm typecheck` guards the `AppShell` route check, the shared
  keyboard and the exam screen wiring; the manual check visits the six main routes at
  phone/tablet/desktop widths and confirms the chip is hidden on the five named routes, present on
  session/detail routes, with no empty desktop gap and the brand row at compact widths.
- **Manual** — open Profile from Home's compact avatar and from the sidebar mini-profile; check
  the My buddy copy on the nav, page title and sentences in both locales. On a phone/tablet start a
  Topic Exam part and confirm no system keyboard opens, the shared keyboard types/backspaces/
  submits, the answer field shows the value, hardware keys work and the challenge keyboard still
  behaves the same.

## Documentation impact

- [docs/develop/page.md](../../../develop/page.md): the shell chip rule now lists Home, Practice hub,
  My Words, My Buddy and Profile; the My buddy label; the shared spelling keyboard on the challenge
  run and exam part.
- PRD [25-PRD-TopicExam.md](../../../prd/25-PRD-TopicExam.md) notes the typed attempt uses the shared
  in-app keyboard, and [10-PRD-Home.md](../../../prd/10-PRD-Home.md) wording if its profile link paragraph
  names the chip; the feature is presentation/copy/keyboard only.
- Both locale files; no API, schema or content change.

## Risks

- **Losing the Profile entry on mobile.** Home's compact avatar link remains; the manual check
  covers reaching Profile from Home.
- **Grammar.** Replacing every “your buddy” mechanically can read oddly in sentences; review the
  changed strings in both languages and keep capitalisation.
- **Over-hiding.** Only the four named main routes plus Home hide the chip; session/detail routes
  must keep it.
- **Exam keyboard.** The exam has one clean attempt per word, so the submit key must go through
  the existing empty/submitting guards and be disabled while submitting; removing the native
  submit button must not make an empty answer submittable.
- **Scope of “spelling features”.** The letter-tile spelling builder and fill-blank choices have
  no text input; only the challenge run and exam part are typed-spelling screens. Do not turn
  tiles into a keyboard.

## Out of scope

Changing the sidebar mini-profile, the Home compact avatar link or the user's name/photo editing;
changing the Profile layout beyond what feature 57 removes; renaming route ids, component names or
i18n keys (other than replacing the two challenge keyboard keys with `common.*`); changing “buddy”
to any other word or translating “buddy” differently in Chinese beyond the locked replacement;
converting the letter-tile spelling builder or fill-blank choices to keyboard input; adding a
keyboard to character creation, Profile or admin inputs; any API, schema or data change.

## Verification

**Unit.** `shared/test/spellingInput.test.ts` — shared append/remove/typed-letter rules;
`shared/test/challenge.test.ts` — feature 54's challenge exports still pass as aliases.
`page/test/domain/shellChrome.test.ts` — `hidesProfileChip` true for Home, Practice hub, My Words,
My Buddy and Profile and false for session/detail/secondary routes.
`page/test/domain/uiEnhancementCopy.test.ts` — no English “your buddy”/“your word buddy” or Chinese
“你的伙伴”/“你的单词伙伴”/“你的英语单词伙伴” remains, nav/title/eyebrow examples read “My buddy” and
“我的伙伴”, and `common.keyboardLabel`/`common.backspace` exist in both locales.

**Page.** No DOM renderer; `pnpm typecheck` passes all four projects and guards the AppShell route
gate, `SpellingKeyboard`, `useSpellingKeys` and the exam part wiring. The manual check covers the
five chip-free routes vs session/detail routes, Profile entry points, My buddy copy in both
locales, and the exam/challenge virtual keyboards on phone/tablet widths.

**Suite.** `pnpm test`: 101 files passed, 1 skipped; **1,330 tests passed**, 5 skipped.
`pnpm typecheck`, `pnpm build` and `pnpm build:portal` pass.
