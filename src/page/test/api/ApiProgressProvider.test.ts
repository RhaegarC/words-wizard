import { beforeEach, describe, expect, it, vi } from "vitest"

import { DEVICE_KEYS } from "@shared/device"
import { utc8DayKey } from "@shared/dailyTasks"
import type {
  ExamResult,
  ExamSubmission,
  TopicExam,
  TopicExamState,
} from "@shared/exam"
import type { MeResponse, ServerProfile } from "@shared/me"
import { METRIC_NAMES } from "@shared/metrics"
import type { SessionCommitPayload } from "@shared/provider"
import type { ShopState } from "@shared/shop"

import {
  ApiProgressProvider,
  type ApiProgressProviderOptions,
} from "../../api/ApiProgressProvider"
import {
  ApiError,
  type ApiClient,
  type ApiRequestOptions,
} from "../../api/client"
import {
  clearHistoryCache,
  readHistoryCache,
  writeHistoryCache,
} from "../../api/historyCache"
import { clearDailyTasksCache } from "../../api/dailyTasksCache"
import { clearDictationPhotoCache } from "../../api/dictationPhotoCache"
import { Outbox, type StorageLike } from "../../api/outbox"
import { configureProgressProvider } from "../../api/provider"

const NOW = 1_760_000_000_000
const DAY = 86_400_000

function memoryStorage(): StorageLike {
  const raw = new Map<string, string>()

  return {
    getItem: (key) => raw.get(key) ?? null,
    setItem: (key, value) => {
      raw.set(key, value)
    },
    removeItem: (key) => {
      raw.delete(key)
    },
  }
}

function serverProfile(overrides: Partial<ServerProfile> = {}): ServerProfile {
  return {
    name: "Mia",

    nickname: "Mia",
    characterName: "Mia",
    avatar: "alex",
    currentTopicId: null,
    xp: 100,
    coins: 0,
    createdAt: NOW,
    lastPracticeAt: NOW,
    completedSessions: 3,
    streakCount: 4,
    bestStreak: 5,
    lastMonthlyReviewAt: null,
    locale: "en",
    role: "user",
    userAvatarKey: null,
    buddyFedXp: 0,
    buddies: [],
    currentBuddyId: null,
    doubleXpFrom: null,
    doubleXpUntil: null,
    doubleCoinFrom: null,
    doubleCoinUntil: null,
    ...overrides,
  }
}

function me(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    email: null,
    profile: serverProfile(),
    progress: [
      {
        wordId: "w-1",
        status: "learning",
        strength: 0.4,
        nextReviewAt: NOW + DAY,
        correctCount: 1,
        wrongCount: 0,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        masteryXpAwarded: false,
      },
    ],
    metrics: [
      { name: METRIC_NAMES.sessionCompleted, value: 3, updatedAt: NOW },
    ],
    introductions: [{ packId: "p-1", wordId: "w-1", introducedAt: NOW }],
    ...overrides,
  }
}

function commitPayload(): SessionCommitPayload {
  return {
    profileId: "oid-1",
    now: NOW,
    session: {
      id: "session-1",
      kind: "daily",
      localDate: "2026-10-30",
      contentVersion: "v1",
      finishedAt: NOW,
    },
    xpEarned: 12,
    profile: {
      xp: 112,
      completedSessions: 4,
      lastPracticeAt: NOW,
    },
    progress: [
      {
        wordId: "w-1",
        status: "learning",
        strength: 0.6,
        nextReviewAt: NOW + DAY,
        correctCount: 2,
        wrongCount: 0,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        masteryXpAwarded: false,
      },
    ],
    introductions: [{ packId: "p-1", wordId: "w-1" }],
    metrics: { [METRIC_NAMES.sessionCompleted]: 1 },
  }
}

type Handler = (options: ApiRequestOptions & { form?: FormData }) => unknown

function fakeClient(
  routes: Record<string, Handler>,
): ApiClient & {
  request: ReturnType<typeof vi.fn>
  requestMultipart: ReturnType<typeof vi.fn>
  requestBlob: ReturnType<typeof vi.fn>
} {
  const request = vi.fn(
    async (path: string, options: ApiRequestOptions = {}) => {
      const handler = routes[`${options.method ?? "GET"} ${path}`]

      if (handler === undefined) {
        throw new Error(
          `unexpected request: ${options.method ?? "GET"} ${path}`,
        )
      }

      return handler(options)
    },
  )
  const requestMultipart = vi.fn(async (path: string, form: FormData) => {
    const handler = routes[`POST ${path}`]
    if (handler === undefined) {
      throw new Error(`unexpected form request: POST ${path}`)
    }
    return handler({ method: "POST", form })
  })
  const requestBlob = vi.fn(async (path: string) => {
    const handler = routes[`GET ${path}`]
    if (handler === undefined) {
      throw new Error(`unexpected blob request: GET ${path}`)
    }
    const result = await handler({ method: "GET" })
    if (!(result instanceof Blob)) {
      throw new Error(`blob route did not return a Blob: ${path}`)
    }
    return result
  })

  return {
    request: request as unknown as ApiClient["request"],
    requestMultipart:
      requestMultipart as unknown as ApiClient["requestMultipart"],
    requestBlob: requestBlob as unknown as ApiClient["requestBlob"],
  } as unknown as ApiClient & {
    request: ReturnType<typeof vi.fn>
    requestMultipart: ReturnType<typeof vi.fn>
    requestBlob: ReturnType<typeof vi.fn>
  }
}

function makeProvider(
  routes: Record<string, Handler>,
  overrides: Partial<ApiProgressProviderOptions> = {},
) {
  const client = fakeClient(routes)
  const outbox = new Outbox(memoryStorage())
  const provider = new ApiProgressProvider({
    client,
    identity: () => "oid-1",
    outbox,
    storage: memoryStorage(),
    now: () => NOW,
    ...overrides,
  })

  return { client, outbox, provider }
}

describe("ApiProgressProvider", () => {
  it("maps the snapshot with the token's oid as the profile id", async () => {
    const { provider } = makeProvider({ "GET /v1/me": () => me() })

    const profile = await provider.getProfile()

    expect(profile).toMatchObject({ id: "oid-1", characterName: "Mia" })
    await expect(provider.getAllProgress("oid-1")).resolves.toEqual([
      expect.objectContaining({ profileId: "oid-1", wordId: "w-1" }),
    ])
    await expect(provider.getIntroductions("oid-1")).resolves.toEqual([
      { packId: "p-1", wordId: "w-1", introducedAt: NOW },
    ])
    await expect(provider.getMetrics("oid-1")).resolves.toEqual([
      {
        profileId: "oid-1",
        name: METRIC_NAMES.sessionCompleted,
        value: 3,
        updatedAt: NOW,
      },
    ])
  })

  it("reads exam states and submits a part through the exam routes", async () => {
    const state: TopicExamState = {
      topicId: "craft",
      passedParts: 1,
      partCount: 2,
      contentVersion: "v1",
      attempts: 1,
      lastAttemptAt: NOW,
      completedAt: null,
    }
    const exam: TopicExam = {
      topicId: "craft",
      contentVersion: "v1",
      state: null,
      gate: { introduced: 2, total: 2, unlocked: true },
      parts: [{ index: 0, wordIds: ["w-1"] }],
      stale: false,
    }
    const result: ExamResult = {
      passed: true,
      missedWordId: null,
      correctSpelling: null,
      state: {
        passedParts: 1,
        partCount: 1,
        contentVersion: "v1",
        attempts: 1,
        lastAttemptAt: NOW,
        completedAt: NOW,
      },
    }
    const submission: ExamSubmission = {
      topicId: "craft",
      partIndex: 0,
      attemptId: "attempt-1",
      contentVersion: "v1",
      answers: [{ wordId: "w-1", answer: "one" }],
    }
    const { client, provider } = makeProvider({
      "GET /v1/me/exams": () => ({ exams: [state] }),
      "GET /v1/me/exams/craft": () => exam,
      "POST /v1/me/exams": () => result,
    })

    await expect(provider.getExams()).resolves.toEqual([state])
    await expect(provider.getExam("craft")).resolves.toEqual(exam)
    await expect(provider.submitExam(submission)).resolves.toEqual(result)
    expect(client.request).toHaveBeenCalledWith("/v1/me/exams", {
      method: "POST",
      body: submission,
    })
  })

  it("reads today's daily tasks from the Worker", async () => {
    const tasks = {
      day: "2026-10-30",
      newWords: true,
      dictation: false,
      challenge: false,
      completedCount: 1,
      done: false,
      noNewWords: false,
    }
    const { client, provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => tasks,
    })

    await expect(provider.getDailyTasks()).resolves.toEqual(tasks)
    expect(client.request).toHaveBeenCalledWith("/v1/me/daily-tasks")
  })

  it("reads the shop, buys a card and marks an owned card used", async () => {
    const item = {
      id: "card-gift",
      kind: "card" as const,
      buddyAvatarId: null,
      titleEn: "Gift",
      titleZh: "礼物",
      descriptionEn: "A gift.",
      descriptionZh: "一份礼物。",
      imageUrl: null,
      priceCoins: 2,
      stock: 1,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    }
    const card = {
      id: "owned-1",
      itemId: "card-gift",
      kind: "card" as const,
      buddyAvatarId: null,
      titleEn: "Gift",
      titleZh: "礼物",
      descriptionEn: "A gift.",
      descriptionZh: "一份礼物。",
      imageUrl: null,
      priceCoins: 2,
      purchasedAt: NOW,
      usedAt: null,
    }
    const beforeProfile = serverProfile({ coins: 10 })
    const boughtProfile = serverProfile({ coins: 8 })
    const before: ShopState = {
      coins: 10,
      items: [item],
      cards: [],
      profile: beforeProfile,
    }
    const bought: ShopState = {
      coins: 8,
      items: [{ ...item, stock: 0 }],
      cards: [card],
      profile: boughtProfile,
    }
    const used: ShopState = {
      coins: 8,
      items: [{ ...item, stock: 0 }],
      cards: [{ ...card, usedAt: NOW }],
      profile: boughtProfile,
    }
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me({ profile: beforeProfile }),
      "GET /v1/me/shop": () => before,
      "POST /v1/me/shop/purchase": () => bought,
      "POST /v1/me/shop/cards/owned-1/use": () => used,
    })

    await provider.getProfile()
    await expect(provider.getShop()).resolves.toEqual(before)
    expect(client.request).toHaveBeenCalledWith("/v1/me/shop")

    await expect(provider.purchaseShopItem("card-gift")).resolves.toEqual(bought)
    expect(client.request).toHaveBeenCalledWith("/v1/me/shop/purchase", {
      method: "POST",
      body: { itemId: "card-gift" },
    })
    await expect(provider.getProfile()).resolves.toMatchObject({ coins: 8 })

    await expect(provider.useOwnedCard("owned-1")).resolves.toEqual(used)
    expect(client.request).toHaveBeenCalledWith("/v1/me/shop/cards/owned-1/use", {
      method: "POST",
    })
    await expect(provider.getShop()).resolves.toEqual(before)
  })

  it("keeps fractional coin balances and prices through the provider", async () => {
    const item = {
      id: "card-quarter",
      kind: "card" as const,
      buddyAvatarId: null,
      titleEn: "Quarter Card",
      titleZh: "四分之一卡片",
      descriptionEn: "Costs 2.75 coins.",
      descriptionZh: "需要 2.75 金币。",
      imageUrl: null,
      priceCoins: 2.75,
      stock: 1,
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    }
    const card = {
      id: "owned-quarter",
      itemId: "card-quarter",
      kind: "card" as const,
      buddyAvatarId: null,
      titleEn: "Quarter Card",
      titleZh: "四分之一卡片",
      descriptionEn: "Costs 2.75 coins.",
      descriptionZh: "需要 2.75 金币。",
      imageUrl: null,
      priceCoins: 2.75,
      purchasedAt: NOW,
      usedAt: null,
    }
    const before: ShopState = {
      coins: 3.25,
      items: [item],
      cards: [],
      profile: serverProfile({ coins: 3.25 }),
    }
    const bought: ShopState = {
      coins: 0.5,
      items: [{ ...item, stock: 0 }],
      cards: [card],
      profile: serverProfile({ coins: 0.5 }),
    }
    const { provider } = makeProvider({
      "GET /v1/me": () => me({ profile: serverProfile({ coins: 3.25 }) }),
      "GET /v1/me/shop": () => before,
      "POST /v1/me/shop/purchase": () => bought,
    })

    await expect(provider.getProfile()).resolves.toMatchObject({ coins: 3.25 })
    await expect(provider.getShop()).resolves.toEqual(before)
    await expect(provider.purchaseShopItem("card-quarter")).resolves.toEqual(
      bought,
    )
    await expect(provider.getProfile()).resolves.toMatchObject({ coins: 0.5 })
  })

  it("returns null before a profile exists", async () => {
    const { provider } = makeProvider({
      "GET /v1/me": () => me({ profile: null }),
    })

    await expect(provider.getProfile()).resolves.toBeNull()
  })

  it("creates a profile through the API and refreshes", async () => {
    let created = false
    const { client, provider } = makeProvider({
      "POST /v1/me/profile": () => {
        created = true
        return serverProfile({ characterName: "Leo", avatar: "cody" })
      },
      "GET /v1/me": () =>
        created
          ? me({
              profile: serverProfile({ characterName: "Leo", avatar: "cody" }),
            })
          : me({ profile: null }),
    })

    const profile = await provider.createProfile({
      name: "Leo",

      nickname: "Leo",
      characterName: "Leo",
      avatar: "cody",
      currentTopicId: null,
      xp: 0,
      coins: 0,
      createdAt: NOW,
      lastPracticeAt: NOW,
      completedSessions: 0,
      streakCount: 0,
      bestStreak: 0,
      lastMonthlyReviewAt: null,
      locale: "en",
      buddyFedXp: 0,
      buddies: [],
    })

    expect(profile).toMatchObject({ id: "oid-1", characterName: "Leo" })
    expect(client.request).toHaveBeenCalledWith("/v1/me/profile", {
      method: "POST",
      body: {
        characterName: "Leo",
        nickname: "Leo",
        avatar: "cody",
        currentTopicId: null,
        locale: "en",
        now: NOW,
      },
    })
    expect(client.request).toHaveBeenCalledWith("/v1/me")
  })

  it("patches only the fields a screen may change", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "PATCH /v1/me/profile": () => serverProfile({ locale: "zh" }),
    })

    await provider.getProfile()
    await provider.updateProfile("oid-1", {
      locale: "zh",
      xp: 999,
      characterName: "Mia",
      avatar: "cody",
    })

    expect(client.request).toHaveBeenCalledWith("/v1/me/profile", {
      method: "PATCH",
      body: { locale: "zh" },
    })
    await expect(provider.getProfile()).resolves.toMatchObject({ locale: "zh" })
  })

  it("sends a nickname patch and keeps the refreshed snapshot", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "PATCH /v1/me/profile": () =>
        serverProfile({ name: "Mia", nickname: "Mia" }),
    })

    await provider.getProfile()
    await provider.updateProfile("oid-1", { nickname: "Mia" })

    expect(client.request).toHaveBeenCalledWith("/v1/me/profile", {
      method: "PATCH",
      body: { nickname: "Mia" },
    })
    await expect(provider.getProfile()).resolves.toMatchObject({
      name: "Mia",
      nickname: "Mia",
    })
  })

  it("maps a client commit onto the server payload and returns saved", async () => {
    const { client, outbox, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/sessions": () => me({ profile: serverProfile({ xp: 112 }) }),
    })

    await provider.getProfile()
    const outcome = await provider.commitSession(commitPayload())

    expect(outcome).toBe("saved")

    const body = client.request.mock.calls[1]?.[1] as ApiRequestOptions
    expect(body.body).toEqual({
      session: {
        id: "session-1",
        kind: "daily",
        localDate: "2026-10-30",
        contentVersion: "v1",
        xpEarned: 12,
        finishedAt: NOW,
      },
      now: NOW,
      profile: {
        xp: 112,
        lastPracticeAt: NOW,
        completedSessions: 4,
      },
      progress: [
        {
          wordId: "w-1",
          status: "learning",
          strength: 0.6,
          nextReviewAt: NOW + DAY,
          correctCount: 2,
          wrongCount: 0,
          firstSeenAt: NOW,
          lastSeenAt: NOW,
          masteryXpAwarded: false,
        },
      ],
      introductions: [{ packId: "p-1", wordId: "w-1", introducedAt: NOW }],
      metrics: { [METRIC_NAMES.sessionCompleted]: 1 },
    })
    expect(outbox.all()).toEqual([])
    await expect(provider.getProfile()).resolves.toMatchObject({ xp: 112 })
  })

  it("parks a retryable failure in the outbox and reports queued", async () => {
    const { outbox, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/sessions": () => {
        throw new ApiError("network", 0)
      },
    })

    await provider.getProfile()

    await expect(provider.commitSession(commitPayload())).resolves.toBe(
      "queued",
    )
    expect(outbox.all()).toEqual([{ payload: commitPayload(), queuedAt: NOW }])
  })

  it("refuses an invalid payload before any request", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
    })
    const invalid = commitPayload()
    invalid.profileId = ""

    await provider.getProfile()
    client.request.mockClear()

    await expect(provider.commitSession(invalid)).rejects.toThrow(
      /profile-id-missing/,
    )
    expect(client.request).not.toHaveBeenCalled()
  })

  it("surfaces a non-retryable commit failure without enqueueing", async () => {
    const { outbox, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/sessions": () => {
        throw new ApiError("validation_failed", 422)
      },
    })

    await provider.getProfile()

    await expect(provider.commitSession(commitPayload())).rejects.toMatchObject(
      {
        status: 422,
      },
    )
    expect(outbox.all()).toEqual([])
  })

  it("feeds the buddy and replaces the snapshot profile", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/buddy/feed": () =>
        me({
          profile: serverProfile({ xp: 600, buddyFedXp: 900 }),
        }),
    })

    await provider.getProfile()
    const profile = await provider.feedBuddy()

    expect(profile).toMatchObject({ id: "oid-1", xp: 600, buddyFedXp: 900 })
    expect(client.request).toHaveBeenCalledWith("/v1/me/buddy/feed", {
      method: "POST",
    })
  })

  it("uploads an avatar as multipart and replaces the snapshot profile", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/avatar": (options) => {
        expect(options.form?.get("file")).toBeInstanceOf(File)
        return { key: "avatars/oid-1/new.png" }
      },
    })
    await provider.getProfile()
    const file = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
      "me.png",
      {
        type: "image/png",
      },
    )
    const profile = await provider.uploadAvatar(file)
    expect(profile).toMatchObject({
      id: "oid-1",
      userAvatarKey: "avatars/oid-1/new.png",
    })
    expect(client.requestMultipart).toHaveBeenCalledTimes(1)
    expect(client.requestMultipart.mock.calls[0]?.[0]).toBe("/v1/me/avatar")
    await expect(provider.getProfile()).resolves.toMatchObject({
      userAvatarKey: "avatars/oid-1/new.png",
    })
  })
  it("removes the avatar with DELETE and clears the key in place", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () =>
        me({
          profile: serverProfile({ userAvatarKey: "avatars/oid-1/old.png" }),
        }),
      "DELETE /v1/me/avatar": () => undefined,
    })
    await provider.getProfile()
    const profile = await provider.removeAvatar()
    expect(client.request).toHaveBeenCalledWith("/v1/me/avatar", {
      method: "DELETE",
    })
    expect(profile).toMatchObject({ id: "oid-1", userAvatarKey: null })
    await expect(provider.getProfile()).resolves.toMatchObject({
      userAvatarKey: null,
    })
  })
  it("keeps the snapshot untouched when an upload is refused", async () => {
    const { provider } = makeProvider({
      "GET /v1/me": () =>
        me({
          profile: serverProfile({ userAvatarKey: "avatars/oid-1/old.png" }),
        }),
      "POST /v1/me/avatar": () => {
        throw new ApiError("validation_failed", 422, "Unsupported image.")
      },
    })
    await provider.getProfile()
    await expect(
      provider.uploadAvatar(new File([new Uint8Array([0])], "bad.gif")),
    ).rejects.toMatchObject({ status: 422 })
    await expect(provider.getProfile()).resolves.toMatchObject({
      userAvatarKey: "avatars/oid-1/old.png",
    })
  })
  it("writes a metric event with a generated id", async () => {
    const { client, provider } = makeProvider({
      "GET /v1/me": () => me(),
      "POST /v1/me/metrics": () => ({
        name: METRIC_NAMES.sessionAbandoned,
        value: 1,
        updatedAt: NOW,
      }),
    })

    await provider.getProfile()
    await provider.incrementMetric("oid-1", METRIC_NAMES.sessionAbandoned)

    expect(client.request).toHaveBeenCalledWith("/v1/me/metrics", {
      method: "POST",
      body: {
        name: METRIC_NAMES.sessionAbandoned,
        delta: 1,
        eventId: expect.any(String),
      },
    })
  })

  it("keeps device flags in local storage and never sends them", async () => {
    const storage = memoryStorage()
    const { client, provider } = makeProvider({}, { storage })

    await provider.setDevice(DEVICE_KEYS.lastBootAt, NOW)

    await expect(provider.getDevice(DEVICE_KEYS.lastBootAt)).resolves.toBe(NOW)
    expect(client.request).not.toHaveBeenCalled()
  })

  it("imports legacy data, replacing the snapshot from the response", async () => {
    const imported = me({
      profile: serverProfile({ xp: 500, completedSessions: 20 }),
      progress: [],
      metrics: [],
      introductions: [],
    })
    const { client, provider } = makeProvider({
      "POST /v1/me/import": () => ({
        progress: { imported: 12, skipped: 2 },
        metrics: { imported: 3, skipped: 1 },
        profileUpdated: true,
        me: imported,
      }),
    })
    const payload = {
      profile: {
        xp: 500,
        lastPracticeAt: NOW,
        completedSessions: 20,
        streakCount: 4,
        bestStreak: 5,
        lastStreakDate: "2026-10-30",
        lastMonthlyReviewAt: null,
      },
      progress: [],
      metrics: [],
    }

    const outcome = await provider.importLegacyProgress(payload)

    expect(client.request).toHaveBeenCalledWith("/v1/me/import", {
      method: "POST",
      body: payload,
    })
    expect(outcome).toEqual({
      progress: { imported: 12, skipped: 2 },
      metrics: { imported: 3, skipped: 1 },
      profileUpdated: true,
      profile: expect.objectContaining({ id: "oid-1", xp: 500 }),
    })
    await expect(provider.getProfile()).resolves.toMatchObject({ xp: 500 })
    await expect(provider.getAllProgress("oid-1")).resolves.toEqual([])
  })

  it("propagates an import failure and keeps the existing snapshot", async () => {
    const { provider } = makeProvider({
      "GET /v1/me": () => me({ profile: serverProfile({ xp: 100 }) }),
      "POST /v1/me/import": () => {
        throw new ApiError("validation_failed", 422, "Bad payload.")
      },
    })

    await provider.getProfile()
    await expect(
      provider.importLegacyProgress({
        profile: {
          xp: 1,
          lastPracticeAt: NOW,
          completedSessions: 0,
          streakCount: 0,
          bestStreak: 0,
          lastStreakDate: null,
          lastMonthlyReviewAt: null,
        },
        progress: [],
        metrics: [],
      }),
    ).rejects.toMatchObject({ status: 422 })
    await expect(provider.getProfile()).resolves.toMatchObject({ xp: 100 })
  })
})

describe("timed challenge", () => {
  it("saves through the challenge route and replaces the snapshot", async () => {
    const challenge = {
      id: "challenge-1",
      finishedAt: NOW,
      correctCount: 2,
      incorrectCount: 1,
      durationSeconds: 60,
      xpEarned: 7,
    }
    const response = {
      me: me({ profile: serverProfile({ xp: 107 }) }),
      challenge,
    }
    const base = commitPayload()
    const payload = {
      ...base,
      session: { ...base.session, id: "challenge-1", kind: "challenge" as const },
      challenge: {
        correctCount: 2,
        incorrectCount: 1,
        durationSeconds: 60,
        startedAt: NOW - 60_000,
      },
    }
    const { provider } = makeProvider({
      "GET /v1/me": () => me({ profile: serverProfile({ xp: 100 }) }),
      "POST /v1/me/challenges": (options) => {
        expect(options.body).toMatchObject({
          challenge: payload.challenge,
          session: { id: "challenge-1", kind: "challenge" },
        })
        return response
      },
      "GET /v1/me/challenges?limit=5": () => ({
        items: [challenge],
        nextCursor: "next",
      }),
      "GET /v1/me/challenges?limit=5&before=next": () => ({
        items: [],
        nextCursor: null,
      }),
    })

    await provider.getProfile()
    await expect(provider.saveChallenge(payload)).resolves.toEqual(response)
    await expect(provider.getProfile()).resolves.toMatchObject({ xp: 107 })
    await expect(provider.listChallenges()).resolves.toEqual({
      items: [challenge],
      nextCursor: "next",
    })
    await expect(provider.listChallenges("next")).resolves.toEqual({
      items: [],
      nextCursor: null,
    })
  })
})

describe("dictation history paging", () => {
  it("requests five records per page and carries the before cursor", async () => {
    const page = {
      items: [
        {
          id: "dictation-1",
          wordCount: 3,
          photo: { contentType: "image/png", bytes: 10 },
          createdAt: NOW,
        },
      ],
      nextCursor: "next",
    }
    const { client, provider } = makeProvider({
      "GET /v1/me/dictations?limit=5": () => page,
      "GET /v1/me/dictations?limit=5&before=next": () => ({
        items: [],
        nextCursor: null,
      }),
    })

    await expect(provider.listDictations()).resolves.toEqual(page)
    await expect(provider.listDictations("next")).resolves.toEqual({
      items: [],
      nextCursor: null,
    })
    expect(client.request).toHaveBeenCalledWith("/v1/me/dictations?limit=5")
    expect(client.request).toHaveBeenCalledWith(
      "/v1/me/dictations?limit=5&before=next",
    )
  })
})

describe("history cache invalidation", () => {
  beforeEach(() => {
    clearHistoryCache()
  })

  function seedCaches() {
    writeHistoryCache("dictations", "oid-1", {
      items: [{ id: "d-1" }],
      nextCursor: null,
    })
    writeHistoryCache("challenges", "oid-1", {
      items: [{ id: "c-1" }],
      nextCursor: null,
    })
    writeHistoryCache("dictations", "oid-2", {
      items: [{ id: "d-2" }],
      nextCursor: null,
    })
    writeHistoryCache("challenges", "oid-2", {
      items: [{ id: "c-2" }],
      nextCursor: null,
    })
  }

  it("clears the challenge list on a saved challenge and leaves other lists alone", async () => {
    const base = commitPayload()
    const payload = {
      ...base,
      session: { ...base.session, id: "challenge-1", kind: "challenge" as const },
      challenge: {
        correctCount: 1,
        incorrectCount: 0,
        durationSeconds: 30,
        startedAt: NOW - 30_000,
      },
    }
    const { provider } = makeProvider({
      "POST /v1/me/challenges": () => ({
        me: me(),
        challenge: {
          id: "challenge-1",
          finishedAt: NOW,
          correctCount: 1,
          incorrectCount: 0,
          durationSeconds: 30,
          xpEarned: 2,
        },
      }),
    })

    seedCaches()
    await provider.saveChallenge(payload)

    expect(readHistoryCache("challenges", "oid-1")).toBeNull()
    expect(readHistoryCache("dictations", "oid-1")).not.toBeNull()
    expect(readHistoryCache("challenges", "oid-2")).not.toBeNull()
  })

  it("clears the dictation list on a saved dictation", async () => {
    const { provider, client } = makeProvider({
      "POST /v1/me/dictations": (options) => {
        expect(options.form?.get("difficulty")).toBe("beginner")
        return {
        id: "dictation-1",
        topicId: "topic-1",
        createdAt: NOW,
        wordCount: 1,
        photo: { contentType: "image/jpeg", bytes: 3 },
        }
      },
      "GET /v1/me": () => me(),
    })

    seedCaches()
    await provider.saveDictation({
      id: "dictation-1",
      topicId: "topic-1",
      wordIds: ["w-1"],
      photo: new Blob(["abc"], { type: "image/jpeg" }),
      difficulty: "beginner",
    })

    expect(readHistoryCache("dictations", "oid-1")).toBeNull()
    expect(readHistoryCache("challenges", "oid-1")).not.toBeNull()
    expect(readHistoryCache("dictations", "oid-2")).not.toBeNull()
    expect(client.requestMultipart).toHaveBeenCalledWith(
      "/v1/me/dictations",
      expect.any(FormData),
    )
  })

  it("clears the dictation list on a deleted dictation", async () => {
    const { provider } = makeProvider({
      "DELETE /v1/me/dictations/dictation-1": () => undefined,
    })

    seedCaches()
    await provider.deleteDictation("dictation-1")

    expect(readHistoryCache("dictations", "oid-1")).toBeNull()
    expect(readHistoryCache("challenges", "oid-1")).not.toBeNull()
    expect(readHistoryCache("dictations", "oid-2")).not.toBeNull()
  })

  it("clears the history cache when the signed-in provider is removed", () => {
    seedCaches()
    configureProgressProvider(null)

    expect(readHistoryCache("dictations", "oid-1")).toBeNull()
    expect(readHistoryCache("challenges", "oid-1")).toBeNull()
    expect(readHistoryCache("dictations", "oid-2")).toBeNull()
  })
})

describe("feature 77 memory caches", () => {
  const baseTasks = {
    newWords: true,
    dictation: false,
    challenge: false,
    completedCount: 1,
    done: false,
    noNewWords: false,
  }

  function tasksFor(now: number) {
    return { ...baseTasks, day: utc8DayKey(now) }
  }

  beforeEach(() => {
    clearDailyTasksCache()
    clearDictationPhotoCache()
    clearHistoryCache()
  })

  it("reuses daily tasks per profile and UTC+8 day, and force bypasses the cache", async () => {
    let clock = NOW
    let requests = 0
    const { provider } = makeProvider(
      {
        "GET /v1/me/daily-tasks": () => {
          requests += 1
          return tasksFor(clock)
        },
      },
      { now: () => clock },
    )

    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(NOW))
    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(NOW))
    expect(requests).toBe(1)

    await provider.getDailyTasks(true)
    expect(requests).toBe(2)

    clock = NOW + DAY
    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(clock))
    expect(requests).toBe(3)
  })

  it("deduplicates concurrent daily-task reads", async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": async () => {
        requests += 1
        await gate
        return tasksFor(NOW)
      },
    })

    const first = provider.getDailyTasks()
    const second = provider.getDailyTasks()
    release()

    await expect(Promise.all([first, second])).resolves.toEqual([
      tasksFor(NOW),
      tasksFor(NOW),
    ])
    expect(requests).toBe(1)
  })

  it("does not cache a failed daily-tasks read", async () => {
    let attempts = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        attempts += 1
        if (attempts === 1) throw new ApiError("network", 0)
        return tasksFor(NOW)
      },
    })

    await expect(provider.getDailyTasks()).rejects.toMatchObject({ status: 0 })
    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(NOW))
    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(NOW))
    expect(attempts).toBe(2)
  })

  it("does not cache a response whose day does not match the requested day", async () => {
    let attempts = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        attempts += 1
        return attempts === 1
          ? { ...tasksFor(NOW), day: "2026-10-29" }
          : tasksFor(NOW)
      },
    })

    await provider.getDailyTasks()
    await expect(provider.getDailyTasks()).resolves.toEqual(tasksFor(NOW))
    expect(attempts).toBe(2)
  })

  it("invalidates daily tasks after a saved session commit", async () => {
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        requests += 1
        return tasksFor(NOW)
      },
      "POST /v1/me/sessions": () => me(),
    })

    await provider.getDailyTasks()
    await provider.commitSession(commitPayload())
    await provider.getDailyTasks()
    expect(requests).toBe(2)
  })

  it("invalidates daily tasks after switching topic", async () => {
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        requests += 1
        return tasksFor(NOW)
      },
      "PATCH /v1/me/profile": () =>
        serverProfile({ currentTopicId: "topic-2" }),
    })

    await provider.getDailyTasks()
    await provider.updateProfile("oid-1", { currentTopicId: "topic-2" })
    await provider.getDailyTasks()
    expect(requests).toBe(2)
  })

  it("does not let an in-flight daily-tasks read refill the cache after invalidation", async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": async () => {
        requests += 1
        if (requests === 1) await gate
        return tasksFor(NOW)
      },
      "GET /v1/me": () => me(),
      "POST /v1/me/dictations": () => ({
        id: "dictation-1",
        topicId: "topic-1",
        createdAt: NOW,
        wordCount: 1,
        photo: { contentType: "image/jpeg", bytes: 3 },
      }),
    })

    const staleRead = provider.getDailyTasks()
    await provider.saveDictation({
      id: "dictation-1",
      topicId: "topic-1",
      wordIds: ["w-1"],
      photo: new Blob(["abc"], { type: "image/jpeg" }),
      difficulty: "beginner",
    })
    release()
    await staleRead

    await provider.getDailyTasks()
    await provider.getDailyTasks()
    expect(requests).toBe(2)
  })

  it("invalidates daily tasks after a saved challenge", async () => {
    const base = commitPayload()
    const payload = {
      ...base,
      session: { ...base.session, id: "challenge-1", kind: "challenge" as const },
      challenge: {
        correctCount: 1,
        incorrectCount: 0,
        durationSeconds: 30,
        startedAt: NOW - 30_000,
      },
    }
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        requests += 1
        return tasksFor(NOW)
      },
      "POST /v1/me/challenges": () => ({
        me: me(),
        challenge: {
          id: "challenge-1",
          finishedAt: NOW,
          correctCount: 1,
          incorrectCount: 0,
          durationSeconds: 30,
          xpEarned: 2,
        },
      }),
    })

    await provider.getDailyTasks()
    await provider.saveChallenge(payload)
    await provider.getDailyTasks()
    expect(requests).toBe(2)
  })

  it("invalidates daily tasks after saving or deleting a dictation", async () => {
    let requests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        requests += 1
        return tasksFor(NOW)
      },
      "GET /v1/me": () => me(),
      "POST /v1/me/dictations": () => ({
        id: "dictation-1",
        topicId: "topic-1",
        createdAt: NOW,
        wordCount: 1,
        photo: { contentType: "image/jpeg", bytes: 3 },
      }),
      "DELETE /v1/me/dictations/dictation-1": () => undefined,
    })

    await provider.getDailyTasks()
    await provider.saveDictation({
      id: "dictation-1",
      topicId: "topic-1",
      wordIds: ["w-1"],
      photo: new Blob(["abc"], { type: "image/jpeg" }),
      difficulty: "beginner",
    })
    await provider.getDailyTasks()
    expect(requests).toBe(2)

    await provider.deleteDictation("dictation-1")
    await provider.getDailyTasks()
    expect(requests).toBe(3)
  })

  it("caches dictation photos by profile and id and clears on delete", async () => {
    let oid = "oid-1"
    const blob = new Blob(["photo"], { type: "image/png" })
    const { client, provider } = makeProvider(
      {
        "GET /v1/me/dictations/d-1/photo": () => blob,
        "DELETE /v1/me/dictations/d-1": () => undefined,
      },
      { identity: () => oid },
    )

    const first = await provider.getDictationPhoto("d-1")
    const second = await provider.getDictationPhoto("d-1")
    expect(second.blob).toBe(first.blob)
    expect(client.requestBlob).toHaveBeenCalledTimes(1)

    oid = "oid-2"
    await provider.getDictationPhoto("d-1")
    expect(client.requestBlob).toHaveBeenCalledTimes(2)

    oid = "oid-1"
    await provider.deleteDictation("d-1")
    await provider.getDictationPhoto("d-1")
    expect(client.requestBlob).toHaveBeenCalledTimes(3)
  })

  it("clears daily-task and photo caches when the signed-in provider is removed", async () => {
    const blob = new Blob(["photo"], { type: "image/png" })
    let taskRequests = 0
    let photoRequests = 0
    const { provider } = makeProvider({
      "GET /v1/me/daily-tasks": () => {
        taskRequests += 1
        return tasksFor(NOW)
      },
      "GET /v1/me/dictations/d-1/photo": () => {
        photoRequests += 1
        return blob
      },
    })

    configureProgressProvider(provider)
    await provider.getDailyTasks()
    await provider.getDictationPhoto("d-1")

    configureProgressProvider(null)
    await provider.getDailyTasks()
    await provider.getDictationPhoto("d-1")

    expect(taskRequests).toBe(2)
    expect(photoRequests).toBe(2)
  })
})
