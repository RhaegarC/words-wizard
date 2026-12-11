# Feature 44 — Free Practice word lists

> Priority: Medium · Mission 5 · **Status: Done — merged in [PR #150](https://github.com/RhaegarC/words-wizard/pull/150)**
> Depends on: 12 (word content and the word book), 34 (the Free Practice picker and builder).
> Blocks: none.
> Source of truth: [Mission 5 sprint](00-mission-5-sprint.md).

## Summary

The Free Practice picker shows one card per unlocked pack with its title and its
introduced/total word count. This feature adds the pack's **introduced words** to the card, so a
child or parent can see exactly what that session will practise before choosing it.

The list is the same set the picker already counts and the builder uses; no new API, route, schema
or translation key is needed.

## User story

As a **child or parent**, I want to see the words in each Free Practice pack before I start, so I
can choose the pack whose words I want to practise.

## Design

### Data

For each unlocked pack, the list is:

- the pack's `wordIds`, in pack order;
- de-duplicated by id;
- limited to ids present in the loaded content;
- limited to ids in `pack_introductions` for this profile; and
- limited to ids with a `progress` row.

That is exactly the set behind the card's `introduced` count and the free-practice builder's word
set. Both the count and the chips apply the builder's word cap (`config.freePractice.cap`), so a
card never promises a word the session would leave out. The total count keeps using every pack word
present in content, as it does today.

Extract the selection into one pure helper so the chips and the count cannot disagree:

```ts
export function introducedPackWords(
  pack: Pack,
  wordsById: ReadonlyMap<string, Word>,
  introduced: ReadonlySet<string>,
  learned: ReadonlySet<string>,
): Word[]
```

### Rendering

- `FreePracticePickerScreen` computes the helper result once per pack and passes the words to
  `PackCard`.
- The card shows each word's English headword as a compact chip under the count, in pack order.
- The chips are inside the existing card button, so they are part of its accessible name; no new
  label or translation key is added.
- A pack with no introduced word shows no chips and stays disabled with the existing hint.
- The list wraps at phone width without horizontal scrolling. The current packs are small; if a
  future pack is large, a later change can cap the chips and add a "+N more" line.

### Reuse

The picker currently builds the introduced set and the count in an inline loop. The helper replaces
that loop's selection so the count is `words.length` and the chips are the same array. The builder
in `shared/freePractice.ts` remains authoritative for what a session will use.

## Acceptance criteria

- [x] Every enabled Free Practice pack card lists its introduced words in pack order as chips.
- [x] The chips match the card's introduced count and the words the builder will use.
- [x] A pack with no introduced word shows no chips and remains disabled with its existing reason.
- [x] The chips wrap without a horizontal scrollbar at phone width.
- [x] No route, API, schema or i18n namespace changes; the word text comes from the content
      bundle.

## Test plan

- **Unit** — `shared/test/freePractice.test.ts`: `introducedPackWords` follows pack order, removes
  duplicate ids, excludes ids missing from content, excludes words without an introduction and
  words without a progress row, and returns an empty array for an empty introduced set.
- **Page** — the page tier has no DOM renderer; `pnpm typecheck` guards the wiring, and the manual
  check compares the chips with the count and with the landing screen.
- **Manual** — open Free Practice at desktop and phone widths; compare every card's chips with its
  count; confirm a disabled pack has none and the rows wrap.

## Documentation impact

No PRD change: this surfaces data the picker already uses. The backlog item is removed when this
feature doc is created. The feature is added to the live Mission 5 sprint.

## Verification

**Unit.** `shared/test/freePractice.test.ts` — `introducedPackWords` follows pack order, removes
duplicate ids, excludes words missing from content, words without an introduction and words
without a progress row, and returns empty for an empty introduced set. The existing
`buildFreePractice` tests still pass with the helper.

**Page.** `pnpm typecheck` guards the picker wiring; the frontend suites pass (71 files, 880 tests).
The helper result is the card's `introduced` count and its chips, so they cannot diverge.

**Suite.** `pnpm test`: 91 files passed, 1 skipped; **1,254 tests passed**, 5 skipped.
`pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass. Two `host.test.ts`
checks hit the old 5-second bound under parallel load; that file now allows 30 seconds for a
`wrangler`-backed query and passes in isolation (12 tests).

**Manual.** Open Free Practice at desktop and phone widths; compare each card's chips with its
count; confirm a disabled pack shows none and the rows wrap.

## Risks

- **Long packs.** The chips can make a card tall. Current packs are small; a cap with "+N more" is
  deferred until a large pack exists.
- **Count drift.** The helper is the only selection, so the chips and the introduced count cannot
  diverge; a future count change must keep using it.

## Out of scope

Changing the builder, the counts, pack order or unlocking; showing meanings, phonetics or artwork;
a separate word-preview screen; a cap or "+N more" line; any API or schema change.
