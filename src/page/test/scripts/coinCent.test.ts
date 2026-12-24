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

describe("Feature 79 coin cent UI boundaries", () => {
  it("formats Home, Shop and portal coin/price displays through the shared formatter", () => {
    const home = read("src/page/screens/HomeScreen.tsx")
    const shop = read("src/page/screens/ShopScreen.tsx")
    const portalForm = read("src/portal/screens/ShopItemForm.tsx")
    const portalList = read("src/portal/screens/ShopItems.tsx")

    expect(home).toContain("formatCoins(view.coins)")
    expect(shop).toContain("formatCoins(item.priceCoins)")
    expect(shop).toContain("formatCoins(coins)")
    expect(portalForm).toContain("formatCoins(loaded.priceCoins)")
    expect(portalList).toContain("formatCoins(item.priceCoins)")
  })

  it("uses a decimal coin price input in the admin shop form", () => {
    const portalForm = read("src/portal/screens/ShopItemForm.tsx")
    const priceStart = portalForm.indexOf('label="Price (coins)"')
    expect(priceStart).toBeGreaterThan(-1)
    const priceBlock = portalForm.slice(priceStart, priceStart + 600)

    expect(priceBlock).toContain('type="number"')
    expect(priceBlock).toContain("min={0}")
    expect(priceBlock).toContain("step={0.01}")
    expect(priceBlock).not.toContain("step={1}")
  })

  it("renders decimal prices and balances with localized coin labels", () => {
    const en = createTranslator("en", CATALOG.en, CATALOG.en)
    const zh = createTranslator("zh", CATALOG.zh, CATALOG.en)

    expect(en("shop.price", { amount: "1", count: 1 })).toBe("1 coin")
    expect(en("shop.price", { amount: "1.5", count: 1.5 })).toBe("1.5 coins")
    expect(en("shop.price", { amount: "2.75", count: 2.75 })).toBe(
      "2.75 coins",
    )
    expect(en("shop.coinsCount", { amount: "0.5", count: 0.5 })).toBe(
      "0.5 coins",
    )
    expect(
      en("shop.confirmBuy", {
        title: "Gift",
        amount: "1.5",
        count: 1.5,
      }),
    ).toBe("Buy Gift for 1.5 coins?")

    expect(zh("shop.price", { amount: "1", count: 1 })).toBe("1 金币")
    expect(zh("shop.price", { amount: "1.5", count: 1.5 })).toBe("1.5 金币")
    expect(zh("shop.price", { amount: "2.75", count: 2.75 })).toBe("2.75 金币")
    expect(
      zh("shop.confirmBuy", {
        title: "礼物",
        amount: "2.75",
        count: 2.75,
      }),
    ).toBe("花 2.75 金币购买“礼物”？")
  })
})
