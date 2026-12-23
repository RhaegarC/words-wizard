import { getActiveAvatars, getTopic } from "../content"
import type { Avatar } from "@shared/content/types"
import type { Locale, Profile } from "@shared/types"
import {
  defaultNickname,
  validateCharacterName,
} from "@shared/characterName"

// The name rule is shared with the Worker's profile routes (feature 23).
export {
  DEFAULT_NICKNAMES,
  MAX_CHARACTER_NAME_CODE_POINTS,
  defaultNickname,
  validateCharacterName,
} from "@shared/characterName"
export type { NameRejection, NameValidation } from "@shared/characterName"

export type AvatarValidation = { ok: true; avatar: Avatar } | { ok: false }

export type NewCharacterInput = {
  characterName: string
  avatar: string
  /** Feature 76: initial account display name, else the locale fallback. */
  nickname?: string
}

/** Only an active avatar id from the catalogue may be stored. */
export function validateAvatarId(id: string): AvatarValidation {
  const avatar = getActiveAvatars().find((entry) => entry.id === id)

  return avatar ? { ok: true, avatar } : { ok: false }
}

/**
 * A fresh profile with every PRD §8.3 default. The topic is deliberately null:
 * the picker sets it, and Home must not guess one.
 */
export function buildNewProfile(
  input: NewCharacterInput,
  now: number,
  locale: Locale,
): Omit<Profile, "id"> {
  const accountName =
    input.nickname === undefined ? null : validateCharacterName(input.nickname)
  const nickname =
    accountName?.ok === true ? accountName.value : defaultNickname(locale)

  return {
    name: nickname,
    nickname,
    characterName: input.characterName,
    avatar: input.avatar,
    currentTopicId: null,
    xp: 0,
    coins: 0,
    createdAt: now,
    lastPracticeAt: now,
    lastWakeAt: null,
    frozenDays: 0,
    careTokens: 0,
    sessionsSinceLastToken: 0,
    completedSessions: 0,
    streakCount: 0,
    bestStreak: 0,
    lastMonthlyReviewAt: null,
    locale,
    buddyFedXp: 0,
    buddies: [],
  }
}

/**
 * The profile patch for a topic choice, or null when the id is not in the
 * bundled content. Screens never write a raw id from a click.
 */
export function resolveTopicChoice(topicId: string): {
  currentTopicId: string
} | null {
  return getTopic(topicId) ? { currentTopicId: topicId } : null
}
