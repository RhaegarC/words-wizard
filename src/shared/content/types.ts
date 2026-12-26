import type { Pack, StageId, Topic, Word } from "../types"
import type { BadgeContentOverride } from "../badgeContent"

export type { BadgeContentOverride } from "../badgeContent"

export type DatasetKind = "dev" | "final"

/** The single `content_meta` row. */
export interface ContentMeta {
  schemaVersion: number
  dataset: DatasetKind
  contentVersion: string
}

/** `avatars` + `avatar_stages`: one identity per buddy, five stages mapped to its portrait. */
export interface Avatar {
  id: string
  name: string
  nameZh: string
  color: string
  pale: string
  /** Feature 73: archived/inactive avatars stay in content for existing owners. */
  archivedAt: number | null
  /** Active avatars have all five stages; an inactive draft may be incomplete. */
  stages: Partial<Record<StageId, string>>
}

/** Everything `GET /v1/content` serves, in the shape the validator checks. */
export interface ContentBundle {
  meta: ContentMeta
  topics: Topic[]
  packs: Pack[]
  words: Word[]
  avatars: Avatar[]
  /** Feature 74: overrides for fixed medals and topic trophies; absent on older caches. */
  badgeOverrides?: BadgeContentOverride[]
}

export type ContentIssueCode =
  | "duplicate-id"
  | "pack-topic-ref"
  | "pack-word-ref"
  | "word-topic-ref"
  | "topic-no-packs"
  | "pack-no-words"
  | "pack-duplicate-word"
  | "topic-duplicate-word"
  | "word-no-topic"
  | "word-text-duplicate"
  | "word-invalid-headword"
  | "bad-level"
  | "word-empty-field"
  | "word-no-examples"
  | "example-unpaired"
  | "word-no-emoji"
  | "word-invalid-tags"
  | "word-archived"
  | "image-url"
  | "avatar-count"
  | "avatar-name"
  | "avatar-color"
  | "avatar-stage-missing"
  | "avatar-stage-invalid"
  | "badge-override-id"
  | "badge-override-copy"
  | "badge-override-image"
  | "example-missing-word"
  | "forbidden-term"
  | "abstract-word-missing"
  | "word-not-in-allowlist"

export type IssueSeverity = "error" | "warning"

/** A validator finding. `id` names the offending record, or is empty for a
 * bundle-level rule. */
export interface ContentIssue {
  code: ContentIssueCode
  severity: IssueSeverity
  file: string
  id: string
  message: string
}
