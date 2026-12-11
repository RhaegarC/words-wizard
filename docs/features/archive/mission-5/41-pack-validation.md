# Feature 41 — Pack validation

> Priority: Medium · Mission 5 · **Status: Done — merged in [PR #142](https://github.com/RhaegarC/words-wizard/pull/142)**
> Depends on: 29 (topics and packs), 30 (word library and membership), 21–23 (Worker, D1 and the
> admin write path).
> Blocks: none, but it should land before 42 so a topic's dictation pool never repeats a word.
> Source of truth: [Mission 5 sprint](../../00-mission-5-sprint.md).

## Summary

A word can currently be placed in two different packs of the **same topic**. The child then meets
that word twice in one topic sequence, the topic's word count is inflated, and a dictation pool can
offer the same word twice. The content validator only checks duplicates *within* one pack.

This feature makes "one word appears in at most one pack of a given topic" a structural content
rule, rejects every admin write that would make a duplicate live, and stops offering an
already-assigned word in the pack picker. The same word in packs of **different** topics stays
allowed: a word is shared across topics by design.

## User story

As a **teacher**, I want the pack editor to stop me putting a word into two packs of the same topic,
so a child never practises one word twice in the same topic and the topic's counts are honest. As
an **operator**, I want existing duplicates found and fixed before the rule starts blocking saves.

## Design

### The invariant

For every topic `t` and word `w`, `w` appears in the ordered membership of **at most one live
pack** whose `topic_id` is `t`. Archived packs and archived words are outside the live bundle and
do not count; restoring one that would break the rule is refused (below).

Cross-topic sharing remains: `w` may be in a pack of topic A and a pack of topic B, and the word is
counted once in each topic. This is why the rule is keyed by `(topic_id, word_id)`, not by
`word_id` alone.

### Shared validation rule

Add `"topic-duplicate-word"` to `ContentIssueCode` and a check in `shared/content/validate.ts`.
While walking packs (already grouped by topic through `pack.topicId`), keep a map
`topicId → wordId → firstPackId`:

- the first live pack to list a word records itself;
- a later pack that lists the same word gets a **structural** error:

```
Word "w-eye" appears in packs "p-animals-1" and "p-animals-2" of topic "t-animals".
```

The code is an error, not an editorial warning, because it changes what a child is taught. The
existing `pack-duplicate-word` rule (the same word twice *inside* one pack) stays and keeps its own
code and message.

Because `checkProposal` validates the whole proposed bundle, any save that would leave a live
duplicate fails with `422 validation_failed` and the issue message, which the admin portal already
renders through `IssueList`.

### Enforcement points

Every write that can make a duplicate live must use the strict check:

| Write | Change |
|---|---|
| `PUT /v1/admin/packs/:id/membership` | Replace `warningsOnly(proposed)` with `requireValidProposal(proposed)`. Empty-pack and empty-topic findings stay warnings, so incremental editing still works. |
| `POST /v1/admin/words` with `packId` | A new word cannot duplicate an existing id, but keep `requireValidProposal`; the endpoint already validates the proposal, and the rule now also guards a future re-use of an id. |
| `POST /v1/admin/packs/:id/restore` | Restore can make an archived pack's membership live again. Run a **targeted** check after the restore: throw only for `topic-duplicate-word` findings, and keep the existing warnings-only behaviour for every other pre-existing imperfection. |
| `POST /v1/admin/topics/:id/restore` | Same targeted check: the topic's packs become live together. |
| Archive, reorder, word edits | Unchanged: archiving can only remove content, and reorder cannot change membership. |

A targeted helper keeps the long-standing contract that a restore is never blocked by unrelated
content imperfections:

```ts
function requireNoTopicDuplicates(rows: ContentRows): readonly ContentIssue[] {
  const check = checkProposal(toContentBundle(rows))
  const duplicates = check.errors.filter(
    (issue) => issue.code === "topic-duplicate-word",
  )

  if (duplicates.length > 0) throw new ContentValidationError(duplicates)
  return check.warnings
}
```

### Admin portal

`PackContents` gains a topic-assigned set computed from `snapshot.packs` and
`snapshot.memberships`:

- include only packs with `archivedAt === null`, the same `topicId`, and an id other than the
  current pack;
- remove those word ids from `pickerWords`, so the search cannot offer a word that would fail on
  save;
- add one line under the search: "Words already in another pack in this topic are not offered."
- an archived pack's words remain offerable, because the rule ignores archived packs; if restoring
  that pack later would conflict, the restore returns the validation error.

The current helper text "Words are shared: adding one here never changes another pack" stays true
across topics. No membership data is rewritten by this feature.

### Existing content audit (required before enabling)

The rule validates the whole proposal, so a pre-existing duplicate would make every unrelated admin
save fail. Before enabling it, run the audit against production and remove the duplicate from all
but one pack per topic via `PackContents`:

```sql
SELECT t.id AS topic_id, pw.word_id, COUNT(*) AS pack_count,
       GROUP_CONCAT(p.id) AS pack_ids
FROM pack_words pw
JOIN packs p ON p.id = pw.pack_id
JOIN topics t ON t.id = p.topic_id
JOIN words w ON w.id = pw.word_id
WHERE p.archived_at IS NULL
  AND t.archived_at IS NULL
  AND w.archived_at IS NULL
GROUP BY t.id, pw.word_id
HAVING COUNT(*) > 1;
```

The implementation PR records the audit result (empty, or the ids fixed) in its Verification
section. The query is documented in `docs/operations.md` beside the content checks.

## Acceptance criteria

- [x] `validateContent` reports a `topic-duplicate-word` structural error when one word is in two
      live packs of one topic.
- [x] The same word in packs of two different topics is allowed with no error.
- [x] The same word twice in one pack still reports `pack-duplicate-word`, not the new code.
- [x] `PUT /packs/:id/membership` rejects a save that introduces a duplicate with `422` and the
      issue message; an unrelated membership save still succeeds.
- [x] Restoring a pack or topic whose membership would create a duplicate is refused with the same
      message; restoring it when there is no duplicate still succeeds, even with unrelated
      warnings.
- [x] The pack picker does not offer an active word that another live pack of the same topic
      already holds, and explains why.
- [x] The production audit is empty before the rule is enabled.

## Test plan

- **Unit** — `shared/test/content/validate.test.ts`: the three duplicate cases above; a duplicate
  in archived content is not seen by the validator (the bundle mapper already drops it); the
  message names both packs and the word.
- **Page/portal unit** — `src/portal/test/membership.test.ts` or a new helper test: the
  topic-assigned set excludes the current pack, excludes archived packs, and keeps other-topic
  membership out.
- **Worker host** — new cases in `worker/test/admin.test.ts`: a membership PUT that adds a word
  already held by another pack in the topic answers `422 validation_failed` with
  `topic-duplicate-word`; adding the same word to a pack in another topic succeeds; restoring a
  conflicting archived pack answers `422`; restoring a non-conflicting pack succeeds with warnings.
- **Database** — none: no schema or migration change.
- **Manual** — in the admin portal, search for a word held by another pack in the same topic and
  confirm it is not offered; attempt the same save with a stale client and confirm the error list
  shows the server message; restore an archived conflicting pack and confirm the refusal.

## Documentation impact

- PRD content rules and `docs/Portal.md`: one word per pack sequence within a topic, cross-topic
  sharing allowed.
- `docs/operations.md`: the audit query and the "fix before enabling" step.
- The backlog item 07 (Pack Validation) is removed when the feature lands.

## Risks

- **Rollout.** A pre-existing duplicate blocks all proposal saves. The audit is mandatory, not
  optional; the feature PR cannot merge with a non-empty audit result.
- **Restore friction.** A pack archived while valid can become invalid after later edits. The
  restore now refuses with a precise message; the teacher must remove the conflicting membership
  from one of the packs first.
- **Word sharing across topics.** A teacher may expect "shared" to mean every topic. The UI copy and
  the PRD already describe words as shared; this feature narrows only the same-topic case.
- **Concurrent saves.** Two teachers can each pass validation and insert conflicting memberships at
  the same time. D1 serialises the writes, but the validator runs before the batch; the second save
  can still land. Preventing that would need a unique `(topic_id, word_id)` constraint that spans
  `pack_words` and `packs`, which SQLite cannot express without a trigger or a denormalized topic
  column. The rule is therefore save-time, not a database constraint; the audit and the picker keep
  the window small. This seam is stated rather than hidden.

## Verification

**Production audit.** 2026-12-11, against `v3-prod` with the query above:

```bash
pnpm exec wrangler d1 execute DB --remote --config worker/wrangler.jsonc --command "<the SELECT>"
```

The result set was **empty** (`[]`, 1,100 rows read), so no pre-existing duplicate blocks the rule.

**Tests.**

- `shared/test/content/validate.test.ts` — same-topic duplicate is a structural
  `topic-duplicate-word` naming the word, both packs and the topic; a cross-topic share stays
  valid; the existing exact-array assertion keeps an in-pack repeat on `pack-duplicate-word`.
- `worker/test/content.test.ts` — an archived pack's duplicate membership is dropped by the bundle
  mapper, so the validator never sees it.
- `portal/test/membership.test.ts` — the topic-assigned set excludes the current pack, archived
  packs and other topics.
- `worker/test/admin.test.ts` — a conflicting membership save answers `422` with the issue and
  writes nothing; a cross-topic save succeeds; a conflicting pack or topic restore is refused; a
  restore whose only finding is a warning still succeeds.

**Suite.** `pnpm test`: 86 files passed, 1 skipped; 1,203 tests passed, 5 skipped. Two
environment failures under parallel load — a 5-second timeout in `host.test.ts` and a Windows
`EBUSY` on temp cleanup in `clientSeam.test.ts` — both pass on an isolated re-run (13 tests).
`pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass.

**Manual.** In the portal, search a word held by another pack of the same topic and confirm it is
not offered; save the same word with a stale client and confirm the issue list renders the server
message; restore a conflicting archived pack and confirm the refusal.

No schema or migration change.

## Out of scope

Forcing words to be unique across topics; changing the word library; rewriting pack order; a
database-level unique constraint; automatic repair of existing duplicates.
