import type { Hono, MiddlewareHandler } from "hono"

import {
  CHALLENGE_PAGE_LIMIT,
  decodeChallengeCursor,
  validateServerChallengePayload,
  type ServerChallengePayload,
} from "../shared/challenge"
import {
  DEFAULT_DICTATION_DIFFICULTY,
  DICTATION_MAX_BYTES,
  DICTATION_WORD_LIMIT,
  dictationXp,
  isDictationDifficulty,
  type DictationPhotoType,
  type DictationRecord,
} from "../shared/dictation"
import { parseExamSubmission } from "../shared/exam"
import { MAX_IMPORT_BODY_BYTES, parseLegacyImport } from "../shared/legacyImport"
import { validateServerSessionPayload } from "../shared/sessionPayload"
import type { ServerSessionCommitPayload } from "../shared/sessionPayload"

import {
  AVATAR_CACHE_CONTROL,
  MAX_AVATAR_BYTES,
  avatarKey,
  detectImageType,
} from "./avatar"
import { requireAuth } from "./auth"
import type { TokenVerifier } from "./auth"
import type { WorkerConfig } from "./config"
import { requireAvatars, requireDb, requireDictationPhotos } from "./config"
import { readContentRows, toContentBundle } from "./content"
import type { AppEnv } from "./context"
import {
  insertDictation,
  learnedWordIds,
  readDictation,
  type DictationRow,
} from "./db/dictation"
import { readDailyTasks } from "./db/dailyTasks"
import { dailyCompletionForActivity } from "./db/dailyStreak"
import { registerOwnerDictationReviewRoutes } from "./dictationReview"
import { registerShopOwnerRoutes } from "./shop"
import { readExamStates, readTopicExam, submitExam } from "./db/exams"
import {
  avatarExists,
  clearUserAvatar,
  commitChallenge,
  commitSession,
  createProfile,
  feedBuddy,
  selectBuddy,
  listChallenges,
  ensureUser,
  importLegacyData,
  patchProfile,
  readMe,
  readProfile,
  setUserAvatar,
  topicExists,
  writeMetric,
} from "./db/queries"
import {
  ClockOutOfRangeError,
  NotFoundError,
  ProfileNotFoundError,
  ValidationFailedError,
} from "./errors"
import {
  parseBuddySelect,
  parseCreateProfile,
  parseMetricEvent,
  parseProfilePatch,
} from "./profileInput"
import { readBody } from "./requestBody"

/**
 * The six authenticated user-data routes (feature 23).
 *
 * Identity is always the verified token's `oid`. No route reads a user id,
 * profile id, or `oid` from the body or the path, and an unknown body field is
 * rejected rather than merged. Responses carry `Cache-Control: no-store`
 * because they are one person's data.
 */

export interface MeRouterOptions {
  /** Resolves the verifier for the current configuration; cached by the app. */
  readonly verifierFor: (config: WorkerConfig) => TokenVerifier
}

export function registerMeRoutes(
  app: Hono<AppEnv>,
  options: MeRouterOptions,
): void {
  const auth: MiddlewareHandler<AppEnv> = async (c, next) => {
    c.header("Cache-Control", "no-store")
    await requireAuth(options.verifierFor(c.get("config")))(c, next)
  }

  app.use("/v1/me", auth)
  app.use("/v1/me/*", auth)

  app.get("/v1/me", async (c) => {
    const db = requireDb(c.env)

    const principal = c.get("principal")
    await ensureUser(db, principal.oid, principal, Date.now())
    return c.json(await readMe(db, principal.oid))
  })

  app.post("/v1/me/profile", async (c) => {
    const parsed = parseCreateProfile(await readBody(c), Date.now())
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const input = parsed.value

    // The allowlists are rows, not constants: an id is accepted only if D1 has it.
    if (!(await avatarExists(db, input.avatar))) {
      throw new ValidationFailedError("Unknown avatar.")
    }
    if (
      input.currentTopicId !== null &&
      !(await topicExists(db, input.currentTopicId))
    ) {
      throw new ValidationFailedError("Unknown topic.")
    }

    await ensureUser(db, principal.oid, principal, input.now)
    const result = await createProfile(
      db,
      principal.oid,
      { ...input, role: principal.role },
      input.now,
    )

    return c.json(result.profile, result.created ? 201 : 200)
  })

  app.patch("/v1/me/profile", async (c) => {
    const parsed = parseProfilePatch(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const patch = parsed.value

    await ensureUser(db, oid, principal, Date.now())
    if ((await readProfile(db, oid)) === null) throw new ProfileNotFoundError()

    if (
      patch.currentTopicId !== undefined &&
      patch.currentTopicId !== null &&
      !(await topicExists(db, patch.currentTopicId))
    ) {
      throw new ValidationFailedError("Unknown topic.")
    }

    const profile = await patchProfile(db, oid, patch)
    if (profile === null) throw new ProfileNotFoundError()
    return c.json(profile)
  })

  app.post("/v1/me/buddy/feed", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    await ensureUser(db, principal.oid, principal, now)
    return c.json(await feedBuddy(db, principal.oid, now))
  })

  app.post("/v1/me/buddy/select", async (c) => {
    const parsed = parseBuddySelect(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    await ensureUser(db, principal.oid, principal, now)
    return c.json(
      await selectBuddy(db, principal.oid, parsed.value.avatarId, now),
    )
  })

  app.post("/v1/me/sessions", async (c) => {
    const payload = await readBody(c, MAX_SESSION_BODY_BYTES)
    const issues = validateServerSessionPayload(payload, Date.now())

    // A clock outside the window has its own code; it is the one issue worth
    // answering differently because the client's device time is the cause.
    if (issues.includes("clock-out-of-range")) throw new ClockOutOfRangeError()
    if (issues.length > 0) throw new ValidationFailedError(describe(issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const now = Date.now()

    await ensureUser(db, oid, principal, now)
    return c.json(
      await commitSession(db, oid, payload as ServerSessionCommitPayload, now),
    )
  })

  app.post("/v1/me/challenges", async (c) => {
    const payload = await readBody(c)
    const issues = validateServerChallengePayload(payload, Date.now())

    if (issues.includes("clock-out-of-range")) throw new ClockOutOfRangeError()
    if (issues.length > 0) throw new ValidationFailedError(describe(issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const now = Date.now()

    await ensureUser(db, oid, principal, now)
    return c.json(
      await commitChallenge(db, oid, payload as ServerChallengePayload, now),
    )
  })

  app.get("/v1/me/daily-tasks", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const now = Date.now()

    await ensureUser(db, oid, principal, now)
    const profile = await readProfile(db, oid)
    if (profile === null) throw new ProfileNotFoundError()

    return c.json(
      await readDailyTasks(db, oid, profile.current_topic_id, now),
    )
  })

  app.get("/v1/me/challenges", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const now = Date.now()

    await ensureUser(db, oid, principal, now)
    if ((await readProfile(db, oid)) === null) {
      throw new ProfileNotFoundError()
    }

    const limit = parseChallengeLimit(c.req.query("limit"))
    const beforeRaw = c.req.query("before")
    const before =
      beforeRaw === undefined ? null : decodeChallengeCursor(beforeRaw)

    if (beforeRaw !== undefined && before === null) {
      throw new ValidationFailedError("The cursor is invalid.")
    }

    return c.json(await listChallenges(db, oid, limit, before))
  })

  app.get("/v1/me/exams", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    await ensureUser(db, principal.oid, principal, now)
    if ((await readProfile(db, principal.oid)) === null) {
      throw new ProfileNotFoundError()
    }

    return c.json({ exams: await readExamStates(db, principal.oid) })
  })

  app.get("/v1/me/exams/:topicId", async (c) => {
    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()
    const topicId = c.req.param("topicId")

    await ensureUser(db, principal.oid, principal, now)
    if ((await readProfile(db, principal.oid)) === null) {
      throw new ProfileNotFoundError()
    }
    if (!(await topicExists(db, topicId))) {
      throw new ValidationFailedError("Unknown topic.")
    }

    return c.json(await readTopicExam(db, principal.oid, topicId))
  })

  app.post("/v1/me/exams", async (c) => {
    const parsed = parseExamSubmission(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    await ensureUser(db, principal.oid, principal, now)
    if ((await readProfile(db, principal.oid)) === null) {
      throw new ProfileNotFoundError()
    }
    if (!(await topicExists(db, parsed.value.topicId))) {
      throw new ValidationFailedError("Unknown topic.")
    }

    return c.json(
      await submitExam(db, principal.oid, parsed.value, now),
    )
  })

  app.post("/v1/me/metrics", async (c) => {
    const parsed = parseMetricEvent(await readBody(c))
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const oid = principal.oid
    const now = Date.now()

    await ensureUser(db, oid, principal, now)
    return c.json(await writeMetric(db, oid, parsed.value, now))
  })

  app.post("/v1/me/import", async (c) => {
    // A whole Mission 1 history is larger than the other routes' bodies.
    const parsed = parseLegacyImport(
      await readBody(c, MAX_IMPORT_BODY_BYTES),
    )
    if (!parsed.ok) throw new ValidationFailedError(describe(parsed.issues))

    const db = requireDb(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    await ensureUser(db, principal.oid, principal, now)
    return c.json(await importLegacyData(db, principal.oid, parsed.value))
  })

  app.post("/v1/me/dictations", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireDictationPhotos(c.env)
    const principal = c.get("principal")
    const oid = principal.oid

    // A multipart wrapper is larger than the file; refuse an obviously large
    // body before parsing it, then the exact file size after.
    const declared = c.req.header("content-length")
    if (declared !== undefined) {
      const size = Number(declared)
      if (
        Number.isFinite(size) &&
        size > DICTATION_MAX_BYTES + MULTIPART_OVERHEAD
      ) {
        throw new ValidationFailedError("The photo exceeds 5 MB.")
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

    const id = typeof form["id"] === "string" ? form["id"].trim() : ""
    if (!DICTATION_ID.test(id)) {
      throw new ValidationFailedError("The record id must be a UUID.")
    }

    // A retry of a saved run returns it unchanged; an id owned by someone
    // else must not disclose that it exists.
    const existing = await readDictation(db, id)
    if (existing !== null) {
      if (existing.user_id !== oid) throw new NotFoundError()
      return c.json(toDictationRecord(existing), 200)
    }

    const topicId =
      typeof form["topicId"] === "string" ? form["topicId"].trim() : ""
    const wordIds = parseDictationWordIds(
      typeof form["words"] === "string" ? form["words"] : "",
    )

    const rawDifficulty = form["difficulty"]
    let difficulty = DEFAULT_DICTATION_DIFFICULTY
    if (rawDifficulty !== undefined && rawDifficulty !== "") {
      if (typeof rawDifficulty !== "string") {
        throw new ValidationFailedError("Unknown dictation difficulty.")
      }
      const trimmed = rawDifficulty.trim()
      if (!isDictationDifficulty(trimmed)) {
        throw new ValidationFailedError("Unknown dictation difficulty.")
      }
      difficulty = trimmed
    }
    const xpEarned = dictationXp(difficulty)

    const file = form["file"]
    if (!(file instanceof File)) {
      throw new ValidationFailedError("Attach exactly one `file` field.")
    }
    if (file.size > DICTATION_MAX_BYTES) {
      throw new ValidationFailedError("The photo exceeds 5 MB.")
    }

    const now = Date.now()
    await ensureUser(db, oid, principal, now)

    const bundle = toContentBundle(await readContentRows(db))
    const topic = bundle.topics.find((row) => row.id === topicId)
    if (topic === undefined) {
      throw new ValidationFailedError("Unknown topic.")
    }

    const wordsById = new Map(bundle.words.map((word) => [word.id, word]))
    for (const wordId of wordIds) {
      const word = wordsById.get(wordId)
      if (word === undefined || !word.topicIds.includes(topicId)) {
        throw new ValidationFailedError(`Word "${wordId}" is not in this topic.`)
      }
    }

    const learned = await learnedWordIds(db, oid, wordIds)
    if (wordIds.some((wordId) => !learned.has(wordId))) {
      throw new ValidationFailedError(
        "Every dictated word must already be learned.",
      )
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const detected = detectImageType(bytes)
    if (detected === null) {
      throw new ValidationFailedError(
        "Only JPEG, PNG, and WebP images are accepted.",
      )
    }

    const key = dictationPhotoKey(oid, id)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: "private, no-store",
      },
    })

    const row: DictationRow = {
      id,
      user_id: oid,
      topic_id: topic.id,
      topic_title: topic.title,
      topic_title_zh: topic.titleZh,
      words: JSON.stringify(
        wordIds.map((wordId) => ({
          wordId,
          text: wordsById.get(wordId)!.text,
        })),
      ),
      photo_key: key,
      photo_type: detected.mime,
      photo_bytes: bytes.length,
      created_at: now,
    }

    const profile = await readProfile(db, oid)
    const dailyUpdate =
      profile === null
        ? null
        : await dailyCompletionForActivity(
            db,
            oid,
            profile.current_topic_id,
            {
              count: profile.daily_streak_count,
              best: profile.daily_best_streak,
              lastDate: profile.daily_last_complete_date,
            },
            row.created_at,
            { dictation: true },
          )

    try {
      if (await insertDictation(db, row, dailyUpdate, xpEarned)) {
        return c.json(toDictationRecord(row), 201)
      }
    } catch (caught) {
      await bucket.delete(key).catch(() => undefined)
      throw caught
    }

    const winner = await readDictation(db, id)
    if (winner === null) {
      throw new Error("The dictation row vanished after the insert conflict.")
    }
    if (winner.user_id !== oid) {
      await bucket.delete(key).catch(() => undefined)
      throw new NotFoundError()
    }
    return c.json(toDictationRecord(winner), 200)
  })

  app.post("/v1/me/avatar", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireAvatars(c.env)
    const principal = c.get("principal")
    const now = Date.now()

    // A multipart wrapper is larger than the file; refuse an obviously large
    // body before parsing it, then the exact file size after.
    const declared = c.req.header("content-length")
    if (declared !== undefined) {
      const size = Number(declared)
      if (
        Number.isFinite(size) &&
        size > MAX_AVATAR_BYTES + MULTIPART_OVERHEAD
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
    if (file.size > MAX_AVATAR_BYTES) {
      throw new ValidationFailedError("The image exceeds 2 MB.")
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const detected = detectImageType(bytes)
    if (detected === null) {
      throw new ValidationFailedError(
        "Only JPEG, PNG, and WebP images are accepted.",
      )
    }

    await ensureUser(db, principal.oid, principal, now)
    const profile = await readProfile(db, principal.oid)
    if (profile === null) throw new ProfileNotFoundError()

    const key = avatarKey(principal.oid, crypto.randomUUID(), detected.ext)
    await bucket.put(key, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: AVATAR_CACHE_CONTROL,
      },
    })

    if (!(await setUserAvatar(db, principal.oid, key))) {
      // The row vanished between the read and the update: do not leave an
      // object no row points at.
      await bucket.delete(key).catch(() => undefined)
      throw new ProfileNotFoundError()
    }

    if (profile.user_avatar_key !== null) {
      await bucket.delete(profile.user_avatar_key).catch(() => undefined)
    }

    return c.json({ key })
  })

  registerOwnerDictationReviewRoutes(app)
  registerShopOwnerRoutes(app)

  app.delete("/v1/me/avatar", async (c) => {
    const db = requireDb(c.env)
    const bucket = requireAvatars(c.env)
    const principal = c.get("principal")

    await ensureUser(db, principal.oid, principal, Date.now())
    const profile = await readProfile(db, principal.oid)
    if (profile === null) throw new ProfileNotFoundError()

    // The row is the source of truth; a failed object delete leaves only an
    // unreferenced object, never a broken key.
    await clearUserAvatar(db, principal.oid)
    if (profile.user_avatar_key !== null) {
      await bucket.delete(profile.user_avatar_key).catch(() => undefined)
    }

    return c.body(null, 204)
  })
}

/** Room for multipart boundaries and part headers around the 2 MiB file. */
const MULTIPART_OVERHEAD = 64 * 1024

const DICTATION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function parseDictationWordIds(raw: string): string[] {
  let parsed: unknown

  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new ValidationFailedError("The word list must be a JSON array.")
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new ValidationFailedError("The word list must not be empty.")
  }
  if (parsed.length > DICTATION_WORD_LIMIT) {
    throw new ValidationFailedError(
      `A dictation holds at most ${DICTATION_WORD_LIMIT} words.`,
    )
  }

  const ids: string[] = []
  const seen = new Set<string>()

  for (const entry of parsed) {
    if (typeof entry !== "string" || entry.trim() === "") {
      throw new ValidationFailedError("Every word id must be a non-empty string.")
    }

    const wordId = entry.trim()
    if (seen.has(wordId)) {
      throw new ValidationFailedError("The word ids must be distinct.")
    }

    seen.add(wordId)
    ids.push(wordId)
  }

  return ids
}

/** A deterministic key: a retry overwrites the same object, never orphans one. */
function dictationPhotoKey(oid: string, id: string): string {
  return `dictation/${oid}/${id}`
}

function toDictationRecord(row: DictationRow): DictationRecord {
  return {
    id: row.id,
    topicId: row.topic_id,
    createdAt: row.created_at,
    wordCount: (JSON.parse(row.words) as unknown[]).length,
    photo: {
      contentType: row.photo_type as DictationPhotoType,
      bytes: row.photo_bytes,
    },
  }
}

const MAX_CHALLENGE_PAGE_LIMIT = 50

/** Feature 67: a whole daily pack's progress and introductions exceed 64 KiB. */
const MAX_SESSION_BODY_BYTES = 512 * 1024

function parseChallengeLimit(raw: string | undefined): number {
  if (raw === undefined) return CHALLENGE_PAGE_LIMIT
  if (!/^\d+$/.test(raw)) {
    throw new ValidationFailedError("The limit must be a positive integer.")
  }

  const value = Number(raw)

  if (!Number.isSafeInteger(value) || value < 1) {
    throw new ValidationFailedError("The limit must be a positive integer.")
  }

  return Math.min(value, MAX_CHALLENGE_PAGE_LIMIT)
}

function describe(issues: readonly string[]): string {
  return `The request body is not valid: ${[...new Set(issues)].join(", ")}.`
}
