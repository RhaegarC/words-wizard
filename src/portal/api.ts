import type {
  AdminAccess,
  AdminMembership,
  AdminPack,
  AdminSnapshot,
  AdminTopic,
  AdminWord,
} from "../shared/admin"
import type {
  PackCreatePayload,
  PackPatchPayload,
  TopicCreatePayload,
  TopicPatchPayload,
  WordCreatePayload,
  WordPatchPayload,
} from "../shared/adminWrite"
import type { ContentIssue } from "../shared/content/types"
import type {
  DictationDetail,
  DictationPage,
  DictationProfile,
} from "../shared/dictation"
import type {
  BuddyCreateInput,
  BuddyListResponse,
  BuddyPatchInput,
  BuddyReadResponse,
  BuddyWriteResponse,
} from "../shared/buddies"
import type {
  BadgeCopyInput,
  BadgeListResponse,
  BadgeReadResponse,
  BadgeWriteResponse,
} from "../shared/badgeContent"
import type { StageId } from "../shared/types"
import type {
  ShopItem,
  ShopItemInput,
  ShopItemPatch,
} from "../shared/shop"

/**
 * The admin API client. A non-2xx response is an error the screen acts on:
 * 401 means the session expired, 403 means Access Denied, 409 is either a
 * stale editor or an archived row, and 422 carries the validator's findings.
 */
export class AdminRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly issues?: readonly unknown[],
  ) {
    super(message)
    this.name = "AdminRequestError"
  }
}

export interface TopicWriteResult {
  readonly contentVersion: string
  readonly warnings: ContentIssue[]
  readonly topic?: AdminTopic
  readonly packs?: AdminPack[]
  readonly words?: AdminWord[]
  readonly skipped?: string[]
}

export interface PackWriteResult {
  readonly contentVersion: string
  readonly warnings: ContentIssue[]
  readonly pack?: AdminPack
}

/**
 * A word write. Creating from a pack returns the membership that was extended
 * in the same batch, so the screen refreshes the pack without a second call.
 */
export interface WordWriteResult {
  readonly contentVersion: string
  readonly warnings: ContentIssue[]
  readonly word?: AdminWord
  readonly membership?: AdminMembership
}

export interface MembershipWriteResult {
  readonly contentVersion: string
  readonly warnings: ContentIssue[]
  readonly membership?: AdminMembership
}

export interface AdminApi {
  access(): Promise<AdminAccess>
  snapshot(): Promise<AdminSnapshot>

  createTopic(
    input: TopicCreatePayload,
    contentVersion: string,
  ): Promise<TopicWriteResult>
  updateTopic(
    topicId: string,
    input: TopicPatchPayload,
    contentVersion: string,
  ): Promise<TopicWriteResult>
  setTopicArchived(
    topicId: string,
    archived: boolean,
    contentVersion: string,
  ): Promise<TopicWriteResult>
  activateTopic(
    topicId: string,
    contentVersion: string,
  ): Promise<TopicWriteResult>
  discardTopic(
    topicId: string,
    contentVersion: string,
  ): Promise<TopicWriteResult>
  downloadUpdateScript(topicId: string): Promise<Blob>
  orderTopics(
    ids: readonly string[],
    contentVersion: string,
  ): Promise<TopicWriteResult>
  createPack(
    input: PackCreatePayload,
    contentVersion: string,
  ): Promise<PackWriteResult>
  updatePack(
    packId: string,
    input: PackPatchPayload,
    contentVersion: string,
  ): Promise<PackWriteResult>
  setPackArchived(
    packId: string,
    archived: boolean,
    contentVersion: string,
  ): Promise<PackWriteResult>
  orderPacks(
    topicId: string,
    ids: readonly string[],
    contentVersion: string,
  ): Promise<PackWriteResult>
  createWord(
    input: WordCreatePayload,
    contentVersion: string,
  ): Promise<WordWriteResult>
  updateWord(
    wordId: string,
    input: WordPatchPayload,
    contentVersion: string,
  ): Promise<WordWriteResult>
  uploadWordImage(
    wordId: string,
    file: Blob,
    contentVersion: string,
  ): Promise<WordWriteResult>
  removeWordImage(
    wordId: string,
    contentVersion: string,
  ): Promise<WordWriteResult>
  saveMembership(
    packId: string,
    ids: readonly string[],
    contentVersion: string,
  ): Promise<MembershipWriteResult>

  /** Read-only dictation review (feature 43). */
  searchProfiles(query: string): Promise<{ profiles: DictationProfile[] }>
  listChildDictations(
    oid: string,
    before?: string | null,
  ): Promise<DictationPage>
  getChildDictation(oid: string, id: string): Promise<DictationDetail>
  getChildDictationPhoto(oid: string, id: string): Promise<Blob>

  /** Feature 72: admin shop item catalogue and images. */
  listShopItems(): Promise<{ items: ShopItem[] }>
  getShopItem(itemId: string): Promise<{ item: ShopItem }>
  createShopItem(input: ShopItemInput): Promise<{ item: ShopItem }>
  updateShopItem(
    itemId: string,
    patch: ShopItemPatch,
  ): Promise<{ item: ShopItem }>
  uploadShopItemImage(itemId: string, file: Blob): Promise<{ item: ShopItem }>
  removeShopItemImage(itemId: string): Promise<{ item: ShopItem }>

  /** Feature 73: admin buddy catalogue and stage images. */
  listBuddies(): Promise<BuddyListResponse>
  getBuddy(buddyId: string): Promise<BuddyReadResponse>
  createBuddy(
    input: BuddyCreateInput,
    contentVersion: string,
  ): Promise<BuddyWriteResponse>
  updateBuddy(
    buddyId: string,
    input: BuddyPatchInput,
    contentVersion: string,
  ): Promise<BuddyWriteResponse>
  orderBuddies(
    ids: readonly string[],
    contentVersion: string,
  ): Promise<BuddyWriteResponse>
  setBuddyArchived(
    buddyId: string,
    archived: boolean,
    contentVersion: string,
  ): Promise<BuddyWriteResponse>
  uploadBuddyStageImage(
    buddyId: string,
    stage: StageId,
    file: Blob,
    contentVersion: string,
  ): Promise<BuddyWriteResponse>
  removeBuddyStageImage(
    buddyId: string,
    stage: StageId,
    contentVersion: string,
  ): Promise<BuddyWriteResponse>

  /** Feature 74: admin badge content/image overrides. */
  listBadges(): Promise<BadgeListResponse>
  getBadge(badgeId: string): Promise<BadgeReadResponse>
  updateBadgeCopy(
    badgeId: string,
    copy: BadgeCopyInput | null,
    contentVersion: string,
  ): Promise<BadgeWriteResponse>
  uploadBadgeImage(
    badgeId: string,
    file: Blob,
    contentVersion: string,
  ): Promise<BadgeWriteResponse>
  removeBadgeImage(
    badgeId: string,
    contentVersion: string,
  ): Promise<BadgeWriteResponse>
}

interface ErrorPayload {
  code?: string
  message?: string
  issues?: readonly unknown[]
}

async function readError(response: Response): Promise<ErrorPayload> {
  try {
    const payload = (await response.json()) as { error?: ErrorPayload }
    return payload.error ?? {}
  } catch {
    return {}
  }
}

async function send<T>(
  request: typeof fetch,
  apiBaseUrl: string,
  token: string,
  path: string,
  init: RequestInit,
): Promise<T> {
  let response: Response

  try {
    response = await request(`${apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    })
  } catch {
    throw new AdminRequestError(0, "The server could not be reached.")
  }

  if (!response.ok) {
    const payload = await readError(response)

    throw new AdminRequestError(
      response.status,
      response.status === 403
        ? "This account does not have admin access."
        : (payload.message ?? "The admin request failed."),
      payload.code,
      payload.issues,
    )
  }

  return (await response.json()) as T
}

function jsonInit(method: string, body: unknown, contentVersion: string): RequestInit {
  return {
    method,
    headers: {
      "Content-Type": "application/json",
      "If-Match": `"${contentVersion}"`,
    },
    body: JSON.stringify(body),
  }
}

/**
 * One client bound to a token and an API origin. The token is captured when
 * the shell loads; a refreshed token rebuilds the client.
 */
export function createAdminApi(
  apiBaseUrl: string,
  token: string,
  request: typeof fetch = fetch,
): AdminApi {
  const get = <T>(path: string): Promise<T> =>
    send<T>(request, apiBaseUrl, token, path, {
      headers: { "Content-Type": "application/json" },
    })

  const write = <T>(
    path: string,
    method: string,
    body: unknown,
    contentVersion: string,
  ): Promise<T> =>
    send<T>(
      request,
      apiBaseUrl,
      token,
      path,
      jsonInit(method, body, contentVersion),
    )

  const shopWrite = <T>(
    path: string,
    method: string,
    body?: unknown,
  ): Promise<T> =>
    send<T>(request, apiBaseUrl, token, path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
    })

  const blob = async (path: string, fallback: string): Promise<Blob> => {
    let response: Response

    try {
      response = await request(`${apiBaseUrl}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch {
      throw new AdminRequestError(0, "The server could not be reached.")
    }

    if (!response.ok) {
      const payload = await readError(response)
      throw new AdminRequestError(
        response.status,
        payload.message ?? fallback,
        payload.code,
      )
    }

    return response.blob()
  }

  const photo = (path: string): Promise<Blob> =>
    blob(path, "The photo could not be loaded.")

  return {
    access: () => get<AdminAccess>("/v1/admin/access"),
    snapshot: () => get<AdminSnapshot>("/v1/admin/content"),

    createTopic: (input, contentVersion) =>
      write<TopicWriteResult>("/v1/admin/topics", "POST", input, contentVersion),
    updateTopic: (topicId, input, contentVersion) =>
      write<TopicWriteResult>(
        `/v1/admin/topics/${topicId}`,
        "PATCH",
        input,
        contentVersion,
      ),
    setTopicArchived: (topicId, archived, contentVersion) =>
      write<TopicWriteResult>(
        `/v1/admin/topics/${topicId}/${archived ? "archive" : "restore"}`,
        "POST",
        {},
        contentVersion,
      ),
    activateTopic: (topicId, contentVersion) =>
      write<TopicWriteResult>(
        `/v1/admin/topics/${topicId}/activate`,
        "POST",
        {},
        contentVersion,
      ),
    discardTopic: (topicId, contentVersion) =>
      write<TopicWriteResult>(
        `/v1/admin/topics/${topicId}/discard`,
        "POST",
        {},
        contentVersion,
      ),
    downloadUpdateScript: (topicId) =>
      blob(
        `/v1/admin/topics/${encodeURIComponent(topicId)}/words-update.sql`,
        "The UPDATE script could not be downloaded.",
      ),
    orderTopics: (ids, contentVersion) =>
      write<TopicWriteResult>(
        "/v1/admin/topics/order",
        "PUT",
        { ids: [...ids] },
        contentVersion,
      ),

    createPack: (input, contentVersion) =>
      write<PackWriteResult>("/v1/admin/packs", "POST", input, contentVersion),
    updatePack: (packId, input, contentVersion) =>
      write<PackWriteResult>(
        `/v1/admin/packs/${packId}`,
        "PATCH",
        input,
        contentVersion,
      ),
    setPackArchived: (packId, archived, contentVersion) =>
      write<PackWriteResult>(
        `/v1/admin/packs/${packId}/${archived ? "archive" : "restore"}`,
        "POST",
        {},
        contentVersion,
      ),
    orderPacks: (topicId, ids, contentVersion) =>
      write<PackWriteResult>(
        "/v1/admin/packs/order",
        "PUT",
        { topicId, ids: [...ids] },
        contentVersion,
      ),

    createWord: (input, contentVersion) =>
      write<WordWriteResult>("/v1/admin/words", "POST", input, contentVersion),
    updateWord: (wordId, input, contentVersion) =>
      write<WordWriteResult>(
        `/v1/admin/words/${wordId}`,
        "PATCH",
        input,
        contentVersion,
      ),
    // No Content-Type: the browser sets the multipart boundary itself.
    uploadWordImage: (wordId, file, contentVersion) => {
      const body = new FormData()
      body.append("file", file)

      return send<WordWriteResult>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/words/${wordId}/image`,
        {
          method: "POST",
          headers: { "If-Match": `"${contentVersion}"` },
          body,
        },
      )
    },
    removeWordImage: (wordId, contentVersion) =>
      send<WordWriteResult>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/words/${wordId}/image`,
        {
          method: "DELETE",
          headers: { "If-Match": `"${contentVersion}"` },
        },
      ),
    saveMembership: (packId, ids, contentVersion) =>
      write<MembershipWriteResult>(
        `/v1/admin/packs/${packId}/membership`,
        "PUT",
        { ids: [...ids] },
        contentVersion,
      ),

    searchProfiles: (query) =>
      get<{ profiles: DictationProfile[] }>(
        `/v1/admin/profiles?q=${encodeURIComponent(query)}`,
      ),
    listChildDictations: (oid, before = null) =>
      get<DictationPage>(
        `/v1/admin/profiles/${encodeURIComponent(oid)}/dictations${
          before === null ? "" : `?before=${encodeURIComponent(before)}`
        }`,
      ),
    getChildDictation: (oid, id) =>
      get<DictationDetail>(
        `/v1/admin/profiles/${encodeURIComponent(oid)}/dictations/${encodeURIComponent(id)}`,
      ),
    getChildDictationPhoto: (oid, id) =>
      photo(
        `/v1/admin/profiles/${encodeURIComponent(oid)}/dictations/${encodeURIComponent(id)}/photo`,
      ),

    listShopItems: () => get<{ items: ShopItem[] }>("/v1/admin/shop/items"),
    getShopItem: (itemId) =>
      get<{ item: ShopItem }>(
        `/v1/admin/shop/items/${encodeURIComponent(itemId)}`,
      ),
    createShopItem: (input) =>
      shopWrite<{ item: ShopItem }>("/v1/admin/shop/items", "POST", input),
    updateShopItem: (itemId, patch) =>
      shopWrite<{ item: ShopItem }>(
        `/v1/admin/shop/items/${encodeURIComponent(itemId)}`,
        "PATCH",
        patch,
      ),
    uploadShopItemImage: (itemId, file) => {
      const body = new FormData()
      body.append("file", file)
      return send<{ item: ShopItem }>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/shop/items/${encodeURIComponent(itemId)}/image`,
        { method: "POST", body },
      )
    },
    removeShopItemImage: (itemId) =>
      shopWrite<{ item: ShopItem }>(
        `/v1/admin/shop/items/${encodeURIComponent(itemId)}/image`,
        "DELETE",
      ),

    listBuddies: () => get<BuddyListResponse>("/v1/admin/buddies"),
    getBuddy: (buddyId) =>
      get<BuddyReadResponse>(
        `/v1/admin/buddies/${encodeURIComponent(buddyId)}`,
      ),
    createBuddy: (input, contentVersion) =>
      write<BuddyWriteResponse>("/v1/admin/buddies", "POST", input, contentVersion),
    updateBuddy: (buddyId, input, contentVersion) =>
      write<BuddyWriteResponse>(
        `/v1/admin/buddies/${encodeURIComponent(buddyId)}`,
        "PATCH",
        input,
        contentVersion,
      ),
    orderBuddies: (ids, contentVersion) =>
      write<BuddyWriteResponse>(
        "/v1/admin/buddies/order",
        "PUT",
        { ids: [...ids] },
        contentVersion,
      ),
    setBuddyArchived: (buddyId, archived, contentVersion) =>
      write<BuddyWriteResponse>(
        `/v1/admin/buddies/${encodeURIComponent(buddyId)}/${archived ? "archive" : "restore"}`,
        "POST",
        {},
        contentVersion,
      ),
    uploadBuddyStageImage: (buddyId, stage, file, contentVersion) => {
      const body = new FormData()
      body.append("file", file)

      return send<BuddyWriteResponse>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/buddies/${encodeURIComponent(buddyId)}/stages/${encodeURIComponent(stage)}/image`,
        {
          method: "POST",
          headers: { "If-Match": `"${contentVersion}"` },
          body,
        },
      )
    },
    removeBuddyStageImage: (buddyId, stage, contentVersion) =>
      send<BuddyWriteResponse>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/buddies/${encodeURIComponent(buddyId)}/stages/${encodeURIComponent(stage)}/image`,
        {
          method: "DELETE",
          headers: { "If-Match": `"${contentVersion}"` },
        },
      ),

    listBadges: () => get<BadgeListResponse>("/v1/admin/badges"),
    getBadge: (badgeId) =>
      get<BadgeReadResponse>(
        `/v1/admin/badges/${encodeURIComponent(badgeId)}`,
      ),
    updateBadgeCopy: (badgeId, copy, contentVersion) =>
      write<BadgeWriteResponse>(
        `/v1/admin/badges/${encodeURIComponent(badgeId)}`,
        "PATCH",
        copy ?? {
          nameEn: "",
          nameZh: "",
          descriptionEn: "",
          descriptionZh: "",
        },
        contentVersion,
      ),
    uploadBadgeImage: (badgeId, file, contentVersion) => {
      const body = new FormData()
      body.append("file", file)

      return send<BadgeWriteResponse>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/badges/${encodeURIComponent(badgeId)}/image`,
        {
          method: "POST",
          headers: { "If-Match": `"${contentVersion}"` },
          body,
        },
      )
    },
    removeBadgeImage: (badgeId, contentVersion) =>
      send<BadgeWriteResponse>(
        request,
        apiBaseUrl,
        token,
        `/v1/admin/badges/${encodeURIComponent(badgeId)}/image`,
        {
          method: "DELETE",
          headers: { "If-Match": `"${contentVersion}"` },
        },
      ),
  }
}

// The feature-28 helpers stay for callers that only read.
export function fetchAdminAccess(
  apiBaseUrl: string,
  token: string,
): Promise<AdminAccess> {
  return createAdminApi(apiBaseUrl, token).access()
}

export function fetchAdminSnapshot(
  apiBaseUrl: string,
  token: string,
): Promise<AdminSnapshot> {
  return createAdminApi(apiBaseUrl, token).snapshot()
}
