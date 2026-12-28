import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

type Dictionary = Record<string, string>

function locale(locale: "en" | "zh"): Dictionary {
  return JSON.parse(read(`src/page/i18n/locales/${locale}.json`)) as Dictionary
}

describe("feature 81 system items UI and copy", () => {
  it("carries kind, boost, egg and streak copy in both locales", () => {
    const en = locale("en")
    const zh = locale("zh")

    for (const key of [
      "shop.kind.card",
      "shop.kind.double_xp",
      "shop.kind.double_coin",
      "shop.kind.streak_freeze",
      "shop.kind.buddy_egg",
      "shop.boostDoubleXp",
      "shop.boostDoubleCoin",
      "shop.boostStatus",
      "shop.boostActiveBlocked",
      "shop.boostActivated",
      "shop.boostUseError",
      "shop.eggHatched",
      "shop.eggUseError",
      "shop.streakRepaired",
      "shop.streakUseError",
      "shop.system.doubleXpName",
      "shop.system.doubleXpDescription",
      "shop.system.doubleCoinName",
      "shop.system.doubleCoinDescription",
      "shop.system.streakFreezeName",
      "shop.system.streakFreezeDescription",
      "shop.system.buddyEggName",
      "shop.system.buddyEggDescription",
      "home.boostDoubleXp",
      "home.boostDoubleCoin",
      "home.boostStatus",
    ]) {
      expect(en[key]?.trim(), `en:${key}`).toBeTruthy()
      expect(zh[key]?.trim(), `zh:${key}`).toBeTruthy()
    }
    expect(en["shop.boostDoubleXp"]).toBe("Double XP")
    expect(zh["shop.boostDoubleCoin"]).toBe("双倍金币")
    expect(en["shop.boostStatus"]).toContain("{boost}")
    expect(en["shop.boostStatus"]).toContain("{day}")
    expect(en["character.selectNewBuddy"]).toBeUndefined()
    expect(zh["character.selectNewBuddy"]).toBeUndefined()
  })

  it("shows active boosts, kind rendering and Use blocking on the child shop", () => {
    const shop = read("src/page/screens/ShopScreen.tsx")

    expect(shop).toContain("assetSrc(item.imageUrl)")
    expect(shop).toContain("systemItemEmoji(item.kind)")
    expect(shop).toContain("shopUseBlockReason(card, boostProfile, now)")
    expect(shop).toContain('t("shop.boostActiveBlocked")')
    expect(shop).toContain('t("shop.boostStatus"')
    expect(shop).toContain("boostExpiryDay(doubleXpUntil)")
    expect(shop).toContain("USE_NOTICE_KEYS[card.kind]")
    expect(shop).toContain("USE_ERROR_KEYS[card.kind]")
    expect(shop).toContain("onProfileUpdated({ ...profile, ...next.profile, id: profile.id })")
  })

  it("shows active boost indicators on Home", () => {
    const home = read("src/page/screens/HomeScreen.tsx")
    const sharedHome = read("src/shared/home.ts")

    expect(sharedHome).toContain("doubleXpUntil")
    expect(sharedHome).toContain("isDoubleXpActive")
    expect(home).toContain('className="home-boosts"')
    expect(home).toContain('t("home.boostStatus"')
    expect(home).toContain("boostExpiryDay(view.doubleXpUntil)")
  })

  it("groups My Buddy instances by avatar with counts and removes the free picker", () => {
    const character = read("src/page/screens/CharacterScreen.tsx")

    expect(character).toContain("groupOwnedBuddies")
    expect(character).toContain("buddy-count")
    expect(character).toContain("×{count}")
    expect(character).not.toContain("selectBuddy")
    expect(character).not.toContain("buddy-picker")
    expect(character).not.toContain("canSelectNewBuddy")
  })

  it("makes admin Shop form read-only for system copy and hides system create controls", () => {
    const form = read("src/portal/screens/ShopItemForm.tsx")

    expect(form).toContain("isSystem")
    expect(form).toContain("Built-in copy and effect are fixed.")
    expect(form).toContain("shopItemKindLabel(item.kind)")
    expect(form).toContain("System item saved.")
    expect(form).toContain("priceCoins: Number(values.priceCoins)")
    expect(form).not.toContain("deleteShopItem")

    const list = read("src/portal/screens/ShopItems.tsx")
    expect(list).toContain("shopItemKindLabel(item.kind)")
    expect(list).toContain("systemItemEmoji(item.kind)")
  })
})
