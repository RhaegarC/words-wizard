import { config } from "./config"
import { createRng, hashString, shuffle } from "./random"
import {
  availableModes,
  sessionSeedKey,
  type SessionPlan,
  type SessionSeed,
  type SessionWord,
} from "./session"
import type { IntroductionWrite } from "./provider"
import type { Pack, Profile, Progress, Word } from "./types"

/**
 * Feature 62. Random Practice draws up to eight distinct words from every
 * completed pack of the current topic and asks every available practice mode
 * for each sampled word.
 *
 * A pack is complete when every word in it has a pack-introduction row — the
 * same rule that unlocks the next sequential pack. Only introduced words that
 * also have a progress row are eligible, so a Random Practice run adds no
 * progress row and no `word.learned` event.
 *
 * The plan is one puzzle entry per `(word, mode)` pair in a single shuffled
 * deck. Each entry carries one mode, so the existing reducer walks the deck in
 * order, while `buildSessionResult` aggregates the attempts for a repeated
 * word into its single progress row.
 */

export interface BuildRandomPracticeInput {
  profile: Pick<Profile, "id" | "currentTopicId">
  packs: readonly Pack[]
  words: readonly Word[]
  progress: readonly Progress[]
  introductions: readonly IntroductionWrite[]
  seed: SessionSeed
  speechAvailable: boolean
}

const EMPTY_PLAN: SessionPlan = {
  words: [],
  caughtUp: true,
  introductions: [],
}

/**
 * The current topic's live packs that are fully introduced, in pack order.
 * Mastery is not required; an empty topic or topic with no completed packs
 * returns an empty list.
 */
export function completedPacksFor(
  topicId: string | null,
  packs: readonly Pack[],
  introductions: readonly IntroductionWrite[],
): Pack[] {
  if (topicId === null) {
    return []
  }

  const introduced = new Set(
    introductions.map((row) => pairKey(row.packId, row.wordId)),
  )

  return packs
    .filter((pack) => pack.topicId === topicId)
    .sort(
      (left, right) =>
        left.order - right.order || left.id.localeCompare(right.id),
    )
    .filter((pack) =>
      pack.wordIds.every((wordId) => introduced.has(pairKey(pack.id, wordId))),
    )
}

/** Random Practice is open once the current topic has two complete packs. */
export function randomPracticeUnlocked(
  topicId: string | null,
  packs: readonly Pack[],
  introductions: readonly IntroductionWrite[],
): boolean {
  return (
    completedPacksFor(topicId, packs, introductions).length >=
    config.randomPractice.minCompletedPacks
  )
}

/**
 * Every eligible word in all completed packs of the current topic: live
 * content, distinct by id across packs, introduced in that pack and backed by
 * a progress row for this profile.
 */
export function randomPracticePool(input: {
  profile: Pick<Profile, "id" | "currentTopicId">
  packs: readonly Pack[]
  words: readonly Word[]
  progress: readonly Progress[]
  introductions: readonly IntroductionWrite[]
}): Word[] {
  const completed = completedPacksFor(
    input.profile.currentTopicId,
    input.packs,
    input.introductions,
  )
  const wordsById = new Map(input.words.map((word) => [word.id, word]))
  const learned = new Set(
    input.progress
      .filter((row) => row.profileId === input.profile.id)
      .map((row) => row.wordId),
  )
  const introduced = new Set(
    input.introductions.map((row) => pairKey(row.packId, row.wordId)),
  )
  const seen = new Set<string>()
  const pool: Word[] = []

  for (const pack of completed) {
    for (const wordId of pack.wordIds) {
      if (seen.has(wordId)) continue
      seen.add(wordId)

      const word = wordsById.get(wordId)

      if (
        word !== undefined &&
        introduced.has(pairKey(pack.id, wordId)) &&
        learned.has(wordId)
      ) {
        pool.push(word)
      }
    }
  }

  return pool
}

/**
 * Uniformly sample up to `count` distinct words with the injected RNG. The
 * whole pool is shuffled before slicing, so every subset is equally likely;
 * a smaller pool uses all of its words.
 */
export function sampleWords(
  words: readonly Word[],
  count: number,
  rng: () => number,
): Word[] {
  return shuffle(words, rng).slice(0, Math.max(0, count))
}

export function buildRandomPractice(
  input: BuildRandomPracticeInput,
): SessionPlan {
  if (
    !randomPracticeUnlocked(
      input.profile.currentTopicId,
      input.packs,
      input.introductions,
    )
  ) {
    return EMPTY_PLAN
  }

  const pool = randomPracticePool(input)
  const modes = availableModes(input.speechAvailable)

  if (pool.length === 0 || modes.length === 0) {
    return EMPTY_PLAN
  }

  const key = sessionSeedKey(input.seed)
  const sampled = sampleWords(
    pool,
    config.randomPractice.words,
    createRng(hashString(`${key}|random-sample`)),
  )
  const deckRng = createRng(hashString(`${key}|random-deck`))
  const puzzles: SessionWord[] = []

  for (const word of sampled) {
    for (const mode of modes) {
      puzzles.push({ wordId: word.id, kind: "review", modes: [mode] })
    }
  }

  return {
    words: shuffle(puzzles, deckRng),
    caughtUp: false,
    introductions: [],
  }
}

function pairKey(packId: string, wordId: string): string {
  return `${packId}\u0000${wordId}`
}
