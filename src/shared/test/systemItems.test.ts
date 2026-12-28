import { describe, expect, it } from "vitest"

import {
  buddyEggCopy,
  buddyEggItemId,
  GLOBAL_SYSTEM_ITEM_IDS,
  isSystemItemKind,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_KIND_LABELS,
  systemItemCopy,
  systemItemEmoji,
  systemItemLocaleCopy,
} from "../systemItems"

describe("system items", () => {
  it("recognises the built-in kinds and stable ids", () => {
    for (const kind of ["double_xp", "double_coin", "streak_freeze", "buddy_egg"] as const) {
      expect(isSystemItemKind(kind)).toBe(true)
    }
    expect(isSystemItemKind("card")).toBe(false)
    expect(SHOP_ITEM_KINDS).toEqual([
      "card",
      "double_xp",
      "double_coin",
      "streak_freeze",
      "buddy_egg",
    ])
    expect(GLOBAL_SYSTEM_ITEM_IDS).toEqual({
      double_xp: "system-double-xp",
      double_coin: "system-double-coin",
      streak_freeze: "system-streak-freeze",
    })
    expect(buddyEggItemId("alex")).toBe("egg-alex")
  })

  it("carries the fixed bilingual system copy and kind labels", () => {
    expect(systemItemCopy("double_xp")).toEqual({
      titleEn: "Double XP",
      titleZh: "双倍经验",
      descriptionEn: "Double XP for 7 days.",
      descriptionZh: "7 天内获得双倍经验。",
    })
    expect(systemItemCopy("double_coin").titleZh).toBe("双倍金币")
    expect(systemItemCopy("streak_freeze").titleZh).toBe("连胜冻结")
    expect(
      systemItemLocaleCopy(
        "streak_freeze",
        undefined,
        "en",
      ),
    ).toEqual({
      title: "Streak Freeze",
      description: "Repair one missed day of your streak.",
    })
    expect(systemItemLocaleCopy("streak_freeze", undefined, "zh").title).toBe(
      "连胜冻结",
    )
    expect(SHOP_ITEM_KIND_LABELS.card).toBe("Card")
    expect(SHOP_ITEM_KIND_LABELS.buddy_egg).toBe("Buddy Egg")
  })

  it("derives buddy egg copy and default emoji marks", () => {
    expect(buddyEggCopy({ name: "Alex", nameZh: "Alex" })).toEqual({
      titleEn: "Alex Egg",
      titleZh: "Alex 蛋",
      descriptionEn: "Hatch a new Alex buddy.",
      descriptionZh: "孵化一只新的Alex伙伴。",
    })
    expect(systemItemCopy("buddy_egg", { name: "May", nameZh: "小梅" }).titleEn).toBe(
      "May Egg",
    )
    expect(systemItemEmoji("double_xp")).toBe("⚡")
    expect(systemItemEmoji("double_coin")).toBe("🪙")
    expect(systemItemEmoji("streak_freeze")).toBe("❄️")
    expect(systemItemEmoji("buddy_egg")).toBe("🥚")
    expect(systemItemEmoji("card")).toBe("🎁")
  })
})
