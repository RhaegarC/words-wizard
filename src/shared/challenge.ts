import { config } from "./config"
import { shuffle } from "./random"
import { normaliseSpellingAnswer as normaliseAnswer } from "./spellingInput"
import {
  validateServerSessionPayload,
  type ServerSessionCommitPayload,
  type ServerSessionIssue,
} from "./sessionPayload"
import type {
  SessionAttempt,
  SessionResult,
  SessionWordResult,
} from "./types"

/**
 * Feature 53 — the timed challenge. Every rule that can be decided from input
 * alone lives here so the page, the Provider and the Worker read one source.
 */

export const CHALLENGE_START_SECONDS = 60
export const CHALLENGE_CORRECT_BONUS_SECONDS = 5
export const CHALLENGE_WRONG_PENALTY_SECONDS = 3
export const CHALLENGE_SCORE_BASE = 100
export const CHALLENGE_SCORE_CORRECT = 10
export const CHALLENGE_SCORE_INCORRECT = 5
/** Feature 75: reaching the limit ends the run and converts leftover time. */
export const CHALLENGE_SCORE_LIMIT = 1000
export const CHALLENGE_FEEDBACK_MS = 1_500
export const CHALLENGE_PAGE_LIMIT = 20

/** A full run can touch more distinct words than a normal session commit. */
export const CHALLENGE_MAX_COMMIT_ROWS = 200

const DAY_MS = 24 * 60 * 60 * 1000

export interface ChallengeWord {
  readonly id: string
  readonly text: string
  readonly image?: string | null
  readonly emoji?: string
  readonly meaningZh?: string
}

export interface ChallengeAnswer {
  readonly wordId: string
  readonly correct: boolean
}

export interface ChallengeHistoryItem {
  readonly id: string
  readonly finishedAt: number
  readonly correctCount: number
  readonly incorrectCount: number
  readonly durationSeconds: number
  readonly xpEarned: number
}

export interface ChallengePage {
  readonly items: readonly ChallengeHistoryItem[]
  /** Opaque; pass it as `before` to read the next page. */
  readonly nextCursor: string | null
}

export interface ChallengeCursor {
  readonly finishedAt: number
  readonly id: string
}

/** The challenge block carried beside the standard session commit payload. */
export interface ServerChallengeCommit {
  correctCount: number
  incorrectCount: number
  durationSeconds: number
  startedAt: number
}

export interface ServerChallengePayload extends ServerSessionCommitPayload {
  challenge: ServerChallengeCommit
}

export type ServerChallengeIssue =
  | ServerSessionIssue
  | "challenge-kind-invalid"
  | "challenge-invalid"

/** The clock change for one submitted answer, in seconds. */
export function challengeDeltaSeconds(correct: boolean): number {
  return correct
    ? CHALLENGE_CORRECT_BONUS_SECONDS
    : -CHALLENGE_WRONG_PENALTY_SECONDS
}

export function challengeRemainingSeconds(
  remaining: number,
  correct: boolean,
): number {
  return remaining + challengeDeltaSeconds(correct)
}

export function challengeEnded(remaining: number): boolean {
  return remaining <= 0
}

/**
 * Feature 66: live score from the accepted answer counts. Starts at 100
 * before any answer and never drops below 0.
 */
export function challengeScore(
  correctCount: number,
  incorrectCount: number,
): number {
  return Math.max(
    0,
    CHALLENGE_SCORE_BASE +
      CHALLENGE_SCORE_CORRECT * correctCount -
      CHALLENGE_SCORE_INCORRECT * incorrectCount,
  )
}

/**
 * Feature 75: after an accepted answer, a score at or above the limit ends
 * the run immediately; a wrong answer always lowers the score.
 */
export function challengeScoreLimitReached(
  correctCount: number,
  incorrectCount: number,
): boolean {
  return challengeScore(correctCount, incorrectCount) >= CHALLENGE_SCORE_LIMIT
}

/** Total clock after the +5s/-3s adjustments for the submitted answers. */
export function challengeTotalClockSeconds(
  correctCount: number,
  incorrectCount: number,
): number {
  return (
    CHALLENGE_START_SECONDS +
    CHALLENGE_CORRECT_BONUS_SECONDS * correctCount -
    CHALLENGE_WRONG_PENALTY_SECONDS * incorrectCount
  )
}

/**
 * Feature 75: whole seconds left on the adjusted clock become bonus points at
 * 1 point per second. A normal timeout leaves no bonus; the floor is zero.
 */
export function challengeTimeBonus(
  correctCount: number,
  incorrectCount: number,
  durationSeconds: number,
): number {
  return Math.max(
    0,
    challengeTotalClockSeconds(correctCount, incorrectCount) -
      Math.max(0, durationSeconds),
  )
}

/**
 * Feature 66/75: score shown for a completed run. A zero-answer timeout saves
 * a history row but shows 0. An answered run below the limit keeps the live
 * score; a run that reached the limit adds the remaining-seconds bonus, so the
 * final score may exceed 1000. Without a duration no bonus is applied.
 */
export function challengeResultScore(
  correctCount: number,
  incorrectCount: number,
  durationSeconds?: number,
): number {
  if (correctCount + incorrectCount === 0) return 0

  const score = challengeScore(correctCount, incorrectCount)

  if (
    score < CHALLENGE_SCORE_LIMIT ||
    durationSeconds === undefined
  ) {
    return score
  }

  return (
    score +
    challengeTimeBonus(correctCount, incorrectCount, durationSeconds)
  )
}

export function challengeDurationSeconds(
  startedAt: number,
  finishedAt: number,
): number {
  return Math.max(0, Math.round((finishedAt - startedAt) / 1000))
}

/** `m:ss`, clamped at zero for the end of the run. */
export function formatChallengeClock(seconds: number): string {
  const safe = Math.max(
    0,
    Math.floor(Number.isFinite(seconds) ? seconds : 0),
  )
  const minutes = Math.floor(safe / 60)
  const rest = safe % 60

  return `${minutes}:${String(rest).padStart(2, "0")}`
}

/** Feature 54/58: aliases of the shared typed-spelling input helpers. */
export {
  appendSpellingLetter as appendChallengeLetter,
  removeSpellingLetter as removeChallengeLetter,
  normaliseSpellingAnswer,
  spellingTypedLetter as challengeTypedLetter,
} from "./spellingInput"

export type ChallengeGrade = "empty" | "correct" | "incorrect"

/** Trimmed, case-insensitive and whitespace-normalised; empty is no answer. */
export function gradeChallengeAnswer(
  input: string,
  expected: string,
): ChallengeGrade {
  const normalised = normaliseAnswer(input)

  if (normalised === "") return "empty"

  return normalised === normaliseAnswer(expected) ? "correct" : "incorrect"
}

/** Every learned word across all topics, de-duplicated, in content order. */
export function challengePool(
  words: readonly ChallengeWord[],
  learnedIds: ReadonlySet<string>,
): ChallengeWord[] {
  const seen = new Set<string>()
  const pool: ChallengeWord[] = []

  for (const word of words) {
    if (!learnedIds.has(word.id) || seen.has(word.id)) continue

    seen.add(word.id)
    pool.push(word)
  }

  return pool
}

/**
 * A queue that serves every word once per cycle, then reshuffles. A one-word
 * pool repeats that word; an empty pool returns `null`.
 */
export function createChallengeQueue(
  words: readonly ChallengeWord[],
  rng: () => number,
): () => ChallengeWord | null {
  const unique = new Map<string, ChallengeWord>()

  for (const word of words) {
    if (!unique.has(word.id)) unique.set(word.id, word)
  }

  const source = [...unique.values()]
  let queue: ChallengeWord[] = []

  return () => {
    if (source.length === 0) return null
    if (queue.length === 0) queue = shuffle(source, rng)

    return queue.shift() ?? null
  }
}

/**
 * Turn the submitted answers into a normal `SessionResult`: one attempt per
 * appearance, +2 XP for a correct spelling, 0 for a wrong one. The completion
 * and mastery bonuses are added later by `buildSessionCommit`.
 */
export function buildChallengeResult(input: {
  id: string
  startedAt: number
  finishedAt: number
  answers: readonly ChallengeAnswer[]
}): SessionResult {
  const words: SessionWordResult[] = []
  const byWord = new Map<string, SessionWordResult>()
  let xpEarned = 0

  for (const answer of input.answers) {
    const xp = answer.correct ? config.xp.firstTry : 0
    xpEarned += xp

    const attempt: SessionAttempt = {
      wordId: answer.wordId,
      mode: "spellingBuilder",
      correct: answer.correct,
      hintLevel: 0,
      revealed: false,
      wrongTaps: 0,
      xp,
    }

    const existing = byWord.get(answer.wordId)

    if (existing !== undefined) {
      existing.attempts.push(attempt)
      continue
    }

    const word: SessionWordResult = {
      wordId: answer.wordId,
      firstAttemptCorrect: answer.correct,
      attempts: [attempt],
    }

    byWord.set(answer.wordId, word)
    words.push(word)
  }

  return {
    id: input.id,
    kind: "challenge",
    startedAt: input.startedAt,
    completedAt: input.finishedAt,
    words,
    xpEarned,
  }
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

/** A stable local-date label for the history list. */
export function formatChallengeDate(
  timestamp: number,
  locale: "en" | "zh",
): string {
  const date = new Date(timestamp)

  if (locale === "zh") {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  }

  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

/** `(finished_at, id)` as a URL-safe, opaque token. */
export function encodeChallengeCursor(cursor: ChallengeCursor): string {
  return btoa(JSON.stringify([cursor.finishedAt, cursor.id]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

export function decodeChallengeCursor(value: string): ChallengeCursor | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/")
    const padding = "=".repeat((4 - (base64.length % 4)) % 4)
    const parsed: unknown = JSON.parse(atob(base64 + padding))

    if (!Array.isArray(parsed) || parsed.length !== 2) return null

    const [finishedAt, id] = parsed

    if (typeof finishedAt !== "number" || !Number.isFinite(finishedAt)) {
      return null
    }
    if (typeof id !== "string" || id === "") return null

    return { finishedAt, id }
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  )
}

/**
 * The challenge route's validation: the standard session payload (with a
 * larger row bound for a long run) plus a challenge block and the challenge
 * kind. Issues are collected, never thrown, so one broken payload shows every
 * rule it broke.
 */
export function validateServerChallengePayload(
  payload: unknown,
  serverNow = Date.now(),
): ServerChallengeIssue[] {
  const issues: ServerChallengeIssue[] = validateServerSessionPayload(
    payload,
    serverNow,
    CHALLENGE_MAX_COMMIT_ROWS,
  )

  const add = (issue: ServerChallengeIssue) => {
    if (!issues.includes(issue)) issues.push(issue)
  }

  if (!isRecord(payload)) return issues

  const session = isRecord(payload.session) ? payload.session : {}

  if (session.kind !== "challenge") add("challenge-kind-invalid")

  const challenge = isRecord(payload.challenge) ? payload.challenge : null

  if (challenge === null) {
    add("challenge-invalid")
    return issues
  }

  if (
    !isNonNegativeInteger(challenge.correctCount) ||
    !isNonNegativeInteger(challenge.incorrectCount) ||
    !isNonNegativeInteger(challenge.durationSeconds)
  ) {
    add("challenge-invalid")
  }

  const startedAt = challenge.startedAt

  if (typeof startedAt !== "number" || !Number.isFinite(startedAt)) {
    add("challenge-invalid")
  } else {
    if (Math.abs(startedAt - serverNow) > DAY_MS) {
      add("clock-out-of-range")
    }

    const finishedAt = session.finishedAt

    if (
      typeof finishedAt === "number" &&
      Number.isFinite(finishedAt) &&
      startedAt > finishedAt
    ) {
      add("challenge-invalid")
    }
  }

  return issues
}
