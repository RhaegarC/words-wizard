import type { DailyTasks } from "@shared/dailyTasks"
import { describe, expect, it } from "vitest"

import { dailyTaskRoute } from "../../domain/dailyTaskRoute"

function tasks(overrides: Partial<DailyTasks> = {}): DailyTasks {
  return {
    day: "2026-12-19",
    newWords: false,
    dictation: false,
    challenge: false,
    completedCount: 0,
    done: false,
    noNewWords: false,
    ...overrides,
  }
}

describe("daily task routes", () => {
  it("routes dictation and challenge to their existing screens", () => {
    expect(dailyTaskRoute("dictation", tasks(), 2)).toEqual({
      id: "session-dictation",
    })
    expect(dailyTaskRoute("challenge", tasks(), 2)).toEqual({
      id: "session-challenge",
    })
  })

  it("routes task 1 through taskOneRoute", () => {
    expect(dailyTaskRoute("newWords", tasks({ noNewWords: true }), 2)).toEqual({
      id: "session-free",
    })
    expect(dailyTaskRoute("newWords", tasks({ noNewWords: true }), 1)).toEqual({
      id: "session",
    })
    expect(dailyTaskRoute("newWords", tasks({ noNewWords: false }), 2)).toEqual({
      id: "session",
    })
  })

  it("falls back to the daily session while tasks are unknown", () => {
    expect(dailyTaskRoute("newWords", null, 2)).toEqual({ id: "session" })
  })
})
