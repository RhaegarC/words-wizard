import type { BuddyRecord, Locale, ProgressStatus, Role } from "./types"

/**
 * The wire shapes `/v1/me` returns (feature 23).
 *
 * They carry no numeric row ids and no `profileId`: the identity is the
 * verified token's `oid`, and feature 24 removes the client's numeric
 * compatibility seam. The Worker maps D1 rows into exactly these objects, so
 * the contract is one set of types rather than an inferred JSON blob.
 */

export interface ServerProfile {
  /** Feature 76: the user's editable nickname, also exposed as `name`. */
  name: string
  /** Feature 76: explicit nickname alias for the display name. */
  nickname: string
  /** Compatibility field; buddy display names use the content catalogue (feature 73). */
  characterName: string
  avatar: string
  currentTopicId: string | null
  xp: number
  /** Feature 72: separate classroom-reward coin balance. */
  coins: number
  createdAt: number
  lastPracticeAt: number
  lastWakeAt: number | null
  frozenDays: number
  careTokens: number
  sessionsSinceLastToken: number
  completedSessions: number
  /** Feature 60: effective current daily-task streak. */
  streakCount: number
  /** Feature 60: best daily-task streak ever. */
  bestStreak: number
  lastMonthlyReviewAt: number | null
  locale: Locale
  /** From the token's `roles` claim; `user` when none is recognised. */
  role: Role
  /** R2 key of the uploaded photo; null until one is uploaded. */
  userAvatarKey: string | null
  /** Feature 57: current buddy's fed XP and all buddy rows. */
  buddyFedXp: number
  buddies: BuddyRecord[]
}

export interface ServerProgress {
  wordId: string
  status: ProgressStatus
  strength: number
  nextReviewAt: number
  correctCount: number
  wrongCount: number
  firstSeenAt: number
  lastSeenAt: number
  masteryXpAwarded: boolean
}

export interface ServerMetric {
  name: string
  value: number
  updatedAt: number
}

/** One word introduced in one pack; a word may be introduced in several. */
export interface PackIntroduction {
  packId: string
  wordId: string
  introducedAt: number
}

/** `GET /v1/me`; `introductions` is `[]` until the first committed session. */
export interface MeResponse {
  /** Token-derived; null when the claims carried no usable address. */
  email: string | null
  profile: ServerProfile | null
  progress: ServerProgress[]
  metrics: ServerMetric[]
  introductions: PackIntroduction[]
}

export const CARE_ACTIONS = ["freeze", "quickWake"] as const

export type CareAction = typeof CARE_ACTIONS[number]

/**
 * `metric_events.name` for a care action. These are idempotency markers, not
 * counters: a freeze has no metric row of its own, and a quick wake's counter
 * is written only when its marker is new.
 */
export const CARE_EVENT_NAMES: Readonly<Record<CareAction, string>> = {
  freeze: "care.freeze",
  quickWake: "care.quickWake",
}

/** `POST /v1/me/profile`; `now` seeds `createdAt` and `lastPracticeAt`. */
export interface CreateProfileInput {
  characterName: string
  /** Feature 76: optional initial nickname; server falls back to Friend/朋友. */
  nickname?: string
  avatar: string
  currentTopicId: string | null
  locale: Locale
}

/** `PATCH /v1/me/profile`: only the fields a screen may change. */
export interface ProfilePatchInput {
  currentTopicId?: string | null
  locale?: Locale
  /** Feature 76: editable user-owned nickname (1–16 code points). */
  nickname?: string
}
