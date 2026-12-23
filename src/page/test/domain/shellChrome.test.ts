import { describe, expect, it } from "vitest"

import {
  hidesProfileChip,
  isCompactPracticeRoute,
} from "../../shell/chrome"

describe("shell chrome", () => {
  it("hides the profile chip on Home, the four main pages and dictation detail", () => {
    for (const routeId of [
      "home",
      "session-hub",
      "words",
      "shop",
      "character",
      "settings",
      "dictation-detail",
    ] as const) {
      expect(hidesProfileChip(routeId), routeId).toBe(true)
    }
  })

  it("keeps the profile chip on session, detail and secondary routes", () => {
    for (const routeId of [
      "session",
      "session-intro",
      "session-exercise",
      "word-detail",
      "topics",
      "session-exam",
      "session-exam-part",
      "session-challenge-run",
    ] as const) {
      expect(hidesProfileChip(routeId), routeId).toBe(false)
    }
  })
})

describe("compact practice layout", () => {
  it("marks the exercise routes that use the short-landscape layout", () => {
    for (const routeId of [
      "session-exercise",
      "session-free-exercise",
      "review-exercise",
      "session-challenge-run",
      "session-exam-part",
    ] as const) {
      expect(isCompactPracticeRoute(routeId), routeId).toBe(true)
    }
  })

  it("leaves landings, summaries, dictation and other routes on the default layout", () => {
    for (const routeId of [
      "home",
      "session",
      "session-intro",
      "session-summary",
      "session-free",
      "session-exam",
      "session-challenge",
      "session-dictation-run",
      "settings",
    ] as const) {
      expect(isCompactPracticeRoute(routeId), routeId).toBe(false)
    }
  })
})
