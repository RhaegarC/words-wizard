import { describe, expect, it } from "vitest"

import {
  buddyFeedAmount,
  buddyGrowth,
  buddyNextStageTarget,
  collectionBuddies,
  findCurrentBuddy,
  groupOwnedBuddies,
  isBuddyLegendary,
} from "../buddy"
import type { BuddyRecord } from "../types"

const AVATARS = ["alex", "cody", "creeper", "malenia", "may", "radahn", "steve", "warden"]

function buddy(overrides: Partial<BuddyRecord> = {}): BuddyRecord {
  return {
    id: "buddy-1",
    avatarId: "alex",
    name: "Luma",
    fedXp: 0,
    createdAt: 1_000,
    legendaryAt: null,
    ...overrides,
  }
}

describe("buddy stage targets", () => {
  it("maps fed XP to the next stage threshold", () => {
    expect(buddyNextStageTarget(0)).toBe(50)
    expect(buddyNextStageTarget(49)).toBe(50)
    expect(buddyNextStageTarget(50)).toBe(300)
    expect(buddyNextStageTarget(300)).toBe(900)
    expect(buddyNextStageTarget(900)).toBe(2_000)
    expect(buddyNextStageTarget(2_000)).toBeNull()
    expect(isBuddyLegendary(2_000)).toBe(true)
    expect(isBuddyLegendary(1_999)).toBe(false)
  })

  it("reports growth progress with the Legendary bar full", () => {
    expect(buddyGrowth(200)).toMatchObject({
      stage: "hatchling",
      target: 300,
      legendary: false,
    })
    expect(buddyGrowth(500)).toMatchObject({
      stage: "juvenile",
      target: 900,
      legendary: false,
    })
    expect(buddyGrowth(900)).toMatchObject({
      stage: "adult",
      target: 2_000,
      legendary: false,
    })
    expect(buddyGrowth(2_400)).toMatchObject({
      stage: "legendary",
      target: 2_000,
      legendary: true,
    })
  })
})

describe("buddy feeding", () => {
  it("caps one click at the current stage target and the wallet", () => {
    expect(buddyFeedAmount(500, 1_000)).toBe(400)
    expect(buddyFeedAmount(500, 150)).toBe(150)
    expect(buddyFeedAmount(0, 0)).toBe(0)
    expect(buddyFeedAmount(0, 50)).toBe(50)
    expect(buddyFeedAmount(900, 500)).toBe(500)
    expect(buddyFeedAmount(1_999, 3_000)).toBe(1)
  })

  it("never feeds at Legendary or with an empty wallet", () => {
    expect(buddyFeedAmount(2_000, 5_000)).toBe(0)
    expect(buddyFeedAmount(2_500, 5_000)).toBe(0)
    expect(buddyFeedAmount(100, 0)).toBe(0)
  })
})

describe("buddy collection and grouping", () => {
  it("keeps only Legendary buddies in the collection helper", () => {
    const rows = [
      buddy({ id: "b1", avatarId: "alex", fedXp: 2_000, legendaryAt: 5_000 }),
      buddy({ id: "b2", avatarId: "cody", fedXp: 300 }),
      buddy({ id: "b3", avatarId: "may", fedXp: 0 }),
    ]

    expect(collectionBuddies(rows).map((row) => row.avatarId)).toEqual(["alex"])
  })

  it("groups all owned instances by avatar in catalogue order with counts", () => {
    const rows = [
      buddy({ id: "b1", avatarId: "may", fedXp: 0 }),
      buddy({ id: "b2", avatarId: "alex", fedXp: 2_000 }),
      buddy({ id: "b3", avatarId: "alex", fedXp: 10 }),
      buddy({ id: "b4", avatarId: "alex", fedXp: 300 }),
      buddy({ id: "b5", avatarId: "gone", fedXp: 0 }),
    ]

    expect(groupOwnedBuddies(rows, AVATARS)).toEqual([
      { avatarId: "alex", count: 3 },
      { avatarId: "may", count: 1 },
      { avatarId: "gone", count: 1 },
    ])
  })

  it("finds the current instance by id with an avatar fallback", () => {
    const first = buddy({ id: "b1", avatarId: "alex", fedXp: 0 })
    const second = buddy({ id: "b2", avatarId: "alex", fedXp: 900 })

    expect(findCurrentBuddy([first, second], "b2", "alex")).toBe(second)
    expect(findCurrentBuddy([first, second], null, "alex")).toBe(first)
    expect(findCurrentBuddy([first], null, "cody")).toBeUndefined()
  })
})
