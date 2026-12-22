import { describe, expect, it } from "vitest"

import {
  activeBuddies,
  buddyDisplayName,
  buddyIdFor,
  hasAllStages,
  parseBuddyCreate,
  parseBuddyOrder,
  parseBuddyPatch,
  type AdminBuddy,
} from "../buddies"
import { STAGE_IDS, type StageId } from "../types"

function stages(): Record<StageId, string> {
  return Object.fromEntries(
    STAGE_IDS.map((stage) => [stage, `buddy-images/nova/${stage}/one.png`]),
  ) as Record<StageId, string>
}

function buddy(overrides: Partial<AdminBuddy> = {}): AdminBuddy {
  return {
    id: "nova",
    name: "Nova",
    nameZh: "诺娃",
    color: "#7059dc",
    pale: "#eeeafd",
    sortOrder: 1,
    archivedAt: null,
    stages: stages(),
    ...overrides,
  }
}

const CREATE = {
  name: "Nova",
  nameZh: "诺娃",
  color: "#7059dc",
  pale: "#eeeafd",
}

describe("buddy payload validation", () => {
  it("parses and trims a complete create body", () => {
    expect(
      parseBuddyCreate({
        ...CREATE,
        name: "  Nova  ",
        nameZh: "  诺娃  ",
      }),
    ).toEqual({
      ok: true,
      value: CREATE,
    })
  })

  it("requires both names, valid hex colours and no unknown fields", () => {
    for (const field of ["name", "nameZh"] as const) {
      for (const bad of ["", "   ", 3, undefined]) {
        expect(parseBuddyCreate({ ...CREATE, [field]: bad }).ok, field).toBe(false)
      }
    }

    for (const field of ["color", "pale"] as const) {
      for (const bad of ["", "purple", "#fff", "#12345", "#1234567", 4]) {
        expect(parseBuddyCreate({ ...CREATE, [field]: bad }).ok, String(bad)).toBe(
          false,
        )
      }
    }

    expect(parseBuddyCreate({ ...CREATE, id: "client" }).ok).toBe(false)
    expect(parseBuddyCreate({ ...CREATE, name: "a".repeat(41) }).ok).toBe(false)
    expect(parseBuddyCreate(null).ok).toBe(false)
  })

  it("parses partial patches and refuses empty or malformed patches", () => {
    expect(parseBuddyPatch({ nameZh: "新名字", color: "#123ABC" })).toEqual({
      ok: true,
      value: { nameZh: "新名字", color: "#123ABC" },
    })
    expect(parseBuddyPatch({})).toEqual({ ok: false, issues: ["empty-patch"] })
    expect(parseBuddyPatch({ name: " " }).ok).toBe(false)
    expect(parseBuddyPatch({ pale: "nope" }).ok).toBe(false)
    expect(parseBuddyPatch({ sortOrder: 2 }).ok).toBe(false)
    expect(parseBuddyPatch([]).ok).toBe(false)
  })

  it("parses an order of unique non-empty ids", () => {
    expect(parseBuddyOrder({ ids: ["cody", "alex"] })).toEqual({
      ok: true,
      value: { ids: ["cody", "alex"] },
    })
    for (const body of [
      {},
      { ids: [] },
      { ids: ["alex", "alex"] },
      { ids: ["alex", ""] },
      { ids: [3] },
      { ids: ["alex"], extra: true },
      null,
    ]) {
      expect(parseBuddyOrder(body).ok, JSON.stringify(body)).toBe(false)
    }
  })
})

describe("buddy ids and catalogue helpers", () => {
  it("derives a slug id with collision suffixes and a non-Latin fallback", () => {
    expect(buddyIdFor("Nova", new Set())).toBe("nova")
    expect(buddyIdFor("Nova", new Set(["nova"]))).toBe("nova-2")
    expect(buddyIdFor("Nova", new Set(["nova", "nova-2"]))).toBe("nova-3")
    expect(buddyIdFor("诺娃", new Set())).toBe("buddy-1")
    expect(buddyIdFor("诺娃", new Set(["buddy-1"]))).toBe("buddy-2")
  })

  it("checks all five stages are non-empty", () => {
    expect(hasAllStages(stages())).toBe(true)
    const missing: Partial<Record<StageId, string>> = stages()
    delete missing.adult
    expect(hasAllStages(missing)).toBe(false)
    expect(hasAllStages({ ...stages(), egg: "  " })).toBe(false)
  })

  it("filters active buddies and preserves the input order", () => {
    const rows = [
      buddy({ id: "one", sortOrder: 1 }),
      buddy({ id: "archived", sortOrder: 2, archivedAt: 10 }),
      buddy({ id: "two", sortOrder: 3 }),
    ]
    expect(activeBuddies(rows).map((entry) => entry.id)).toEqual(["one", "two"])
  })

  it("resolves the localized catalogue name with a fallback", () => {
    expect(buddyDisplayName(buddy(), "en")).toBe("Nova")
    expect(buddyDisplayName(buddy(), "zh")).toBe("诺娃")
    expect(buddyDisplayName(buddy({ nameZh: "  " }), "zh")).toBe("Nova")
    expect(buddyDisplayName(buddy({ name: " ", nameZh: "  " }), "en")).toBe(
      "nova",
    )
  })
})
