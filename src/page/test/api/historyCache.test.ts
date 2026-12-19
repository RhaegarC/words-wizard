import { beforeEach, describe, expect, it } from "vitest"

import {
  appendHistoryCache,
  clearHistoryCache,
  readHistoryCache,
  writeHistoryCache,
} from "../../api/historyCache"

type Item = { id: string }

beforeEach(() => {
  clearHistoryCache()
})

describe("history cache", () => {
  it("misses before a list is cached and hits after, keyed by kind and identity", () => {
    expect(readHistoryCache<Item>("dictations", "oid-1")).toBeNull()

    const state = { items: [{ id: "d-1" }], nextCursor: "next" }
    writeHistoryCache("dictations", "oid-1", state)

    expect(readHistoryCache<Item>("dictations", "oid-1")).toEqual(state)
    expect(readHistoryCache<Item>("challenges", "oid-1")).toBeNull()
    expect(readHistoryCache<Item>("dictations", "oid-2")).toBeNull()
  })

  it("appends a loaded page to the cached items and replaces the cursor", () => {
    writeHistoryCache<Item>("challenges", "oid-1", {
      items: [{ id: "c-1" }],
      nextCursor: "next",
    })

    const next = appendHistoryCache<Item>("challenges", "oid-1", {
      items: [{ id: "c-2" }, { id: "c-3" }],
      nextCursor: null,
    })

    expect(next).toEqual({
      items: [{ id: "c-1" }, { id: "c-2" }, { id: "c-3" }],
      nextCursor: null,
    })
    expect(readHistoryCache<Item>("challenges", "oid-1")).toEqual(next)
  })

  it("clears one identity, one kind, or everything", () => {
    writeHistoryCache<Item>("dictations", "oid-1", {
      items: [{ id: "d-1" }],
      nextCursor: null,
    })
    writeHistoryCache<Item>("dictations", "oid-2", {
      items: [{ id: "d-2" }],
      nextCursor: null,
    })
    writeHistoryCache<Item>("challenges", "oid-1", {
      items: [{ id: "c-1" }],
      nextCursor: null,
    })
    writeHistoryCache<Item>("challenges", "oid-2", {
      items: [{ id: "c-2" }],
      nextCursor: null,
    })

    clearHistoryCache("dictations", "oid-1")
    expect(readHistoryCache("dictations", "oid-1")).toBeNull()
    expect(readHistoryCache("dictations", "oid-2")).not.toBeNull()
    expect(readHistoryCache("challenges", "oid-1")).not.toBeNull()

    clearHistoryCache("challenges")
    expect(readHistoryCache("challenges", "oid-1")).toBeNull()
    expect(readHistoryCache("challenges", "oid-2")).toBeNull()
    expect(readHistoryCache("dictations", "oid-2")).not.toBeNull()

    clearHistoryCache()
    expect(readHistoryCache("dictations", "oid-2")).toBeNull()
  })

  it("starts a fresh entry when appending without cached state", () => {
    const next = appendHistoryCache<Item>("dictations", "oid-1", {
      items: [{ id: "d-1" }],
      nextCursor: "next",
    })

    expect(next).toEqual({ items: [{ id: "d-1" }], nextCursor: "next" })
    expect(readHistoryCache<Item>("dictations", "oid-1")).toEqual(next)
  })
})
