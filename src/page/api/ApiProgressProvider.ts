import type {
  LegacyImportOutcome,
  LegacyImportPayload,
  LegacyImportResponse,
} from "@shared/legacyImport"
import type {
  ExamResult,
  ExamSubmission,
  TopicExam,
  TopicExamState,
} from "@shared/exam"
import type { PackIntroduction, MeResponse, ServerProfile } from "@shared/me"
import type { MetricName } from "@shared/metrics"
import type {
  DictationDetail,
  DictationPage,
  DictationRecord,
  DictationSaveInput,
} from "@shared/dictation"
import type { ChallengePage } from "@shared/challenge"
import { utc8DayKey, type DailyTasks } from "@shared/dailyTasks"
import type { ShopState } from "@shared/shop"
import type {
  ChallengeCommitPayload,
  ChallengeCommitResult,
  CommitOutcome,
  NewProfile,
  ProfilePatch,
  ProgressProvider,
  SessionCommitPayload,
} from "@shared/provider"
import type { ServerSessionCommitPayload } from "@shared/sessionPayload"
import { validateSessionPayload } from "@shared/sessionPayload"
import type { Metric, Profile, Progress } from "@shared/types"

import { ApiError, type ApiClient } from "./client"
import { clearHistoryCache } from "./historyCache"
import {
  clearDailyTasksCache,
  dailyTasksCacheGeneration,
  readDailyTasksCache,
  writeDailyTasksCache,
} from "./dailyTasksCache"
import {
  clearDictationPhotoCache,
  loadCachedDictationPhoto,
} from "./dictationPhotoCache"
import { Outbox, type StorageLike } from "./outbox"

/**
 * `ProgressProvider` against the Worker.
 *
 * Every read answers from one `GET /v1/me` snapshot held in memory; boot
 * refreshes it, and every write that returns fresh state replaces it. A reload
 * re-fetches, so nothing about a person is persisted locally except the pending
 * commits and device flags.
 */

export const DEVICE_STORAGE_KEY = "words-wizard.device"

export interface ApiProgressProviderOptions {
  readonly client: ApiClient
  /** The verified token's `oid`, or null when nobody is signed in. */
  readonly identity: () => string | null
  readonly outbox?: Outbox
  readonly storage?: StorageLike
  readonly now?: () => number
}

/** Feature 64/71: the Profile history tabs load five records per page. */
const HISTORY_PAGE_LIMIT = 5

function historyQuery(before: string | null): string {
  const params = new URLSearchParams({ limit: String(HISTORY_PAGE_LIMIT) })

  if (before !== null) params.set("before", before)

  return params.toString()
}

export class ApiProgressProvider implements ProgressProvider {
  private readonly client: ApiClient
  private readonly identity: () => string | null
  private readonly outbox: Outbox | undefined
  private readonly storage: StorageLike | undefined
  private readonly now: () => number
  private snapshot: MeResponse | null = null
  private dailyTasksRequests = new Map<string, Promise<DailyTasks>>()

  constructor(options: ApiProgressProviderOptions) {
    this.client = options.client
    this.identity = options.identity
    this.outbox = options.outbox
    this.storage = options.storage
    this.now = options.now ?? Date.now
  }

  /** Re-read `/v1/me` and return the mapped profile (`null` before creation). */
  async refresh(): Promise<Profile | null> {
    const oid = this.requireIdentity()
    const response = await this.client.request<MeResponse>("/v1/me")

    this.snapshot = response

    return response.profile === null ? null : mapProfile(response.profile, oid)
  }

  async getProfile(): Promise<Profile | null> {
    const oid = this.requireIdentity()
    const snapshot = await this.ensureSnapshot()

    return snapshot.profile === null ? null : mapProfile(snapshot.profile, oid)
  }

  async createProfile(profile: NewProfile): Promise<Profile> {
    const oid = this.requireIdentity()
    const created = await this.client.request<ServerProfile>("/v1/me/profile", {
      method: "POST",
      body: {
        characterName: profile.characterName,
        nickname: profile.nickname,
        avatar: profile.avatar,
        currentTopicId: profile.currentTopicId,
        locale: profile.locale,
        now: this.now(),
      },
    })

    // The server may have returned the existing profile rather than a new
    // one; refreshing is what makes the snapshot authoritative either way.
    await this.refresh()

    return mapProfile(created, oid)
  }

  async updateProfile(id: string, patch: ProfilePatch): Promise<void> {
    if (id !== this.requireIdentity()) {
      throw new Error(`Profile ${id} is not the signed-in identity`)
    }

    const body = toProfilePatch(patch)

    if (Object.keys(body).length === 0) {
      return
    }

    const updated = await this.client.request<ServerProfile>("/v1/me/profile", {
      method: "PATCH",
      body,
    })

    if (this.snapshot !== null) {
      this.snapshot = { ...this.snapshot, profile: updated }
    }

    // Changing topic changes the server's noNewWords calculation for today.
    if (patch.currentTopicId !== undefined) {
      this.invalidateDailyTasks(id)
    }
  }

  async getProgress(
    profileId: string,
    wordId: string,
  ): Promise<Progress | null> {
    const rows = await this.getAllProgress(profileId)

    return rows.find((row) => row.wordId === wordId) ?? null
  }

  async getAllProgress(profileId: string): Promise<Progress[]> {
    if (profileId !== this.requireIdentity()) {
      return []
    }

    const snapshot = await this.ensureSnapshot()

    return snapshot.progress.map((row) => ({
      ...row,
      profileId,
    }))
  }

  async getIntroductions(profileId: string): Promise<PackIntroduction[]> {
    if (profileId !== this.requireIdentity()) {
      return []
    }

    return (await this.ensureSnapshot()).introductions
  }

  async getExams(): Promise<TopicExamState[]> {
    this.requireIdentity()

    const response = await this.client.request<{ exams: TopicExamState[] }>(
      "/v1/me/exams",
    )

    return response.exams
  }

  async getExam(topicId: string): Promise<TopicExam> {
    this.requireIdentity()

    return this.client.request<TopicExam>(
      `/v1/me/exams/${encodeURIComponent(topicId)}`,
    )
  }

  async submitExam(submission: ExamSubmission): Promise<ExamResult> {
    this.requireIdentity()

    return this.client.request<ExamResult>("/v1/me/exams", {
      method: "POST",
      body: submission,
    })
  }

  async getDailyTasks(force = false): Promise<DailyTasks> {
    const oid = this.requireIdentity()
    const requestedAt = this.now()
    const day = utc8DayKey(requestedAt)
    const key = `${oid}:${day}`

    if (!force) {
      const cached = readDailyTasksCache(oid, requestedAt)
      if (cached !== null) return cached

      const pending = this.dailyTasksRequests.get(key)
      if (pending !== undefined) return pending
    }

    const generation = dailyTasksCacheGeneration()
    const request = this.client
      .request<DailyTasks>("/v1/me/daily-tasks")
      .then((tasks) => {
        if (
          generation === dailyTasksCacheGeneration() &&
          tasks.day === day
        ) {
          writeDailyTasksCache(oid, requestedAt, tasks)
        }

        return tasks
      })
      .finally(() => {
        if (this.dailyTasksRequests.get(key) === request) {
          this.dailyTasksRequests.delete(key)
        }
      })

    this.dailyTasksRequests.set(key, request)
    return request
  }

  private invalidateDailyTasks(identity?: string): void {
    clearDailyTasksCache(identity)

    for (const key of [...this.dailyTasksRequests.keys()]) {
      if (identity === undefined || key.startsWith(`${identity}:`)) {
        this.dailyTasksRequests.delete(key)
      }
    }
  }

  async getShop(): Promise<ShopState> {
    this.requireIdentity()

    return this.client.request<ShopState>("/v1/me/shop")
  }

  async purchaseShopItem(itemId: string): Promise<ShopState> {
    this.requireIdentity()

    const state = await this.client.request<ShopState>(
      "/v1/me/shop/purchase",
      { method: "POST", body: { itemId } },
    )
    this.applyCoins(state.coins)
    return state
  }

  async useOwnedCard(cardId: string): Promise<ShopState> {
    this.requireIdentity()

    const state = await this.client.request<ShopState>(
      `/v1/me/shop/cards/${encodeURIComponent(cardId)}/use`,
      { method: "POST" },
    )
    this.applyCoins(state.coins)
    return state
  }

  private applyCoins(coins: number): void {
    if (this.snapshot?.profile) {
      this.snapshot = {
        ...this.snapshot,
        profile: { ...this.snapshot.profile, coins },
      }
    }
  }

  async getMetrics(profileId: string): Promise<Metric[]> {
    if (profileId !== this.requireIdentity()) {
      return []
    }

    const snapshot = await this.ensureSnapshot()

    return snapshot.metrics.map((row) => ({
      profileId,
      name: row.name,
      value: row.value,
      updatedAt: row.updatedAt,
    }))
  }

  async commitSession(payload: SessionCommitPayload): Promise<CommitOutcome> {
    const issues = validateSessionPayload(payload)

    if (issues.length > 0) {
      throw new Error(`Invalid session payload: ${issues.join(", ")}`)
    }

    try {
      await this.sendCommit(payload)
      this.outbox?.remove(payload.session.id)
      return "saved"
    } catch (error) {
      if (error instanceof ApiError && error.retryable) {
        this.outbox?.enqueue(payload, this.now())
        return "queued"
      }

      throw error
    }
  }

  /**
   * The raw send, without the outbox decision. Boot's drain replays a stored
   * payload through this so a still-failing replay is not re-queued under a
   * new timestamp.
   */
  /** Feature 53: one idempotent challenge commit; online-only, no outbox. */
  async saveChallenge(
    payload: ChallengeCommitPayload,
  ): Promise<ChallengeCommitResult> {
    const issues = validateSessionPayload(payload)

    if (issues.length > 0) {
      throw new Error(`Invalid session payload: ${issues.join(", ")}`)
    }

    const oid = this.requireIdentity()

    const response = await this.client.request<ChallengeCommitResult>(
      "/v1/me/challenges",
      {
        method: "POST",
        body: { ...toServerPayload(payload), challenge: payload.challenge },
      },
    )

    this.snapshot = response.me
    clearHistoryCache("challenges", oid)
    this.invalidateDailyTasks(oid)
    return response
  }

  async listChallenges(
    before: string | null = null,
  ): Promise<ChallengePage> {
    this.requireIdentity()

    const query = historyQuery(before)

    return this.client.request<ChallengePage>(`/v1/me/challenges?${query}`)
  }

  async sendCommit(payload: SessionCommitPayload): Promise<MeResponse> {
    const oid = this.requireIdentity()

    const response = await this.client.request<MeResponse>("/v1/me/sessions", {
      method: "POST",
      body: toServerPayload(payload),
    })

    this.snapshot = response
    this.invalidateDailyTasks(oid)

    return response
  }

  async incrementMetric(
    profileId: string,
    name: MetricName,
    delta = 1,
  ): Promise<void> {
    if (profileId !== this.requireIdentity()) {
      throw new Error(`Metric ${name} was addressed to another identity`)
    }

    const body = { name, delta, eventId: eventId() }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await this.client.request("/v1/me/metrics", { method: "POST", body })
        return
      } catch (error) {
        if (attempt === 0 && error instanceof ApiError && error.retryable) {
          continue
        }

        throw error
      }
    }
  }

  async applyCare(action: "freeze" | "quickWake"): Promise<Profile> {
    const oid = this.requireIdentity()
    const response = await this.client.request<{ profile: ServerProfile }>(
      "/v1/me/care",
      { method: "POST", body: { action, eventId: eventId() } },
    )

    if (this.snapshot !== null) {
      this.snapshot = { ...this.snapshot, profile: response.profile }
    }

    return mapProfile(response.profile, oid)
  }

  async feedBuddy(): Promise<Profile> {
    const oid = this.requireIdentity()
    const response = await this.client.request<MeResponse>(
      "/v1/me/buddy/feed",
      { method: "POST" },
    )

    this.snapshot = response
    if (response.profile === null) {
      throw new Error("No profile exists for this identity")
    }

    return mapProfile(response.profile, oid)
  }

  async selectBuddy(avatarId: string): Promise<Profile> {
    const oid = this.requireIdentity()
    const response = await this.client.request<MeResponse>(
      "/v1/me/buddy/select",
      { method: "POST", body: { avatarId } },
    )

    this.snapshot = response
    if (response.profile === null) {
      throw new Error("No profile exists for this identity")
    }

    return mapProfile(response.profile, oid)
  }

  async saveDictation(
    input: DictationSaveInput,
  ): Promise<DictationRecord> {
    const oid = this.identity()
    const form = new FormData()
    form.append("id", input.id)
    form.append("topicId", input.topicId)
    form.append("words", JSON.stringify(input.wordIds))
    form.append("file", input.photo, "paper.jpg")

    const record = await this.client.requestMultipart<DictationRecord>(
      "/v1/me/dictations",
      form,
    )

    clearHistoryCache("dictations", oid ?? undefined)
    this.invalidateDailyTasks(oid ?? undefined)

    // Feature 60: saving a dictation can complete the day's third task and
    // advance the server-owned streak. Refresh the snapshot so the return to
    // Home/Badges reads the new effective streak; a failed refresh must not
    // turn a saved record into a save error.
    try {
      await this.refresh()
    } catch (reason) {
      console.warn("[dictation] Could not refresh the profile after save", reason)
    }

    return record
  }

  async listDictations(
    before: string | null = null,
  ): Promise<DictationPage> {
    const query = historyQuery(before)

    return this.client.request<DictationPage>(`/v1/me/dictations?${query}`)
  }

  async getDictation(id: string): Promise<DictationDetail> {
    return this.client.request<DictationDetail>(
      `/v1/me/dictations/${encodeURIComponent(id)}`,
    )
  }

  async getDictationPhoto(
    id: string,
  ): Promise<{ blob: Blob; contentType: string }> {
    const oid = this.requireIdentity()

    return loadCachedDictationPhoto(oid, id, async () => {
      const blob = await this.client.requestBlob(
        `/v1/me/dictations/${encodeURIComponent(id)}/photo`,
      )

      return { blob, contentType: blob.type }
    })
  }

  async deleteDictation(id: string): Promise<void> {
    const oid = this.identity()
    await this.client.request<void>(
      `/v1/me/dictations/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    )
    clearHistoryCache("dictations", oid ?? undefined)
    this.invalidateDailyTasks(oid ?? undefined)
    if (oid !== null) clearDictationPhotoCache(oid, id)
  }

  async uploadAvatar(file: File): Promise<Profile> {
    const oid = this.requireIdentity()
    const form = new FormData()
    form.append("file", file)
    const { key } = await this.client.requestMultipart<{ key: string }>(
      "/v1/me/avatar",
      form,
    )
    return this.withAvatarKey(key, oid)
  }

  async removeAvatar(): Promise<Profile> {
    const oid = this.requireIdentity()
    await this.client.request<void>("/v1/me/avatar", { method: "DELETE" })
    return this.withAvatarKey(null, oid)
  }

  async importLegacyProgress(
    payload: LegacyImportPayload,
  ): Promise<LegacyImportOutcome> {
    const oid = this.requireIdentity()
    const response = await this.client.request<LegacyImportResponse>(
      "/v1/me/import",
      { method: "POST", body: payload },
    )

    // The response carries the full post-import `/v1/me`, so the snapshot is
    // replaced in one round trip rather than read again.
    this.snapshot = response.me

    if (response.me.profile === null) {
      throw new Error("The import response carried no profile")
    }

    const { me: _me, ...summary } = response
    return { ...summary, profile: mapProfile(response.me.profile, oid) }
  }

  /**
   * The route answers with the key alone; the rest of the profile is already
   * in the snapshot, so the change is applied there without a second fetch.
   */
  private async withAvatarKey(
    key: string | null,
    oid: string,
  ): Promise<Profile> {
    const snapshot = await this.ensureSnapshot()
    if (snapshot.profile === null) {
      throw new Error("No profile exists for this identity")
    }
    const profile = { ...snapshot.profile, userAvatarKey: key }
    this.snapshot = { ...snapshot, profile }
    return mapProfile(profile, oid)
  }

  async getDevice(key: string): Promise<unknown> {
    return this.readDevice()[key]
  }

  async setDevice(key: string, value: unknown): Promise<void> {
    const device = this.readDevice()
    device[key] = value

    try {
      this.storageOrLocal()?.setItem(DEVICE_STORAGE_KEY, JSON.stringify(device))
    } catch {
      // Device flags are supporting state; a blocked store costs a diagnostic,
      // not the app.
    }
  }

  private async ensureSnapshot(): Promise<MeResponse> {
    this.requireIdentity()

    if (this.snapshot === null) {
      await this.refresh()
    }

    if (this.snapshot === null) {
      throw new Error("The /v1/me snapshot could not be loaded")
    }

    return this.snapshot
  }

  private requireIdentity(): string {
    const oid = this.identity()

    if (oid === null || oid.trim() === "") {
      throw new Error("No signed-in identity")
    }

    return oid
  }

  private readDevice(): Record<string, unknown> {
    try {
      const raw = this.storageOrLocal()?.getItem(DEVICE_STORAGE_KEY)

      if (raw === null || raw === undefined) {
        return {}
      }

      const parsed: unknown = JSON.parse(raw)

      return typeof parsed === "object" &&
        parsed !== null &&
        !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {}
    } catch {
      return {}
    }
  }

  private storageOrLocal(): StorageLike | undefined {
    return this.storage ?? globalThis.localStorage
  }
}

function mapProfile(profile: ServerProfile, id: string): Profile {
  return { ...profile, id }
}

function toProfilePatch(patch: ProfilePatch): Record<string, unknown> {
  const body: Record<string, unknown> = {}

  if (patch.currentTopicId !== undefined) body.currentTopicId = patch.currentTopicId
  if (patch.locale !== undefined) body.locale = patch.locale
  if (patch.nickname !== undefined) body.nickname = patch.nickname

  return body
}

/**
 * The client's payload carries `profileId` and a flat `xpEarned`; the Worker
 * takes identity from the token and the XP on the session record.
 */
function toServerPayload(
  payload: SessionCommitPayload,
): ServerSessionCommitPayload {
  const patch = payload.profile
  const required = (
    key:
      | "xp"
      | "lastPracticeAt"
      | "frozenDays"
      | "careTokens"
      | "sessionsSinceLastToken"
      | "completedSessions",
  ): number => {
    const value = patch[key]

    if (value === undefined) {
      throw new Error(`The session commit is missing ${key}`)
    }

    return value
  }

  return {
    session: { ...payload.session, xpEarned: payload.xpEarned },
    now: payload.now,
    profile: {
      xp: required("xp"),
      lastPracticeAt: required("lastPracticeAt"),
      frozenDays: required("frozenDays"),
      careTokens: required("careTokens"),
      sessionsSinceLastToken: required("sessionsSinceLastToken"),
      completedSessions: required("completedSessions"),
      ...(patch.lastWakeAt === undefined
        ? {}
        : { lastWakeAt: patch.lastWakeAt }),
      ...(patch.lastMonthlyReviewAt === undefined
        ? {}
        : { lastMonthlyReviewAt: patch.lastMonthlyReviewAt }),
    },
    progress: payload.progress,
    introductions: payload.introductions.map((row) => ({
      ...row,
      introducedAt: payload.now,
    })),
    metrics: payload.metrics,
  }
}

/** A unique marker the server uses to apply a metric event once. */
function eventId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}
