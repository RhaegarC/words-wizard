# Feature 47 — Free Practice word icons

> Priority: High · Mission 6 · **Status: Done — merged in [PR #158](https://github.com/RhaegarC/words-wizard/pull/158)**
> Depends on: 34 (Free Practice picker), 44 (the introduced-word chips).
> Blocks: none.
> Source of truth: [Mission 6 sprint](../../00-mission-6-sprint.md).

## Summary

Feature 44 put each pack's introduced words on its Free Practice card as text chips. This feature
adds the word's picture to each chip — the authored image when one exists, otherwise its emoji — so
a child who recognises pictures rather than spellings can find the pack they want at a glance.

The chip text, order, word count and the card's enabled/disabled rule do not change.

## User story

As a **child**, I want to see a picture with each word on the Free Practice cards, so I can choose
the pack by its pictures before I read the words.

## Design

- `FreePracticePickerScreen` already has the `Word` objects for each enabled pack from
  `introducedPackWords` (feature 44). The chip renders the same image-first rule as the rest of the
  app through `WordArtwork` with `alt=""`, at a compact size, followed by the word text.
- A word without an authored image shows its emoji placeholder, exactly as `WordArtwork` does
  elsewhere. A word with neither shows the existing 📘 placeholder.
- The icon is decorative: the chip's text is the accessible name of the card/list item, so the image
  adds no duplicate announcement.
- The chips keep wrapping at phone width; no card gains a fixed height.
- Disabled packs show no chips, as today.
- No new data access: the picker already loads `getAllWords()` and computes the introduced list.
- `WordArtwork` uses `loading="lazy"`, so off-screen card images are not fetched eagerly.

### Styling

A new `.free-pack-word` modifier holds the icon and text inline:

```css
.free-pack-word {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.free-pack-word-art {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  object-fit: cover; /* also sizes the emoji placeholder */
}
```

The existing `.free-pack-words` wrapping and pale-purple chip styling stay.

## Acceptance criteria

- [x] Every word chip on an enabled Free Practice card shows the word's image when one exists,
      otherwise its emoji/placeholder, followed by the word text.
- [x] Chip order, text, the pack's introduced/total count and the enabled/disabled rule are
      unchanged.
- [x] A disabled pack shows no chips; the chips wrap without horizontal scrolling at phone width.
- [x] No API, content, schema or i18n change.

## Test plan

- **Page** — no DOM renderer; `pnpm typecheck` guards the wiring; feature 44's
  `introducedPackWords` tests already cover which words appear.
- **Manual** — open Free Practice with a pack that has image-bearing words and one with only
  emoji; confirm each chip's icon matches the word's art; check wrapping at phone width and a
  disabled pack with no chips.
- No new unit helper is needed beyond the existing selection.

## Documentation impact

`docs/develop/page.md` notes the chips' image-first icon. No PRD, API or i18n change; the backlog
item is removed when this feature doc is created.

## Verification

**Page.** The chips render through `WordArtwork` at a 16px `free-pack-word-art` size: an authored
image when present, otherwise the emoji. `pnpm typecheck` passes; the frontend suites pass (72
files, 887 tests). The existing `introducedPackWords` tests still cover which words appear.

**Suite.** `pnpm build` and `pnpm check:dist` pass; `pnpm typecheck` and the frontend suites pass
(72 files, 887 tests). The local full-suite run was interrupted before completion; CI runs it on the
PR.

**Manual.** Open Free Practice with a pack containing an image-bearing word and an emoji-only word;
confirm each chip's icon, the wrapping at phone width, and that a disabled pack has no chips.

## Risks

- **Many images.** A card with a large introduced set renders one small image per chip. Lazy loading
  and the small size keep this acceptable; the existing pack sizes are small.
- **Visual noise.** Icons make the chips busier. The 16px decorative size and the existing pale chip
  background keep the text dominant.

## Out of scope

Changing the chip set, order, count or cap; a separate word-preview screen; larger thumbnails or
image lightboxes; changing the card layout or the disabled rule.
