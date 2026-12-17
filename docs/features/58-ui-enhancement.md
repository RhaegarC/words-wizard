# Feature 58 — UI enhancement: profile chip and My buddy

> Priority: Medium · Mission 9 · **Status: Specced**
> Depends on: 11 (Home and the shell), 38 (the profile link), 56 (Home's hidden shell chip).
> Blocks: none.
> Source of truth: [Mission 9 sprint](00-mission-9-sprint.md).

## Summary

Two small UI changes:

1. Hide the shell top-bar **avatar + user name chip** on the four main pages — Practice hub, My
   Words, My Buddy and Profile — as Home already does.
2. Rename every visible “your buddy” to **“my buddy”** in both locales, including the page/nav
   label.

No data, API or route structure changes.

## User story

As a **child**, I do not need to see my avatar and name repeated on the main pages, and I want my
buddy page called “My buddy” everywhere. As a **parent**, I want Profile still easy to reach from
Home and the desktop sidebar.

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

## Acceptance criteria

- [ ] The shell avatar + display-name chip is not rendered on Practice hub, My Words, My Buddy and
      Profile (Home already hides it); it remains on other routes.
- [ ] At desktop widths those pages have no empty top-bar gap; at compact widths the brand row
      remains.
- [ ] The sidebar mini-profile and Home's compact profile link are unchanged; Profile opens from
      them and the user photo/locale controls still work.
- [ ] Every visible “your buddy” in both locales reads “my buddy”, and the page/nav label is
      “My buddy” / “我的伙伴”; no key was added or removed.
- [ ] No API, schema, route or data change.

## Test plan

- **Unit / i18n** — a locale assertion scans `en.json` and `zh.json` for “your buddy”/“your” cases
  and “你的伙伴”, checks the renamed nav/title/eyebrow/examples, and confirms both locale key sets
  stay identical.
- **Page** — no DOM renderer; `pnpm typecheck` guards the `AppShell` route check; the manual check
  visits the six main routes at phone/tablet/desktop widths and confirms the chip is hidden on the
  five named routes, present on session/detail routes, with no empty desktop gap and the brand row
  at compact widths.
- **Manual** — open Profile from Home's compact avatar and from the sidebar mini-profile; check
  the My buddy copy on the nav, page title and sentences in both locales.

## Documentation impact

- [docs/develop/page.md](../develop/page.md): the shell chip rule now lists Home, Practice hub,
  My Words, My Buddy and Profile; the My buddy label.
- No PRD change required beyond wording in [10-PRD-Home.md](../prd/10-PRD-Home.md) if its profile
  link paragraph names the chip; the feature is presentation/copy only.
- Both locale files; no API, schema or content change.

## Risks

- **Losing the Profile entry on mobile.** Home's compact avatar link remains; the manual check
  covers reaching Profile from Home.
- **Grammar.** Replacing every “your buddy” mechanically can read oddly in sentences; review the
  changed strings in both languages and keep capitalisation.
- **Over-hiding.** Only the four named main routes plus Home hide the chip; session/detail routes
  must keep it.

## Out of scope

Changing the sidebar mini-profile, the Home compact avatar link or the user's name/photo editing;
changing the Profile layout beyond what feature 57 removes; renaming route ids, component names or
i18n keys; changing “buddy” to any other word or translating “buddy” differently in Chinese beyond
the locked replacement; any API, schema or data change.
