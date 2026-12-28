import type { Locale } from "./types"

/** Feature 81: built-in system items share the shop catalogue with custom cards. */
export const SHOP_ITEM_KINDS = [
  "card",
  "double_xp",
  "double_coin",
  "streak_freeze",
  "buddy_egg",
] as const

export type ShopItemKind = (typeof SHOP_ITEM_KINDS)[number]

export const SYSTEM_ITEM_KINDS = [
  "double_xp",
  "double_coin",
  "streak_freeze",
  "buddy_egg",
] as const

export type SystemItemKind = (typeof SYSTEM_ITEM_KINDS)[number]

export function isSystemItemKind(kind: ShopItemKind): kind is SystemItemKind {
  return kind !== "card"
}

/** Stable ids for the three global system items. */
export const GLOBAL_SYSTEM_ITEM_IDS: Readonly<
  Record<Exclude<SystemItemKind, "buddy_egg">, string>
> = {
  double_xp: "system-double-xp",
  double_coin: "system-double-coin",
  streak_freeze: "system-streak-freeze",
}

export function buddyEggItemId(avatarId: string): string {
  return `egg-${avatarId}`
}

export interface SystemItemCopy {
  readonly titleEn: string
  readonly titleZh: string
  readonly descriptionEn: string
  readonly descriptionZh: string
}

const GLOBAL_COPY: Record<
  Exclude<SystemItemKind, "buddy_egg">,
  SystemItemCopy
> = {
  double_xp: {
    titleEn: "Double XP",
    titleZh: "双倍经验",
    descriptionEn: "Double XP for 7 days.",
    descriptionZh: "7 天内获得双倍经验。",
  },
  double_coin: {
    titleEn: "Double Coins",
    titleZh: "双倍金币",
    descriptionEn: "Double coins for 7 days.",
    descriptionZh: "7 天内获得双倍金币。",
  },
  streak_freeze: {
    titleEn: "Streak Freeze",
    titleZh: "连胜冻结",
    descriptionEn: "Repair one missed day of your streak.",
    descriptionZh: "修复连续学习中断的一天。",
  },
}

export function buddyEggCopy(
  avatar: { name: string; nameZh: string } | undefined,
): SystemItemCopy {
  const name = avatar?.name.trim() || "Buddy"
  const nameZh = avatar?.nameZh.trim() || name

  return {
    titleEn: `${name} Egg`,
    titleZh: `${nameZh} 蛋`,
    descriptionEn: `Hatch a new ${name} buddy.`,
    descriptionZh: `孵化一只新的${nameZh}伙伴。`,
  }
}

export function systemItemCopy(
  kind: ShopItemKind,
  avatar?: { name: string; nameZh: string },
): SystemItemCopy {
  if (kind === "buddy_egg") return buddyEggCopy(avatar)
  if (kind === "card") {
    return {
      titleEn: "",
      titleZh: "",
      descriptionEn: "",
      descriptionZh: "",
    }
  }

  return GLOBAL_COPY[kind]
}

export function systemItemLocaleCopy(
  kind: ShopItemKind,
  avatar: { name: string; nameZh: string } | undefined,
  locale: Locale,
): { title: string; description: string } {
  const copy = systemItemCopy(kind, avatar)

  return locale === "zh"
    ? { title: copy.titleZh, description: copy.descriptionZh }
    : { title: copy.titleEn, description: copy.descriptionEn }
}

export function systemItemEmoji(kind: ShopItemKind): string {
  switch (kind) {
    case "double_xp":
      return "⚡"
    case "double_coin":
      return "🪙"
    case "streak_freeze":
      return "❄️"
    case "buddy_egg":
      return "🥚"
    case "card":
      return "🎁"
  }
}

export const SHOP_ITEM_KIND_LABELS: Readonly<Record<ShopItemKind, string>> = {
  card: "Card",
  double_xp: "Double XP",
  double_coin: "Double Coins",
  streak_freeze: "Streak Freeze",
  buddy_egg: "Buddy Egg",
}

export function shopItemKindLabel(kind: ShopItemKind): string {
  return SHOP_ITEM_KIND_LABELS[kind]
}
