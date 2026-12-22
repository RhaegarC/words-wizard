import { describe, expect, it } from "vitest"

import { config } from "../config"
import { createRng } from "../random"
import {
  CHALLENGE_CORRECT_BONUS_SECONDS,
  CHALLENGE_SCORE_BASE,
  CHALLENGE_SCORE_CORRECT,
  CHALLENGE_SCORE_INCORRECT,
  CHALLENGE_SCORE_LIMIT,
  CHALLENGE_START_SECONDS,
  CHALLENGE_WRONG_PENALTY_SECONDS,
  appendChallengeLetter,
  buildChallengeResult,
  challengeDeltaSeconds,
  challengeDurationSeconds,
  challengeEnded,
  challengePool,
  challengeRemainingSeconds,
  challengeResultScore,
  challengeScore,
  challengeScoreLimitReached,
  challengeTimeBonus,
  challengeTypedLetter,
  createChallengeQueue,
  decodeChallengeCursor,
  encodeChallengeCursor,
  formatChallengeClock,
  formatChallengeDate,
  gradeChallengeAnswer,
  removeChallengeLetter,
  type ChallengeWord,
} from "../challenge"

const WORDS: ChallengeWord[] = Array.from({ length: 6 }, (_, index) => ({
  id: `w-${index + 1}`,
  text: `word${index + 1}`,
  image: index === 0 ? "https://images.example.test/w1.webp" : null,
  emoji: "🔤",
  meaningZh: `词${index + 1}`,
}))

describe("challenge clock", () => {
  it("starts at 60 seconds and adds 5 or subtracts 3", () => {
    expect(CHALLENGE_START_SECONDS).toBe(60)
    expect(CHALLENGE_CORRECT_BONUS_SECONDS).toBe(5)
    expect(CHALLENGE_WRONG_PENALTY_SECONDS).toBe(3)

    expect(challengeRemainingSeconds(60, true)).toBe(65)
    expect(challengeRemainingSeconds(60, false)).toBe(57)
    expect(challengeDeltaSeconds(true)).toBe(5)
    expect(challengeDeltaSeconds(false)).toBe(-3)
  })

  it("ends at or below zero", () => {
    expect(challengeEnded(1)).toBe(false)
    expect(challengeEnded(0)).toBe(true)
    expect(challengeEnded(-4)).toBe(true)
    expect(challengeRemainingSeconds(3, false)).toBe(0)
    expect(challengeEnded(challengeRemainingSeconds(3, false))).toBe(true)
    expect(challengeRemainingSeconds(2, false)).toBe(-1)
  })

  it("has no upper cap", () => {
    expect(challengeRemainingSeconds(120, true)).toBe(125)
  })

  it("formats the clock as m:ss", () => {
    expect(formatChallengeClock(60)).toBe("1:00")
    expect(formatChallengeClock(75)).toBe("1:15")
    expect(formatChallengeClock(5)).toBe("0:05")
    expect(formatChallengeClock(0)).toBe("0:00")
    expect(formatChallengeClock(-3)).toBe("0:00")
  })

  it("measures the elapsed duration in whole seconds", () => {
    expect(challengeDurationSeconds(1_000, 61_400)).toBe(60)
    expect(challengeDurationSeconds(1_000, 1_000)).toBe(0)
    expect(challengeDurationSeconds(2_000, 1_000)).toBe(0)
  })
})

describe("challenge score", () => {
  it("starts at 100 and adds 10 per correct, subtracts 5 per incorrect, floored at 0", () => {
    expect(CHALLENGE_SCORE_BASE).toBe(100)
    expect(CHALLENGE_SCORE_CORRECT).toBe(10)
    expect(CHALLENGE_SCORE_INCORRECT).toBe(5)

    expect(challengeScore(0, 0)).toBe(100)
    expect(challengeScore(1, 0)).toBe(110)
    expect(challengeScore(0, 1)).toBe(95)
    expect(challengeScore(2, 1)).toBe(115)
    expect(challengeScore(5, 3)).toBe(135)
    expect(challengeScore(0, 20)).toBe(0)
    expect(challengeScore(1, 100)).toBe(0)
  })

  it("uses the live score for answered runs and 0 for a zero-answer run", () => {
    expect(challengeResultScore(0, 0)).toBe(0)
    expect(challengeResultScore(1, 0)).toBe(110)
    expect(challengeResultScore(0, 1)).toBe(95)
    expect(challengeResultScore(2, 1)).toBe(115)
    expect(challengeResultScore(0, 20)).toBe(0)
    expect(challengeResultScore(1, 100)).toBe(0)
  })

  it("defines the 1000-point limit and its early-stop boundary", () => {
    expect(CHALLENGE_SCORE_LIMIT).toBe(1000)
    expect(challengeScore(89, 0)).toBe(990)
    expect(challengeScoreLimitReached(89, 0)).toBe(false)
    expect(challengeScore(90, 0)).toBe(1000)
    expect(challengeScoreLimitReached(90, 0)).toBe(true)
    expect(challengeScore(91, 1)).toBe(1005)
    expect(challengeScoreLimitReached(91, 1)).toBe(true)

    // A wrong answer lowers the score and does not create a bonus.
    expect(challengeScoreLimitReached(90, 1)).toBe(false)
    expect(challengeScore(90, 1)).toBe(995)
  })

  it("turns leftover whole seconds into a 1:1 time bonus on early finish", () => {
    // 90 correct: total clock = 60 + 450 = 510 seconds.
    expect(challengeTimeBonus(90, 0, 510)).toBe(0)
    expect(challengeTimeBonus(90, 0, 500)).toBe(10)
    expect(challengeTimeBonus(90, 0, 120)).toBe(390)
    expect(challengeTimeBonus(90, 0, 600)).toBe(0)

    // 91 correct, 1 incorrect: total clock = 60 + 455 - 3 = 512.
    expect(challengeTimeBonus(91, 1, 450)).toBe(62)
  })

  it("adds the time bonus only when the pre-bonus score reached the limit", () => {
    // Below the limit: normal timeout and fast finishes keep the live score.
    expect(challengeResultScore(5, 3, 76)).toBe(135)
    expect(challengeResultScore(5, 3, 10)).toBe(135)
    expect(challengeResultScore(0, 0, 1)).toBe(0)

    // At/above the limit: pre-bonus score + remaining whole seconds.
    expect(challengeResultScore(90, 0, 500)).toBe(1010)
    expect(challengeResultScore(91, 1, 450)).toBe(1067)
    expect(challengeResultScore(90, 0, 510)).toBe(1000)

    // Without a duration the bonus is zero, preserving legacy callers.
    expect(challengeResultScore(90, 0)).toBe(1000)
  })
})

describe("challenge keyboard editing", () => {
  it("appends a lowercase letter or a space to the answer", () => {
    expect(appendChallengeLetter("", "a")).toBe("a")
    expect(appendChallengeLetter("ap", "P")).toBe("app")
    expect(appendChallengeLetter("New", " ")).toBe("New ")
  })

  it("removes the last character and keeps an empty answer empty", () => {
    expect(removeChallengeLetter("app")).toBe("ap")
    expect(removeChallengeLetter("a")).toBe("")
    expect(removeChallengeLetter("")).toBe("")
  })

  it("maps physical keyboard letters to lowercase, keeps space, and rejects other keys", () => {
    expect(challengeTypedLetter("a")).toBe("a")
    expect(challengeTypedLetter("Z")).toBe("z")
    expect(challengeTypedLetter(" ")).toBe(" ")
    expect(challengeTypedLetter("Enter")).toBeNull()
    expect(challengeTypedLetter("Backspace")).toBeNull()
    expect(challengeTypedLetter("1")).toBeNull()
  })
})

describe("gradeChallengeAnswer", () => {
  it("compares trimmed and case-insensitively", () => {
    expect(gradeChallengeAnswer("  APPLE ", "apple")).toBe("correct")
    expect(gradeChallengeAnswer("Apple", "apple")).toBe("correct")
    expect(gradeChallengeAnswer("apple", "Apple")).toBe("correct")
  })

  it("accepts a phrase with case and extra inner spaces ignored", () => {
    expect(gradeChallengeAnswer("  new   zealand ", "New Zealand")).toBe(
      "correct",
    )
    expect(gradeChallengeAnswer("NEW ZEALAND", "New Zealand")).toBe("correct")
    expect(gradeChallengeAnswer("newzealand", "New Zealand")).toBe("incorrect")
    expect(gradeChallengeAnswer("new zeland", "New Zealand")).toBe("incorrect")
  })

  it("treats an empty or whitespace submit as nothing", () => {
    expect(gradeChallengeAnswer("", "apple")).toBe("empty")
    expect(gradeChallengeAnswer("   ", "apple")).toBe("empty")
  })

  it("rejects a different spelling or extra letters", () => {
    expect(gradeChallengeAnswer("appl", "apple")).toBe("incorrect")
    expect(gradeChallengeAnswer("apples", "apple")).toBe("incorrect")
  })
})

describe("challengePool", () => {
  it("joins every learned word across topics", () => {
    const pool = challengePool(WORDS, new Set(["w-1", "w-4", "w-6"]))

    expect(pool.map((word) => word.id)).toEqual(["w-1", "w-4", "w-6"])
    expect(pool[0]).toMatchObject({
      image: "https://images.example.test/w1.webp",
      emoji: "🔤",
      meaningZh: "词1",
    })
  })

  it("de-duplicates by id and excludes unlearned words", () => {
    const pool = challengePool(
      [WORDS[0]!, WORDS[0]!, WORDS[1]!],
      new Set(["w-1"]),
    )

    expect(pool.map((word) => word.id)).toEqual(["w-1"])
  })

  it("is empty when nothing is learned", () => {
    expect(challengePool(WORDS, new Set())).toEqual([])
  })
})

describe("createChallengeQueue", () => {
  it("serves every word once before repeating", () => {
    const next = createChallengeQueue(WORDS, createRng(7))
    const first = Array.from({ length: WORDS.length }, () => next()?.id)

    expect(new Set(first).size).toBe(WORDS.length)
    expect(first).not.toContain(undefined)

    const second = Array.from({ length: WORDS.length }, () => next()?.id)
    expect(new Set(second).size).toBe(WORDS.length)
  })

  it("repeats a one-word pool and returns null for an empty one", () => {
    const next = createChallengeQueue([WORDS[0]!], createRng(1))

    expect(next()?.id).toBe("w-1")
    expect(next()?.id).toBe("w-1")
    expect(createChallengeQueue([], createRng(1))()).toBeNull()
  })

  it("is deterministic for a fixed rng", () => {
    const left = createChallengeQueue(WORDS, createRng(3))
    const right = createChallengeQueue(WORDS, createRng(3))

    expect(Array.from({ length: 12 }, () => left()?.id)).toEqual(
      Array.from({ length: 12 }, () => right()?.id),
    )
  })
})

describe("buildChallengeResult", () => {
  it("groups repeated words and awards 2 XP per correct spelling", () => {
    const result = buildChallengeResult({
      id: "challenge-1",
      startedAt: 1_000,
      finishedAt: 61_000,
      answers: [
        { wordId: "w-1", correct: true },
        { wordId: "w-2", correct: false },
        { wordId: "w-1", correct: true },
      ],
    })

    expect(result.id).toBe("challenge-1")
    expect(result.kind).toBe("challenge")
    expect(result.startedAt).toBe(1_000)
    expect(result.completedAt).toBe(61_000)
    expect(result.xpEarned).toBe(2 * config.xp.firstTry)
    expect(result.words.map((word) => word.wordId)).toEqual(["w-1", "w-2"])

    const first = result.words[0]!
    expect(first.firstAttemptCorrect).toBe(true)
    expect(first.attempts).toHaveLength(2)
    expect(first.attempts[0]).toMatchObject({
      wordId: "w-1",
      correct: true,
      hintLevel: 0,
      revealed: false,
      wrongTaps: 0,
      xp: config.xp.firstTry,
    })

    const second = result.words[1]!
    expect(second.firstAttemptCorrect).toBe(false)
    expect(second.attempts[0]).toMatchObject({
      correct: false,
      xp: 0,
    })
  })

  it("marks a first wrong answer as not first-attempt correct", () => {
    const result = buildChallengeResult({
      id: "challenge-2",
      startedAt: 1_000,
      finishedAt: 5_000,
      answers: [
        { wordId: "w-1", correct: false },
        { wordId: "w-1", correct: true },
      ],
    })

    expect(result.words[0]!.firstAttemptCorrect).toBe(false)
    expect(result.xpEarned).toBe(config.xp.firstTry)
  })

  it("produces an empty result for a zero-answer run", () => {
    const result = buildChallengeResult({
      id: "challenge-3",
      startedAt: 1_000,
      finishedAt: 61_000,
      answers: [],
    })

    expect(result.words).toEqual([])
    expect(result.xpEarned).toBe(0)
  })
})

describe("challenge cursor and date", () => {
  it("round-trips the finished time and id", () => {
    const cursor = { finishedAt: 1_797_000_000_000, id: "challenge-1" }

    expect(decodeChallengeCursor(encodeChallengeCursor(cursor))).toEqual(cursor)
  })

  it("is URL-safe and opaque, and rejects malformed values", () => {
    const encoded = encodeChallengeCursor({ finishedAt: 1, id: "a+/=" })

    expect(encoded).not.toMatch(/[+/=]/)
    expect(encoded).not.toContain("challenge")
    expect(decodeChallengeCursor("")).toBeNull()
    expect(decodeChallengeCursor("not-base64!!")).toBeNull()
    expect(decodeChallengeCursor(btoa("[]"))).toBeNull()
    expect(decodeChallengeCursor(btoa('["x","y"]'))).toBeNull()
  })

  it("formats a local date in English and Chinese", () => {
    const noon = new Date(2026, 9, 21, 12).getTime()

    expect(formatChallengeDate(noon, "en")).toBe("21 Oct 2026")
    expect(formatChallengeDate(noon, "zh")).toBe("2026年10月21日")
  })
})
