import { describe, expect, it } from "vitest"

import {
  buddyFeedAmount,
  buddyGrowth,
  buddyNextStageTarget,
  canSelectNewBuddy,
  collectionBuddies,
  isBuddyLegendary,
  uncollectedAvatarIds,
} from "../buddy"
import type { BuddyRecord } from "../types"

const AVATARS = ["alex", "cody", "creeper", "malenia", "may", "radahn", "steve", "warden"]

function buddy(overrides: Partial<BuddyRecord> = {}): BuddyRecord {
  return {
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

describe("buddy collection and selection", () => {
  it("keeps only Legendary buddies in the collection", () => {
    const rows = [
      buddy({ avatarId: "alex", fedXp: 2_000, legendaryAt: 5_000 }),
      buddy({ avatarId: "cody", fedXp: 300 }),
      buddy({ avatarId: "may", fedXp: 0 }),
    ]

    expect(collectionBuddies(rows).map((row) => row.avatarId)).toEqual(["alex"])
  })

  it("offers only avatars that have no buddy row", () => {
    const rows = [
      buddy({ avatarId: "alex", fedXp: 2_000, legendaryAt: 5_000 }),
      buddy({ avatarId: "cody", fedXp: 0 }),
    ]

    expect(uncollectedAvatarIds(AVATARS, rows)).toEqual([
      "creeper",
      "malenia",
      "may",
      "radahn",
      "steve",
      "warden",
    ])
  })

  it("unlocks selection only when current is Legendary and avatars remain", () => {
    const current = buddy({ avatarId: "alex", fedXp: 2_000, legendaryAt: 5_000 })

    expect(canSelectNewBuddy(current, [current], AVATARS)).toBe(true)
    expect(
      canSelectNewBuddy(buddy({ avatarId: "alex", fedXp: 1_999 }), [current], AVATARS),
    ).toBe(false)
    expect(canSelectNewBuddy(null, [], AVATARS)).toBe(false)
  })

  it("reports the collection complete once every avatar has a Legendary row", () => {
    const rows = AVATARS.map((avatarId, index) =>
      buddy({ avatarId, fedXp: 2_000, legendaryAt: 5_000 + index }),
    )
    const current = rows[0]

    expect(uncollectedAvatarIds(AVATARS, rows)).toEqual([])
    expect(canSelectNewBuddy(current, rows, AVATARS)).toBe(false)
  })
})
