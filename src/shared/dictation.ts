import { shuffle } from "./random"

/** Feature 42: paper dictation, assessment-only. */

export const DICTATION_WORD_LIMIT = 20
export const DICTATION_MAX_BYTES = 5 * 1024 * 1024

export const DICTATION_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export type DictationPhotoType = typeof DICTATION_PHOTO_TYPES[number]

export interface DictationWord {
  readonly id: string
  readonly text: string
  /** Derived from live pack membership; used to keep the pool in one topic. */
  readonly topicIds: readonly string[]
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
}
