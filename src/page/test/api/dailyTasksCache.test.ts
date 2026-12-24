import { beforeEach, describe, expect, it } from "vitest"

import type { DailyTasks } from "@shared/dailyTasks"

import {
  clearDailyTasksCache,
  readDailyTasksCache,
  writeDailyTasksCache,
} from "../../api/dailyTasksCache"

const MORNING = Date.parse("2026-10-30T03:00:00Z")
const NEXT_UTC8_DAY = Date.parse("2026-10-30T16:00:00Z")

function tasks(overrides: Partial<DailyTasks> = {}): DailyTasks {
  return {
    day: "2026-10-30",
    newWords: true,
    dictation: false,
    challenge: false,
    completedCount: 1,
    done: false,
    noNewWords: false,
    ...overrides,
  }
}

beforeEach(() => {
  clearDailyTasksCache()
})

describe("daily tasks cache", () => {
  it("misses before write and hits after, keyed by identity, UTC+8 day and value", () => {
    expect(readDailyTasksCache("oid-1", MORNING)).toBeNull()

    const value = tasks()
    writeDailyTasksCache("oid-1", MORNING, value)

    expect(readDailyTasksCache("oid-1", MORNING)).toEqual(value)
    expect(readDailyTasksCache("oid-2", MORNING)).toBeNull()
    expect(readDailyTasksCache("oid-1", NEXT_UTC8_DAY)).toBeNull()
  })

  it("uses UTC+8 midnight as the day boundary", () => {
    const before = Date.parse("2026-10-30T15:59:59.999Z")
    const after = Date.parse("2026-10-30T16:00:00.000Z")
    const value = tasks({ day: "2026-10-30" })

    writeDailyTasksCache("oid-1", before, value)

    expect(readDailyTasksCache("oid-1", before)).toEqual(value)
    expect(readDailyTasksCache("oid-1", after)).toBeNull()
  })

  it("clears one identity or the whole cache", () => {
    writeDailyTasksCache("oid-1", MORNING, tasks())
    writeDailyTasksCache("oid-2", MORNING, tasks({ completedCount: 2 }))

    clearDailyTasksCache("oid-1")

    expect(readDailyTasksCache("oid-1", MORNING)).toBeNull()
    expect(readDailyTasksCache("oid-2", MORNING)).not.toBeNull()

    clearDailyTasksCache()
    expect(readDailyTasksCache("oid-2", MORNING)).toBeNull()
  })
})
