import type { AvatarExtension } from "./avatar"

/** Feature 74: badge image key and URL rules. */
export const MAX_BADGE_IMAGE_BYTES = 2 * 1024 * 1024
export const BADGE_IMAGE_CACHE_CONTROL =
  "public, max-age=31536000, immutable"

export type BadgeImageExtension = AvatarExtension

export function badgeImageKey(
  badgeId: string,
  id: string,
  ext: BadgeImageExtension,
): string {
  return `badge-images/${badgeId}/${id}.${ext}`
}

const BADGE_IMAGE_KEY =
  /^badge-images\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_-]+\.(?:png|jpg|webp)$/

export function isBadgeImageKey(key: string): boolean {
  if (!BADGE_IMAGE_KEY.test(key)) return false
  return !key.split("/").some((part) => part === "." || part === "..")
}

export function badgeImageUrl(origin: string, key: string): string {
  const rest = key.startsWith("badge-images/")
    ? key.slice("badge-images/".length)
    : key
  return `${origin}/v1/badge-images/${rest}`
}

export function keyFromBadgeImageUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null

  const prefix = "/v1/badge-images/"
  if (!parsed.pathname.startsWith(prefix)) return null

  const key = `badge-images/${parsed.pathname.slice(prefix.length)}`
  return isBadgeImageKey(key) ? key : null
}
