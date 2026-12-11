import type { Context, Hono } from "hono"

import {
  decodeDictationCursor,
  encodeDictationCursor,
  type DictationCursor,
  type DictationDetail,
  type DictationPhotoType,
  type DictationSummary,
  type DictationWordSnapshot,
} from "../shared/dictation"

import { requireDb, requireDictationPhotos } from "./config"
import type { AppEnv } from "./context"
import {
  deleteDictationForUser,
  listDictations,
  readDictationForUser,
  searchDictationProfiles,
  type DictationListRow,
  type DictationRow,
} from "./db/dictation"
import { NotFoundError, ValidationFailedError } from "./errors"

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 50

function limitOf(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_LIMIT

  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) return DEFAULT_LIMIT

  return Math.min(value, MAX_LIMIT)
}

function cursorOf(raw: string | undefined): DictationCursor | null {
  if (raw === undefined || raw === "") return null

  const cursor = decodeDictationCursor(raw)

  if (cursor === null) {
    throw new ValidationFailedError("The cursor is invalid.")
  }

  return cursor
}

function summaryOf(row: DictationRow, wordCount: number): DictationSummary {
  return {
    id: row.id,
    topicTitle: row.topic_title,
    topicTitleZh: row.topic_title_zh,
    wordCount,
    createdAt: row.created_at,
    photoType: row.photo_type as DictationPhotoType,
  }
}

function listSummary(row: DictationListRow): DictationSummary {
  return summaryOf(row, row.word_count)
}

function detailOf(row: DictationRow): DictationDetail {
  const words = JSON.parse(row.words) as DictationWordSnapshot[]

  return {
    ...summaryOf(row, words.length),
    topicId: row.topic_id,
    words,
    photo: {
      contentType: row.photo_type as DictationPhotoType,
      bytes: row.photo_bytes,
    },
  }
}

/**
 * The photo is private. It is never addressed by a public URL: the caller's
 * bearer token is checked before this function runs, and the response is
 * `no-store` with the stored content type and `nosniff`.
 */
async function photoResponse(
  c: Context<AppEnv>,
  row: DictationRow,
): Promise<Response> {
  const bucket = requireDictationPhotos(c.env)
  const object = await bucket.get(row.photo_key)

  if (object === null) throw new NotFoundError()

  return c.body(object.body, 200, {
    "Content-Type": row.photo_type,
    "Cache-Control": "private, no-store",
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
  })
}

/** The four owner routes, registered behind the existing `/v1/me` auth. */
export function registerOwnerDictationReviewRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/me/dictations", async (c) => {
    const oid = c.get("principal").oid
    const db = requireDb(c.env)
    const { rows, nextCursor } = await listDictations(
      db,
      oid,
      limitOf(c.req.query("limit")),
      cursorOf(c.req.query("before")),
    )

    return c.json({
      items: rows.map(listSummary),
      nextCursor:
        nextCursor === null ? null : encodeDictationCursor(nextCursor),
    })
  })

  app.get("/v1/me/dictations/:id", async (c) => {
    const oid = c.get("principal").oid
    const row = await readDictationForUser(
      requireDb(c.env),
      oid,
      c.req.param("id"),
    )

    if (row === null) throw new NotFoundError()

    return c.json(detailOf(row))
  })

  app.get("/v1/me/dictations/:id/photo", async (c) => {
    const oid = c.get("principal").oid
    const row = await readDictationForUser(
      requireDb(c.env),
      oid,
      c.req.param("id"),
    )

    if (row === null) throw new NotFoundError()

    return photoResponse(c, row)
  })

  app.delete("/v1/me/dictations/:id", async (c) => {
    const oid = c.get("principal").oid
    const db = requireDb(c.env)
    const photoKey = await deleteDictationForUser(
      db,
      oid,
      c.req.param("id"),
    )

    if (photoKey === null) throw new NotFoundError()

    // The row is the source of truth; a failed object delete leaves only an
    // unreferenced object, which the operator prefix cleanup can remove.
    const bucket = requireDictationPhotos(c.env)
    await bucket.delete(photoKey).catch((error: unknown) => {
      console.error("[dictation] Could not delete the photo object", {
        photoKey,
        error,
      })
    })

    return c.body(null, 204)
  })
}

/** Staff reads: the child picker and the read-only dictation review. */
export function registerAdminDictationReviewRoutes(app: Hono<AppEnv>): void {
  app.get("/v1/admin/profiles", async (c) => {
    const query = (c.req.query("q") ?? "").trim()

    if (query.length < 2) {
      throw new ValidationFailedError("Search needs at least two characters.")
    }

    return c.json({
      profiles: await searchDictationProfiles(
        requireDb(c.env),
        query,
        limitOf(c.req.query("limit")),
      ),
    })
  })

  app.get("/v1/admin/profiles/:oid/dictations", async (c) => {
    const { rows, nextCursor } = await listDictations(
      requireDb(c.env),
      c.req.param("oid"),
      limitOf(c.req.query("limit")),
      cursorOf(c.req.query("before")),
    )

    return c.json({
      items: rows.map(listSummary),
      nextCursor:
        nextCursor === null ? null : encodeDictationCursor(nextCursor),
    })
  })

  app.get("/v1/admin/profiles/:oid/dictations/:id", async (c) => {
    const row = await readDictationForUser(
      requireDb(c.env),
      c.req.param("oid"),
      c.req.param("id"),
    )

    if (row === null) throw new NotFoundError()

    return c.json(detailOf(row))
  })

  app.get("/v1/admin/profiles/:oid/dictations/:id/photo", async (c) => {
    const row = await readDictationForUser(
      requireDb(c.env),
      c.req.param("oid"),
      c.req.param("id"),
    )

    if (row === null) throw new NotFoundError()

    return photoResponse(c, row)
  })
}
