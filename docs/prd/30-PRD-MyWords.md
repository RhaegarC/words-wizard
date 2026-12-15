# 30 — My Words

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.3.

## 7.3 My Words (Collection + Word Book)

**Purpose:** show how much the child has earned.

- **Collection tab:** every word with status `learning` or `mastered` (`new` excluded).
  - Total count ("You've collected 47 words!")
  - Breakdown by topic/pack
  - Status counts: `learning` vs `mastered`
  - Filters: topic, status, recently learned
  - Per-word strength as a simple bar (not a number)
- **Word Book tab:** mastered-only, illustrated, browseable, emotional.
- **Word Detail:** word, IPA, tap-to-hear, image, meaning and definition in **both
  English and Chinese** regardless of UI language, example EN + ZH, strength bar,
  status badge.
- **Learned rule:** a word leaves `new` on its **first exercise attempt in a session
  that completes** — right, wrong, or revealed. Merely seeing the introduction card
  does not earn it, and an abandoned session commits nothing.
- **Demotion:** a demoted word stays in Collection, moves from the mastered tally to the
  learning tally, and leaves the Word Book. The total collected count does not decrease.
- No word is ever removed once earned.
