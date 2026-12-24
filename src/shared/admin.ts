import type { DatasetKind } from "./content/types"
import type { Role, Word } from "./types"

/**
 * The admin read model (feature 28).
 *
 * It is the same content data the public bundle serves, minus the filtering:
 * archived rows stay, a word in no pack stays, and every pack has a membership
 * entry so the portal does not special-case an empty pack. Writes arrive in
 * features 29–31; this shape is what they refresh after each mutation.
 */

export interface AdminTopic {
  id: string
  title: string
  titleZh: string
  icon: string
  description: string
  descriptionZh: string
  sortOrder: number
  /** Feature 61: `draft` topics are hidden from children until Active. */
  status: "draft" | "active"
  /** Server milliseconds, or null while the topic is live. */
  archivedAt: number | null
  /** Server milliseconds; lets draft-only checks recognize reused existing words. */
  createdAt?: number
}

export interface AdminPack {
  id: string
  topicId: string
  title: string
  titleZh: string
  sortOrder: number
  archivedAt: number | null
}

/**
 * A word as the portal edits it. Every word is present, including one in no
 * pack and one archived by a historical import. `topicIds` is derived from
 * every membership, archived ancestry included.
 */
export interface AdminWord extends Word {
  archivedAt: number | null
  /** Server milliseconds; lets draft-only checks recognize reused existing words. */
  createdAt?: number
}

/** One pack's ordered word ids, `1..N`. An empty pack is an empty array. */
export interface AdminMembership {
  packId: string
  wordIds: string[]
}

export interface AdminSnapshot {
  contentVersion: string
  dataset: DatasetKind
  topics: AdminTopic[]
  packs: AdminPack[]
  words: AdminWord[]
  memberships: AdminMembership[]
}

/** `GET /v1/admin/access`: the caller's verified token role. */
export interface AdminAccess {
  role: Role
}

/** Feature 61: words that belong only to draft topics are hidden from Words. */
export function draftOnlyWordIds(snapshot: AdminSnapshot): Set<string> {
  const draftTopicsById = new Map(
    snapshot.topics
      .filter((topic) => topic.status === "draft")
      .map((topic) => [topic.id, topic]),
  )
  const draftTopicIds = new Set(draftTopicsById.keys())
  const hidden = new Set<string>()

  for (const word of snapshot.words) {
    if (
      word.archivedAt !== null ||
      word.topicIds.length === 0 ||
      !word.topicIds.every((topicId) => draftTopicIds.has(topicId))
    ) {
      continue
    }

    const reusedExisting =
      word.createdAt !== undefined &&
      word.topicIds.every((topicId) => {
        const topicCreatedAt = draftTopicsById.get(topicId)?.createdAt
        return topicCreatedAt !== undefined && topicCreatedAt > word.createdAt!
      })

    if (!reusedExisting) hidden.add(word.id)
  }

  return hidden
}
