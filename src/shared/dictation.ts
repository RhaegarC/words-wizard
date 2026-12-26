import { shuffle } from "./random"

/** Feature 42: paper dictation, assessment-only. */

export const DICTATION_WORD_LIMIT = 30
export const DICTATION_MAX_BYTES = 5 * 1024 * 1024

export const DICTATION_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export type DictationPhotoType = typeof DICTATION_PHOTO_TYPES[number]

/** Feature 52: how much of a clue a run shows. Per run, never stored. */
export const DICTATION_DIFFICULTIES = [
  "beginner",
  "intermediate",
  "expert",
] as const

export type DictationDifficulty = (typeof DICTATION_DIFFICULTIES)[number]

export const DEFAULT_DICTATION_DIFFICULTY: DictationDifficulty = "beginner"

export interface DictationDifficultyRule {
  /** Feature 83: the writing window after the third reading for each word. */
  readonly writingWindowMs: number
  /** Feature 83: fixed XP awarded once when the dictation is saved. */
  readonly xp: number
}

export const DICTATION_DIFFICULTY_RULES: Readonly<
  Record<DictationDifficulty, DictationDifficultyRule>
> = {
  beginner: { writingWindowMs: 15_000, xp: 20 },
  intermediate: { writingWindowMs: 10_000, xp: 40 },
  expert: { writingWindowMs: 5_000, xp: 60 },
}

export function dictationWritingWindowMs(
  difficulty: DictationDifficulty,
): number {
  return DICTATION_DIFFICULTY_RULES[difficulty].writingWindowMs
}

export function dictationXp(difficulty: DictationDifficulty): number {
  return DICTATION_DIFFICULTY_RULES[difficulty].xp
}

export function isDictationDifficulty(
  value: unknown,
): value is DictationDifficulty {
  return (
    typeof value === "string" &&
    (DICTATION_DIFFICULTIES as readonly string[]).includes(value)
  )
}

export interface DictationClueVisibility {
  readonly image: boolean
  readonly meaning: boolean
}

/**
 * The clue matrix: Beginner shows the picture and the Chinese meaning,
 * Intermediate the picture only, Expert neither. The spelling is never part of
 * any level.
 */
export function dictationClue(
  difficulty: DictationDifficulty,
): DictationClueVisibility {
  switch (difficulty) {
    case "beginner":
      return { image: true, meaning: true }
    case "intermediate":
      return { image: true, meaning: false }
    case "expert":
      return { image: false, meaning: false }
  }
}

export interface DictationWord {
  readonly id: string
  readonly text: string
  /** Derived from live pack membership; used to keep the pool in one topic. */
  readonly topicIds: readonly string[]
  /** The run clues; in memory only, never sent to the Worker. */
  readonly image?: string | null
  readonly emoji?: string
  readonly meaningZh?: string
}

/** The words of `topicId` that already have a progress row. */
export function dictationPool(
  words: readonly DictationWord[],
  learnedIds: ReadonlySet<string>,
  topicId: string,
): DictationWord[] {
  return words.filter(
    (word) => word.topicIds.includes(topicId) && learnedIds.has(word.id),
  )
}

/**
 * Up to `limit` distinct words, in a fresh shuffle order. The caller supplies
 * the randomness so a run itself is not reproducible from a seed.
 */
export function selectDictationWords(
  pool: readonly DictationWord[],
  limit: number,
  rng: () => number,
): DictationWord[] {
  const unique = new Map<string, DictationWord>()

  for (const word of pool) {
    if (!unique.has(word.id)) unique.set(word.id, word)
  }

  return shuffle([...unique.values()], rng).slice(0, Math.max(0, limit))
}

/** The record the Worker answers with; there is no public photo URL. */
export interface DictationRecord {
  readonly id: string
  readonly topicId: string
  readonly createdAt: number
  readonly wordCount: number
  readonly photo: {
    readonly contentType: DictationPhotoType
    readonly bytes: number
  }
}

/** What the summary sends through the provider seam. */
export interface DictationSaveInput {
  /** Generated when the run starts; the same value on every retry. */
  readonly id: string
  readonly topicId: string
  readonly wordIds: readonly string[]
  readonly photo: Blob
  /** Feature 83: the level whose fixed XP is credited on the first save. */
  readonly difficulty: DictationDifficulty
}

/* Feature 43 — review reads. */

export interface DictationSummary {
  readonly id: string
  readonly topicTitle: string
  readonly topicTitleZh: string
  readonly wordCount: number
  readonly createdAt: number
  readonly photoType: DictationPhotoType
}

export interface DictationWordSnapshot {
  readonly wordId: string
  readonly text: string
}

export interface DictationDetail extends DictationSummary {
  readonly topicId: string
  readonly words: readonly DictationWordSnapshot[]
  readonly photo: {
    readonly contentType: DictationPhotoType
    readonly bytes: number
  }
}

export interface DictationPage {
  readonly items: readonly DictationSummary[]
  /** Opaque; pass it as `before` to read the next page. */
  readonly nextCursor: string | null
}

/** A child in the staff directory; deliberately no email address. */
export interface DictationProfile {
  readonly oid: string
  readonly name: string
  readonly characterName: string
  readonly createdAt: number
  readonly lastSeenAt: number
}

export interface DictationCursor {
  readonly createdAt: number
  readonly id: string
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

/** A stable local-date label for the review lists. */
export function formatDictationDate(
  createdAt: number,
  locale: "en" | "zh",
): string {
  const date = new Date(createdAt)

  if (locale === "zh") {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  }

  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** `(created_at, id)` as a URL-safe, opaque token. */
export function encodeDictationCursor(cursor: DictationCursor): string {
  return btoa(JSON.stringify([cursor.createdAt, cursor.id]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

export function decodeDictationCursor(value: string): DictationCursor | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/")
    const padding = "=".repeat((4 - (base64.length % 4)) % 4)
    const parsed: unknown = JSON.parse(atob(base64 + padding))

    if (!Array.isArray(parsed) || parsed.length !== 2) return null

    const [createdAt, id] = parsed

    if (typeof createdAt !== "number" || !Number.isFinite(createdAt)) {
      return null
    }
    if (typeof id !== "string" || id === "") return null

    return { createdAt, id }
  } catch {
    return null
  }
}
