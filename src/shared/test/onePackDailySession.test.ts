import { describe, expect, it } from "vitest"

import { utc8DayKey } from "../dailyTasks"
import {
  buildSession,
  estimatedMinutes,
  previewSession,
  screenCount,
  sessionSeed,
  type BuildSessionInput,
} from "../session"
import type { Pack, Word } from "../types"

// 2026-10-21 23:30 in UTC+8 (2026-10-21 15:30 UTC).
const LATE = Date.UTC(2026, 9, 21, 15, 30)
// 2026-10-22 00:30 in UTC+8 (2026-10-21 16:30 UTC).
const NEXT_DAY = Date.UTC(2026, 9, 21, 16, 30)
const DAY = 86_400_000

function makeWord(id: string): Word {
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
    level: 1,
    tags: [],
    topicIds: ["t1"],
  }
}

function makePack(id: string, wordIds: string[], order: number): Pack {
  return {
    id,
    title: id,
    titleZh: id,
    topicId: "t1",
    wordIds,
    order,
  }
}

function words(ids: readonly string[]): Word[] {
  return ids.map((id) => makeWord(id))
}

function makeInput(overrides: Partial<BuildSessionInput> = {}): BuildSessionInput {
  return {
    profile: { id: "oid-1", currentTopicId: "t1" },
    progress: [],
    packs: [],
    words: [],
    now: LATE,
    seed: sessionSeed("oid-1", LATE, "daily", "dev"),
    speechAvailable: true,
    introductions: [],
    ...overrides,
  }
}

function entries(plan: ReturnType<typeof buildSession>) {
  return plan.words.filter((word) => word.kind !== "comprehensive")
}

function comprehensive(plan: ReturnType<typeof buildSession>) {
  return plan.words.filter((word) => word.kind === "comprehensive")
}

describe("one-pack daily sessions", () => {
  it("runs the whole pack instead of slicing five words", () => {
    const ids = ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", ids, 1)],
        words: words(ids),
      }),
    )

    expect(entries(plan).map((word) => word.wordId)).toEqual(ids)
    expect(entries(plan).every((word) => word.kind === "new")).toBe(true)
    expect(comprehensive(plan)).toHaveLength(ids.length)
    expect(plan.introductions.map((row) => row.wordId)).toEqual(ids)
    expect(plan.caughtUp).toBe(false)
  })

  it("runs the first incomplete pack in order", () => {
    const first = ["a1", "a2"]
    const second = ["b1", "b2", "b3"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", first, 1), makePack("p2", second, 2)],
        words: words([...first, ...second]),
        introductions: first.map((wordId) => ({
          packId: "p1",
          wordId,
          introducedAt: LATE - 2 * DAY,
        })),
      }),
    )

    expect(entries(plan).map((word) => word.wordId)).toEqual(second)
    expect(plan.introductions.map((row) => row.wordId)).toEqual(second)
  })

  it("shows intro cards only for the unintroduced words of a partial pack", () => {
    const ids = ["n1", "n2", "n3"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", ids, 1)],
        words: words(ids),
        introductions: [
          { packId: "p1", wordId: "n1", introducedAt: LATE - 2 * DAY },
        ],
      }),
    )

    expect(
      entries(plan).map((word) => ({ id: word.wordId, kind: word.kind })),
    ).toEqual([
      { id: "n1", kind: "repeat" },
      { id: "n2", kind: "new" },
      { id: "n3", kind: "new" },
    ])
    expect(plan.introductions).toEqual([
      { packId: "p1", wordId: "n2" },
      { packId: "p1", wordId: "n3" },
    ])
    expect(comprehensive(plan).map((word) => word.wordId).sort()).toEqual([
      "n1",
      "n2",
      "n3",
    ])
    expect(screenCount(plan)).toBe(3 + 2 + 3)
  })

  it("repeats the whole completed pack on the same UTC+8 day with no intros", () => {
    const ids = ["n1", "n2", "n3"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", ids, 1)],
        words: words(ids),
        introductions: ids.map((wordId) => ({
          packId: "p1",
          wordId,
          introducedAt: LATE - 1_000,
        })),
      }),
    )

    expect(
      entries(plan).map((word) => ({ id: word.wordId, kind: word.kind })),
    ).toEqual([
      { id: "n1", kind: "repeat" },
      { id: "n2", kind: "repeat" },
      { id: "n3", kind: "repeat" },
    ])
    expect(plan.introductions).toEqual([])
    expect(comprehensive(plan)).toHaveLength(3)
    expect(screenCount(plan)).toBe(6)
    expect(plan.caughtUp).toBe(false)
  })

  it("advances to the next pack after UTC+8 midnight", () => {
    const first = ["a1", "a2"]
    const second = ["b1", "b2"]
    const input = makeInput({
      packs: [makePack("p1", first, 1), makePack("p2", second, 2)],
      words: words([...first, ...second]),
      introductions: first.map((wordId) => ({
        packId: "p1",
        wordId,
        introducedAt: LATE - 1_000,
      })),
    })

    const sameDay = buildSession(input)
    expect(entries(sameDay).map((word) => word.wordId)).toEqual(first)
    expect(entries(sameDay).every((word) => word.kind === "repeat")).toBe(true)

    const nextDay = buildSession({
      ...input,
      now: NEXT_DAY,
      seed: sessionSeed("oid-1", NEXT_DAY, "daily", "dev"),
    })

    expect(entries(nextDay).map((word) => word.wordId)).toEqual(second)
    expect(entries(nextDay).every((word) => word.kind === "new")).toBe(true)
  })

  it("is caught up when every pack is complete and none was completed today", () => {
    const ids = ["a1", "a2"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", ids, 1)],
        words: words(ids),
        introductions: ids.map((wordId) => ({
          packId: "p1",
          wordId,
          introducedAt: LATE - 2 * DAY,
        })),
      }),
    )

    expect(plan.words).toEqual([])
    expect(plan.caughtUp).toBe(true)
    expect(previewSession({
      profile: { id: "oid-1", currentTopicId: "t1" },
      progress: [],
      packs: [makePack("p1", ids, 1)],
      words: words(ids),
      now: LATE,
      seed: sessionSeed("oid-1", LATE, "daily", "dev"),
      speechAvailable: true,
      introductions: ids.map((wordId) => ({
        packId: "p1",
        wordId,
        introducedAt: LATE - 2 * DAY,
      })),
    })).toEqual({
      reviewCount: 0,
      newCount: 0,
      repeatCount: 0,
      caughtUp: true,
    })
  })

  it("picks the most recently completed pack when legacy data has two today", () => {
    const first = ["a1"]
    const second = ["b1"]
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", first, 1), makePack("p2", second, 2)],
        words: words([...first, ...second]),
        introductions: [
          { packId: "p1", wordId: "a1", introducedAt: LATE - 2_000 },
          { packId: "p2", wordId: "b1", introducedAt: LATE - 1_000 },
        ],
      }),
    )

    expect(entries(plan).map((word) => word.wordId)).toEqual(second)
    expect(entries(plan)[0]!.kind).toBe("repeat")
  })

  it("uses UTC+8 for the daily session seed day", () => {
    expect(
      sessionSeed("oid-1", Date.UTC(2026, 9, 21, 15, 59), "daily", "dev")
        .localDate,
    ).toBe("2026-10-21")
    expect(
      sessionSeed("oid-1", Date.UTC(2026, 9, 21, 16, 1), "daily", "dev")
        .localDate,
    ).toBe("2026-10-22")
    expect(utc8DayKey(LATE)).toBe("2026-10-21")
  })

  it("estimates time from every exercise in the whole pack", () => {
    const ids = Array.from({ length: 8 }, (_, index) => `w${index + 1}`)
    const plan = buildSession(
      makeInput({
        packs: [makePack("p1", ids, 1)],
        words: words(ids),
      }),
    )

    // 8 intro + 8 spelling + 8 comprehensive = 24 screens × 25s → 10 minutes.
    expect(screenCount(plan)).toBe(24)
    expect(estimatedMinutes(plan)).toBe(10)
  })
})
