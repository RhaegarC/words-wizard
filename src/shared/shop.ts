import { slugify } from "./adminWrite"
import {
  MAX_COIN_PRICE_COINS,
  centsToCoins,
  parseCoinAmountCents,
  parseCoinCents,
} from "./coins"
import type { ServerProfile } from "./me"
import type { ShopItemKind } from "./systemItems"
import type { Locale } from "./types"

/**
 * Feature 72/81 — the shop domain shared by the Worker, portal and child app.
 * Pure types/validation/state helpers only; nothing here reads storage.
 */

export const SHOP_ITEM_TITLE_MAX = 80
export const SHOP_ITEM_DESCRIPTION_MAX = 240
export const SHOP_ITEM_PRICE_MAX = MAX_COIN_PRICE_COINS
export const SHOP_ITEM_STOCK_MAX = 1_000_000

export interface ShopItem {
  id: string
  kind: ShopItemKind
  buddyAvatarId: string | null
  titleEn: string
  titleZh: string
  descriptionEn: string
  descriptionZh: string
  imageUrl: string | null
  priceCoins: number
  stock: number
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface OwnedCard {
  id: string
  itemId: string
  kind: ShopItemKind
  buddyAvatarId: string | null
  titleEn: string
  titleZh: string
  descriptionEn: string
  descriptionZh: string
  imageUrl: string | null
  priceCoins: number
  purchasedAt: number
  usedAt: number | null
}

export interface ShopState {
  coins: number
  items: readonly ShopItem[]
  cards: readonly OwnedCard[]
  /** Feature 81: snapshot after a purchase/Use so Home/Shop/Warehouse refresh together. */
  profile: ServerProfile
}

export interface ShopItemInput {
  titleEn: string
  titleZh: string
  descriptionEn: string
  descriptionZh: string
  priceCoins: number
  stock: number
  active: boolean
}

export type ShopItemPatch = Partial<ShopItemInput>

export type ShopInputIssue =
  | "invalid-payload"
  | "unknown-field"
  | "missing-field"
  | "too-long"
  | "invalid-price"
  | "invalid-stock"
  | "invalid-active"
  | "empty-patch"

export type ParsedShop<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly ShopInputIssue[] }

const CREATE_FIELDS = new Set([
  "titleEn",
  "titleZh",
  "descriptionEn",
  "descriptionZh",
  "priceCoins",
  "stock",
  "active",
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function addUnknownFields(
  body: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  issues: ShopInputIssue[],
): void {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) issues.push("unknown-field")
  }
}

function textField(
  body: Record<string, unknown>,
  key: "titleEn" | "titleZh" | "descriptionEn" | "descriptionZh",
  max: number,
  issues: ShopInputIssue[],
): string | undefined {
  const raw = body[key]

  if (typeof raw !== "string" || raw.trim() === "") {
    issues.push("missing-field")
    return undefined
  }

  const value = raw.trim()
  if ([...value].length > max) {
    issues.push("too-long")
    return undefined
  }

  return value
}

function nonNegativeInt(
  raw: unknown,
  max: number,
  issue: "invalid-price" | "invalid-stock",
  issues: ShopInputIssue[],
): number | undefined {
  if (
    typeof raw !== "number" ||
    !Number.isSafeInteger(raw) ||
    raw < 0 ||
    raw > max
  ) {
    issues.push(issue)
    return undefined
  }

  return raw
}

function priceField(
  raw: unknown,
  issues: ShopInputIssue[],
): number | undefined {
  const cents = parseCoinCents(raw)
  if (cents === null) {
    issues.push("invalid-price")
    return undefined
  }
  return centsToCoins(cents)
}

function activeField(
  raw: unknown,
  issues: ShopInputIssue[],
): boolean | undefined {
  if (raw === undefined) return undefined
  if (typeof raw !== "boolean") {
    issues.push("invalid-active")
    return undefined
  }
  return raw
}

export function parseShopItemCreate(
  body: unknown,
): ParsedShop<ShopItemInput> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }

  const issues: ShopInputIssue[] = []
  addUnknownFields(body, CREATE_FIELDS, issues)

  const titleEn = textField(body, "titleEn", SHOP_ITEM_TITLE_MAX, issues)
  const titleZh = textField(body, "titleZh", SHOP_ITEM_TITLE_MAX, issues)
  const descriptionEn = textField(
    body,
    "descriptionEn",
    SHOP_ITEM_DESCRIPTION_MAX,
    issues,
  )
  const descriptionZh = textField(
    body,
    "descriptionZh",
    SHOP_ITEM_DESCRIPTION_MAX,
    issues,
  )
  const priceCoins = priceField(body.priceCoins, issues)
  const stock = nonNegativeInt(
    body.stock,
    SHOP_ITEM_STOCK_MAX,
    "invalid-stock",
    issues,
  )
  const active = activeField(body.active, issues) ?? false

  if (issues.length > 0) return { ok: false, issues }

  return {
    ok: true,
    value: {
      titleEn: titleEn!,
      titleZh: titleZh!,
      descriptionEn: descriptionEn!,
      descriptionZh: descriptionZh!,
      priceCoins: priceCoins!,
      stock: stock!,
      active,
    },
  }
}

export function parseShopItemPatch(body: unknown): ParsedShop<ShopItemPatch> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }
  if (Object.keys(body).length === 0) {
    return { ok: false, issues: ["empty-patch"] }
  }

  const issues: ShopInputIssue[] = []
  addUnknownFields(body, CREATE_FIELDS, issues)
  const value: ShopItemPatch = {}

  if ("titleEn" in body) {
    const parsed = textField(body, "titleEn", SHOP_ITEM_TITLE_MAX, issues)
    if (parsed !== undefined) value.titleEn = parsed
  }
  if ("titleZh" in body) {
    const parsed = textField(body, "titleZh", SHOP_ITEM_TITLE_MAX, issues)
    if (parsed !== undefined) value.titleZh = parsed
  }
  if ("descriptionEn" in body) {
    const parsed = textField(
      body,
      "descriptionEn",
      SHOP_ITEM_DESCRIPTION_MAX,
      issues,
    )
    if (parsed !== undefined) value.descriptionEn = parsed
  }
  if ("descriptionZh" in body) {
    const parsed = textField(
      body,
      "descriptionZh",
      SHOP_ITEM_DESCRIPTION_MAX,
      issues,
    )
    if (parsed !== undefined) value.descriptionZh = parsed
  }
  if ("priceCoins" in body) {
    const parsed = priceField(body.priceCoins, issues)
    if (parsed !== undefined) value.priceCoins = parsed
  }
  if ("stock" in body) {
    const parsed = nonNegativeInt(
      body.stock,
      SHOP_ITEM_STOCK_MAX,
      "invalid-stock",
      issues,
    )
    if (parsed !== undefined) value.stock = parsed
  }
  if ("active" in body) {
    const parsed = activeField(body.active, issues)
    if (parsed !== undefined) value.active = parsed
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value }
}

export interface ShopPurchaseInput {
  itemId: string
}

export function parseShopPurchase(
  body: unknown,
): ParsedShop<ShopPurchaseInput> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }

  const issues: ShopInputIssue[] = []
  addUnknownFields(body, new Set(["itemId"]), issues)

  const raw = body.itemId
  if (typeof raw !== "string" || raw.trim() === "") {
    issues.push("missing-field")
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value: { itemId: (raw as string).trim() } }
}

export type PurchaseBlockReason =
  | "inactive"
  | "sold-out"
  | "insufficient-coins"

/** Why a purchase button is blocked, in precedence order; null means allowed. */
export function purchaseBlockReason(
  item: Pick<ShopItem, "active" | "stock" | "priceCoins">,
  coins: number,
): PurchaseBlockReason | null {
  if (!item.active) return "inactive"
  if (item.stock <= 0) return "sold-out"
  const balanceCents = parseCoinAmountCents(coins)
  const priceCents = parseCoinCents(item.priceCoins)
  if (
    balanceCents === null ||
    priceCents === null ||
    balanceCents < priceCents
  ) {
    return "insufficient-coins"
  }
  return null
}

export function ownedCardAvailable(card: Pick<OwnedCard, "usedAt">): boolean {
  return card.usedAt === null
}

/** `card-<slug>`, then `card-<slug>-2`, …; non-Latin titles fall back to card-N. */
export function shopItemIdFor(
  titleEn: string,
  taken: ReadonlySet<string>,
): string {
  const base = slugify(titleEn)

  if (base !== "") {
    const candidate = `card-${base}`
    if (!taken.has(candidate)) return candidate

    let suffix = 2
    while (taken.has(`${candidate}-${suffix}`)) suffix += 1
    return `${candidate}-${suffix}`
  }

  let number = 1
  while (taken.has(`card-${number}`)) number += 1
  return `card-${number}`
}

export interface LocalizedShopText {
  title: string
  description: string
}

export function localizeShopItem(
  item: Pick<ShopItem, "titleEn" | "titleZh" | "descriptionEn" | "descriptionZh">,
  locale: Locale,
): LocalizedShopText {
  return locale === "zh"
    ? { title: item.titleZh, description: item.descriptionZh }
    : { title: item.titleEn, description: item.descriptionEn }
}

/** Feature 81: a system card whose boost is already active cannot be used again. */
export type ShopUseBlockReason = "boost-active" | null

export function shopUseBlockReason(
  card: Pick<OwnedCard, "kind">,
  profile: {
    doubleXpFrom?: number | null
    doubleXpUntil?: number | null
    doubleCoinFrom?: number | null
    doubleCoinUntil?: number | null
  },
  at: number,
): ShopUseBlockReason {
  if (
    card.kind === "double_xp" &&
    typeof profile.doubleXpFrom === "number" &&
    typeof profile.doubleXpUntil === "number" &&
    at >= profile.doubleXpFrom &&
    at < profile.doubleXpUntil
  ) {
    return "boost-active"
  }
  if (
    card.kind === "double_coin" &&
    typeof profile.doubleCoinFrom === "number" &&
    typeof profile.doubleCoinUntil === "number" &&
    at >= profile.doubleCoinFrom &&
    at < profile.doubleCoinUntil
  ) {
    return "boost-active"
  }

  return null
}
