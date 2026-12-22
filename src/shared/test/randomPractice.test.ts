import { describe, expect, it } from "vitest"

import { METRIC_NAMES } from "../metrics"
import {
  buildSessionCommit,
} from "../progression"
import {
  buildRandomPractice,
  completedPacksFor,
  randomPracticePool,
  randomPracticeUnlocked,
  sampleWords,
} from "../randomPractice"
import {
  buildSessionResult,
  createSessionState,
  sessionReducer,
  sessionSeed,
  type SessionPlan,
  type SessionState,
} from "../session"
import { validateSessionPayload } from "../sessionPayload"
import type { IntroductionWrite } from "../provider"
import {
  PRACTICE_MODES,
  type Pack,
  type PracticeMode,
  type Profile,
  type Progress,
  type SessionAttempt,
  type SessionResult,
  type SessionWordResult,
  type Word,
  type WordLevel,
} from "../types"

const NOW = new Date(2026, 9, 21, 12, 0, 0).getTime()
const DAY = 86_400_000

function makeWord(
  id: string,
  overrides: Partial<Word> = {},
): Word {
  const level: WordLevel = 1

  return {
    id,
    text: id,
    phonetic: `/${id}/`,
    partOfSpeech: "noun",
    meaningEn: `meaning of ${id}`,
    meaningZh: `${id} 的意思`,
    definitionEn: `definition of ${id}`,
    definitionZh: `${id} 的解释`,
    examples: [{ en: `I see a ${id}.`, zh: `我看见一个${id}。` }],
    image: null,
    emoji: "🔤",
    level,
    tags: [],
    topicIds: ["t1"],
    ...overrides,
  }
}

function makePack(
  id: string,
  wordIds: string[],
  order: number,
  topicId = "t1",
): Pack {
  return {
    id,
    title: id,
    titleZh: id,
    topicId,
    wordIds,
    order,
  }
}

function makeProgress(
  wordId: string,
  overrides: Partial<Progress> = {},
): Progress {
  return {
    profileId: "oid-1",
    wordId,
    status: "learning",
    strength: 0.4,
    nextReviewAt: NOW - DAY,
    correctCount: 1,
    wrongCount: 0,
    firstSeenAt: NOW - 2 * DAY,
    lastSeenAt: NOW - DAY,
    masteryXpAwarded: false,
    ...overrides,
  }
}

function introductions(
  packId: string,
  wordIds: readonly string[],
): IntroductionWrite[] {
  return wordIds.map((wordId) => ({ packId, wordId }))
}

function combinedIntroductions(
  ...groups: readonly IntroductionWrite[][]
): IntroductionWrite[] {
  return groups.flat()
}

const SEED = sessionSeed("oid-1", NOW, "free", "dev", "run-a")

function build(
  overrides: Partial<Parameters<typeof buildRandomPractice>[0]> = {},
) {
  return buildRandomPractice({
    profile: { id: "oid-1", currentTopicId: "t1" },
    packs: [],
    words: [],
    progress: [],
    introductions: [],
    seed: SEED,
    speechAvailable: true,
    ...overrides,
  })
}

/** Two completed packs with eight eligible words, enough for a full deck. */
function eightWordFixture() {
  const ids = ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]
  const packs = [makePack("p1", ids.slice(0, 4), 1), makePack("p2", ids.slice(4), 2)]
  const words = ids.map((id) => makeWord(id))
  const progress = ids.map((id) => makeProgress(id))
  const rows = combinedIntroductions(
    introductions("p1", ids.slice(0, 4)),
    introductions("p2", ids.slice(4)),
  )

  return { ids, packs, words, progress, introductions: rows }
}

function makeProfile(
  overrides: Partial<Profile> = {},
): Profile & { id: string } {
  return {
    id: "oid-1",
    name: "Mia",

    nickname: "Mia",
    characterName: "Luma",
    avatar: "luma",
    currentTopicId: "t1",
    xp: 45,
    coins: 0,
    createdAt: NOW - 60 * DAY,
    lastPracticeAt: NOW - DAY,
    lastWakeAt: null,
    frozenDays: 0,
    careTokens: 0,
    sessionsSinceLastToken: 4,
    completedSessions: 7,
    streakCount: 2,
    bestStreak: 5,
    lastMonthlyReviewAt: null,
    locale: "en",
    buddyFedXp: 45,
    buddies: [],
    ...overrides,
  }
}

function finishDeck(plan: SessionPlan, seed: typeof SEED): SessionState {
  let state = sessionReducer(createSessionState(plan, seed), {
    type: "start",
    now: NOW,
  })
  let puzzle = 0

  while (state.phase !== "complete") {
    if (state.phase !== "exercise") {
      throw new Error(`unexpected phase ${state.phase} at puzzle ${puzzle}`)
    }

    if (puzzle === 1) {
      // One hint, then correct: +1 XP.
      state = sessionReducer(state, { type: "answer", correct: false })
      state = sessionReducer(state, { type: "continueFeedback", now: NOW })
      state = sessionReducer(state, { type: "answer", correct: true })
      state = sessionReducer(state, { type: "continueFeedback", now: NOW })
    } else if (puzzle === 2) {
      // Three misses reveal the answer: 0 XP.
      state = sessionReducer(state, { type: "answer", correct: false })
      state = sessionReducer(state, { type: "continueFeedback", now: NOW })
      state = sessionReducer(state, { type: "answer", correct: false })
      state = sessionReducer(state, { type: "continueFeedback", now: NOW })
      state = sessionReducer(state, { type: "answer", correct: false })
      state = sessionReducer(state, { type: "confirmReveal", now: NOW })
    } else {
      state = sessionReducer(state, { type: "answer", correct: true })
      state = sessionReducer(state, { type: "continueFeedback", now: NOW })
    }

    puzzle += 1

    if (puzzle > plan.words.length + 1) {
      throw new Error("deck did not finish")
    }
  }

  return state
}

describe("Random Practice unlock", () => {
  const p1 = makePack("p1", ["w1", "w2"], 1)
  const p2 = makePack("p2", ["w3", "w4"], 2)
  const p3 = makePack("p3", ["w5"], 3)

  it("needs two fully-introduced packs of the current topic", () => {
    expect(randomPracticeUnlocked("t1", [p1, p2, p3], [])).toBe(false)
    expect(
      randomPracticeUnlocked("t1", [p1, p2, p3], introductions("p1", ["w1", "w2"])),
    ).toBe(false)
    expect(
      randomPracticeUnlocked(
        "t1",
        [p1, p2, p3],
        introductions("p1", ["w1", "w2", "w3"]),
      ),
    ).toBe(false)

    const two = combinedIntroductions(
      introductions("p1", ["w1", "w2"]),
      introductions("p2", ["w3", "w4"]),
    )

    expect(randomPracticeUnlocked("t1", [p1, p2, p3], two)).toBe(true)
    expect(
      randomPracticeUnlocked(
        "t1",
        [p1, p2, p3],
        combinedIntroductions(two, introductions("p3", ["w5"])),
      ),
    ).toBe(true)
  })

  it("lists every fully-introduced pack in order, with no mastery required", () => {
    const rows = combinedIntroductions(
      introductions("p1", ["w1", "w2"]),
      introductions("p2", ["w3", "w4"]),
    )

    expect(
      completedPacksFor("t1", [p3, p1, p2], rows).map((pack) => pack.id),
    ).toEqual(["p1", "p2"])
    expect(randomPracticeUnlocked("t1", [p1, p2, p3], rows)).toBe(true)
  })

  it("stays locked for a topic with fewer than two packs", () => {
    expect(
      randomPracticeUnlocked("t1", [p1], introductions("p1", ["w1", "w2"])),
    ).toBe(false)
  })

  it("evaluates the rule per current topic and for no topic", () => {
    const other = makePack("other-1", ["o1"], 1, "t2")
    const otherDone = introductions("other-1", ["o1"])
    const rows = combinedIntroductions(
      introductions("p1", ["w1", "w2"]),
      introductions("p2", ["w3", "w4"]),
      otherDone,
    )

    expect(randomPracticeUnlocked("t1", [p1, p2, other], rows)).toBe(true)
    expect(randomPracticeUnlocked("t2", [p1, p2, other], rows)).toBe(false)
    expect(randomPracticeUnlocked(null, [p1, p2], rows)).toBe(false)
  })
})

describe("Random Practice pool", () => {
  it("uses every eligible word from all completed packs only", () => {
    const p1 = makePack("p1", ["w1", "w2"], 1)
    const p2 = makePack("p2", ["w3", "w4"], 2)
    const p3 = makePack("p3", ["w5", "w6"], 3)
    const ids = ["w1", "w2", "w3", "w4", "w5", "w6"]
    const words = ids.map((id) => makeWord(id))
    const progress = ids.map((id) => makeProgress(id))
    const rows = combinedIntroductions(
      introductions("p1", ["w1", "w2"]),
      introductions("p2", ["w3", "w4"]),
      introductions("p3", ["w5"]),
    )

    expect(
      randomPracticePool({
        profile: { id: "oid-1", currentTopicId: "t1" },
        packs: [p1, p2, p3],
        words,
        progress,
        introductions: rows,
      }).map((word) => word.id),
    ).toEqual(["w1", "w2", "w3", "w4"])
  })

  it("includes all completed packs as more complete", () => {
    const ids = Array.from({ length: 12 }, (_, index) => `w${index + 1}`)
    const packs = [
      makePack("p1", ids.slice(0, 4), 1),
      makePack("p2", ids.slice(4, 8), 2),
      makePack("p3", ids.slice(8), 3),
    ]
    const rows = combinedIntroductions(
      introductions("p1", ids.slice(0, 4)),
      introductions("p2", ids.slice(4, 8)),
      introductions("p3", ids.slice(8)),
    )
    const words = ids.map((id) => makeWord(id))
    const progress = ids.map((id) => makeProgress(id))

    expect(
      randomPracticePool({
        profile: { id: "oid-1", currentTopicId: "t1" },
        packs,
        words,
        progress,
        introductions: rows,
      }).map((word) => word.id),
    ).toEqual(ids)
  })

  it("dedupes words across packs and drops missing, unlearned and foreign words", () => {
    const p1 = makePack("p1", ["w1", "w2"], 1)
    const p2 = makePack("p2", ["w2", "w3", "w-missing"], 2)
    const foreign = makePack("other", ["foo"], 1, "t2")
    const words = ["w1", "w2", "w3", "foo"].map((id) => makeWord(id))
    const progress = ["w1", "w2", "w3", "foo"].map((id) => makeProgress(id))
    const rows = combinedIntroductions(
      introductions("p1", ["w1", "w2"]),
      introductions("p2", ["w2", "w3", "w-missing"]),
      introductions("other", ["foo"]),
    )
    // w2 has no progress row for this profile only in this case.
    const withoutW2 = progress.filter((row) => row.wordId !== "w2")

    expect(
      randomPracticePool({
        profile: { id: "oid-1", currentTopicId: "t1" },
        packs: [p1, p2, foreign],
        words,
        progress,
        introductions: rows,
      }).map((word) => word.id),
    ).toEqual(["w1", "w2", "w3"])
    expect(
      randomPracticePool({
        profile: { id: "oid-1", currentTopicId: "t1" },
        packs: [p1, p2],
        words,
        progress: withoutW2,
        introductions: rows,
      }).map((word) => word.id),
    ).toEqual(["w1", "w3"])
    expect(
      randomPracticePool({
        profile: { id: "oid-1", currentTopicId: "t1" },
        packs: [p1, p2],
        words: words.filter((word) => word.id !== "w3"),
        progress,
        introductions: rows,
      }).map((word) => word.id),
    ).toEqual(["w1", "w2"])
  })
})

describe("sampleWords", () => {
  const words = Array.from({ length: 10 }, (_, index) =>
    makeWord(`w${index}`),
  )

  it("samples up to the requested count with the injected RNG", () => {
    expect(
      sampleWords(words, 8, () => 0).map((word) => word.id),
    ).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"])
    expect(
      sampleWords(words, 8, () => 0.9999).map((word) => word.id),
    ).toEqual(["w0", "w1", "w2", "w3", "w4", "w5", "w6", "w7"])
  })

  it("uses every word when the pool is smaller than the limit", () => {
    const small = words.slice(0, 3)
    const picked = sampleWords(small, 8, () => 0)

    expect(picked).toHaveLength(3)
    expect(new Set(picked.map((word) => word.id))).toEqual(
      new Set(small.map((word) => word.id)),
    )
  })
})

describe("buildRandomPractice", () => {
  it("samples up to 8 distinct words and builds the 40-puzzle deck", () => {
    const ids = Array.from({ length: 12 }, (_, index) => `w${index + 1}`)
    const packs = [
      makePack("p1", ids.slice(0, 4), 1),
      makePack("p2", ids.slice(4, 8), 2),
      makePack("p3", ids.slice(8), 3),
    ]
    const rows = combinedIntroductions(
      introductions("p1", ids.slice(0, 4)),
      introductions("p2", ids.slice(4, 8)),
      introductions("p3", ids.slice(8)),
    )
    const plan = build({
      packs,
      words: ids.map((id) => makeWord(id)),
      progress: ids.map((id) => makeProgress(id)),
      introductions: rows,
    })
    const sampled = new Set(plan.words.map((entry) => entry.wordId))

    expect(plan.words).toHaveLength(40)
    expect(sampled.size).toBe(8)
    expect([...sampled].every((id) => ids.includes(id))).toBe(true)
    expect(plan.introductions).toEqual([])
    expect(plan.caughtUp).toBe(false)
    expect(plan.words.every((entry) => entry.kind === "review")).toBe(true)
    expect(plan.words.every((entry) => entry.modes.length === 1)).toBe(true)

    const pairs = plan.words.map(
      (entry) => `${entry.wordId}:${entry.modes[0]}`,
    )

    expect(new Set(pairs).size).toBe(40)

    for (const wordId of sampled) {
      const modes = plan.words
        .filter((entry) => entry.wordId === wordId)
        .map((entry) => entry.modes[0])

      expect(new Set(modes)).toEqual(new Set(PRACTICE_MODES))
    }
  })

  it("drops listen & choose without an English voice: 32 puzzles", () => {
    const fixture = eightWordFixture()
    const plan = build({ ...fixture, speechAvailable: false })
    const modes = new Set(
      plan.words.map((entry) => entry.modes[0]),
    )

    expect(plan.words).toHaveLength(32)
    expect(modes.has("listenChoose")).toBe(false)
    expect(modes).toEqual(
      new Set(["pictureMatch", "wordToMeaning", "spellingBuilder", "fillBlank"]),
    )
    expect(new Set(plan.words.map((entry) => entry.wordId)).size).toBe(8)
  })

  it("uses all available words when fewer than 8 are eligible", () => {
    const ids = ["w1", "w2", "w3"]
    const plan = build({
      packs: [makePack("p1", ids, 1)],
      words: ids.map((id) => makeWord(id)),
      progress: ids.map((id) => makeProgress(id)),
      introductions: combinedIntroductions(
        introductions("p1", ["w1", "w2"]),
        introductions("p2", ["w3"]),
      ),
      // Add a second completed pack so the feature is unlocked.
    })

    expect(plan.words).toEqual([])

    const unlockedPlan = build({
      packs: [makePack("p1", ["w1", "w2"], 1), makePack("p2", ["w3"], 2)],
      words: ids.map((id) => makeWord(id)),
      progress: ids.map((id) => makeProgress(id)),
      introductions: combinedIntroductions(
        introductions("p1", ["w1", "w2"]),
        introductions("p2", ["w3"]),
      ),
    })

    expect(unlockedPlan.words).toHaveLength(15)
    expect(new Set(unlockedPlan.words.map((entry) => entry.wordId))).toEqual(
      new Set(ids),
    )
    expect(new Set(unlockedPlan.words.map((entry) => entry.modes[0]))).toEqual(
      new Set(PRACTICE_MODES),
    )
  })

  it("refuses a locked topic", () => {
    const fixture = eightWordFixture()
    const p1Only = combinedIntroductions(
      introductions("p1", fixture.ids.slice(0, 4)),
    )
    const plan = build({ ...fixture, introductions: p1Only })

    expect(plan.words).toEqual([])
    expect(plan.caughtUp).toBe(true)
  })

  it("is deterministic for one seed and fresh with a new nonce", () => {
    const fixture = eightWordFixture()
    const signature = (plan: SessionPlan) =>
      plan.words
        .map((entry) => `${entry.wordId}:${entry.modes[0]}`)
        .join("|")

    expect(build(fixture)).toEqual(build(fixture))

    const variants = ["run-a", "run-b", "run-c", "run-d", "run-e"].map(
      (nonce) =>
        signature(
          build({
            ...fixture,
            seed: { ...SEED, nonce },
          }),
        ),
    )

    expect(new Set(variants).size).toBeGreaterThan(1)
  })

  it("shuffles the whole deck rather than grouping each word's modes", () => {
    const fixture = eightWordFixture()
    const plan = build(fixture)

    expect(plan.words).toHaveLength(40)

    const spread = [...new Set(plan.words.map((entry) => entry.wordId))]
      .map((wordId) => {
        const positions = plan.words
          .map((entry, index) => (entry.wordId === wordId ? index : -1))
          .filter((index) => index >= 0)

        return positions[positions.length - 1] - positions[0]
      })
      .sort((left, right) => right - left)

    // Grouped-by-word ordering would give every word a spread of exactly 4.
    expect(spread[0]).toBeGreaterThan(4)
  })

  it("keeps a 40-entry deck even when a word cannot build fill-blank", () => {
    const fixture = eightWordFixture()
    const words = fixture.words.map((word) =>
      word.id === "w1"
        ? { ...word, examples: [] }
        : word,
    )
    const plan = build({ ...fixture, words })

    expect(plan.words).toHaveLength(40)
    expect(
      plan.words.some(
        (entry) => entry.wordId === "w1" && entry.modes[0] === "fillBlank",
      ),
    ).toBe(true)
  })

  it("has no daily limit and keeps the full deck on later visits", () => {
    const fixture = eightWordFixture()
    const learnedToday = fixture.progress.map((row) => ({
      ...row,
      firstSeenAt: NOW,
    }))

    expect(
      build({ ...fixture, progress: learnedToday }).words,
    ).toHaveLength(40)
    expect(build({ ...fixture, progress: learnedToday }).words).toEqual(
      build({ ...fixture, progress: learnedToday }).words,
    )
  })
})

describe("Random Practice session accounting", () => {
  it("aggregates five attempts per word into the result", () => {
    const fixture = eightWordFixture()
    const plan = build(fixture)
    const state = finishDeck(plan, SEED)
    const built = buildSessionResult(state)

    expect(state.phase).toBe("complete")
    expect(built).not.toBeNull()
    expect(built?.kind).toBe("free")
    expect(built?.words).toHaveLength(8)
    expect(built?.words.every((word) => word.attempts.length === 5)).toBe(true)

    for (const word of built?.words ?? []) {
      expect(new Set(word.attempts.map((attempt) => attempt.mode))).toEqual(
        new Set(PRACTICE_MODES),
      )
    }

    const attempts = built?.words.flatMap((word) => word.attempts) ?? []
    const xp = attempts.reduce((total, attempt) => total + attempt.xp, 0)

    expect(attempts).toHaveLength(40)
    expect(attempts.filter((attempt) => attempt.xp === 2)).toHaveLength(38)
    expect(attempts.filter((attempt) => attempt.xp === 1)).toHaveLength(1)
    expect(attempts.filter((attempt) => attempt.xp === 0)).toHaveLength(1)
    expect(xp).toBe(77)
    expect(built?.xpEarned).toBe(77)
    expect(attempts.filter((attempt) => attempt.hintLevel === 0)).toHaveLength(38)
  })

  it("discards a free run left mid-deck", () => {
    const fixture = eightWordFixture()
    const plan = build(fixture)
    let state = sessionReducer(createSessionState(plan, SEED), {
      type: "start",
      now: NOW,
    })

    state = sessionReducer(state, { type: "answer", correct: true })
    state = sessionReducer(state, { type: "continueFeedback", now: NOW })
    state = sessionReducer(state, { type: "abandon" })

    expect(buildSessionResult(state)).toBeNull()
  })

  it("commits eight progress rows, full XP and no word.learned", () => {
    const ids = ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]
    const attempts: SessionAttempt[] = ids.flatMap((wordId) =>
      PRACTICE_MODES.map((mode: PracticeMode) => ({
        wordId,
        mode,
        correct: true,
        hintLevel: 0 as const,
        revealed: false,
        wrongTaps: 0,
        xp: 2,
      })),
    )
    const words: SessionWordResult[] = ids.map((wordId) => ({
      wordId,
      firstAttemptCorrect: true,
      attempts: attempts.filter((attempt) => attempt.wordId === wordId),
    }))
    const result: SessionResult = {
      id: "oid-1:free:2026-10-21:123",
      kind: "free",
      startedAt: NOW - 60_000,
      completedAt: NOW,
      words,
      xpEarned: 80,
    }
    const existing = ids.map((wordId) =>
      makeProgress(wordId, {
        strength: 0.4,
        correctCount: 1,
        firstSeenAt: NOW - 30 * DAY,
        lastSeenAt: NOW - DAY,
      }),
    )
    const { payload, summary } = buildSessionCommit(
      result,
      makeProfile(),
      existing,
      NOW,
    )

    expect(payload.session.kind).toBe("free")
    expect(payload.introductions).toEqual([])
    expect(payload.progress).toHaveLength(8)
    expect(payload.progress.map((row) => row.wordId)).toEqual(ids)

    for (const row of payload.progress) {
      expect(row).toMatchObject({
        status: "mastered",
        strength: 1,
        correctCount: 6,
        wrongCount: 0,
        firstSeenAt: NOW - 30 * DAY,
        lastSeenAt: NOW,
        masteryXpAwarded: true,
      })
    }

    // 40 correct first tries = 80; completion +5; mastery +10 once per word = 80.
    expect(payload.xpEarned).toBe(165)
    expect(payload.metrics[METRIC_NAMES.wordLearned]).toBeUndefined()
    expect(payload.metrics[METRIC_NAMES.wordMastered]).toBe(8)
    expect(payload.metrics[METRIC_NAMES.sessionCompleted]).toBe(1)
    expect(payload.metrics[METRIC_NAMES.xpEarned]).toBe(165)
    expect(summary.wordsPracticed).toBe(8)
    expect(summary.wordsMastered).toBe(8)
    expect(summary.xpEarned).toBe(165)
    expect(payload.profile).toMatchObject({
      xp: 45 + 165,
      completedSessions: 8,
      careTokens: 1,
      sessionsSinceLastToken: 0,
    })
    expect(payload.profile).not.toHaveProperty("streakCount")
    expect(validateSessionPayload(payload)).toEqual([])

    const alreadyMastered = payload.progress.map((row) => ({
      ...row,
      profileId: "oid-1",
      masteryXpAwarded: true,
    }))
    const replay = buildSessionCommit(
      result,
      makeProfile({ xp: 45 + 165, completedSessions: 8 }),
      alreadyMastered,
      NOW,
    )

    expect(replay.payload.xpEarned).toBe(80 + 5)
  })
})
