import type { Context, Hono } from "hono"

import {
  MEDAL_DEFINITIONS,
  isTopicTrophyId,
  topicIdFromTrophy,
  type BadgeDefinition,
} from "../shared/badges"
import {
  defaultBadgeCopy,
  effectiveBadgeCopy,
  isValidBadgeIdShape,
  parseBadgeCopyPatch,
  type AdminBadge,
  type BadgeContentOverride,
  type BadgeListResponse,
  type BadgeReadResponse,
  type BadgeWriteResponse,
} from "../shared/badgeContent"
import { bumpContentVersion } from "../shared/adminWrite"
import { detectImageType } from "./avatar"
import {
  ContentUnavailableError,
  readContentRows,
  readContentVersion,
} from "./content"
import type {
  BadgeOverrideRow,
  ContentRows,
  TopicRow,
} from "./content"
import { requireBadgeImages, requireDb } from "./config"
import type { AppEnv } from "./context"
import type { D1Database } from "./db/d1"
import {
  ConflictError,
  ContentNotFoundError,
  ValidationFailedError,
} from "./errors"
import { readBody } from "./requestBody"
import {
  BADGE_IMAGE_CACHE_CONTROL,
  MAX_BADGE_IMAGE_BYTES,
  badgeImageKey,
  badgeImageUrl,
  keyFromBadgeImageUrl,
} from "./badgeImage"

const MULTIPART_OVERHEAD = 64 * 1024
const NO_WARNINGS: BadgeWriteResponse["warnings"] = []

interface BadgeEntry {
  definition: BadgeDefinition
  topic?: TopicRow
  archivedTopic: boolean
}

function describe(issues: readonly string[]): string {
  return `The request body is not valid: ${[...new Set(issues)].join(", ")}.`
}

function byTopicOrder(left: TopicRow, right: TopicRow): number {
  return left.sort_order - right.sort_order || left.id.localeCompare(right.id)
}

function overrideFromRow(row: BadgeOverrideRow): BadgeContentOverride {
  return {
    badgeId: row.badge_id,
    nameEn: row.name_en,
    nameZh: row.name_zh,
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
    imageUrl: row.image_url,
    updatedAt: row.updated_at,
  }
}

function definitionForTopic(topic: TopicRow): BadgeDefinition {
  return {
    id: `topic.${topic.id}`,
    category: "topics",
    tier: "trophy",
    threshold: null,
    fact: "completedTopicIds",
    topicId: topic.id,
  }
}

function isLiveTopic(topic: TopicRow): boolean {
  return topic.archived_at === null && topic.status === "active"
}

function allBadgeEntries(rows: ContentRows): BadgeEntry[] {
  const liveTopics = rows.topics
    .filter(isLiveTopic)
    .sort(byTopicOrder)
  const liveIds = new Set(liveTopics.map((topic) => topic.id))
  const topicsById = new Map(rows.topics.map((topic) => [topic.id, topic]))

  const medals: BadgeEntry[] = MEDAL_DEFINITIONS.map((definition) => ({
    definition,
    archivedTopic: false,
  }))
  const liveTrophies: BadgeEntry[] = liveTopics.map((topic) => ({
    definition: definitionForTopic(topic),
    topic,
    archivedTopic: false,
  }))

  const extraTrophies: BadgeEntry[] = []
  for (const row of rows.badgeOverrides) {
    if (!isTopicTrophyId(row.badge_id)) continue
    const topicId = topicIdFromTrophy(row.badge_id)
    if (topicId === null || liveIds.has(topicId)) continue
    const topic = topicsById.get(topicId)
    if (topic === undefined) continue
    extraTrophies.push({
      definition: definitionForTopic(topic),
      topic,
      archivedTopic: true,
    })
  }
  extraTrophies.sort((left, right) =>
    left.topic === undefined || right.topic === undefined
      ? 0
      : byTopicOrder(left.topic, right.topic),
  )

  return [...medals, ...liveTrophies, ...extraTrophies]
}

function entryForId(rows: ContentRows, id: string): BadgeEntry {
  if (!isValidBadgeIdShape(id)) {
    throw new ContentNotFoundError("The badge does not exist.")
  }

  if (isTopicTrophyId(id)) {
    const topicId = topicIdFromTrophy(id)
    const topic = rows.topics.find((candidate) => candidate.id === topicId)
    if (topic === undefined) {
      throw new ContentNotFoundError("The badge does not exist.")
    }
    return {
      definition: definitionForTopic(topic),
      topic,
      archivedTopic: !isLiveTopic(topic),
    }
  }

  const definition = MEDAL_DEFINITIONS.find((entry) => entry.id === id)
  if (definition === undefined) {
    throw new ContentNotFoundError("The badge does not exist.")
  }
  return { definition, archivedTopic: false }
}

function toAdminBadge(
  entry: BadgeEntry,
  row: BadgeOverrideRow | null,
): AdminBadge {
  const override = row === null ? null : overrideFromRow(row)
  const defaults =
    defaultBadgeCopy(
      entry.definition.id,
      entry.topic === undefined
        ? undefined
        : { title: entry.topic.title, titleZh: entry.topic.title_zh },
    ) ?? {
      nameEn: entry.definition.id,
      nameZh: entry.definition.id,
      descriptionEn: "",
      descriptionZh: "",
    }
  const copy = effectiveBadgeCopy(override, defaults)

  return {
    id: entry.definition.id,
    category: entry.definition.category,
    tier: entry.definition.tier,
    threshold: entry.definition.threshold,
    fact: entry.definition.fact,
    ...(entry.definition.topicId === undefined
      ? {}
      : { topicId: entry.definition.topicId }),
    ...(entry.topic === undefined
      ? {}
      : { topicTitle: entry.topic.title, topicTitleZh: entry.topic.title_zh }),
    archivedTopic: entry.archivedTopic,
    nameEn: copy.nameEn,
    nameZh: copy.nameZh,
    descriptionEn: copy.descriptionEn,
    descriptionZh: copy.descriptionZh,
    imageUrl: override?.imageUrl ?? null,
    override:
      override === null
        ? null
        : {
            nameEn: override.nameEn,
            nameZh: override.nameZh,
            descriptionEn: override.descriptionEn,
            descriptionZh: override.descriptionZh,
            imageUrl: override.imageUrl,
          },
  }
}

function badgeFor(
  rows: ContentRows,
  entry: BadgeEntry,
  override?: BadgeOverrideRow | null,
): AdminBadge {
  const row =
    override === undefined
      ? rows.badgeOverrides.find(
          (candidate) => candidate.badge_id === entry.definition.id,
        ) ?? null
      : override
  return toAdminBadge(entry, row)
}

function versionOf(rows: ContentRows): string {
  if (rows.meta === null) throw new ContentUnavailableError()
  return rows.meta.content_version
}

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

function nextOverrideRow(
  id: string,
  copy: {
    nameEn: string
    nameZh: string
    descriptionEn: string
    descriptionZh: string
  } | null,
  imageUrl: string | null,
  now: number,
): BadgeOverrideRow | null {
  if (copy === null && imageUrl === null) return null

  return {
    badge_id: id,
    name_en: copy?.nameEn ?? null,
    name_zh: copy?.nameZh ?? null,
    description_en: copy?.descriptionEn ?? null,
    description_zh: copy?.descriptionZh ?? null,
    image_url: imageUrl,
    updated_at: now,
  }
}

function sameOverride(
  left: BadgeOverrideRow | null,
  right: BadgeOverrideRow | null,
): boolean {
  if (left === null || right === null) return left === right
  return (
    left.name_en === right.name_en &&
    left.name_zh === right.name_zh &&
    left.description_en === right.description_en &&
    left.description_zh === right.description_zh &&
    left.image_url === right.image_url
  )
}

function copyFromRow(row: BadgeOverrideRow | null) {
  if (
    row === null ||
    row.name_en === null ||
    row.name_zh === null ||
    row.description_en === null ||
    row.description_zh === null
  ) {
    return null
  }
  return {
    nameEn: row.name_en,
    nameZh: row.name_zh,
    descriptionEn: row.description_en,
    descriptionZh: row.description_zh,
  }
}

function writeOverrideStatements(
  db: D1Database,
  row: BadgeOverrideRow | null,
  badgeId: string,
  nextVersion: string,
) {
  const statements = row === null
    ? [db.prepare("DELETE FROM badge_content WHERE badge_id = ?").bind(badgeId)]
    : [
        db
          .prepare(
            `INSERT INTO badge_content
               (badge_id, name_en, name_zh, description_en, description_zh, image_url, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(badge_id) DO UPDATE SET
               name_en = excluded.name_en,
               name_zh = excluded.name_zh,
               description_en = excluded.description_en,
               description_zh = excluded.description_zh,
               image_url = excluded.image_url,
               updated_at = excluded.updated_at`,
          )
          .bind(
            row.badge_id,
            row.name_en,
            row.name_zh,
            row.description_en,
            row.description_zh,
            row.image_url,
            row.updated_at,
          ),
      ]
  statements.push(versionStatement(db, nextVersion))
  return statements
}

/** Admin badge copy/image routes; mounted behind the staff gate in admin.ts. */
export function registerAdminBadgeRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/admin/badges", async (c) => {
    const rows = await readContentRows(requireDb(c.env))
    return c.json({
      contentVersion: versionOf(rows),
      badges: allBadgeEntries(rows).map((entry) => badgeFor(rows, entry)),
    } satisfies BadgeListResponse)
  })

  app.get("/v1/admin/badges/:id", async (c) => {
    const rows = await readContentRows(requireDb(c.env))
    const entry = entryForId(rows, c.req.param("id"))
    return c.json({
      contentVersion: versionOf(rows),
      badge: badgeFor(rows, entry),
    } satisfies BadgeReadResponse)
  })

  app.patch("/v1/admin/badges/:id", async (c) => {
    const parsed = parseBadgeCopyPatch(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const id = c.req.param("id")
    const entry = entryForId(rows, id)
    const existing =
      rows.badgeOverrides.find((row) => row.badge_id === id) ?? null
    const now = Date.now()
    const next = nextOverrideRow(
      id,
      parsed.value,
      existing?.image_url ?? null,
      now,
    )

    if (sameOverride(existing, next)) {
      return c.json({
        contentVersion: version,
        warnings: NO_WARNINGS,
        badge: badgeFor(rows, entry, existing),
      } satisfies BadgeWriteResponse)
    }

    const nextVersion = bumpContentVersion(version)
    await db.batch(writeOverrideStatements(db, next, id, nextVersion))

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      badge: badgeFor(rows, entry, next),
    } satisfies BadgeWriteResponse)
  })

  app.post("/v1/admin/badges/:id/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireBadgeImages(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const id = c.req.param("id")
    const entry = entryForId(rows, id)
    const existing =
      rows.badgeOverrides.find((row) => row.badge_id === id) ?? null

    const declared = c.req.header("content-length")
    if (declared !== undefined) {
      const size = Number(declared)
      if (
        Number.isFinite(size) &&
        size > MAX_BADGE_IMAGE_BYTES + MULTIPART_OVERHEAD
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
    if (file.size > MAX_BADGE_IMAGE_BYTES) {
      throw new ValidationFailedError("The image exceeds 2 MB.")
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const detected = detectImageType(bytes)
    if (detected === null) {
      throw new ValidationFailedError(
        "Only JPEG, PNG, and WebP images are accepted.",
      )
    }

    const key = badgeImageKey(id, crypto.randomUUID(), detected.ext)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: BADGE_IMAGE_CACHE_CONTROL,
      },
    })

    const now = Date.now()
    const imageUrl = badgeImageUrl(new URL(c.req.url).origin, key)
    const next = nextOverrideRow(
      id,
      copyFromRow(existing),
      imageUrl,
      now,
    )!
    const nextVersion = bumpContentVersion(version)

    try {
      await db.batch(writeOverrideStatements(db, next, id, nextVersion))
    } catch (caught) {
      await bucket.delete(key).catch(() => undefined)
      throw caught
    }

    if (existing?.image_url !== null && existing?.image_url !== undefined) {
      const previousKey = keyFromBadgeImageUrl(existing.image_url)
      if (previousKey !== null) {
        await bucket.delete(previousKey).catch(() => undefined)
      }
    }

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      badge: badgeFor(rows, entry, next),
    } satisfies BadgeWriteResponse)
  })

  app.delete("/v1/admin/badges/:id/image", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireBadgeImages(c.env)
    const version = await currentVersion(c, db)
    const rows = await readContentRows(db)
    const id = c.req.param("id")
    const entry = entryForId(rows, id)
    const existing =
      rows.badgeOverrides.find((row) => row.badge_id === id) ?? null

    if (existing === null || existing.image_url === null) {
      return c.json({
        contentVersion: version,
        warnings: NO_WARNINGS,
        badge: badgeFor(rows, entry, existing),
      } satisfies BadgeWriteResponse)
    }

    const next = nextOverrideRow(id, copyFromRow(existing), null, Date.now())
    const nextVersion = bumpContentVersion(version)
    await db.batch(writeOverrideStatements(db, next, id, nextVersion))

    const previousKey = keyFromBadgeImageUrl(existing.image_url)
    if (previousKey !== null) {
      await bucket.delete(previousKey).catch(() => undefined)
    }

    return c.json({
      contentVersion: nextVersion,
      warnings: NO_WARNINGS,
      badge: badgeFor(rows, entry, next),
    } satisfies BadgeWriteResponse)
  })
}
