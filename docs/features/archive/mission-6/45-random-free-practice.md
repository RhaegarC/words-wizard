# Feature 45 — Random Free Practice

> Priority: High · Mission 6 · **Status: Done — merged in [PR #154](https://github.com/RhaegarC/words-wizard/pull/154)**
> Depends on: 07–09 (the session builder and reducer), 34 (Free Practice).
> Blocks: none.
> Source of truth: [Mission 6 sprint](../../00-mission-6-sprint.md).

## Summary

Every Free Practice run for the same profile, pack and local day currently produces the same mode
assignment and exercise order. The run should be **fresh each time**: a child who starts the same
pack again should see a different mix of picture match, word-to-meaning, spelling builder,
fill-blank and listen-and-choose.

Daily sessions and monthly reviews are deliberately reproducible for a local day and must not
change.

## User story

As a **child**, I want Free Practice to give me a different mix of questions each time, so repeating
a pack is useful practice rather than the same quiz again.

## Design

### Root cause

Two things keep a Free Practice run identical on every visit:

1. `SessionSeed` is keyed by profile, local date, kind, content version and optional scope. The
   pack id and the day fully determine `sessionSeedKey`.
2. `assignSessionWords` ignored its `seed` argument and applied a **fixed mode rotation** to the
   review entries. Even a different seed produced the same modes.

Daily sessions are deliberately reproducible for a local day; Free Practice is the one kind where
that default is wrong.

### The run nonce

Add an optional nonce to the seed:

```ts
export interface SessionSeed {
  // …existing fields
  /** Free Practice only: distinguishes one run from another. */
  readonly nonce?: string
}
```

- `sessionSeedKey` appends the nonce when present and omits it otherwise, so daily and monthly keys
  are byte-for-byte what they are today.
- `SessionProvider` generates one nonce per mount of the Free Practice family with
  `crypto.randomUUID()`; every entry into a pack (landing → run → summary) remounts the provider, so
  each visit draws a fresh sample.
- A re-render, resume, or background/foreground of one run keeps the nonce and its plan.
- The current flow leaves Free Practice only by returning Home or the hub, which unmounts the
  provider; a future in-place "practice again" must generate a new nonce before restarting.

### Mode rotation

`assignSessionWords` gains a `randomizeModes` flag. Free Practice passes `true`, and the function
shuffles the available-mode pool from the seed:

```ts
shuffle(availableModes(speechAvailable), createRng(hashString(`${sessionSeedKey(seed)}|modes`)))
```

The existing `assignModes` rotation then walks that shuffled pool, so the sequence of
picture-match, word-to-meaning, spelling-builder, fill-blank and listen-and-choose questions changes
with the nonce. Monthly Review keeps the default (`false`) and its current plan; daily sessions use
their own builder and are untouched.

The nonce affects only mode assignment/order. The word set remains the pack's introduced words
(filtered and capped by `buildFreePractice`); counts, the pack card and the commit payload are
unchanged. Nothing stores the nonce.

### Files

- `src/shared/session.ts` — `SessionSeed.nonce`, the seed key, and the `randomizeModes` option.
- `src/page/session/SessionProvider.tsx` — the per-mount Free Practice nonce.
- `src/shared/freePractice.ts` — passes `randomizeModes: true`.

## Acceptance criteria

- [x] Two consecutive Free Practice entries/runs for the same profile, pack and local day produce
      a fresh mode assignment (for a pack with more than one word).
- [x] A re-render, resume, or background/foreground of one run keeps that run's plan.
- [x] Daily sessions and monthly reviews have the same seed key and plan as before this change.
- [x] The word set, counts, route, commit payload and storage are unchanged.
- [x] A fixed nonce reproduces the same plan in a unit test.

## Test plan

- **Unit** — `shared/test/session.test.ts` / `shared/test/freePractice.test.ts`: the seed key
  includes a nonce when present and is unchanged when absent; the same nonce reproduces a plan; a
  set of nonces produces more than one mode sequence for a multi-word pack; a daily seed with no
  nonce is unchanged.
- **Page** — no DOM renderer; `pnpm typecheck` guards the provider wiring; the manual check enters
  the same pack twice and compares the question mix.
- **Manual** — open a pack, note the modes; return and open it again, confirm a different mix; pull
  the app to the background and return mid-run to confirm the plan does not change.

## Documentation impact

`docs/develop/page.md` describes the free-practice seed and nonce. No PRD, API, schema or i18n
change; the backlog item is removed when this feature doc is created.

## Verification

**Unit.** `sessionSeedKey` omits the nonce for daily seeds and appends it for free runs; the same
nonce reproduces a plan; a set of nonces produces more than one mode rotation for a three-word pack.

**Suite.** `pnpm typecheck`, `pnpm build` and `pnpm check:dist` pass; the frontend suites pass
(71 files, 883 tests). `pnpm test`: 92 files passed, 1 skipped; **1,259 tests passed**, 5 skipped.

**Manual.** Enter the same pack twice and compare the question mix; background and resume one run
to confirm the plan is stable.

## Risks

- **Occasional repeat.** A fresh shuffle can coincidentally match the previous run. The requirement
  is a fresh sample, not a guaranteed difference; the unit test uses a set of nonces.
- **Mount scope.** A second run without a provider remount would reuse the nonce. The current flow
  leaves the family to return Home/hub, which remounts; a future in-place restart must regenerate.

## Out of scope

Changing the word set, the cap, the mode pool, exercise difficulty or the daily/monthly seeds;
storing a run id or nonce; making the session itself non-deterministic after it starts.
