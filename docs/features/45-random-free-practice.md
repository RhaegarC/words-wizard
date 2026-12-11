# Feature 45 — Random Free Practice

> Priority: High · Mission 6 · **Status: Specced**
> Depends on: 07–09 (the session builder and reducer), 34 (Free Practice).
> Blocks: none.
> Source of truth: [Mission 6 sprint](00-mission-6-sprint.md).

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

`SessionSeed` is keyed by profile, local date, kind, content version and optional scope. For Free
Practice the scope is the pack id and the local date is the day, so `sessionSeedKey` — and therefore
`assignSessionWords` — is identical on every visit to the same pack that day. The builder is doing
exactly what the daily session needs; Free Practice is the one kind where reproducibility is the
wrong default.

### The run nonce

Add an optional nonce to the seed:

```ts
export interface SessionSeed {
  // …existing fields
  /** Free Practice only: distinguishes one run from another. */
  readonly nonce?: string
}
```

- `sessionSeedKey` appends the nonce when it is present and omits it otherwise, so daily and monthly
  keys are byte-for-byte what they are today.
- Free Practice generates a nonce when a run starts: a client-generated UUID from
  `crypto.randomUUID()` (already used by dictation) or a `Math.random`-backed value; the value is
  kept for the lifetime of that run.
- A re-render, resume, or return from a background tab keeps the nonce and therefore the same run.
- Pressing **Start** for a new run after a finished or discarded one generates a new nonce and
  rebuilds the plan from it. Merely visiting the landing again does not change the plan already on
  screen; the fresh sample is what the next Start uses.

The nonce affects only mode assignment/order. The word set remains the pack's introduced words
(filtered and capped by `buildFreePractice`); counts, the pack card and the commit payload are
unchanged. Nothing stores the nonce.

### Files

- `src/shared/session.ts` — `SessionSeed.nonce`, `sessionSeedKey`, and the `sessionSeed` helper's
  optional nonce.
- `src/page/session/SessionProvider.tsx` — the Free Practice nonce state and the rebuild on Start.
- `src/shared/freePractice.ts` — no selection change; it already passes the seed to
  `assignSessionWords`.

## Acceptance criteria

- [ ] Two consecutive Free Practice runs for the same profile, pack and local day produce different
      mode assignments (for a pack with more than one word).
- [ ] A re-render, resume, or background/foreground of one run keeps that run's plan.
- [ ] Daily sessions and monthly reviews have the same seed key and plan as before this change.
- [ ] The word set, counts, route, commit payload and storage are unchanged.
- [ ] A fixed nonce reproduces the same plan in a unit test.

## Test plan

- **Unit** — `shared/test/session.test.ts` / `shared/test/freePractice.test.ts`: the seed key
  includes a nonce when present and is unchanged when absent; the same nonce reproduces a plan; two
  known-different nonces produce different mode sequences for a multi-word pack; a daily seed with
  no nonce is unchanged.
- **Page** — no DOM renderer; `pnpm typecheck` guards the provider wiring; the manual check starts
  the same pack twice and compares the question mix.
- **Manual** — start a pack, note the modes; finish or discard and start again, confirm a different
  mix; pull the app to the background and return mid-run to confirm the plan does not change.

## Documentation impact

`docs/develop/page.md` describes the free-practice seed and nonce. No PRD, API, schema or i18n
change; the backlog item is removed when this feature doc is created.

## Risks

- **Occasional repeat.** A fresh random assignment can coincidentally match the previous one. The
  requirement is a fresh sample, not a guaranteed difference; the test uses nonces known to differ.
- **Rebuild timing.** The nonce must be set before the plan the Start action uses is built; the
  implementation should generate it in the same state update that begins the run, not in a later
  effect.

## Out of scope

Changing the word set, the cap, the mode pool, exercise difficulty or the daily/monthly seeds;
storing a run id or nonce; making the session itself non-deterministic after it starts.
