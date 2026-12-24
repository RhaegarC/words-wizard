import { centsToCoins, parseCoinCents } from "../../shared/coins"
import {
  shopItemIdFor,
  type OwnedCard,
  type ShopItem,
  type ShopItemInput,
  type ShopItemPatch,
  type ShopState,
} from "../../shared/shop"
import { ConflictError, NotFoundError, ProfileNotFoundError } from "../errors"
import type { D1Database } from "./d1"

interface ShopItemRow {
  id: string
  title_en: string
  title_zh: string
  description_en: string
  description_zh: string
  image_url: string | null
  price_cents: number
  stock: number
  active: number
  created_at: number
  updated_at: number
}

interface OwnedCardRow {
  id: string
  item_id: string
  title_en: string
  title_zh: string
  description_en: string
  description_zh: string
  image_url: string | null
  price_cents: number
  purchased_at: number
  used_at: number | null
}

const ITEM_COLUMNS = `id, title_en, title_zh, description_en, description_zh,
  image_url, price_cents, stock, active, created_at, updated_at`

const CARD_COLUMNS = `id, item_id, title_en, title_zh, description_en,
  description_zh, image_url, price_cents, purchased_at, used_at`

function toShopItem(row: ShopItemRow): ShopItem {
  return {
    id: row.id,
    titleEn: row.title_en,
    titleZh: row.title_zh,
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
    imageUrl: row.image_url,
    priceCoins: centsToCoins(row.price_cents),
    stock: row.stock,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toOwnedCard(row: OwnedCardRow): OwnedCard {
  return {
    id: row.id,
    itemId: row.item_id,
    titleEn: row.title_en,
    titleZh: row.title_zh,
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
    imageUrl: row.image_url,
    priceCoins: centsToCoins(row.price_cents),
    purchasedAt: row.purchased_at,
    usedAt: row.used_at,
  }
}

export async function readShopItems(
  db: D1Database,
  includeInactive: boolean,
): Promise<ShopItem[]> {
  const where = includeInactive ? "" : "WHERE active = 1"
  const result = await db
    .prepare(
      `SELECT ${ITEM_COLUMNS} FROM shop_items ${where}
        ORDER BY created_at DESC, id DESC`,
    )
    .all<ShopItemRow>()

  return result.results.map(toShopItem)
}

export async function readShopItem(
  db: D1Database,
  id: string,
): Promise<ShopItem | null> {
  const row = await db
    .prepare(`SELECT ${ITEM_COLUMNS} FROM shop_items WHERE id = ?`)
    .bind(id)
    .first<ShopItemRow>()

  return row === null ? null : toShopItem(row)
}

export async function readOwnedCards(
  db: D1Database,
  oid: string,
): Promise<OwnedCard[]> {
  const result = await db
    .prepare(
      `SELECT ${CARD_COLUMNS} FROM owned_cards
        WHERE user_id = ?
        ORDER BY purchased_at DESC, id DESC`,
    )
    .bind(oid)
    .all<OwnedCardRow>()

  return result.results.map(toOwnedCard)
}

async function readCoinCents(
  db: D1Database,
  oid: string,
): Promise<number | null> {
  const row = await db
    .prepare("SELECT coin_cents FROM profiles WHERE user_id = ?")
    .bind(oid)
    .first<{ coin_cents: number }>()

  return row === null ? null : row.coin_cents
}

export async function readShopState(
  db: D1Database,
  oid: string,
): Promise<ShopState> {
  const coinCents = await readCoinCents(db, oid)
  if (coinCents === null) throw new ProfileNotFoundError()

  const [items, cards] = await Promise.all([
    readShopItems(db, false),
    readOwnedCards(db, oid),
  ])

  return { coins: centsToCoins(coinCents), items, cards }
}

export async function createShopItem(
  db: D1Database,
  input: ShopItemInput,
  now: number,
): Promise<ShopItem> {
  const existing = await db
    .prepare("SELECT id FROM shop_items")
    .all<{ id: string }>()
  const id = shopItemIdFor(
    input.titleEn,
    new Set(existing.results.map((row) => row.id)),
  )

  const priceCents = parseCoinCents(input.priceCoins)
  if (priceCents === null) throw new Error("The shop item price is invalid.")

  await db
    .prepare(
      `INSERT INTO shop_items
         (id, title_en, title_zh, description_en, description_zh, image_url,
          price_cents, stock, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.titleEn,
      input.titleZh,
      input.descriptionEn,
      input.descriptionZh,
      priceCents,
      input.stock,
      input.active ? 1 : 0,
      now,
      now,
    )
    .run()

  const row = await readShopItem(db, id)
  if (row === null) throw new Error("The shop item vanished after insert.")
  return row
}

export async function updateShopItem(
  db: D1Database,
  id: string,
  patch: ShopItemPatch,
  now: number,
): Promise<ShopItem | null> {
  const existing = await readShopItem(db, id)
  if (existing === null) return null

  const next: ShopItem = {
    ...existing,
    ...patch,
    updatedAt: now,
  }
  const priceCents = parseCoinCents(next.priceCoins)
  if (priceCents === null) throw new Error("The shop item price is invalid.")

  await db
    .prepare(
      `UPDATE shop_items SET
         title_en = ?, title_zh = ?, description_en = ?, description_zh = ?,
         price_cents = ?, stock = ?, active = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      next.titleEn,
      next.titleZh,
      next.descriptionEn,
      next.descriptionZh,
      priceCents,
      next.stock,
      next.active ? 1 : 0,
      now,
      id,
    )
    .run()

  return next
}

export async function setShopItemImage(
  db: D1Database,
  id: string,
  imageUrl: string | null,
  now: number,
): Promise<ShopItem | null> {
  const existing = await readShopItem(db, id)
  if (existing === null) return null

  await db
    .prepare("UPDATE shop_items SET image_url = ?, updated_at = ? WHERE id = ?")
    .bind(imageUrl, now, id)
    .run()

  return { ...existing, imageUrl, updatedAt: now }
}

export async function purchaseShopItem(
  db: D1Database,
  oid: string,
  itemId: string,
  now: number,
): Promise<ShopState> {
  const balanceCents = await readCoinCents(db, oid)
  if (balanceCents === null) throw new ProfileNotFoundError()

  const item = await readShopItem(db, itemId)
  if (item === null) throw new NotFoundError("The shop item does not exist.")
  if (!item.active) throw new ConflictError("This item is no longer available.")
  if (item.stock <= 0) throw new ConflictError("This item is sold out.")
  const priceCents = parseCoinCents(item.priceCoins)
  if (priceCents === null) throw new ConflictError("This item is unavailable.")
  if (balanceCents < priceCents) throw new ConflictError("Not enough coins.")

  const cardId = `owned-${crypto.randomUUID()}`
  const results = await db.batch([
    db
      .prepare(
        `UPDATE profiles SET coin_cents = coin_cents - ?
          WHERE user_id = ? AND coin_cents >= ?
            AND EXISTS (
              SELECT 1 FROM shop_items
               WHERE id = ? AND active = 1 AND stock > 0
            )`,
      )
      .bind(priceCents, oid, priceCents, itemId),
    db
      .prepare(
        `UPDATE shop_items SET stock = stock - 1, updated_at = ?
          WHERE id = ? AND active = 1 AND stock > 0 AND changes() = 1`,
      )
      .bind(now, itemId),
    db
      .prepare(
        `INSERT INTO owned_cards
           (id, user_id, item_id, title_en, title_zh, description_en,
            description_zh, image_url, price_cents, purchased_at, used_at)
         SELECT ?, ?, id, title_en, title_zh, description_en, description_zh,
                image_url, price_cents, ?, NULL
           FROM shop_items
          WHERE id = ? AND changes() = 1`,
      )
      .bind(cardId, oid, now, itemId),
  ])

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    const freshItem = await readShopItem(db, itemId)
    const freshCoins = (await readCoinCents(db, oid)) ?? 0

    if (freshItem === null || !freshItem.active) {
      throw new ConflictError("This item is no longer available.")
    }
    if (freshItem.stock <= 0) throw new ConflictError("This item is sold out.")
    const freshPriceCents = parseCoinCents(freshItem.priceCoins)
    if (freshPriceCents === null || freshCoins < freshPriceCents) {
      throw new ConflictError("Not enough coins.")
    }
    throw new ConflictError("The purchase could not be completed.")
  }

  return readShopState(db, oid)
}

export async function useOwnedCard(
  db: D1Database,
  oid: string,
  cardId: string,
  now: number,
): Promise<ShopState> {
  const row = await db
    .prepare(
      `SELECT ${CARD_COLUMNS} FROM owned_cards
        WHERE id = ? AND user_id = ?`,
    )
    .bind(cardId, oid)
    .first<OwnedCardRow>()

  if (row === null) throw new NotFoundError("That card does not exist.")
  if (row.used_at !== null) {
    throw new ConflictError("This card has already been used.")
  }

  const result = await db
    .prepare(
      `UPDATE owned_cards SET used_at = ?
        WHERE id = ? AND user_id = ? AND used_at IS NULL`,
    )
    .bind(now, cardId, oid)
    .run()

  if ((result.meta?.changes ?? 0) !== 1) {
    throw new ConflictError("This card has already been used.")
  }

  return readShopState(db, oid)
}
