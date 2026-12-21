import type { AvatarExtension } from "./avatar"

/** Shop card image rules (feature 72), following word-image conventions. */
export const MAX_SHOP_IMAGE_BYTES = 2 * 1024 * 1024
export const SHOP_IMAGE_CACHE_CONTROL = "public, max-age=31536000, immutable"

export type ShopImageExtension = AvatarExtension

export function shopImageKey(
  itemId: string,
  id: string,
  ext: ShopImageExtension,
): string {
  return `shop-images/${itemId}/${id}.${ext}`
}

const SHOP_IMAGE_KEY =
  /^shop-images\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(?:png|jpg|webp)$/

export function isShopImageKey(key: string): boolean {
  return SHOP_IMAGE_KEY.test(key)
}

export function shopImageUrl(origin: string, key: string): string {
  // The R2 key carries the `shop-images/` prefix, matching word images; the
  // public route already names the bucket, so it serves the key without it.
  const rest = key.startsWith("shop-images/")
    ? key.slice("shop-images/".length)
    : key
  return `${origin}/v1/shop-images/${rest}`
}

export function keyFromShopImageUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null

  const prefix = "/v1/shop-images/"
  if (!parsed.pathname.startsWith(prefix)) return null

  const key = `shop-images/${parsed.pathname.slice(prefix.length)}`
  return isShopImageKey(key) ? key : null
}
