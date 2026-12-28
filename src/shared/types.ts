import { config } from "./config"

/**
 * Canonical records and shared vocabulary from PRD §6–§8.
 *
 * These are the shapes every later feature imports. Runtime constants live beside their
 * types so exhaustiveness can be checked in tests instead of inferred from casts.
 */

export type StageId = typeof config.stages[number]["id"]

export const STAGE_IDS: readonly StageId[] = config.stages.map(
  (stage) => stage.id,
)

export const PRACTICE_MODES = [
  "pictureMatch",
  "wordToMeaning",
  "spellingBuilder",
  "fillBlank",
  "listenChoose",
] as const

export type PracticeMode = typeof PRACTICE_MODES[number]

export type Locale = "en" | "zh"

/**
 * The entitlement a token's `roles` claim maps onto, most privileged first.
 * Feature 26 stores and displays nothing by it; Mission 3 enforces it.
 */
export const ROLES = ["admin", "teacher", "user"] as const
export type Role = typeof ROLES[number]
export type WordLevel = 1 | 2 | 3

export interface WordExample {
  en: string
  zh: string
}

/** PRD §6.4. */
export interface Word {
  id: string
  text: string
  phonetic: string
  partOfSpeech: string
  meaningEn: string
  meaningZh: string
  definitionEn: string
  definitionZh: string
  examples: WordExample[]
  /** R2 URL, or null until artwork exists (Mission 2 model). */
  image: string | null
  emoji?: string
  level: WordLevel
  tags: string[]
  /** Derived from active pack membership; never stored. */
  topicIds: string[]
}

/** PRD §6.5. */
export interface Topic {
  id: string
  title: string
  titleZh: string
  icon: string
  description: string
  descriptionZh: string
  sortOrder: number
}

/** PRD §6.5. */
export interface Pack {
  id: string
  title: string
  titleZh: string
  topicId: string
  /** Derived from `pack_words.position`. */
  wordIds: string[]
  /** `packs.sort_order`. */
  order: number
}

/** Feature 57/81: one buddy instance; the current one is `profile.currentBuddyId`. */
export interface BuddyRecord {
  /** Feature 81: stable instance id; duplicates may share an avatarId. */
  id: string
  avatarId: string
  /** Custom name; null means the avatar's built-in name. */
  name: string | null
  fedXp: number
  createdAt: number
  legendaryAt: number | null
}

/** PRD §8.3, Mission 2: the id is the Entra `oid`. */
export interface Profile {
  id: string
  /** Feature 76: display name shown for the current user (mirrors nickname). */
  name: string
  /** Feature 76: editable user-owned nickname, separate from buddy names. */
  nickname: string
  /** Compatibility field; buddy display names come from the catalogue (feature 73). */
  characterName: string
  avatar: string
  /** Null until the topic picker completes (feature 06). */
  currentTopicId: string | null
  /** Feature 57: the child's unspent XP wallet. */
  xp: number
  /** Feature 72: separate classroom-reward coin balance. */
  coins: number
  createdAt: number
  lastPracticeAt: number
  completedSessions: number
  /** Feature 60: effective current daily-task streak from the server. */
  streakCount: number
  /** Feature 60: longest daily-task streak ever, monotonic. */
  bestStreak: number
  lastMonthlyReviewAt: number | null
  locale: Locale
  /** Token-derived; stored for Mission 3, not displayed in Mission 2. */
  role?: Role
  /** R2 object key of the uploaded photo; null or absent when there is none. */
  userAvatarKey?: string | null
  /** Feature 57: the current buddy's fed XP (drives its stage). */
  buddyFedXp: number
  /** Feature 57: every buddy row this child has, current included. */
  buddies: BuddyRecord[]
  /** Feature 81: the current buddy instance, even when avatars repeat. */
  currentBuddyId?: string | null
  /** Feature 81: active boost windows (UTC epoch ms). */
  doubleXpFrom?: number | null
  doubleXpUntil?: number | null
  doubleCoinFrom?: number | null
  doubleCoinUntil?: number | null
}

export type ProgressStatus = "new" | "learning" | "mastered"

/** PRD §8.3. One row per `profileId` + `wordId`. */
export interface Progress {
  profileId: string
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

/** PRD §8.3, §15. Local counters only; never sent anywhere. */
export interface Metric {
  profileId: string
  name: string
  value: number
  updatedAt: number
}

/** PRD §8.3. Device-level key/value state, not scoped to a profile. */
export interface Device {
  key: string
  value: unknown
}

export type SessionKind = "daily" | "monthly" | "free" | "challenge"

export interface SessionAttempt {
  wordId: string
  mode: PracticeMode
  correct: boolean
  hintLevel: 0 | 1 | 2
  revealed: boolean
  /** Every miss on this exercise; feature 09 applies one scheduler penalty each. */
  wrongTaps: number
  xp: number
}

export interface SessionWordResult {
  wordId: string
  firstAttemptCorrect: boolean
  attempts: SessionAttempt[]
}

/** PRD §5, §7.4. Produced by the session engine, committed once by feature 09. */
export interface SessionResult {
  id: string
  kind: SessionKind
  startedAt: number
  completedAt: number
  words: SessionWordResult[]
  /** Answer XP only; the +5 completion bonus is added during the commit. */
  xpEarned: number
}
