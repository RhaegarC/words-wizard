import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import { CATALOG } from "../../i18n/catalog"
import { createTranslator } from "../../i18n/messages"

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

describe("Feature 80 shop inventory stock display", () => {
  it("renders remaining stock in the child Shop card footer only for positive stock", () => {
    const shop = read("src/page/screens/ShopScreen.tsx")
    const shopTabStart = shop.indexOf("state.items.map")
    const warehouseTabStart = shop.indexOf("state.cards.map")

    expect(shopTabStart).toBeGreaterThan(-1)
    expect(warehouseTabStart).toBeGreaterThan(shopTabStart)

    const shopTab = shop.slice(shopTabStart, warehouseTabStart)
    const stockBranch = shopTab.match(
      /\{item\.stock > 0 \? \(([\s\S]*?)\) : null\}/,
    )

    expect(stockBranch).not.toBeNull()
    expect(stockBranch?.[1]).toContain('t("shop.stockLeft"')
    expect(stockBranch?.[1]).toContain('t("shop.stockLeftLabel"')
    expect(stockBranch?.[1]).toContain("count: item.stock")
    expect(stockBranch?.[1]).toContain("title: text.title")
    expect(stockBranch?.[1]).toContain('aria-hidden="true"')
    expect(stockBranch?.[1]).toContain('className="sr-only"')
    expect(shopTab).toContain('t("shop.soldOut")')
    expect(shopTab).toContain("disabled={block !== null || busy !== null}")
  })

  it("renders localized stock labels and accessible title context in both locales", () => {
    const en = createTranslator("en", CATALOG.en, CATALOG.en)
    const zh = createTranslator("zh", CATALOG.zh, CATALOG.en)

    expect(en("shop.stockLeft", { count: 1 })).toBe("1 left")
    expect(en("shop.stockLeft", { count: 12 })).toBe("12 left")
    expect(zh("shop.stockLeft", { count: 1 })).toBe("剩 1 个")
    expect(zh("shop.stockLeft", { count: 12 })).toBe("剩 12 个")

    expect(
      en("shop.stockLeftLabel", { title: "Gift Card", count: 12 }),
    ).toBe("Gift Card: 12 left")
    expect(
      zh("shop.stockLeftLabel", { title: "礼物卡", count: 12 }),
    ).toBe("礼物卡：剩 12 个")
  })
})
