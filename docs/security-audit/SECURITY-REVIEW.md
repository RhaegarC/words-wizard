# Security Review

**Reviewed**: 2026-12-31
**Scope**: Full workspace application source
**Result**: 1 medium-severity finding

## Findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | src/worker/db/queries.ts | 688-705 | Client-authoritative profile XP, completed-session totals, and metrics can be submitted and persisted | 10/10 |

## 1. Client-Authoritative Profile Progress

**Severity**: Medium

**Confidence**: 10/10

Authenticated users can submit profile XP, completed-session totals, and metric deltas from the browser. The session and challenge endpoints validate payload structure but do not derive these values from server-recognized activity or compare them with the prior authoritative profile state.

### Evidence

- `src/worker/me.ts:174-192` accepts and commits session payloads.
- `src/shared/sessionPayload.ts:230-235` validates XP as a nonnegative integer only.
- `src/worker/db/queries.ts:688-705` writes client-provided XP and completed-session values directly to the profile table.
- `src/worker/db/queries.ts:781` applies the profile write during session commits.
- `src/worker/db/queries.ts:948-950` applies the same profile write during challenge commits.
- `src/shared/legacyImport.ts:148-155` accepts client-supplied profile counters and metrics for legacy imports.

### Impact

An authenticated attacker can inflate their own XP, session count, progress metrics, streak-related data, achievements, and progression-dependent unlocks. This can invalidate leaderboards and any rewards derived from profile state.

### Recommended Remediation

Derive XP, completed-session totals, streaks, coins, and metric updates from server-recognized activity records and server-side rules. Treat profile values in session and challenge requests as untrusted echo data or remove them. Restrict legacy imports to migration-only authorization and validate imported values against server-defined constraints.
