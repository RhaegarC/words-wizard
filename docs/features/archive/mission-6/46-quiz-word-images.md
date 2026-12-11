# Feature 46 — Quiz word images

> Priority: High · Mission 6 · **Status: Done — merged in [PR #155](https://github.com/RhaegarC/words-wizard/pull/155)**
> Depends on: 12 (word content), 30 (portal pack contents), 31 (word images).
> Blocks: none.
> Source of truth: [Mission 6 sprint](../../00-mission-6-sprint.md).

## Summary

When a word has an authored image, the app should show that image wherever the word is presented
visually instead of the emoji fallback. The child app already routes most artwork through
`WordArtwork`, which prefers the image; the audit finds the remaining direct-emoji surface in the
**admin portal's pack contents**, where rows render `word.emoji` even when `word.image` exists.

The image is a visual cue in quizzes and editors, **not** a new decoration on the session
intro/starting screen.

## User story

As a **child**, I want the authored picture to appear in my quizzes, so the exercise uses the same
artwork I have seen in My Words. As a **teacher**, I want the pack editor to show the picture when
one exists, so I can recognise the word's visual at a glance.

## Design

### Audit result

The child app's visual surfaces already use `WordArtwork`, which renders an authored image and falls
back to the emoji:

- picture-match prompt and picture options;
- spelling-builder clue;
- listening picture options.

The word-to-meaning and fill-blank options are text by design. The session intro/landing and review
cards keep their current artwork; this feature does not add or remove artwork there.

The portal's `PackContents` rows render the emoji directly in two places: the ordered membership
list and the word-picker results. Both should show the image when one exists.

### Portal thumbnail

Extract the rule into a small pure helper in the portal:

```ts
export type WordThumbnail =
  | { readonly kind: "image"; readonly src: string }
  | { readonly kind: "emoji"; readonly value: string }

export function wordThumbnail(word: Pick<AdminWord, "image" | "emoji">): WordThumbnail
```

- An authored `image` wins, rendered at its existing size with `alt=""` (the row's text names the
  word).
- Otherwise the emoji, or the existing 📘 placeholder when there is none.

The two `PackContents` sites use it through one tiny `WordThumb` component so they cannot drift.

### Child app

No behaviour change is expected if the audit finds every surface already on `WordArtwork`. If a
surface outside the list is found using the emoji directly, it switches to `WordArtwork`. The
feature does not touch the session intro/landing.

## Acceptance criteria

- [x] Every child quiz/practice visual shows an authored image when one exists and the emoji only as
      the fallback.
- [x] The portal's pack history and picker rows show the image when one exists, otherwise the
      emoji/placeholder.
- [x] The session intro/starting screen is unchanged; no new artwork is added there.
- [x] No API, schema, content or i18n change.

## Test plan

- **Unit (portal)** — `portal/test/thumbnail.test.ts`: an image wins; an emoji is the fallback; the
  📘 placeholder is used when both are absent.
- **Page** — no DOM renderer; `pnpm typecheck` guards the components; the audit is recorded in the
  feature doc/PR.
- **Manual** — open a picture-match and a spelling-builder exercise for a word with art; confirm the
  image, and confirm an art-less word still shows its emoji. In the portal, open a pack with an
  image-bearing word and compare the row in the list and the picker.

## Documentation impact

`docs/develop/page.md` (the image-first rule) and `docs/Portal.md` (pack rows show the image). No
PRD change; the backlog item is removed when this feature doc is created.

## Verification

**Audit.** The child app's picture-match prompt/options, spelling-builder clue and listening picture
options all render through `WordArtwork`; the word-to-meaning and fill-blank options are text by
design; the session intro/landing is unchanged. No direct emoji rendering remains outside
`WordArtwork`.

**Portal.** `portal/test/thumbnail.test.ts` — an authored image wins, the emoji is the fallback, the
book placeholder is used when both are absent, and a blank image is treated as absent. Both
`PackContents` sites render through the same `WordThumb`.

**Suite.** `pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass; the
frontend suites pass (72 files, 885 tests). `pnpm test`: 93 files passed, 1 skipped; **1,261 tests
passed**, 5 skipped.

**Manual.** Open a picture-match and spelling-builder exercise for an image-bearing word and for an
emoji-only word; compare a pack row in the portal's history and picker.

## Risks

- **Broken image URL.** The row falls back only when `image` is null; an authored URL that 404s will
  still show a broken image. The existing content validator already checks image URLs; a future
  `onError` fallback is out of scope.
- **Misleading alt text.** The thumbnails stay decorative (`alt=""`); the adjacent word text names
  the row, so no duplicate announcement.

## Out of scope

A new image pipeline, generated images, image editing, thumbnails or resizing; changing the content
validator; adding artwork to intro/landing screens; changing emoji authoring.
