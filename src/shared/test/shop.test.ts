import { describe, expect, it } from "vitest"

import {
  ownedCardAvailable,
  parseShopItemCreate,
  parseShopItemPatch,
  parseShopPurchase,
  purchaseBlockReason,
  shopItemIdFor,
  type ShopItem,
} from "../shop"

const ITEM = {
  titleEn: "No Homework Today",
  titleZh: "今天免作业",
  descriptionEn: "Skip homework for one day.",
  descriptionZh: "一天不用写作业。",
  priceCoins: 10,
  stock: 3,
  active: false,
}

describe("shop item input", () => {
  it("parses a complete create body with trimmed text and defaults inactive", () => {
    expect(
      parseShopItemCreate({
        ...ITEM,
        titleEn: "  No Homework Today  ",
        active: undefined,
      }),
    ).toEqual({
      ok: true,
      value: {
        ...ITEM,
        titleEn: "No Homework Today",
        active: false,
      },
    })

    expect(parseShopItemCreate({ ...ITEM, active: true })).toEqual({
      ok: true,
      value: { ...ITEM, active: true },
    })
  })

  it("accepts decimal coin prices with up to two decimals and integer stock", () => {
    for (const priceCoins of [0, 0.01, 1.5, 2.75, "1.50"]) {
      expect(
        parseShopItemCreate({ ...ITEM, priceCoins, stock: 0 }).ok,
        String(priceCoins),
      ).toBe(true)
    }

    for (const bad of [-1, 1.234, "1.234", NaN, 1_000_000.01, "abc"]) {
      expect(
        parseShopItemCreate({ ...ITEM, priceCoins: bad }).ok,
        `price:${String(bad)}`,
      ).toBe(false)
    }
    for (const bad of [-1, 1.5, "5", NaN]) {
      expect(
        parseShopItemCreate({ ...ITEM, stock: bad }).ok,
        `stock:${String(bad)}`,
      ).toBe(false)
    }
  })

  it("rejects missing bilingual fields, overlong text, unknown fields and wrong types", () => {
    for (const field of [
      "titleEn",
      "titleZh",
      "descriptionEn",
      "descriptionZh",
    ]) {
      for (const bad of ["", "   ", 4]) {
        const parsed = parseShopItemCreate({ ...ITEM, [field]: bad })
        expect(parsed.ok, field).toBe(false)
      }
    }

    expect(
      parseShopItemCreate({ ...ITEM, titleEn: "a".repeat(81) }).ok,
    ).toBe(false)
    expect(
      parseShopItemCreate({ ...ITEM, descriptionZh: "字".repeat(241) }).ok,
    ).toBe(false)
    expect(parseShopItemCreate({ ...ITEM, id: "client" }).ok).toBe(false)
    expect(parseShopItemCreate({ ...ITEM, active: "yes" }).ok).toBe(false)
    expect(parseShopItemCreate([]).ok).toBe(false)
  })

  it("parses partial patches and rejects empty or malformed ones", () => {
    expect(parseShopItemPatch({ stock: 0, active: true })).toEqual({
      ok: true,
      value: { stock: 0, active: true },
    })
    expect(parseShopItemPatch({})).toEqual({
      ok: false,
      issues: ["empty-patch"],
    })
    expect(parseShopItemPatch({ priceCoins: 1.5 })).toEqual({
      ok: true,
      value: { priceCoins: 1.5 },
    })
    expect(parseShopItemPatch({ priceCoins: -2 }).ok).toBe(false)
    expect(parseShopItemPatch({ priceCoins: 1.234 }).ok).toBe(false)
    expect(parseShopItemPatch({ titleEn: " " }).ok).toBe(false)
    expect(parseShopItemPatch({ nope: 1 }).ok).toBe(false)
  })

  it("parses a purchase body containing only a non-empty itemId", () => {
    expect(parseShopPurchase({ itemId: "  card-1 " })).toEqual({
      ok: true,
      value: { itemId: "card-1" },
    })
    for (const body of [{}, { itemId: "" }, { itemId: 4 }, { itemId: "x", qty: 2 }, null]) {
      expect(parseShopPurchase(body).ok, JSON.stringify(body)).toBe(false)
    }
  })
})

describe("shop purchase rules", () => {
  const base: Pick<ShopItem, "active" | "stock" | "priceCoins"> = {
    active: true,
    stock: 1,
    priceCoins: 10,
  }

  it("allows an active in-stock item when the child has exact or more coins", () => {
    expect(purchaseBlockReason(base, 10)).toBeNull()
    expect(purchaseBlockReason(base, 99)).toBeNull()
    expect(purchaseBlockReason({ ...base, priceCoins: 0 }, 0)).toBeNull()
  })

  it("reports inactive, sold-out and insufficient-coins states in that order", () => {
    expect(purchaseBlockReason({ ...base, active: false }, 100)).toBe("inactive")
    expect(purchaseBlockReason({ ...base, stock: 0 }, 100)).toBe("sold-out")
    expect(purchaseBlockReason({ ...base, stock: 0, active: false }, 100)).toBe(
      "inactive",
    )
    expect(purchaseBlockReason(base, 9)).toBe("insufficient-coins")
  })

  it("compares fractional prices and balances in exact cents", () => {
    const item = { ...base, priceCoins: 1.5 }
    expect(purchaseBlockReason(item, 1.49)).toBe("insufficient-coins")
    expect(purchaseBlockReason(item, 1.5)).toBeNull()
    expect(purchaseBlockReason(item, 2.75)).toBeNull()
    expect(purchaseBlockReason({ ...item, priceCoins: 0.01 }, 0.01)).toBeNull()
    expect(purchaseBlockReason({ ...item, priceCoins: 0.01 }, 0)).toBe(
      "insufficient-coins",
    )
    expect(purchaseBlockReason({ ...base, priceCoins: 0.01 }, 1_000_000.01)).toBeNull()
    expect(purchaseBlockReason(base, 1_000_000.01)).toBeNull()
  })

  it("knows whether an owned card can still be used", () => {
    expect(ownedCardAvailable({ usedAt: null })).toBe(true)
    expect(ownedCardAvailable({ usedAt: 0 })).toBe(false)
    expect(ownedCardAvailable({ usedAt: 123 })).toBe(false)
  })
})

describe("shop item ids", () => {
  it("derives a slug id and suffixes collisions without reusing ids", () => {
    expect(shopItemIdFor("No Homework Today", new Set())).toBe(
      "card-no-homework-today",
    )
    expect(
      shopItemIdFor("No Homework Today", new Set(["card-no-homework-today"])),
    ).toBe("card-no-homework-today-2")
    expect(
      shopItemIdFor("No Homework Today", new Set(["card-no-homework-today", "card-no-homework-today-2"])),
    ).toBe("card-no-homework-today-3")
    expect(shopItemIdFor("今天免作业", new Set())).toMatch(/^card-\d+$/)
  })
})
