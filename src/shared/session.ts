import { config } from "./config"

import { utc8DayKey } from "./dailyTasks"
import { createRng, hashString, shuffle } from "./random"
import { localDateKey } from "./time"
import type { IntroductionWrite } from "./provider"
import {
  PRACTICE_MODES,
  type Pack,
  type PracticeMode,
  type Profile,
  type Progress,
  type SessionAttempt,
  type SessionKind,
  type SessionResult,
  type SessionWordResult,
  type Word,
} from "./types"

/**
 * The daily session: a pure builder plus a pure reducer.
 *
 * Nothing in this module reads IndexedDB or touches React. The screens render
 * the reducer's state and hand answers back; feature 09 turns the completed
 * `SessionResult` into one transaction.
 */

export type SessionWordKind =
  | "review"
  | "new"
  | "repeat"
  | "comprehensive"

export interface SessionWord {
  wordId: string
  kind: SessionWordKind
  /** The pack a new word is introduced in; absent for other kinds. */
  packId?: string
  /** The one mode this entry runs. */
  modes: PracticeMode[]
}

export interface SessionPlan {
  words: SessionWord[]
  caughtUp: boolean
  /** The introduction rows a commit writes when this plan completes. */
  introductions: readonly IntroductionWrite[]
}

export interface SessionPreview {
  reviewCount: number
  newCount: number
  /** Words already learned today, offered as extra practice. */
  repeatCount: number
  caughtUp: boolean
}

/** Deterministic inputs to mode assignment, per PRD §5.2. */
export interface SessionSeed {
  /** The Entra `oid`; a string, never parsed as a number. */
  profileId: string
  /** Local calendar day, `YYYY-MM-DD`. */
  localDate: string
  kind: SessionKind
  contentVersion: string
  /** Random Practice only: distinguishes one run from another on the same day. */
  nonce?: string
}

/** A pack introduction row, with its time when the API supplied one. */
export type SessionIntroduction = IntroductionWrite & {
  introducedAt?: number
}

export interface BuildSessionInput {
  profile: Pick<Profile, "id" | "currentTopicId">
  progress: readonly Progress[]
  packs: readonly Pack[]
  words: readonly Word[]
  now: number
  seed: SessionSeed
  speechAvailable: boolean
  /** Per-pack introduction rows from `/v1/me`. */
  introductions: readonly SessionIntroduction[]
}

export type AttemptFeedback = "correct" | "hint" | "reveal"

export interface AttemptState {
  wrongTaps: number
  hintLevel: 0 | 1 | 2
  revealed: boolean
  solved: boolean
  xp: number
  firstTry: boolean
}

export const INITIAL_ATTEMPT: AttemptState = {
  wrongTaps: 0,
  hintLevel: 0,
  revealed: false,
  solved: false,
  xp: 0,
  firstTry: false,
}

export type SessionPhase = "idle" | "intro" | "exercise" | "feedback" | "complete"

export interface SessionState {
  phase: SessionPhase
  plan: SessionPlan
  seed: SessionSeed
  wordIndex: number
  exerciseIndex: number
  attempt: AttemptState
  attempts: SessionAttempt[]
  feedback: AttemptFeedback | null
  startedAt: number | null
  completedAt: number | null
}

export type SessionAction =
  | { type: "start"; now: number }
  | { type: "continueIntro" }
  | { type: "answer"; correct: boolean }
  | { type: "continueFeedback"; now: number }
  | { type: "confirmReveal"; now: number }
  | { type: "abandon" }

/** Kept here for the engine's existing imports; the rule lives in `time.ts`. */
export { localDateKey } from "./time"

export function sessionSeed(
  profileId: string,
  now: number,
  kind: SessionKind,
  contentVersion: string,
  nonce?: string,
): SessionSeed {
  return {
    profileId,
    // Feature 67: daily sessions advance on the fixed UTC+8 day, matching the
    // daily tasks and streak; other session kinds keep the device-local day.
    localDate: kind === "daily" ? utc8DayKey(now) : localDateKey(now),
    kind,
    contentVersion,
    ...(nonce === undefined ? {} : { nonce }),
  }
}

/**
 * Every practice mode, with listen and choose dropped when no English voice
 * exists. The monthly review and the comprehensive block draw from this pool.
 */
export function availableModes(
  speechAvailable: boolean,
): readonly PracticeMode[] {
  return PRACTICE_MODES.filter(
    (mode) => speechAvailable || mode !== "listenChoose",
  )
}

/**
 * Five new words from the lowest-order unlocked pack in the selected topic.
 * Once today's set has been learned, the same five come back as extra
 * practice — without introduction cards — until the next local day. Each
 * entry is practised with its per-word mode, then the whole set gets one
 * comprehensive exercise per word in a shuffled order.
 */
export function buildSession(input: BuildSessionInput): SessionPlan {
  const entries = selectEntries(input)
  const words = assignNewWordModes(entries, input.speechAvailable)
  const comprehensive = assignComprehensive(
    entries,
    input.seed,
    input.speechAvailable,
  )

  return {
    words: [...words, ...comprehensive],
    caughtUp: entries.length === 0,
    introductions: entries.flatMap((entry) =>
      entry.kind === "new" && entry.packId !== undefined
        ? [{ packId: entry.packId, wordId: entry.wordId }]
        : [],
    ),
  }
}

/**
 * Assign one rotating mode per prepared entry. The monthly review uses this
 * with a single review entry per word, so its selection stays deterministic.
 */
export function assignSessionWords(
  entries: readonly { wordId: string; kind: SessionWordKind }[],
  speechAvailable: boolean,
): SessionWord[] {
  return assignModes(entries, availableModes(speechAvailable))
}

/** Counts for Home and the session landing, without assigning modes. */
export function previewSession(input: BuildSessionInput): SessionPreview {
  const entries = selectEntries(input)

  return {
    reviewCount: entries.filter((entry) => entry.kind === "review").length,
    newCount: entries.filter((entry) => entry.kind === "new").length,
    repeatCount: entries.filter((entry) => entry.kind === "repeat").length,
    caughtUp: entries.length === 0,
  }
}

/** 5 × (intro + spelling) + 5 comprehensive = 15. */
export function screenCount(plan: SessionPlan): number {
  return plan.words.reduce(
    (total, word) =>
      total + (word.kind === "new" ? 1 : 0) + word.modes.length,
    0,
  )
}

/** A rough duration for the landing screen, rounded up to five minutes. */
export function estimatedMinutes(plan: SessionPlan): number {
  const seconds = screenCount(plan) * config.session.secondsPerScreen

  return Math.max(5, Math.ceil(seconds / 60 / 5) * 5)
}

/**
 * One id per distinct practice word, in plan order, capped at `limit`.
 *
 * The plan carries a comprehensive entry per word in addition to the learning
 * entries, so counting plan entries would promise more artwork tiles than the
 * session has words. Deduplicating by id also covers any future kind that
 * repeats a word.
 */
export function previewWordIds(plan: SessionPlan, limit = 6): string[] {
  const seen = new Set<string>()
  const ids: string[] = []

  for (const entry of plan.words) {
    if (entry.kind === "comprehensive" || seen.has(entry.wordId)) {
      continue
    }

    seen.add(entry.wordId)
    ids.push(entry.wordId)

    if (ids.length >= limit) {
      break
    }
  }

  return ids
}

export function answerAttempt(
  state: AttemptState,
  correct: boolean,
): { state: AttemptState; feedback: AttemptFeedback } {
  // The answer is already on screen; only the confirming tap may complete it.
  if (state.revealed) {
    return { state, feedback: "reveal" }
  }

  if (state.solved) {
    return { state, feedback: "correct" }
  }

  if (!correct) {
    const wrongTaps = state.wrongTaps + 1

    if (wrongTaps >= 3) {
      return {
        state: {
          ...state,
          wrongTaps,
          hintLevel: 2,
          revealed: true,
          xp: 0,
        },
        feedback: "reveal",
      }
    }

    return {
      state: {
        ...state,
        wrongTaps,
        hintLevel: wrongTaps === 1 ? 1 : 2,
      },
      feedback: "hint",
    }
  }

  const firstTry = state.wrongTaps === 0 && state.hintLevel === 0

  return {
    state: {
      ...state,
      solved: true,
      firstTry,
      xp: firstTry ? config.xp.firstTry : config.xp.afterHint,
    },
    feedback: "correct",
  }
}

/** The third miss reveals the answer; a deliberate tap completes the attempt. */
export function confirmRevealAnswer(state: AttemptState): AttemptState {
  if (!state.revealed) {
    return state
  }

  return {
    ...state,
    solved: true,
    firstTry: false,
    xp: 0,
  }
}

export function toSessionAttempt(
  wordId: string,
  mode: PracticeMode,
  state: AttemptState,
): SessionAttempt {
  return {
    wordId,
    mode,
    correct: state.solved && !state.revealed,
    hintLevel: state.hintLevel,
    revealed: state.revealed,
    wrongTaps: state.wrongTaps,
    xp: state.xp,
  }
}

export function createSessionState(
  plan: SessionPlan,
  seed: SessionSeed,
): SessionState {
  return {
    phase: "idle",
    plan,
    seed,
    wordIndex: 0,
    exerciseIndex: 0,
    attempt: { ...INITIAL_ATTEMPT },
    attempts: [],
    feedback: null,
    startedAt: null,
    completedAt: null,
  }
}

export function hasIntro(state: SessionState): boolean {
  return state.plan.words[state.wordIndex]?.kind === "new"
}

export function isLastExercise(state: SessionState): boolean {
  const word = state.plan.words[state.wordIndex]
  const isLastWord = state.wordIndex >= state.plan.words.length - 1

  return (
    word !== undefined &&
    isLastWord &&
    state.exerciseIndex >= word.modes.length - 1
  )
}

export function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  switch (action.type) {
    case "start": {
      const first = state.plan.words[0]

      if (state.phase !== "idle" || first === undefined) {
        return state
      }

      return {
        ...state,
        phase: first.kind === "new" ? "intro" : "exercise",
        wordIndex: 0,
        exerciseIndex: 0,
        attempt: { ...INITIAL_ATTEMPT },
        attempts: [],
        feedback: null,
        startedAt: action.now,
        completedAt: null,
      }
    }

    case "continueIntro":
      return state.phase === "intro"
        ? {
            ...state,
            phase: "exercise",
            attempt: { ...INITIAL_ATTEMPT },
            feedback: null,
          }
        : state

    case "answer": {
      if (state.phase !== "exercise") {
        return state
      }

      const result = answerAttempt(state.attempt, action.correct)

      return {
        ...state,
        phase: "feedback",
        attempt: result.state,
        feedback: result.feedback,
      }
    }

    case "continueFeedback": {
      if (state.phase !== "feedback" || state.feedback === null) {
        return state
      }

      // A hint is "try the same exercise again"; the attempt keeps its state.
      if (state.feedback === "hint") {
        return { ...state, phase: "exercise", feedback: null }
      }

      // The reveal is completed only by the confirming tap.
      if (state.feedback === "reveal") {
        return state
      }

      return advance(state, action.now)
    }

    case "confirmReveal": {
      if (
        state.phase !== "feedback" ||
        state.feedback !== "reveal" ||
        !state.attempt.revealed
      ) {
        return state
      }

      return advance(
        { ...state, attempt: confirmRevealAnswer(state.attempt) },
        action.now,
      )
    }

    case "abandon":
      return createSessionState(
        { words: [], caughtUp: true, introductions: [] },
        state.seed,
      )
  }
}

/**
 * One completion row per distinct word, in first-appearance order. A word met
 * in the learning block and again in the comprehensive block contributes both
 * attempts to the same row, so the commit applies its scheduler delta once.
 */
export function buildSessionResult(state: SessionState): SessionResult | null {
  if (
    state.phase !== "complete" ||
    state.startedAt === null ||
    state.completedAt === null
  ) {
    return null
  }

  const seen = new Set<string>()
  const words: SessionWordResult[] = []

  for (const planned of state.plan.words) {
    if (seen.has(planned.wordId)) {
      continue
    }

    seen.add(planned.wordId)

    const attempts = state.attempts.filter(
      (attempt) => attempt.wordId === planned.wordId,
    )
    const first = attempts[0]

    words.push({
      wordId: planned.wordId,
      firstAttemptCorrect:
        first !== undefined &&
        first.correct &&
        first.wrongTaps === 0 &&
        first.hintLevel === 0,
      attempts,
    })
  }

  return {
    id: [
      state.seed.profileId,
      state.seed.kind,
      state.seed.localDate,
      state.startedAt,
    ].join(":"),
    kind: state.seed.kind,
    startedAt: state.startedAt,
    completedAt: state.completedAt,
    words,
    xpEarned: state.attempts.reduce(
      (total, attempt) => total + attempt.xp,
      0,
    ),
  }
}

interface SessionEntry {
  wordId: string
  kind: SessionWordKind
  /** Set only on a new entry, so the commit can write its introduction. */
  packId?: string
}

/**
 * One whole pack per UTC+8 day. A pack completed today is repeated as a
 * no-intro repeat session; otherwise the first live pack in topic order with
 * an unintroduced word runs whole (intro cards only for the unintroduced
 * words); when every pack is complete, the plan is caught up.
 */
function selectEntries(input: BuildSessionInput): SessionEntry[] {
  const packs = topicPacks(input)
  const wordsById = new Map(input.words.map((word) => [word.id, word]))
  const introduced = introductionTimes(input.introductions)
  const today = utc8DayKey(input.now)

  const liveWordIds = (pack: Pack): string[] => [
    ...new Set(pack.wordIds.filter((wordId) => wordsById.has(wordId))),
  ]

  // 1. Same-day repeat: the most recently completed pack today (tie: later order).
  let repeatToday: { ids: string[]; latest: number; order: number } | null =
    null

  packs.forEach((pack, order) => {
    const ids = liveWordIds(pack)

    if (ids.length === 0) return

    const complete = ids.every((wordId) =>
      introduced.has(pairKey(pack.id, wordId)),
    )

    if (!complete) return

    let latest: number | undefined

    for (const wordId of ids) {
      const at = introduced.get(pairKey(pack.id, wordId))

      if (at !== undefined && (latest === undefined || at > latest)) {
        latest = at
      }
    }

    if (latest === undefined || utc8DayKey(latest) !== today) return

    if (
      repeatToday === null ||
      latest > repeatToday.latest ||
      (latest === repeatToday.latest && order >= repeatToday.order)
    ) {
      repeatToday = { ids, latest, order }
    }
  })

  if (repeatToday !== null) {
    return (repeatToday as { ids: string[] }).ids.map(
      (wordId): SessionEntry => ({ wordId, kind: "repeat" }),
    )
  }

  // 2. The first live pack in topic order with an unintroduced word.
  for (const pack of packs) {
    const entries = liveWordIds(pack).map((wordId): SessionEntry => {
      if (introduced.has(pairKey(pack.id, wordId))) {
        return { wordId, kind: "repeat" }
      }

      return { wordId, kind: "new", packId: pack.id }
    })

    if (entries.some((entry) => entry.kind === "new")) {
      return entries
    }
  }

  // 3. Every live pack is complete and none was completed today.
  return []
}

function topicPacks(input: BuildSessionInput): Pack[] {
  const topicId = input.profile.currentTopicId

  if (topicId === null) return []

  return input.packs
    .filter((pack) => pack.topicId === topicId)
    .sort(
      (left, right) =>
        left.order - right.order || left.id.localeCompare(right.id),
    )
}

/** Introduction rows keyed by pack+word, carrying the latest known time. */
function introductionTimes(
  rows: readonly SessionIntroduction[],
): ReadonlyMap<string, number | undefined> {
  const times = new Map<string, number | undefined>()

  for (const row of rows) {
    const key = pairKey(row.packId, row.wordId)
    const current = times.get(key)

    if (
      !times.has(key) ||
      (row.introducedAt !== undefined &&
        (current === undefined || row.introducedAt > current))
    ) {
      times.set(key, row.introducedAt)
    }
  }

  return times
}

/**
 * The selected topic's unlocked packs, in order. The first pack is always
 * open; each later pack opens once every word of the pack before it has been
 * introduced to this user in that pack.
 *
 * Exported for callers that apply the same sequential unlock rule without
 * building a daily session.
 */
export function unlockedPacksFor(
  topicId: string | null,
  packs: readonly Pack[],
  introductions: readonly IntroductionWrite[],
): Pack[] {
  if (topicId === null) {
    return []
  }

  const introduced = introductionSet(introductions)
  const ordered = packs
    .filter((pack) => pack.topicId === topicId)
    .sort(
      (left, right) =>
        left.order - right.order || left.id.localeCompare(right.id),
    )

  const unlocked: Pack[] = []

  for (const pack of ordered) {
    const previous = unlocked[unlocked.length - 1]

    if (
      previous !== undefined &&
      !previous.wordIds.every((wordId) =>
        introduced.has(pairKey(previous.id, wordId)),
      )
    ) {
      break
    }

    unlocked.push(pack)
  }

  return unlocked
}

function introductionSet(
  rows: readonly IntroductionWrite[],
): ReadonlySet<string> {
  return new Set(rows.map((row) => pairKey(row.packId, row.wordId)))
}

function pairKey(packId: string, wordId: string): string {
  return `${packId}\u0000${wordId}`
}

function assignNewWordModes(
  entries: readonly SessionEntry[],
  speechAvailable: boolean,
): SessionWord[] {
  const perWord: readonly PracticeMode[] = config.session.newWordModes
  const modes = perWord.filter(
    (mode) => speechAvailable || mode !== "listenChoose",
  )

  return entries.map((entry) => ({ ...entry, modes: [...modes] }))
}

/**
 * One random mode per new word, then a fresh shuffle of the block. The pool is
 * every available mode except the per-word modes (currently spelling), so a
 * comprehensive exercise never repeats the exercise the child has just done.
 */
function assignComprehensive(
  entries: readonly SessionEntry[],
  seed: SessionSeed,
  speechAvailable: boolean,
): SessionWord[] {
  const perWord = new Set<PracticeMode>(config.session.newWordModes)
  const pool = availableModes(speechAvailable).filter(
    (mode) => !perWord.has(mode),
  )

  if (entries.length === 0 || pool.length === 0) {
    return []
  }

  const rng = createRng(hashString(`${sessionSeedKey(seed)}|comprehensive`))
  const picked = entries.map((entry): SessionWord => {
    const mode = pool[Math.floor(rng() * pool.length)]

    return { wordId: entry.wordId, kind: "comprehensive", modes: [mode] }
  })

  return shuffle(picked, rng)
}

function assignModes(
  entries: readonly SessionEntry[],
  available: readonly PracticeMode[],
): SessionWord[] {
  if (available.length === 0) {
    return entries.map((entry) => ({ ...entry, modes: [] }))
  }

  // Start the review rotation so the last review lands on the final mode.
  // That keeps it clear of the spelling builder that opens the next new word.
  const reviewCount = entries.filter((entry) => entry.kind === "review").length
  const reviewStart =
    (available.length - (reviewCount % available.length)) % available.length
  let reviewIndex = 0

  return entries.map((entry) => {
    if (entry.kind === "new") {
      return { ...entry, modes: [...available] }
    }

    const mode = available[(reviewStart + reviewIndex) % available.length]
    reviewIndex += 1

    return { ...entry, modes: [mode] }
  })
}

function advance(state: SessionState, now: number): SessionState {
  const word = state.plan.words[state.wordIndex]
  const mode = word.modes[state.exerciseIndex]
  const attempts = [
    ...state.attempts,
    toSessionAttempt(word.wordId, mode, state.attempt),
  ]

  if (state.exerciseIndex + 1 < word.modes.length) {
    return {
      ...state,
      phase: "exercise",
      exerciseIndex: state.exerciseIndex + 1,
      attempt: { ...INITIAL_ATTEMPT },
      attempts,
      feedback: null,
    }
  }

  const nextIndex = state.wordIndex + 1
  const nextWord = state.plan.words[nextIndex]

  if (nextWord === undefined) {
    return {
      ...state,
      phase: "complete",
      attempt: { ...INITIAL_ATTEMPT },
      attempts,
      feedback: null,
      completedAt: now,
    }
  }

  return {
    ...state,
    phase: nextWord.kind === "new" ? "intro" : "exercise",
    wordIndex: nextIndex,
    exerciseIndex: 0,
    attempt: { ...INITIAL_ATTEMPT },
    attempts,
    feedback: null,
  }
}

/** The session's stable string form; also the base of every exercise seed. */
export function sessionSeedKey(seed: SessionSeed): string {
  return [
    seed.profileId,
    seed.localDate,
    seed.kind,
    seed.contentVersion,
    ...(seed.nonce === undefined ? [] : [seed.nonce]),
  ].join("|")
}

/** One exercise's seed: the session, its word, and its mode. */
export function exerciseSeed(
  seed: SessionSeed,
  wordId: string,
  mode: PracticeMode,
): string {
  return `${sessionSeedKey(seed)}|${wordId}|${mode}`
}
