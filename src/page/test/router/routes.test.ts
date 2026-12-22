import { describe, expect, it } from "vitest"

import { buildHash, parseHash, parentOf, ROUTE_SAMPLES } from "../../router/routes"

describe("parseHash / buildHash", () => {
  it("round-trips every supported route", () => {
    for (const route of ROUTE_SAMPLES) {
      expect(parseHash(buildHash(route))).toEqual(route)
    }
  })

  it("builds and parses the two URL-synced Shop tabs", () => {
    expect(buildHash({ id: "shop", tab: "shop" })).toBe("#/shop?tab=shop")
    expect(buildHash({ id: "shop", tab: "warehouse" })).toBe(
      "#/shop?tab=warehouse",
    )
    expect(parseHash("#/shop?tab=shop")).toEqual({ id: "shop", tab: "shop" })
    expect(parseHash("#/shop?tab=warehouse")).toEqual({
      id: "shop",
      tab: "warehouse",
    })
    expect(parseHash("#/shop")).toEqual({ id: "shop", tab: "shop" })
    expect(parseHash("#/shop?tab=bogus")).toEqual({ id: "shop", tab: "shop" })
    expect(parentOf({ id: "shop", tab: "warehouse" })).toEqual({ id: "home" })
  })

  it("builds and parses the five URL-synced Profile tabs", () => {
    for (const tab of [
      "user",
      "dictations",
      "challenges",
      "badges",
      "about",
    ] as const) {
      expect(buildHash({ id: "settings", tab })).toBe(
        `#/settings?tab=${tab}`,
      )
      expect(parseHash(`#/settings?tab=${tab}`)).toEqual({
        id: "settings",
        tab,
      })
    }

    expect(parseHash("#/settings")).toEqual({ id: "settings", tab: "user" })
    expect(parseHash("#/settings/")).toEqual({
      id: "settings",
      tab: "user",
    })
    expect(parseHash("#/settings?tab=bogus")).toEqual({
      id: "settings",
      tab: "user",
    })
    expect(parentOf({ id: "settings", tab: "badges" })).toEqual({
      id: "home",
    })
  })

  it("redirects old list and badge hashes to Profile tabs", () => {
    expect(parseHash("#/dictations")).toEqual({
      id: "settings",
      tab: "dictations",
    })
    expect(parseHash("#/challenges")).toEqual({
      id: "settings",
      tab: "challenges",
    })
    expect(parseHash("#/badges")).toEqual({
      id: "settings",
      tab: "badges",
    })
  })

  it("builds the canonical hash for every route", () => {
    expect(buildHash({ id: "home" })).toBe("#/home")
    expect(buildHash({ id: "session-intro" })).toBe("#/session/intro")
    expect(buildHash({ id: "words", tab: "wordbook" })).toBe(
      "#/words?tab=wordbook",
    )
    expect(buildHash({ id: "word-detail", wordId: "w-build" })).toBe(
      "#/words/w-build",
    )
  })

  it("parses the words tab", () => {
    expect(parseHash("#/words?tab=collection")).toEqual({
      id: "words",
      tab: "collection",
    })
    expect(parseHash("#/words?tab=wordbook")).toEqual({
      id: "words",
      tab: "wordbook",
    })
  })

  it("treats a bare words route as the collection tab", () => {
    expect(parseHash("#/words")).toEqual({ id: "words", tab: "collection" })
  })

  it("parses a word id and decodes it", () => {
    expect(parseHash("#/words/w-build")).toEqual({
      id: "word-detail",
      wordId: "w-build",
    })
    expect(parseHash("#/words/w%20build")).toEqual({
      id: "word-detail",
      wordId: "w build",
    })
  })

  it("carries the tab a word detail was opened from", () => {
    expect(
      buildHash({ id: "word-detail", wordId: "w-build", tab: "wordbook" }),
    ).toBe("#/words/w-build?tab=wordbook")
    expect(parseHash("#/words/w-build?tab=wordbook")).toEqual({
      id: "word-detail",
      wordId: "w-build",
      tab: "wordbook",
    })
    expect(parseHash("#/words/w-build?tab=collection")).toEqual({
      id: "word-detail",
      wordId: "w-build",
      tab: "collection",
    })
  })

  it("rejects a bogus word-detail tab", () => {
    expect(parseHash("#/words/w-build?tab=bogus")).toBeNull()
  })

  it("returns a word detail to the tab it was opened from", () => {
    expect(parentOf({ id: "word-detail", wordId: "w-build" })).toEqual({
      id: "words",
      tab: "collection",
    })
    expect(
      parentOf({ id: "word-detail", wordId: "w-build", tab: "wordbook" }),
    ).toEqual({ id: "words", tab: "wordbook" })
  })

  it("builds and parses the review exercise route", () => {
    expect(buildHash({ id: "review-exercise" })).toBe("#/review/exercise")
    expect(parseHash("#/review/exercise")).toEqual({ id: "review-exercise" })
    expect(parentOf({ id: "review-exercise" })).toEqual({ id: "review" })
  })

  it("builds and parses the practice hub and random-practice family", () => {
    expect(buildHash({ id: "session-hub" })).toBe("#/session/hub")
    expect(parseHash("#/session/hub")).toEqual({ id: "session-hub" })
    expect(buildHash({ id: "session-free" })).toBe("#/session/free")
    expect(parseHash("#/session/free")).toEqual({ id: "session-free" })

    const exercise = { id: "session-free-exercise" as const }
    const summary = { id: "session-free-summary" as const }

    expect(buildHash(exercise)).toBe("#/session/free/exercise")
    expect(parseHash("#/session/free/exercise")).toEqual(exercise)
    expect(buildHash(summary)).toBe("#/session/free/summary")
    expect(parseHash("#/session/free/summary")).toEqual(summary)

    expect(parentOf({ id: "session-hub" })).toEqual({ id: "home" })
    expect(parentOf({ id: "session-free" })).toEqual({ id: "session-hub" })
    expect(parentOf(exercise)).toEqual({ id: "session-free" })
    expect(parentOf(summary)).toEqual({ id: "session-free" })
  })

  it("keeps dictation detail and returns it to the Dictations tab", () => {
    const detail = { id: "dictation-detail" as const, dictationId: "dictation-1" }
    expect(buildHash(detail)).toBe("#/dictations/dictation-1")
    expect(parseHash("#/dictations/dictation-1")).toEqual(detail)

    expect(parentOf(detail)).toEqual({
      id: "settings",
      tab: "dictations",
    })
    expect(parseHash("#/dictations")).toEqual({
      id: "settings",
      tab: "dictations",
    })
  })

  it("rejects the removed per-pack random-practice hashes", () => {
    expect(parseHash("#/session/free/craft-1")).toBeNull()
    expect(parseHash("#/session/free/craft-1/exercise")).toBeNull()
    expect(parseHash("#/session/free/craft-1/summary")).toBeNull()
    expect(parseHash("#/session/free/other")).toBeNull()
  })

  it("builds and parses the exam family", () => {
    expect(buildHash({ id: "session-exam" })).toBe("#/session/exam")
    expect(parseHash("#/session/exam")).toEqual({ id: "session-exam" })

    const part = { id: "session-exam-part" as const, index: 0 }
    expect(buildHash(part)).toBe("#/session/exam/part/0")
    expect(parseHash("#/session/exam/part/0")).toEqual(part)
    expect(parseHash("#/session/exam/part/3")).toEqual({
      id: "session-exam-part",
      index: 3,
    })

    expect(buildHash({ id: "session-exam-summary" })).toBe(
      "#/session/exam/summary",
    )
    expect(parseHash("#/session/exam/summary")).toEqual({
      id: "session-exam-summary",
    })

    expect(parentOf({ id: "session-exam" })).toEqual({ id: "session-hub" })
    expect(parentOf(part)).toEqual({ id: "session-exam" })
    expect(parentOf({ id: "session-exam-summary" })).toEqual({
      id: "session-exam",
    })
  })

  it("rejects malformed exam part indexes", () => {
    expect(parseHash("#/session/exam/part")).toBeNull()
    expect(parseHash("#/session/exam/part/one")).toBeNull()
    expect(parseHash("#/session/exam/part/-1")).toBeNull()
    expect(parseHash("#/session/exam/part/0/extra")).toBeNull()
  })

  it("builds and parses the dictation family", () => {
    expect(buildHash({ id: "session-dictation" })).toBe("#/session/dictation")
    expect(parseHash("#/session/dictation")).toEqual({
      id: "session-dictation",
    })

    expect(buildHash({ id: "session-dictation-run" })).toBe(
      "#/session/dictation/run",
    )
    expect(parseHash("#/session/dictation/run")).toEqual({
      id: "session-dictation-run",
    })

    expect(buildHash({ id: "session-dictation-summary" })).toBe(
      "#/session/dictation/summary",
    )
    expect(parseHash("#/session/dictation/summary")).toEqual({
      id: "session-dictation-summary",
    })

    expect(parentOf({ id: "session-dictation" })).toEqual({
      id: "session-hub",
    })
    expect(parentOf({ id: "session-dictation-run" })).toEqual({
      id: "session-dictation",
    })
    expect(parentOf({ id: "session-dictation-summary" })).toEqual({
      id: "session-dictation",
    })
  })

  it("builds and parses the challenge family and history", () => {
    expect(buildHash({ id: "session-challenge" })).toBe("#/session/challenge")
    expect(parseHash("#/session/challenge")).toEqual({
      id: "session-challenge",
    })

    expect(buildHash({ id: "session-challenge-run" })).toBe(
      "#/session/challenge/run",
    )
    expect(parseHash("#/session/challenge/run")).toEqual({
      id: "session-challenge-run",
    })

    expect(buildHash({ id: "session-challenge-summary" })).toBe(
      "#/session/challenge/summary",
    )
    expect(parseHash("#/session/challenge/summary")).toEqual({
      id: "session-challenge-summary",
    })

    expect(parentOf({ id: "session-challenge" })).toEqual({
      id: "session-hub",
    })
    expect(parentOf({ id: "session-challenge-run" })).toEqual({
      id: "session-challenge",
    })
    expect(parentOf({ id: "session-challenge-summary" })).toEqual({
      id: "session-challenge",
    })

    expect(parseHash("#/challenges")).toEqual({
      id: "settings",
      tab: "challenges",
    })
  })

  it("carries the settings origin through the topic picker", () => {
    expect(buildHash({ id: "topics", from: "settings" })).toBe(
      "#/topics?from=settings",
    )
    expect(parseHash("#/topics?from=settings")).toEqual({
      id: "topics",
      from: "settings",
    })
    expect(parentOf({ id: "topics", from: "settings" })).toEqual({
      id: "settings",
      tab: "user",
    })
  })

  it("keeps the first-run topic picker returning home", () => {
    expect(buildHash({ id: "topics" })).toBe("#/topics")
    expect(parseHash("#/topics")).toEqual({ id: "topics" })
    expect(parentOf({ id: "topics" })).toEqual({ id: "home" })
  })

  it("accepts a single trailing slash on known paths", () => {
    expect(parseHash("#/home/")).toEqual({ id: "home" })
    expect(parseHash("#/session/intro/")).toEqual({ id: "session-intro" })
    expect(parseHash("#/words/")).toEqual({ id: "words", tab: "collection" })
  })

  it("falls back on unknown or malformed hashes", () => {
    const malformed = [
      "",
      "#",
      "#/",
      "#/nope",
      "#/home/extra",
      "#/session/extra",
      "#/words?tab=bogus",
      "#/words/%20",
      "home",
      "#/Home",
    ]

    for (const hash of malformed) {
      expect(parseHash(hash), hash).toBeNull()
    }
  })

  it("ignores unrelated query parameters", () => {
    expect(parseHash("#/home?from=install")).toEqual({ id: "home" })
    expect(parseHash("#/words?tab=wordbook&scroll=12")).toEqual({
      id: "words",
      tab: "wordbook",
    })
  })
})
