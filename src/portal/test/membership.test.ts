import { describe, expect, it } from "vitest"

import {
  addMembers,
  isDirty,
  removeMember,
  topicAssignedWordIds,
} from "../membership"

/**
 * The pack-contents screen edits a working draft and commits the whole list.
 * These helpers are pure so the draft's rules are decidable without a DOM.
 */

describe("addMembers", () => {
  it("appends the new ids in the order they were chosen", () => {
    expect(addMembers(["w-a"], ["w-c", "w-b"])).toEqual(["w-a", "w-c", "w-b"])
  })

  it("ignores a word already in the draft and a repeated choice", () => {
    expect(addMembers(["w-a"], ["w-a", "w-b", "w-b"])).toEqual(["w-a", "w-b"])
  })

  it("does not mutate the draft it is given", () => {
    const draft = ["w-a"]

    addMembers(draft, ["w-b"])
    expect(draft).toEqual(["w-a"])
  })
})

describe("removeMember", () => {
  it("removes the word and keeps the rest in order", () => {
    expect(removeMember(["w-a", "w-b", "w-c"], "w-b")).toEqual(["w-a", "w-c"])
  })

  it("leaves the draft unchanged when the id is absent", () => {
    expect(removeMember(["w-a"], "w-z")).toEqual(["w-a"])
  })
})

describe("isDirty", () => {
  it("compares by order, not only by membership", () => {
    expect(isDirty(["w-a", "w-b"], ["w-a", "w-b"])).toBe(false)
    expect(isDirty(["w-b", "w-a"], ["w-a", "w-b"])).toBe(true)
    expect(isDirty(["w-a"], ["w-a", "w-b"])).toBe(true)
    expect(isDirty([], [])).toBe(false)
  })
})

const PACKS = [
  { id: "p-current", topicId: "t-a", archivedAt: null },
  { id: "p-sibling", topicId: "t-a", archivedAt: null },
  { id: "p-archived", topicId: "t-a", archivedAt: 1 },
  { id: "p-other-topic", topicId: "t-b", archivedAt: null },
] as const

const MEMBERSHIPS = [
  { packId: "p-current", wordIds: ["w-current"] },
  { packId: "p-sibling", wordIds: ["w-sibling"] },
  { packId: "p-archived", wordIds: ["w-archived"] },
  { packId: "p-other-topic", wordIds: ["w-other-topic"] },
] as const

describe("topicAssignedWordIds", () => {
  it("collects the words held by another live pack in the same topic", () => {
    expect([
      ...topicAssignedWordIds(PACKS, MEMBERSHIPS, "t-a", "p-current"),
    ]).toEqual(["w-sibling"])
  })

  it("never includes the pack being edited", () => {
    const assigned = topicAssignedWordIds(PACKS, MEMBERSHIPS, "t-a", "p-current")

    expect(assigned.has("w-current")).toBe(false)
  })

  it("ignores archived packs and packs of other topics", () => {
    const assigned = topicAssignedWordIds(PACKS, MEMBERSHIPS, "t-a", "p-current")

    expect(assigned.has("w-archived")).toBe(false)
    expect(assigned.has("w-other-topic")).toBe(false)
  })
})
