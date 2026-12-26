import type { Context, Hono } from "hono"

import {
  buddyIdFor,
  hasAllStages,
  parseBuddyCreate,
  parseBuddyOrder,
  parseBuddyPatch,
  type AdminBuddy,
  type BuddyListResponse,
  type BuddyReadResponse,
  type BuddyWriteResponse,
} from "../shared/buddies"
import { bumpContentVersion } from "../shared/adminWrite"
import { buddyEggCopy, buddyEggItemId } from "../shared/systemItems"
import { STAGE_IDS, type StageId } from "../shared/types"
import { detectImageType } from "./avatar"
import {
  ContentUnavailableError,
  readContentRows,
  readContentVersion,
} from "./content"
import type {
  AvatarRow,
  AvatarStageRow,
  ContentRows,
} from "./content"
import { requireBuddyImages, requireDb } from "./config"
import type { AppEnv } from "./context"
import type { D1Database } from "./db/d1"
import {
  ConflictError,
  ContentNotFoundError,
  ValidationFailedError,
} from "./errors"
import { readBody } from "./requestBody"
import {
  MAX_BUDDY_IMAGE_BYTES,
  BUDDY_IMAGE_CACHE_CONTROL,
  buddyImageKey,
  buddyImageUrl,
  keyFromBuddyImageUrl,
} from "./buddyImage"

const MULTIPART_OVERHEAD = 64 * 1024
const NO_WARNINGS: BuddyWriteResponse["warnings"] = []

function describe(issues: readonly string[]): string {
  return `The request body is not valid: ${[...new Set(issues)].join(", ")}.`
}

function toAdminBuddy(
  row: AvatarRow,
  stages: readonly AvatarStageRow[],
): AdminBuddy {
  const files = new Map<string, string>()
  for (const stage of stages) {
    if (stage.avatar_id !== row.id) continue
    if (stage.file.trim() !== "") files.set(stage.stage, stage.file)
  }

  const mapped: Partial<Record<StageId, string>> = {}
  for (const stage of STAGE_IDS) {
    const file = files.get(stage)
    if (file !== undefined) mapped[stage] = file
  }

  return {
    id: row.id,
    name: row.name,
    nameZh: row.name_zh,
    color: row.color,
    pale: row.pale,
    sortOrder: row.sort_order,
    archivedAt: row.archived_at ?? null,
    stages: mapped,
  }
}

function listBuddies(rows: ContentRows): AdminBuddy[] {
  return [...rows.avatars]
    .sort(
      (left, right) =>
        left.sort_order - right.sort_order || left.id.localeCompare(right.id),
    )
    .map((row) => toAdminBuddy(row, rows.avatarStages))
}

function findAvatar(rows: ContentRows, id: string): AvatarRow {
  const row = rows.avatars.find((avatar) => avatar.id === id)
  if (row === undefined) {
    throw new ContentNotFoundError("The buddy does not exist.")
  }
  return row
}

function buddyFor(rows: ContentRows, row: AvatarRow): AdminBuddy {
  return toAdminBuddy(row, rows.avatarStages)
}

function versionOf(rows: ContentRows): string {
  if (rows.meta === null) throw new ContentUnavailableError()
  return rows.meta.content_version
}

/**
 * The version the client edited against. The header is optional so a script
 * may write without one; the portal always sends it.
 */
async function currentVersion(
  c: Context<AppEnv>,
  db: D1Database,
): Promise<string> {
  const version = await readContentVersion(db)
  const header = c.req.header("if-match")?.trim()

  if (header !== undefined && header !== "" && header !== "*") {
    const claimed =
      header.startsWith('"') && header.endsWith('"')
        ? header.slice(1, -1)
        : header

    if (claimed !== version) throw new ConflictError()
  }

  return version
}

function versionStatement(db: D1Database, version: string) {
  return db
    .prepare("UPDATE content_meta SET content_version = ? WHERE id = 1")
    .bind(version)
}

function requireStage(stage: string): StageId {
  if (!(STAGE_IDS as readonly string[]).includes(stage)) {
    throw new ValidationFailedError("Unknown buddy stage.")
  }
  return stage as StageId
}

function stageFile(rows: ContentRows, avatarId: string, stage: string): string | null {
  const row = rows.avatarStages.find(
    (candidate) =>
      candidate.avatar_id === avatarId && candidate.stage === stage,
  )
  return row?.file ?? null
}

/** Admin buddy catalogue routes; mounted behind the staff gate in `admin.ts`. */
export function registerAdminBuddyRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/admin/buddies", async (c) => {
    const rows = await readContentRows(requireDb(c.env))
    return c.json({
      contentVersion: versionOf(rows),
      buddies: listBuddies(rows),
    } satisfies BuddyListResponse)
  })

  app.get("/v1/admin/buddies/:id", async (c) => {
    const rows = await readContentRows(requireDb(c.env))
    const row = findAvatar(rows, c.req.param("id"))
    return c.json({
      contentVersion: versionOf(rows),
      buddy: buddyFor(rows, row),
    } satisfies BuddyReadResponse)
  })

  app.post("/v1/admin/buddies", async (c) => {
    const parsed = parseBuddyCreate(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const id = buddyIdFor(
      parsed.value.name,
      new Set(rows.avatars.map((row) => row.id)),
    )
    const now = Date.now()
    const sortOrder = Math.max(0, ...rows.avatars.map((row) => row.sort_order)) + 1
    const nextVersion = bumpContentVersion(version)
    const eggCopy = buddyEggCopy(parsed.value)

    await db.batch([
      db
        .prepare(
          `INSERT INTO avatars
             (id, name, name_zh, color, pale, sort_order, archived_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          parsed.value.name,
          parsed.value.nameZh,
          parsed.value.color,
          parsed.value.pale,
          sortOrder,
          now,
        ),
      db
        .prepare(
          `INSERT INTO shop_items
             (id, kind, buddy_avatar_id, title_en, title_zh, description_en,
              description_zh, image_url, price_cents, stock, active,
              created_at, updated_at)
           VALUES (?, 'buddy_egg', ?, ?, ?, ?, ?, NULL, 0, 0, 0, ?, ?)`,
        )
        .bind(
          buddyEggItemId(id),
          id,
          eggCopy.titleEn,
          eggCopy.titleZh,
          eggCopy.descriptionEn,
          eggCopy.descriptionZh,
          now,
          now,
        ),
      versionStatement(db, nextVersion),
    ])

    const created: AvatarRow = {
      id,
      name: parsed.value.name,
      name_zh: parsed.value.nameZh,
      color: parsed.value.color,
      pale: parsed.value.pale,
      sort_order: sortOrder,
      archived_at: now,
    }
    return c.json(
      {
        contentVersion: nextVersion,
        warnings: NO_WARNINGS,
        buddy: buddyFor(rows, created),
      } satisfies BuddyWriteResponse,
      201,
    )
  })

  app.patch("/v1/admin/buddies/:id", async (c) => {
    const parsed = parseBuddyPatch(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const id = c.req.param("id")
    const existing = findAvatar(rows, id)
    const next = {
      ...existing,
      ...(parsed.value.name === undefined ? {} : { name: parsed.value.name }),
      ...(parsed.value.nameZh === undefined
        ? {}
        : { name_zh: parsed.value.nameZh }),
      ...(parsed.value.color === undefined
        ? {}
        : { color: parsed.value.color }),
      ...(parsed.value.pale === undefined ? {} : { pale: parsed.value.pale }),
    }
    const nextVersion = bumpContentVersion(version)

    await db.batch([
      db
        .prepare(
          "UPDATE avatars SET name = ?, name_zh = ?, color = ?, pale = ? WHERE id = ?",
        )
        .bind(next.name, next.name_zh, next.color, next.pale, id),
      versionStatement(db, nextVersion),
    ])

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddy: buddyFor(rows, next),
    } satisfies BuddyWriteResponse)
  })

  app.put("/v1/admin/buddies/order", async (c) => {
    const parsed = parseBuddyOrder(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const currentIds = rows.avatars.map((row) => row.id)
    const requested = parsed.value.ids

    if (
      requested.length !== currentIds.length ||
      requested.some((id) => !currentIds.includes(id))
    ) {
      throw new ValidationFailedError(
        "The order must include every buddy exactly once.",
      )
    }

    const byId = new Map(rows.avatars.map((row) => [row.id, row]))
    const unchanged = requested.every(
      (id, index) =>
        byId.get(id)?.sort_order === index + 1 &&
        currentIds.length === requested.length &&
        [...rows.avatars]
          .sort((a, b) => a.sort_order - b.sort_order)
          .every((row, orderIndex) => row.id === requested[orderIndex]),
    )
    const nextVersion = unchanged ? version : bumpContentVersion(version)
    const updated = requested.map((id, index) => ({
      ...byId.get(id)!,
      sort_order: index + 1,
    }))

    if (!unchanged) {
      await db.batch([
        ...updated.map((row) =>
          db
            .prepare("UPDATE avatars SET sort_order = ? WHERE id = ?")
            .bind(row.sort_order, row.id),
        ),
        versionStatement(db, nextVersion),
      ])
    }

    const nextRows: ContentRows = { ...rows, avatars: updated }
    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddies: listBuddies(nextRows),
    } satisfies BuddyWriteResponse)
  })

  app.post("/v1/admin/buddies/:id/archive", async (c) => {
    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const existing = findAvatar(rows, c.req.param("id"))

    if (existing.archived_at !== null) {
      return c.json({
        contentVersion: version,
        warnings: NO_WARNINGS,
        buddy: buddyFor(rows, existing),
      } satisfies BuddyWriteResponse)
    }

    const activeCount = rows.avatars.filter(
      (row) => row.archived_at === null,
    ).length
    if (activeCount <= 1) {
      throw new ConflictError("At least one active buddy is required.")
    }

    const now = Date.now()
    const next: AvatarRow = { ...existing, archived_at: now }
    const nextVersion = bumpContentVersion(version)
    await db.batch([
      db
        .prepare("UPDATE avatars SET archived_at = ? WHERE id = ?")
        .bind(next.archived_at, next.id),
      db
        .prepare(
          `UPDATE shop_items SET active = 0, updated_at = ?
            WHERE kind = 'buddy_egg' AND buddy_avatar_id = ?`,
        )
        .bind(now, next.id),
      versionStatement(db, nextVersion),
    ])

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddy: buddyFor(rows, next),
    } satisfies BuddyWriteResponse)
  })

  app.post("/v1/admin/buddies/:id/restore", async (c) => {
    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const existing = findAvatar(rows, c.req.param("id"))

    if (existing.archived_at === null) {
      return c.json({
        contentVersion: version,
        warnings: NO_WARNINGS,
        buddy: buddyFor(rows, existing),
      } satisfies BuddyWriteResponse)
    }

    const buddy = buddyFor(rows, existing)
    if (!hasAllStages(buddy.stages)) {
      throw new ConflictError(
        "Add all five stage images before activating this buddy.",
      )
    }

    const next: AvatarRow = { ...existing, archived_at: null }
    const nextVersion = bumpContentVersion(version)
    await db.batch([
      db
        .prepare("UPDATE avatars SET archived_at = NULL WHERE id = ?")
        .bind(next.id),
      versionStatement(db, nextVersion),
    ])

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddy: buddyFor(rows, next),
    } satisfies BuddyWriteResponse)
  })

  app.post("/v1/admin/buddies/:id/stages/:stage/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireBuddyImages(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const avatarId = c.req.param("id")
    const stage = requireStage(c.req.param("stage"))
    const existing = findAvatar(rows, avatarId)

    const declared = c.req.header("content-length")
    if (declared !== undefined) {
      const size = Number(declared)
      if (
        Number.isFinite(size) &&
        size > MAX_BUDDY_IMAGE_BYTES + MULTIPART_OVERHEAD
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
    if (file.size > MAX_BUDDY_IMAGE_BYTES) {
      throw new ValidationFailedError("The image exceeds 2 MB.")
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const detected = detectImageType(bytes)
    if (detected === null) {
      throw new ValidationFailedError(
        "Only JPEG, PNG, and WebP images are accepted.",
      )
    }

    const key = buddyImageKey(avatarId, stage, crypto.randomUUID(), detected.ext)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: BUDDY_IMAGE_CACHE_CONTROL,
      },
    })

    const imageUrl = buddyImageUrl(new URL(c.req.url).origin, key)
    const nextVersion = bumpContentVersion(version)
    let updated: AvatarRow

    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO avatar_stages (avatar_id, stage, file)
             VALUES (?, ?, ?)
             ON CONFLICT(avatar_id, stage) DO UPDATE SET file = excluded.file`,
          )
          .bind(avatarId, stage, imageUrl),
        versionStatement(db, nextVersion),
      ])
      updated = existing
    } catch (caught) {
      await bucket.delete(key).catch(() => undefined)
      throw caught
    }

    const previous = stageFile(rows, avatarId, stage)
    if (previous !== null) {
      const previousKey = keyFromBuddyImageUrl(previous)
      if (previousKey !== null) {
        await bucket.delete(previousKey).catch(() => undefined)
      }
    }

    const nextRows: ContentRows = {
      ...rows,
      avatarStages: [
        ...rows.avatarStages.filter(
          (row) => !(row.avatar_id === avatarId && row.stage === stage),
        ),
        { avatar_id: avatarId, stage, file: imageUrl },
      ],
    }
    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddy: buddyFor(nextRows, updated),
    } satisfies BuddyWriteResponse)
  })

  app.delete("/v1/admin/buddies/:id/stages/:stage/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireBuddyImages(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const avatarId = c.req.param("id")
    const stage = requireStage(c.req.param("stage"))
    const existing = findAvatar(rows, avatarId)

    if (existing.archived_at === null) {
      throw new ConflictError(
        "Archive the buddy before removing stage images.",
      )
    }

    const previous = stageFile(rows, avatarId, stage)
    if (previous === null) {
      return c.json({
        contentVersion: version,
        warnings: NO_WARNINGS,
        buddy: buddyFor(rows, existing),
      } satisfies BuddyWriteResponse)
    }

    const nextVersion = bumpContentVersion(version)
    await db.batch([
      db
        .prepare(
          "DELETE FROM avatar_stages WHERE avatar_id = ? AND stage = ?",
        )
        .bind(avatarId, stage),
      versionStatement(db, nextVersion),
    ])

    const previousKey = keyFromBuddyImageUrl(previous)
    if (previousKey !== null) {
      await bucket.delete(previousKey).catch(() => undefined)
    }

    const nextRows: ContentRows = {
      ...rows,
      avatarStages: rows.avatarStages.filter(
        (row) => !(row.avatar_id === avatarId && row.stage === stage),
      ),
    }
    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      buddy: buddyFor(nextRows, existing),
    } satisfies BuddyWriteResponse)
  })
}
