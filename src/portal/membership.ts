/**
 * The pack-contents screen edits a working draft of the ordered word list and
 * commits the whole list on Save. These helpers are pure so the draft's rules
 * are decidable without a DOM: appends keep the chosen order, removal keeps the
 * rest in place, and dirtiness is order-sensitive — a reorder is a change.
 */

export function addMembers(
  ids: readonly string[],
  additions: readonly string[],
): string[] {
  const next = [...ids]

  for (const id of additions) {
    if (!next.includes(id)) next.push(id)
  }

  return next
}

export function removeMember(ids: readonly string[], id: string): string[] {
  return ids.filter((member) => member !== id)
}

export function isDirty(
  draft: readonly string[],
  saved: readonly string[],
): boolean {
  if (draft.length !== saved.length) return true

  return draft.some((id, index) => id !== saved[index])
}

export interface PackAssignment {
  readonly id: string
  readonly topicId: string
  readonly archivedAt: number | null
}

export interface PackMembership {
  readonly packId: string
  readonly wordIds: readonly string[]
}

/**
 * The words held by another live pack of `topicId`. The pack being edited is
 * excluded because its draft replaces its saved list; archived packs are
 * excluded because the validator ignores their membership.
 */
export function topicAssignedWordIds(
  packs: readonly PackAssignment[],
  memberships: readonly PackMembership[],
  topicId: string,
  currentPackId: string,
): Set<string> {
  const packIds = new Set(
    packs
      .filter(
        (pack) =>
          pack.topicId === topicId &&
          pack.archivedAt === null &&
          pack.id !== currentPackId,
      )
      .map((pack) => pack.id),
  )
  const assigned = new Set<string>()

  for (const entry of memberships) {
    if (!packIds.has(entry.packId)) continue

    for (const wordId of entry.wordIds) assigned.add(wordId)
  }

  return assigned
}
