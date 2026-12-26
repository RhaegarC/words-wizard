import { boostWindowFor, isDoubleCoinActive, isDoubleXpActive } from "../../shared/boosts"
import { isBuddyLegendary } from "../../shared/buddy"
import { centsToCoins, parseCoinCents } from "../../shared/coins"
import { assetSrc } from "../../shared/content/artwork"
import { repairDailyStreak } from "../../shared/dailyStreak"
import { utc8DayKey } from "../../shared/dailyTasks"
import {
  shopItemIdFor,
  type OwnedCard,
  type ShopItem,
  type ShopItemInput,
  type ShopItemPatch,
  type ShopState,
} from "../../shared/shop"
import {
  isSystemItemKind,
  systemItemCopy,
  type ShopItemKind,
} from "../../shared/systemItems"
import { ConflictError, NotFoundError, ProfileNotFoundError } from "../errors"
import type { D1Database, D1PreparedStatement } from "./d1"
import { readBuddies, readMe, readProfile } from "./queries"

interface ShopItemRow {
  id: string
  kind: string
  buddy_avatar_id: string | null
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
  kind: string
  buddy_avatar_id: string | null
  title_en: string
  title_zh: string
  description_en: string
  description_zh: string
  image_url: string | null
  price_cents: number
  purchased_at: number
  used_at: number | null
}

interface AvatarVisual {
  id: string
  name: string
  nameZh: string
  eggFile: string | null
}

type AvatarVisuals = ReadonlyMap<string, AvatarVisual>

const ITEM_COLUMNS = `id, kind, buddy_avatar_id, title_en, title_zh,
  description_en, description_zh, image_url, price_cents, stock, active,
  created_at, updated_at`

const CARD_COLUMNS = `id, item_id, kind, buddy_avatar_id, title_en, title_zh,
  description_en, description_zh, image_url, price_cents, purchased_at, used_at`

function normaliseKind(value: string): ShopItemKind {
  return (
    value === "double_xp" ||
    value === "double_coin" ||
    value === "streak_freeze" ||
    value === "buddy_egg"
  ) ? value
    : "card"
}

async function readAvatarVisuals(db: D1Database): Promise<AvatarVisuals> {
  const rows = await db
    .prepare(
      `SELECT a.id, a.name, a.name_zh,
              (SELECT s.file FROM avatar_stages s
                WHERE s.avatar_id = a.id AND s.stage = 'egg'
                LIMIT 1) AS egg_file
         FROM avatars a`,
    )
    .all<{ id: string; name: string; name_zh: string; egg_file: string | null }>()

  return new Map(
    rows.results.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        nameZh: row.name_zh,
        eggFile: row.egg_file,
      },
    ]),
  )
}

function effectiveSystemFields(
  kind: ShopItemKind,
  buddyAvatarId: string | null,
  uploadedImage: string | null,
  avatars: AvatarVisuals,
): {
  titleEn: string
  titleZh: string
  descriptionEn: string
  descriptionZh: string
  imageUrl: string | null
} | null {
  if (!isSystemItemKind(kind)) return null

  const avatar = buddyAvatarId === null ? undefined : avatars.get(buddyAvatarId)
  const copy = systemItemCopy(kind, avatar)
  const eggImage =
    kind === "buddy_egg" && avatar?.eggFile != null
      ? assetSrc(avatar.eggFile)
      : null

  return {
    ...copy,
    imageUrl: uploadedImage ?? eggImage,
  }
}

function toShopItem(row: ShopItemRow, avatars: AvatarVisuals): ShopItem {
  const kind = normaliseKind(row.kind)
  const system = effectiveSystemFields(
    kind,
    row.buddy_avatar_id,
    row.image_url,
    avatars,
  )

  return {
    id: row.id,
    kind,
    buddyAvatarId: row.buddy_avatar_id,
    titleEn: system?.titleEn ?? row.title_en,
    titleZh: system?.titleZh ?? row.title_zh,
    descriptionEn: system?.descriptionEn ?? row.description_en,
    descriptionZh: system?.descriptionZh ?? row.description_zh,
    imageUrl: system === null ? row.image_url : system.imageUrl,
    priceCoins: centsToCoins(row.price_cents),
    stock: row.stock,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toOwnedCard(row: OwnedCardRow, avatars: AvatarVisuals): OwnedCard {
  const kind = normaliseKind(row.kind)
  const system = effectiveSystemFields(
    kind,
    row.buddy_avatar_id,
    row.image_url,
    avatars,
  )

  return {
    id: row.id,
    itemId: row.item_id,
    kind,
    buddyAvatarId: row.buddy_avatar_id,
    titleEn: system?.titleEn ?? row.title_en,
    titleZh: system?.titleZh ?? row.title_zh,
    descriptionEn: system?.descriptionEn ?? row.description_en,
    descriptionZh: system?.descriptionZh ?? row.description_zh,
    imageUrl: system === null ? row.image_url : system.imageUrl,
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
  const [result, avatars] = await Promise.all([
    db
      .prepare(
        `SELECT ${ITEM_COLUMNS} FROM shop_items ${where}
          ORDER BY created_at DESC, id DESC`,
      )
      .all<ShopItemRow>(),
    readAvatarVisuals(db),
  ])

  return result.results.map((row) => toShopItem(row, avatars))
}

export async function readShopItem(
  db: D1Database,
  id: string,
): Promise<ShopItem | null> {
  const [row, avatars] = await Promise.all([
    db
      .prepare(`SELECT ${ITEM_COLUMNS} FROM shop_items WHERE id = ?`)
      .bind(id)
      .first<ShopItemRow>(),
    readAvatarVisuals(db),
  ])

  return row === null ? null : toShopItem(row, avatars)
}

export async function readOwnedCards(
  db: D1Database,
  oid: string,
): Promise<OwnedCard[]> {
  const [result, avatars] = await Promise.all([
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM owned_cards
          WHERE user_id = ?
          ORDER BY purchased_at DESC, id DESC`,
      )
      .bind(oid)
      .all<OwnedCardRow>(),
    readAvatarVisuals(db),
  ])

  return result.results.map((row) => toOwnedCard(row, avatars))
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
  now = Date.now(),
): Promise<ShopState> {
  const [me, avatars] = await Promise.all([
    readMe(db, oid, now),
    readAvatarVisuals(db),
  ])
  if (me.profile === null) throw new ProfileNotFoundError()

  const [itemRows, cardRows] = await Promise.all([
    db
      .prepare(
        `SELECT ${ITEM_COLUMNS} FROM shop_items WHERE active = 1
          ORDER BY created_at DESC, id DESC`,
      )
      .all<ShopItemRow>(),
    db
      .prepare(
        `SELECT ${CARD_COLUMNS} FROM owned_cards
          WHERE user_id = ?
          ORDER BY purchased_at DESC, id DESC`,
      )
      .bind(oid)
      .all<OwnedCardRow>(),
  ])

  return {
    coins: me.profile.coins,
    items: itemRows.results.map((row) => toShopItem(row, avatars)),
    cards: cardRows.results.map((row) => toOwnedCard(row, avatars)),
    profile: me.profile,
  }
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
         (id, kind, buddy_avatar_id, title_en, title_zh, description_en,
          description_zh, image_url, price_cents, stock, active, created_at,
          updated_at)
       VALUES (?, 'card', NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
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

  if (existing.kind === "card") {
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
  } else {
    await db
      .prepare(
        `UPDATE shop_items SET
           price_cents = ?, stock = ?, active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(priceCents, next.stock, next.active ? 1 : 0, now, id)
      .run()
  }

  return readShopItem(db, id)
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

  return readShopItem(db, id)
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
           (id, user_id, item_id, kind, buddy_avatar_id, title_en, title_zh,
            description_en, description_zh, image_url, price_cents,
            purchased_at, used_at)
         SELECT ?, ?, id, kind, buddy_avatar_id, title_en, title_zh,
                description_en, description_zh, image_url, price_cents, ?,
                NULL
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

  return readShopState(db, oid, now)
}

function usedCardStatement(
  db: D1Database,
  cardId: string,
  oid: string,
  now: number,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE owned_cards SET used_at = ?
        WHERE id = ? AND user_id = ? AND used_at IS NULL`,
    )
    .bind(now, cardId, oid)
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

  const kind = normaliseKind(row.kind)
  const statements: D1PreparedStatement[] = [
    usedCardStatement(db, cardId, oid, now),
  ]

  if (kind === "double_xp" || kind === "double_coin") {
    const profile = await readProfile(db, oid)
    if (profile === null) throw new ProfileNotFoundError()

    const active =
      kind === "double_xp"
        ? isDoubleXpActive(
            {
              doubleXpFrom: profile.double_xp_from,
              doubleXpUntil: profile.double_xp_until,
            },
            now,
          )
        : isDoubleCoinActive(
            {
              doubleCoinFrom: profile.double_coin_from,
              doubleCoinUntil: profile.double_coin_until,
            },
            now,
          )
    if (active) {
      throw new ConflictError("This boost is already active.")
    }

    const window = boostWindowFor(now)
    const columns =
      kind === "double_xp"
        ? "double_xp_from = ?, double_xp_until = ?"
        : "double_coin_from = ?, double_coin_until = ?"
    statements.push(
      db
        .prepare(
          `UPDATE profiles SET ${columns}
            WHERE user_id = ? AND changes() = 1`,
        )
        .bind(window.from, window.until, oid),
    )
  } else if (kind === "buddy_egg") {
    const profile = await readProfile(db, oid)
    if (profile === null) throw new ProfileNotFoundError()
    const buddies = await readBuddies(db, oid)
    const current =
      buddies.find((buddy) => buddy.id === profile.current_buddy_id) ??
      buddies.find((buddy) => buddy.avatar_id === profile.avatar)
    if (current === undefined || !isBuddyLegendary(current.fed_xp)) {
      throw new ConflictError(
        "The current buddy must be Legendary before hatching an egg.",
      )
    }

    const avatarId = row.buddy_avatar_id
    const avatar =
      avatarId === null
        ? null
        : await db
            .prepare("SELECT id FROM avatars WHERE id = ?")
            .bind(avatarId)
            .first<{ id: string }>()
    if (avatar === null) throw new ConflictError("Unknown avatar.")

    const buddyId = `buddy-${crypto.randomUUID()}`
    statements.push(
      db
        .prepare(
          `INSERT INTO buddies
             (id, user_id, avatar_id, name, fed_xp, created_at, legendary_at)
           SELECT ?, ?, ?, NULL, 0, ?, NULL WHERE changes() = 1`,
        )
        .bind(buddyId, oid, avatar.id, now),
      db
        .prepare(
          `UPDATE profiles SET avatar = ?, current_buddy_id = ?
            WHERE user_id = ? AND changes() = 1`,
        )
        .bind(avatar.id, buddyId, oid),
    )
  } else if (kind === "streak_freeze") {
    const profile = await readProfile(db, oid)
    if (profile === null) throw new ProfileNotFoundError()
    const repaired = repairDailyStreak(
      {
        count: profile.daily_streak_count,
        best: profile.daily_best_streak,
        lastDate: profile.daily_last_complete_date,
        repairCount: profile.daily_repair_count,
        repairDay: profile.daily_repair_day,
      },
      utc8DayKey(now),
    )
    if (!repaired.ok) {
      throw new ConflictError("There is no missed day to repair.")
    }

    statements.push(
      db
        .prepare(
          `UPDATE profiles SET
             daily_streak_count = ?, daily_best_streak = ?,
             daily_last_complete_date = ?, daily_repair_count = ?,
             daily_repair_day = ?
           WHERE user_id = ? AND changes() = 1`,
        )
        .bind(
          repaired.next.count,
          repaired.next.best,
          repaired.next.lastDate,
          null,
          null,
          oid,
        ),
    )
  }

  const results = await db.batch(statements)
  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    throw new ConflictError("This card has already been used.")
  }

  return readShopState(db, oid, now)
}
