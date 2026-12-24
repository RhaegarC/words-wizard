import type { Metric, Profile, Progress, SessionKind } from "./types"
import type { MetricName } from "./metrics"
import type { CareAction, MeResponse, PackIntroduction } from "./me"
import type {
  ChallengeHistoryItem,
  ChallengePage,
  ServerChallengeCommit,
} from "./challenge"
import type {
  ExamResult,
  ExamSubmission,
  TopicExam,
  TopicExamState,
} from "./exam"
import type { LegacyImportOutcome, LegacyImportPayload } from "./legacyImport"
import type {
  DictationDetail,
  DictationPage,
  DictationRecord,
  DictationSaveInput,
} from "./dictation"
import type { DailyTasks } from "./dailyTasks"
import type { ShopState } from "./shop"

/** A profile as created by feature 06; the API fixes the id from the token. */
export type NewProfile = Omit<Profile, "id">

/**
 * Fields a screen or the session commit may change; id and createdAt are
 * fixed, and the daily-task streak is server-owned (feature 60).
 */
export type ProfilePatch = Partial<
  Omit<Profile, "id" | "createdAt" | "streakCount" | "bestStreak" | "coins">
>

/** One word introduced in one pack, as the commit writes it. */
export interface IntroductionWrite {
  packId: string
  wordId: string
}

/** The session record carried alongside a commit. */
export interface SessionRecordInput {
  id: string
  kind: SessionKind
  localDate: string
  contentVersion: string
  finishedAt: number
}

/** What `commitSession` did with a payload. */
export type CommitOutcome = "saved" | "queued"

/** One progress row inside a session commit; the id comes from the token. */
export type SessionProgressWrite = Omit<Progress, "profileId">

/**
 * The single input to `commitSession`. Feature 09 builds it from a
 * `SessionResult`; the provider validates it before sending it.
 */
export interface SessionCommitPayload {
  profileId: string
  /** Session end. Metric rows use it as `updatedAt`. */
  now: number
  /** The session row the Worker stores under `(user, id)`. */
  session: SessionRecordInput
  /** Answer XP plus the completion bonus; never negative. */
  xpEarned: number
  /** Profile fields to merge onto the stored row. */
  profile: ProfilePatch
  /** The post-session state of every word the session touched. */
  progress: readonly SessionProgressWrite[]
  /** Packs in which this session introduced a word. */
  introductions: readonly IntroductionWrite[]
  /** Counter increments, keyed by a `METRIC_NAMES` value. */
  metrics: Partial<Record<MetricName, number>>
  /** Device-level flags set locally after a successful commit. */
  device?: Readonly<Record<string, unknown>>
}

/** Feature 53: the standard session commit plus the challenge's own counts. */
export interface ChallengeCommitPayload extends SessionCommitPayload {
  challenge: ServerChallengeCommit
}

export interface ChallengeCommitResult {
  /** The profile snapshot after the commit; replaces the cached `/v1/me`. */
  me: MeResponse
  /** The stored history row, identical on a replay. */
  challenge: ChallengeHistoryItem
}

/**
 * Every read and write of profile data goes through this seam. The online
 * provider implements it against the Worker; screens never call `fetch`.
 */
export interface ProgressProvider {
  /** The current identity's profile, or null before character creation. */
  getProfile(): Promise<Profile | null>
  /** Idempotent: returns the existing profile instead of adding a second. */
  createProfile(profile: NewProfile): Promise<Profile>
  updateProfile(id: string, patch: ProfilePatch): Promise<void>
  getProgress(profileId: string, wordId: string): Promise<Progress | null>
  getAllProgress(profileId: string): Promise<Progress[]>
  /** Rows recording which word was introduced in which pack. */
  getIntroductions(profileId: string): Promise<PackIntroduction[]>
  /** A retryable failure parks the payload in the outbox. */
  commitSession(payload: SessionCommitPayload): Promise<CommitOutcome>
  /** Save one finished timed challenge; online-only, idempotent by id. */
  saveChallenge(payload: ChallengeCommitPayload): Promise<ChallengeCommitResult>
  /** The caller's challenge history, newest first; `before` is the cursor. */
  listChallenges(before?: string | null): Promise<ChallengePage>
  /** Feature 59: today's derived daily tasks on the Worker's UTC+8 day. */
  getDailyTasks(force?: boolean): Promise<DailyTasks>
  /** Feature 72: active shop items, coin balance and owned cards. */
  getShop(): Promise<ShopState>
  /** Feature 72: buy one card instance atomically; returns the updated state. */
  purchaseShopItem(itemId: string): Promise<ShopState>
  /** Feature 72: mark one owned card Used; returns the updated state. */
  useOwnedCard(cardId: string): Promise<ShopState>
  /** Best-effort counter write; a failure is not surfaced to the child. */
  incrementMetric(
    profileId: string,
    name: MetricName,
    delta?: number,
  ): Promise<void>
  getMetrics(profileId: string): Promise<Metric[]>
  /** Every topic exam state for the signed-in identity. */
  getExams(): Promise<TopicExamState[]>
  /** One topic's gate, server-built parts and stored state. */
  getExam(topicId: string): Promise<TopicExam>
  /** Submit one exam part; the Worker owns the outcome and metrics. */
  submitExam(submission: ExamSubmission): Promise<ExamResult>
  /** The server applies the same pure Care rules as the page. */
  applyCare(action: CareAction): Promise<Profile>
  /** Feature 57: move capped XP from the wallet to the current buddy. */
  feedBuddy(): Promise<Profile>
  /** Feature 57: start an uncollected avatar after Legendary. */
  selectBuddy(avatarId: string): Promise<Profile>
  /** Store one completed dictation run and its required photo (feature 42). */
  saveDictation(input: DictationSaveInput): Promise<DictationRecord>
  /** The owner's records, newest first; `before` is the opaque cursor. */
  listDictations(before?: string | null): Promise<DictationPage>
  getDictation(id: string): Promise<DictationDetail>
  /** The private photo; `blob.type` is the stored content type. */
  getDictationPhoto(
    id: string,
  ): Promise<{ blob: Blob; contentType: string }>
  deleteDictation(id: string): Promise<void>
  /** Store a photo and return the profile carrying its new key. */
  uploadAvatar(file: File): Promise<Profile>
  /** Remove the stored photo; returns the profile with no key. */
  removeAvatar(): Promise<Profile>
  /**
   * Merge Mission 1 device data into this identity's rows (feature 27).
   * Idempotent; the response replaces the snapshot and carries the summary
   * and the merged profile.
   */
  importLegacyProgress(payload: LegacyImportPayload): Promise<LegacyImportOutcome>
  getDevice(key: string): Promise<unknown>
  setDevice(key: string, value: unknown): Promise<void>
}
