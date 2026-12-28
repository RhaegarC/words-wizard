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

/** Feature 81: the current buddy instance, with an avatar fallback for old data. */
export function findCurrentBuddy<T extends Pick<BuddyRecord, "id" | "avatarId">>(
  buddies: readonly T[],
  currentBuddyId: string | null | undefined,
  avatarId: string,
): T | undefined {
  return (
    buddies.find((buddy) => buddy.id === currentBuddyId) ??
    buddies.find((buddy) => buddy.avatarId === avatarId)
  )
}

export interface OwnedBuddyGroup {
  readonly avatarId: string
  readonly count: number
}

/**
 * Feature 81: all owned buddy instances grouped by avatar in catalogue order,
 * including non-Legendary, current and archived-owned avatars.
 */
export function groupOwnedBuddies(
  buddies: readonly Pick<BuddyRecord, "avatarId">[],
  avatarIds: readonly string[],
): OwnedBuddyGroup[] {
  const counts = new Map<string, number>()

  for (const buddy of buddies) {
    counts.set(buddy.avatarId, (counts.get(buddy.avatarId) ?? 0) + 1)
  }

  const groups: OwnedBuddyGroup[] = []

  for (const avatarId of avatarIds) {
    const count = counts.get(avatarId)
    if (count !== undefined && count > 0) {
      groups.push({ avatarId, count })
      counts.delete(avatarId)
    }
  }

  for (const avatarId of [...counts.keys()].sort()) {
    groups.push({ avatarId, count: counts.get(avatarId)! })
  }

  return groups
}
