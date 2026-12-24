import { detectImageType, type AvatarExtension } from "./avatar"
import { STAGE_IDS } from "../shared/types"

/** Feature 73: buddy stage image rules, following word/shop image conventions. */
export const MAX_BUDDY_IMAGE_BYTES = 5 * 1024 * 1024
export const BUDDY_IMAGE_CACHE_CONTROL =
  "public, max-age=31536000, immutable"

export type BuddyImageExtension = AvatarExtension | "gif"

export interface DetectedBuddyImage {
  readonly mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif"
  readonly ext: BuddyImageExtension
}

const GIF87A = [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]
const GIF89A = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return (
    bytes.length >= prefix.length &&
    prefix.every((value, index) => bytes[index] === value)
  )
}

/** Buddy stage images additionally accept GIF87a/GIF89a. */
export function detectBuddyImageType(
  bytes: Uint8Array,
): DetectedBuddyImage | null {
  const common = detectImageType(bytes)
  if (common !== null) return common

  if (startsWith(bytes, GIF87A) || startsWith(bytes, GIF89A)) {
    return { mime: "image/gif", ext: "gif" }
  }

  return null
}

export function buddyImageKey(
  avatarId: string,
  stage: string,
  id: string,
  ext: BuddyImageExtension,
): string {
  return `buddy-images/${avatarId}/${stage}/${id}.${ext}`
}

const STAGE_PATTERN = STAGE_IDS.join("|")
const BUDDY_IMAGE_KEY = new RegExp(
  `^buddy-images/[A-Za-z0-9_-]+/(?:${STAGE_PATTERN})/[A-Za-z0-9_-]+\\.(?:png|jpg|webp|gif)$`,
)

export function isBuddyImageKey(key: string): boolean {
  return BUDDY_IMAGE_KEY.test(key)
}

export function buddyImageUrl(origin: string, key: string): string {
  const rest = key.startsWith("buddy-images/")
    ? key.slice("buddy-images/".length)
    : key
  return `${origin}/v1/buddy-images/${rest}`
}

export function keyFromBuddyImageUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null

  const prefix = "/v1/buddy-images/"
  if (!parsed.pathname.startsWith(prefix)) return null

  const key = `buddy-images/${parsed.pathname.slice(prefix.length)}`
  return isBuddyImageKey(key) ? key : null
}
