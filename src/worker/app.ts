import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"

import { registerAdminRoutes } from "./admin"
import { createTokenVerifier } from "./auth"
import type { TokenVerifier } from "./auth"
import { AVATAR_CACHE_CONTROL, isAvatarKey } from "./avatar"
import type { WorkerConfig } from "./config"
import {
  readConfig,
  requireAvatars,
  requireBadgeImages,
  requireBuddyImages,
  requireDb,
  requireShopImages,
  requireWordImages,
} from "./config"
import {
  contentEtag,
  ifNoneMatchMatches,
  readContent,
  readContentVersion,
} from "./content"
import type { AppEnv } from "./context"
import { corsMiddleware } from "./cors"
import { installErrorHandlers } from "./errors"
import { registerMeRoutes } from "./me"
import { WORD_IMAGE_CACHE_CONTROL, isWordImageKey } from "./wordImage"
import { SHOP_IMAGE_CACHE_CONTROL, isShopImageKey } from "./shopImage"
import { BUDDY_IMAGE_CACHE_CONTROL, isBuddyImageKey } from "./buddyImage"
import { BADGE_IMAGE_CACHE_CONTROL, isBadgeImageKey } from "./badgeImage"

/**
 * Paths the Worker answers, with the methods each accepts. The error handler
 * uses this to distinguish 404 from 405.
 */
export const ROUTES: Readonly<Record<string, readonly string[]>> = {
  "/health": ["GET"],
  "/v1/content": ["GET"],
  "/v1/me": ["GET"],
  "/v1/me/daily-tasks": ["GET"],
  "/v1/me/profile": ["POST", "PATCH"],
  "/v1/me/sessions": ["POST"],
  "/v1/me/challenges": ["GET", "POST"],
  "/v1/me/exams": ["GET", "POST"],
  "/v1/me/exams/:topicId": ["GET"],
  "/v1/me/metrics": ["POST"],
  "/v1/me/care": ["POST"],
  "/v1/me/buddy/feed": ["POST"],
  "/v1/me/buddy/select": ["POST"],
  "/v1/me/import": ["POST"],
  "/v1/me/avatar": ["POST", "DELETE"],
  "/v1/me/shop": ["GET"],
  "/v1/me/shop/purchase": ["POST"],
  "/v1/me/shop/cards/:id/use": ["POST"],
  "/v1/admin/content": ["GET"],
  "/v1/admin/access": ["GET"],
  "/v1/admin/topics": ["POST"],
  "/v1/admin/topics/order": ["PUT"],
  "/v1/admin/topics/:id": ["PATCH"],
  "/v1/admin/topics/:id/archive": ["POST"],
  "/v1/admin/topics/:id/restore": ["POST"],
  "/v1/admin/topics/:id/words-update.sql": ["GET"],
  "/v1/admin/topics/:id/activate": ["POST"],
  "/v1/admin/topics/:id/discard": ["POST"],
  "/v1/admin/packs": ["POST"],
  "/v1/admin/packs/order": ["PUT"],
  "/v1/admin/packs/:id": ["PATCH"],
  "/v1/admin/packs/:id/archive": ["POST"],
  "/v1/admin/packs/:id/restore": ["POST"],
  "/v1/admin/words": ["POST"],
  "/v1/admin/words/:id": ["PATCH"],
  "/v1/admin/words/:id/image": ["POST", "DELETE"],
  "/v1/admin/packs/:id/membership": ["PUT"],
  "/v1/admin/shop/items": ["GET", "POST"],
  "/v1/admin/shop/items/:id": ["GET", "PATCH"],
  "/v1/admin/shop/items/:id/image": ["POST", "DELETE"],
  "/v1/admin/buddies": ["GET", "POST"],
  "/v1/admin/buddies/order": ["PUT"],
  "/v1/admin/buddies/:id": ["GET", "PATCH"],
  "/v1/admin/buddies/:id/archive": ["POST"],
  "/v1/admin/buddies/:id/restore": ["POST"],
  "/v1/admin/buddies/:id/stages/:stage/image": ["POST", "DELETE"],
  "/v1/admin/badges": ["GET"],
  "/v1/admin/badges/:id": ["GET", "PATCH"],
  "/v1/admin/badges/:id/image": ["POST", "DELETE"],
}

/**
 * One verifier per configuration. `readConfig` already returns the same object
 * for the same values, so identity is enough and the remote JWKS cache is not
 * rebuilt on every request.
 */
let cachedVerifier: {
  readonly config: WorkerConfig
  readonly verify: TokenVerifier
} | undefined

function configVerifier(config: WorkerConfig): TokenVerifier {
  if (cachedVerifier?.config === config) return cachedVerifier.verify

  const verify = createTokenVerifier(config)
  cachedVerifier = { config, verify }
  return verify
}

export interface AppOptions {
  /** Injected by tests that mint tokens against a local key set. */
  readonly verifierFor?: (config: WorkerConfig) => TokenVerifier
}

const CONTENT_CACHE_CONTROL = "public, max-age=300"

const configMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("config", readConfig(c.env))
  await next()
}

export function createApp(options: AppOptions = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  // Configuration runs first: a missing var fails every path, including
  // /health, rather than leaving a partially configured API serving.
  app.use("*", configMiddleware)
  app.use("*", corsMiddleware())

  app.get("/health", async (c) => {
    const contentVersion = await readContentVersion(requireDb(c.env))

    c.header("Cache-Control", "no-store")
    return c.json({ ok: true, contentVersion })
  })

  // Public: content is read-only and the same for every caller. The ETag is
  // derived from `contentVersion`, so a corrected word reaches the client
  // without a rebuild while an unchanged version costs one 304.
  app.get("/v1/content", async (c) => {
    const bundle = await readContent(requireDb(c.env))
    const etag = contentEtag(bundle.meta.contentVersion)

    c.header("ETag", etag)
    c.header("Cache-Control", CONTENT_CACHE_CONTROL)

    if (ifNoneMatchMatches(c.req.header("If-None-Match"), etag)) {
      return c.body(null, 304)
    }

    return c.json(bundle)
  })

  // Public: an `<img>` cannot send a Bearer token. The path after the prefix
  // is the full R2 key, and only keys the upload route could have written are
  // read, so `..` and another prefix are refused before R2 is touched.
  app.get("/v1/avatars/*", async (c) => {
    const key = c.req.path.slice("/v1/avatars/".length)
    if (!isAvatarKey(key)) return c.notFound()
    const object = await requireAvatars(c.env).get(key)
    if (object === null) return c.notFound()
    c.header(
      "Content-Type",
      object.httpMetadata?.contentType ?? "application/octet-stream",
    )
    c.header("Cache-Control", AVATAR_CACHE_CONTROL)
    return c.body(object.body)
  })
  // Public: a word picture is fetched by an `<img>` that cannot send a token.
  // Only the key shape the upload route writes is read, so a traversal or
  // another prefix is refused before R2 is touched.
  app.get("/v1/images/*", async (c) => {
    const key = c.req.path.slice("/v1/images/".length)
    if (!isWordImageKey(key)) return c.notFound()
    const object = await requireWordImages(c.env).get(key)
    if (object === null) return c.notFound()
    c.header(
      "Content-Type",
      object.httpMetadata?.contentType ?? "application/octet-stream",
    )
    c.header("Cache-Control", WORD_IMAGE_CACHE_CONTROL)
    return c.body(object.body)
  })

  // Public shop card images (feature 72), same immutable pattern as word images.
  app.get("/v1/shop-images/*", async (c) => {
    const key = `shop-images/${c.req.path.slice("/v1/shop-images/".length)}`
    if (!isShopImageKey(key)) return c.notFound()
    const object = await requireShopImages(c.env).get(key)
    if (object === null) return c.notFound()
    c.header(
      "Content-Type",
      object.httpMetadata?.contentType ?? "application/octet-stream",
    )
    c.header("Cache-Control", SHOP_IMAGE_CACHE_CONTROL)
    return c.body(object.body)
  })

  // Public buddy stage images (feature 73), same immutable pattern.
  app.get("/v1/buddy-images/*", async (c) => {
    const key = `buddy-images/${c.req.path.slice("/v1/buddy-images/".length)}`
    if (!isBuddyImageKey(key)) return c.notFound()
    const object = await requireBuddyImages(c.env).get(key)
    if (object === null) return c.notFound()
    c.header(
      "Content-Type",
      object.httpMetadata?.contentType ?? "application/octet-stream",
    )
    c.header("Cache-Control", BUDDY_IMAGE_CACHE_CONTROL)
    return c.body(object.body)
  })

  // Public badge images (feature 74), same immutable pattern.
  app.get("/v1/badge-images/*", async (c) => {
    const key = `badge-images/${c.req.path.slice("/v1/badge-images/".length)}`
    if (!isBadgeImageKey(key)) return c.notFound()
    const object = await requireBadgeImages(c.env).get(key)
    if (object === null) return c.notFound()
    c.header(
      "Content-Type",
      object.httpMetadata?.contentType ?? "application/octet-stream",
    )
    c.header("Cache-Control", BADGE_IMAGE_CACHE_CONTROL)
    return c.body(object.body)
  })

  // Authenticated user data. Registered after the config and CORS middleware,
  // so a missing var fails before a token is even looked at.
  registerMeRoutes(app, {
    verifierFor: options.verifierFor ?? configVerifier,
  })

  // Staff-only content. Registered behind the same verifier factory as the
  // user routes, so a local test key set serves both.
  registerAdminRoutes(app, {
    verifierFor: options.verifierFor ?? configVerifier,
  })

  installErrorHandlers(app, ROUTES)
  return app
}
