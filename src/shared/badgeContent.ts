import { MEDAL_DEFINITIONS, isTopicTrophyId, topicIdFromTrophy } from "./badges"
import type { Locale } from "./types"

/**
 * Feature 74 — admin-managed badge copy and images layered over the fixed
 * badge derivation. Defaults remain the existing medal/trophy copy; an
 * override replaces both localized names and descriptions as one complete
 * package, while the image is independent and optional.
 */

export const BADGE_NAME_MAX = 80
export const BADGE_DESCRIPTION_MAX = 240

export interface BadgeContentOverride {
  badgeId: string
  nameEn: string | null
  nameZh: string | null
  descriptionEn: string | null
  descriptionZh: string | null
  imageUrl: string | null
  updatedAt: number
}

export interface BadgeCopyText {
  nameEn: string
  nameZh: string
  descriptionEn: string
  descriptionZh: string
}

export interface BadgeCopyInput {
  nameEn: string
  nameZh: string
  descriptionEn: string
  descriptionZh: string
}

export type BadgeInputIssue =
  | "invalid-payload"
  | "unknown-field"
  | "missing-field"
  | "too-long"
  | "partial-copy"

export type ParsedBadge<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly BadgeInputIssue[] }

const COPY_FIELDS = new Set([
  "nameEn",
  "nameZh",
  "descriptionEn",
  "descriptionZh",
])

/** English/Chinese defaults mirrored from the child locale files. */
export const MEDAL_DEFAULT_COPY: Readonly<Record<string, BadgeCopyText>> = {
  "collection.bronze": {
    nameEn: "Word Collector",
    nameZh: "单词收藏家",
    descriptionEn: "Learn 10 words.",
    descriptionZh: "学会 10 个单词。",
  },
  "collection.silver": {
    nameEn: "Word Curator",
    nameZh: "单词整理师",
    descriptionEn: "Learn 50 words.",
    descriptionZh: "学会 50 个单词。",
  },
  "collection.gold": {
    nameEn: "Word Librarian",
    nameZh: "单词图书馆长",
    descriptionEn: "Learn 100 words.",
    descriptionZh: "学会 100 个单词。",
  },
  "mastery.bronze": {
    nameEn: "First Mastery",
    nameZh: "初次掌握",
    descriptionEn: "Master your first word.",
    descriptionZh: "掌握第 1 个单词。",
  },
  "mastery.silver": {
    nameEn: "Mastery Builder",
    nameZh: "掌握达人",
    descriptionEn: "Master 10 words.",
    descriptionZh: "掌握 10 个单词。",
  },
  "mastery.gold": {
    nameEn: "Mastery Master",
    nameZh: "掌握大师",
    descriptionEn: "Master 50 words.",
    descriptionZh: "掌握 50 个单词。",
  },
  "streak.week1": {
    nameEn: "One-Week Streak",
    nameZh: "连续一周",
    descriptionEn: "Complete all daily tasks for 7 days in a row.",
    descriptionZh: "连续 7 天完成所有每日任务。",
  },
  "streak.week2": {
    nameEn: "Two-Week Streak",
    nameZh: "连续两周",
    descriptionEn: "Complete all daily tasks for 14 days in a row.",
    descriptionZh: "连续 14 天完成所有每日任务。",
  },
  "streak.month1": {
    nameEn: "One-Month Streak",
    nameZh: "连续一个月",
    descriptionEn: "Complete all daily tasks for 30 days in a row.",
    descriptionZh: "连续 30 天完成所有每日任务。",
  },
  "streak.month3": {
    nameEn: "Three-Month Streak",
    nameZh: "连续三个月",
    descriptionEn: "Complete all daily tasks for 90 days in a row.",
    descriptionZh: "连续 90 天完成所有每日任务。",
  },
  "streak.month6": {
    nameEn: "Six-Month Streak",
    nameZh: "连续六个月",
    descriptionEn: "Complete all daily tasks for 180 days in a row.",
    descriptionZh: "连续 180 天完成所有每日任务。",
  },
  "streak.year1": {
    nameEn: "One-Year Streak",
    nameZh: "连续一年",
    descriptionEn: "Complete all daily tasks for 365 days in a row.",
    descriptionZh: "连续 365 天完成所有每日任务。",
  },
  "sessions.bronze": {
    nameEn: "Ten Sessions",
    nameZh: "十次练习",
    descriptionEn: "Complete 10 sessions.",
    descriptionZh: "完成 10 次练习。",
  },
  "sessions.silver": {
    nameEn: "Fifty Sessions",
    nameZh: "五十次练习",
    descriptionEn: "Complete 50 sessions.",
    descriptionZh: "完成 50 次练习。",
  },
  "sessions.gold": {
    nameEn: "Hundred Sessions",
    nameZh: "一百次练习",
    descriptionEn: "Complete 100 sessions.",
    descriptionZh: "完成 100 次练习。",
  },
  "reviews.bronze": {
    nameEn: "First Review",
    nameZh: "首次复习",
    descriptionEn: "Complete 1 Monthly Review.",
    descriptionZh: "完成 1 次每月复习。",
  },
  "reviews.silver": {
    nameEn: "Five Reviews",
    nameZh: "五次复习",
    descriptionEn: "Complete 5 Monthly Reviews.",
    descriptionZh: "完成 5 次每月复习。",
  },
  "reviews.gold": {
    nameEn: "A Year of Reviews",
    nameZh: "一年复习",
    descriptionEn: "Complete 12 Monthly Reviews.",
    descriptionZh: "完成 12 次每月复习。",
  },
}

const MEDAL_IDS = new Set(MEDAL_DEFINITIONS.map((definition) => definition.id))

export function isValidBadgeIdShape(id: string): boolean {
  if (MEDAL_IDS.has(id)) return true
  if (!isTopicTrophyId(id)) return false
  return (topicIdFromTrophy(id) ?? "").trim() !== ""
}

export function isMedalBadgeId(id: string): boolean {
  return MEDAL_IDS.has(id)
}

export function defaultTrophyCopy(topic?: {
  title: string
  titleZh: string
}): BadgeCopyText {
  if (topic === undefined) {
    return {
      nameEn: "Completed topic",
      nameZh: "已完成的主题",
      descriptionEn: "A topic you completed is no longer in the course.",
      descriptionZh: "你完成的主题已不在课程中。",
    }
  }

  return {
    nameEn: `${topic.title} trophy`,
    nameZh: `${topic.titleZh}奖杯`,
    descriptionEn: `Complete the ${topic.title} exam.`,
    descriptionZh: `通过${topic.titleZh}考试。`,
  }
}

export function defaultBadgeCopy(
  badgeId: string,
  topic?: { title: string; titleZh: string },
): BadgeCopyText | null {
  const medal = MEDAL_DEFAULT_COPY[badgeId]
  if (medal !== undefined) return medal
  if (isTopicTrophyId(badgeId)) return defaultTrophyCopy(topic)
  return null
}

export function hasBadgeCopyOverride(
  override: Pick<
    BadgeContentOverride,
    "nameEn" | "nameZh" | "descriptionEn" | "descriptionZh"
  > | null | undefined,
): override is BadgeCopyText {
  if (override === null || override === undefined) return false

  return ["nameEn", "nameZh", "descriptionEn", "descriptionZh"].every((key) => {
    const value = override[key as keyof typeof override]
    return typeof value === "string" && value.trim() !== ""
  })
}

/** Localized copy from an override, or null when the override is incomplete. */
export function badgeOverrideCopy(
  override: BadgeContentOverride | null | undefined,
  locale: Locale,
): { name: string; description: string } | null {
  if (!hasBadgeCopyOverride(override)) return null

  return locale === "zh"
    ? { name: override.nameZh, description: override.descriptionZh }
    : { name: override.nameEn, description: override.descriptionEn }
}

export function effectiveBadgeCopy(
  override: BadgeContentOverride | null | undefined,
  defaults: BadgeCopyText,
): BadgeCopyText {
  if (hasBadgeCopyOverride(override)) {
    return {
      nameEn: override.nameEn,
      nameZh: override.nameZh,
      descriptionEn: override.descriptionEn,
      descriptionZh: override.descriptionZh,
    }
  }
  return defaults
}

export function isValidBadgeImageUrl(value: string): boolean {
  return /^https?:\/\/[^\s/]+(?:\/\S*)?$/i.test(value)
}

function trimmedField(
  body: Record<string, unknown>,
  key: keyof BadgeCopyInput,
  max: number,
  issues: BadgeInputIssue[],
): string | null {
  const raw = body[key]
  if (raw === undefined || raw === null) return null
  if (typeof raw !== "string") {
    issues.push("invalid-payload")
    return null
  }

  const value = raw.trim()
  if (value === "") return null
  if ([...value].length > max) {
    issues.push("too-long")
    return null
  }
  return value
}

/**
 * Parses a copy override. All four blank/null fields clears the copy override;
 * otherwise every field must be a complete non-empty bilingual value.
 */
export function parseBadgeCopyPatch(
  body: unknown,
): ParsedBadge<BadgeCopyInput | null> {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, issues: ["invalid-payload"] }
  }

  const record = body as Record<string, unknown>
  const issues: BadgeInputIssue[] = []

  for (const key of Object.keys(record)) {
    if (!COPY_FIELDS.has(key)) issues.push("unknown-field")
  }

  const nameEn = trimmedField(record, "nameEn", BADGE_NAME_MAX, issues)
  const nameZh = trimmedField(record, "nameZh", BADGE_NAME_MAX, issues)
  const descriptionEn = trimmedField(
    record,
    "descriptionEn",
    BADGE_DESCRIPTION_MAX,
    issues,
  )
  const descriptionZh = trimmedField(
    record,
    "descriptionZh",
    BADGE_DESCRIPTION_MAX,
    issues,
  )

  if (issues.length > 0) return { ok: false, issues }

  const values = [nameEn, nameZh, descriptionEn, descriptionZh]
  if (values.every((value) => value === null)) {
    return { ok: true, value: null }
  }
  if (values.some((value) => value === null)) {
    return { ok: false, issues: ["partial-copy"] }
  }

  return {
    ok: true,
    value: {
      nameEn: nameEn!,
      nameZh: nameZh!,
      descriptionEn: descriptionEn!,
      descriptionZh: descriptionZh!,
    },
  }
}

export interface BadgeOverrideFields {
  nameEn: string | null
  nameZh: string | null
  descriptionEn: string | null
  descriptionZh: string | null
  imageUrl: string | null
}

export interface AdminBadge {
  id: string
  category: string
  tier: string
  threshold: number | null
  fact: string
  topicId?: string
  topicTitle?: string
  topicTitleZh?: string
  archivedTopic: boolean
  /** Effective localized copy: override when complete, otherwise defaults. */
  nameEn: string
  nameZh: string
  descriptionEn: string
  descriptionZh: string
  /** Effective custom image URL, or null for the built-in emoji mark. */
  imageUrl: string | null
  /** Raw stored override fields, or null when no row exists. */
  override: BadgeOverrideFields | null
}

export interface BadgeListResponse {
  contentVersion: string
  badges: AdminBadge[]
}

export interface BadgeReadResponse {
  contentVersion: string
  badge: AdminBadge
}

export interface BadgeWriteResponse {
  contentVersion: string
  warnings: import("./content/types").ContentIssue[]
  badge: AdminBadge
}
