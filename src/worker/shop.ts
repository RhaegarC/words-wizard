import type { Hono } from "hono"

import {
  parseShopItemCreate,
  parseShopItemPatch,
  parseShopPurchase,
} from "../shared/shop"
import { detectImageType } from "./avatar"
import { requireDb, requireShopImages } from "./config"
import type { AppEnv } from "./context"
import {
  createShopItem,
  purchaseShopItem,
  readShopItem,
  readShopItems,
  readShopState,
  setShopItemImage,
  updateShopItem,
  useOwnedCard,
} from "./db/shop"
import { ensureUser } from "./db/queries"
import {
  ConflictError,
  ContentNotFoundError,
  ValidationFailedError,
} from "./errors"
import { readBody } from "./requestBody"
import {
  MAX_SHOP_IMAGE_BYTES,
  SHOP_IMAGE_CACHE_CONTROL,
  keyFromShopImageUrl,
  shopImageKey,
  shopImageUrl,
} from "./shopImage"

const MULTIPART_OVERHEAD = 64 * 1024

function describe(issues: readonly string[]): string {
  return `The request body is not valid: ${[...new Set(issues)].join(", ")}.`
}

/** Child/owner shop routes (feature 72); mounted under `/v1/me/*` auth. */
export function registerShopOwnerRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/me/shop", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()
    await ensureUser(db, principal.oid, principal, now)
    return c.json(await readShopState(db, principal.oid, now))
  })

  app.post("/v1/me/shop/purchase", async (c) => {
    const parsed = parseShopPurchase(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()
    await ensureUser(db, principal.oid, principal, now)

    return c.json(
      await purchaseShopItem(db, principal.oid, parsed.value.itemId, now),
    )
  })

  app.post("/v1/me/shop/cards/:id/use", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()
    await ensureUser(db, principal.oid, principal, now)

    return c.json(
      await useOwnedCard(db, principal.oid, c.req.param("id"), now),
    )
  })
}

/** Admin shop item CRUD/image routes; behind the existing `/v1/admin/*` gate. */
export function registerAdminShopRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/admin/shop/items", async (c) => {
    const db = requireDb(c.env)
    return c.json({ items: await readShopItems(db, true) })
  })

  app.get("/v1/admin/shop/items/:id", async (c) => {
    const db = requireDb(c.env)
    const item = await readShopItem(db, c.req.param("id"))
    if (item === null) throw new ContentNotFoundError("The shop item does not exist.")
    return c.json({ item })
  })

  app.post("/v1/admin/shop/items", async (c) => {
    const parsed = parseShopItemCreate(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))
    if (parsed.value.active) {
      throw new ValidationFailedError(
        "Upload an image before activating this item.",
      )
    }

    const db = requireDb(c.env)
    const now = Date.now()
    const item = await createShopItem(db, parsed.value, now)
    return c.json({ item }, 201)
  })

  app.patch("/v1/admin/shop/items/:id", async (c) => {
    const raw = await readBody(c)
    const parsed = parseShopItemPatch(raw)
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const id = c.req.param("id")
    const existing = await readShopItem(db, id)
    if (existing === null) throw new ContentNotFoundError("The shop item does not exist.")

    const rawFields =
      typeof raw === "object" && raw !== null && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {}
    if (
      existing.kind !== "card" &&
      ["titleEn", "titleZh", "descriptionEn", "descriptionZh", "kind"].some(
        (field) => field in rawFields,
      )
    ) {
      throw new ValidationFailedError(
        "System item copy and kind are read-only.",
      )
    }

    const active = parsed.value.active ?? existing.active
    if (active && existing.kind === "card" && existing.imageUrl === null) {
      throw new ValidationFailedError(
        "Upload an image before activating this item.",
      )
    }
    if (active && existing.kind === "buddy_egg") {
      const avatar =
        existing.buddyAvatarId === null
          ? null
          : await db
              .prepare("SELECT archived_at FROM avatars WHERE id = ?")
              .bind(existing.buddyAvatarId)
              .first<{ archived_at: number | null }>()
      if (avatar === null || avatar.archived_at !== null) {
        throw new ValidationFailedError(
          "Restore the buddy before activating its egg.",
        )
      }
    }

    const item = await updateShopItem(db, id, parsed.value, Date.now())
    if (item === null) throw new ContentNotFoundError("The shop item does not exist.")
    return c.json({ item })
  })

  app.post("/v1/admin/shop/items/:id/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireShopImages(c.env)
    const id = c.req.param("id")
    const existing = await readShopItem(db, id)
    if (existing === null) throw new ContentNotFoundError("The shop item does not exist.")

    const declared = c.req.header("content-length")
    if (declared !== undefined) {
      const size = Number(declared)
      if (
        Number.isFinite(size) &&
        size > MAX_SHOP_IMAGE_BYTES + MULTIPART_OVERHEAD
      ) {
        throw new ValidationFailedError("The image exceeds 2 MB.")
      }
    }

    let form: Record<string, string | File>
    try {
      form = await c.req.parseBody()
    } catch {
      throw new ValidationFailedError(
        "The request must be multipart/form-data.",
      )
    }

    const file = form["file"]
    if (!(file instanceof File)) {
      throw new ValidationFailedError("Attach exactly one `file` field.")
    }
    if (file.size > MAX_SHOP_IMAGE_BYTES) {
      throw new ValidationFailedError("The image exceeds 2 MB.")
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const detected = detectImageType(bytes)
    if (detected === null) {
      throw new ValidationFailedError(
        "Only JPEG, PNG, and WebP images are accepted.",
      )
    }

    const key = shopImageKey(id, crypto.randomUUID(), detected.ext)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: SHOP_IMAGE_CACHE_CONTROL,
      },
    })

    const imageUrl = shopImageUrl(new URL(c.req.url).origin, key)
    let updated
    try {
      updated = await setShopItemImage(db, id, imageUrl, Date.now())
    } catch (caught) {
      await bucket.delete(key).catch(() => undefined)
      throw caught
    }

    if (updated === null) {
      await bucket.delete(key).catch(() => undefined)
      throw new ContentNotFoundError("The shop item does not exist.")
    }

    if (existing.imageUrl !== null) {
      const previous = keyFromShopImageUrl(existing.imageUrl)
      if (previous !== null) await bucket.delete(previous).catch(() => undefined)
    }

    return c.json({ item: updated })
  })

  app.delete("/v1/admin/shop/items/:id/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireShopImages(c.env)
    const id = c.req.param("id")
    const existing = await readShopItem(db, id)
    if (existing === null) throw new ContentNotFoundError("The shop item does not exist.")

    if (existing.active) {
      throw new ConflictError("Deactivate the item before removing its image.")
    }
    if (existing.imageUrl === null) {
      return c.json({ item: existing })
    }

    const item = await setShopItemImage(db, id, null, Date.now())
    const key = keyFromShopImageUrl(existing.imageUrl)
    if (key !== null) await bucket.delete(key).catch(() => undefined)

    return c.json({ item: item ?? existing })
  })
}
