import { config } from "./config"
import { deriveStage } from "./progression"
import type { BuddyRecord, StageId } from "./types"

/**
 * Feature 57 — buddy growth and collection. Every rule that can be decided
 * from input alone lives here so the page, the Worker and the tests agree.
 */

export const BUDDY_LEGENDARY_XP =
  config.stages[config.stages.length - 1].minXp

/** The next stage threshold above `fedXp`, or null once Legendary. */
export function buddyNextStageTarget(fedXp: number): number | null {
  const xp = Math.max(0, fedXp)

  for (const stage of config.stages) {
    if (stage.minXp > xp) return stage.minXp
  }

  return null
}

export function isBuddyLegendary(fedXp: number): boolean {
  return fedXp >= BUDDY_LEGENDARY_XP
}

export interface BuddyGrowth {
  readonly stage: StageId
  readonly fedXp: number
  /** The bar's upper bound: the next threshold, or 2,000 at Legendary. */
  readonly target: number
  readonly legendary: boolean
}

export function buddyGrowth(fedXp: number): BuddyGrowth {
  const xp = Math.max(0, fedXp)
  const next = buddyNextStageTarget(xp)

  return {
    stage: deriveStage(xp),
    fedXp: xp,
    target: next ?? BUDDY_LEGENDARY_XP,
    legendary: next === null,
  }
}

/**
 * One Feed click moves at most the rest of the current stage and never more
 * than the wallet. Feeding stops at Legendary or an empty wallet.
 */
export function buddyFeedAmount(fedXp: number, wallet: number): number {
  const target = buddyNextStageTarget(fedXp)

  if (target === null || wallet <= 0) return 0

  const rest = target - Math.max(0, fedXp)

  return Math.max(0, Math.min(rest, Math.floor(wallet)))
}

export function collectionBuddies(
  buddies: readonly BuddyRecord[],
): BuddyRecord[] {
  return buddies.filter(
    (buddy) => buddy.fedXp >= BUDDY_LEGENDARY_XP || buddy.legendaryAt !== null,
  )
}

/** Avatars with no buddy row yet, in the bundled avatar order. */
export function uncollectedAvatarIds(
  avatarIds: readonly string[],
  buddies: readonly Pick<BuddyRecord, "avatarId">[],
): string[] {
  const taken = new Set(buddies.map((buddy) => buddy.avatarId))

  return avatarIds.filter((id) => !taken.has(id))
}

/** Selecting a new buddy requires a Legendary current buddy and an unused avatar. */
export function canSelectNewBuddy(
  current: Pick<BuddyRecord, "fedXp"> | null | undefined,
  buddies: readonly Pick<BuddyRecord, "avatarId">[],
  avatarIds: readonly string[],
): boolean {
  if (current === null || current === undefined) return false
  if (!isBuddyLegendary(current.fedXp)) return false

  return uncollectedAvatarIds(avatarIds, buddies).length > 0
}
