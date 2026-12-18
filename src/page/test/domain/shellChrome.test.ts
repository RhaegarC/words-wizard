import { describe, expect, it } from "vitest"

import { hidesProfileChip } from "../../shell/chrome"

describe("shell chrome", () => {
  it("hides the profile chip on Home and the four main pages", () => {
    for (const routeId of [
      "home",
      "session-hub",
      "words",
      "character",
      "settings",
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
      "badges",
      "dictations",
      "dictation-detail",
      "challenges",
      "topics",
      "session-exam",
      "session-exam-part",
      "session-challenge-run",
    ] as const) {
      expect(hidesProfileChip(routeId), routeId).toBe(false)
    }
  })
})
