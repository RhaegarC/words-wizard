import { config } from "./config"
import {
  assignSessionWords,
  unlockedPacksFor,
  type SessionPlan,
  type SessionSeed,
} from "./session"
import type { IntroductionWrite } from "./provider"
import type { Pack, Profile, Progress, Word } from "./types"

/**
 * Feature 34. Free Practice revisits one unlocked pack of the current topic.
 *
 * Only words already introduced in that pack are eligible. An introduction is
 * written by a committed session that also writes the word's progress row, so
 * filtering on both keeps the invariant that a free session adds no progress
 * row and no `word.learned` event. The session is otherwise a normal session:
 * the caller commits it through the existing path.
 */

export { unlockedPacksFor } from "./session"

/**
 * The pack's introduced words a free session may use: pack order, distinct,
 * present in the content, introduced in this pack, and backed by a progress
 * row. This is the single selection behind the card's chips, its introduced
 * count, and the builder.
 */
export function introducedPackWords(
  pack: Pack,
  wordsById: ReadonlyMap<string, Word>,
  introduced: ReadonlySet<string>,
  learned: ReadonlySet<string>,
): Word[] {
  const seen = new Set<string>()
  const words: Word[] = []

  for (const wordId of pack.wordIds) {
    if (seen.has(wordId)) continue
    seen.add(wordId)

    const word = wordsById.get(wordId)

    if (
      word !== undefined &&
      introduced.has(wordId) &&
      learned.has(wordId)
    ) {
      words.push(word)
    }
  }

  return words
}

export interface BuildFreePracticeInput {
  profile: Pick<Profile, "id" | "currentTopicId">
  packs: readonly Pack[]
  words: readonly Word[]
  progress: readonly Progress[]
  introductions: readonly IntroductionWrite[]
  /** The pack chosen on the free-practice screen. */
  packId: string
  seed: SessionSeed
  speechAvailable: boolean
}

const EMPTY_PLAN: SessionPlan = {
  words: [],
  caughtUp: true,
  introductions: [],
}

export function buildFreePractice(input: BuildFreePracticeInput): SessionPlan {
  const pack = unlockedPacksFor(
    input.profile.currentTopicId,
    input.packs,
    input.introductions,
  ).find((candidate) => candidate.id === input.packId)

  if (pack === undefined) {
    return EMPTY_PLAN
  }

  const introduced = new Set(
    input.introductions
      .filter((row) => row.packId === pack.id)
      .map((row) => row.wordId),
  )
  const withProgress = new Set(
    input.progress
      .filter((row) => row.profileId === input.profile.id)
      .map((row) => row.wordId),
  )
  const wordsById = new Map(input.words.map((word) => [word.id, word]))
  const wordIds = introducedPackWords(
    pack,
    wordsById,
    introduced,
    withProgress,
  )
    .slice(0, config.freePractice.cap)
    .map((word) => word.id)

  if (wordIds.length === 0) {
    return EMPTY_PLAN
  }

  return {
    words: assignSessionWords(
      wordIds.map((wordId) => ({ wordId, kind: "review" as const })),
      input.seed,
      input.speechAvailable,
      true,
    ),
    caughtUp: false,
    introductions: [],
  }
}
