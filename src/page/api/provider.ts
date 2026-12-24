import type { ProgressProvider } from "@shared/provider"

import type { ApiProgressProvider } from "./ApiProgressProvider"
import { clearDailyTasksCache } from "./dailyTasksCache"
import { clearDictationPhotoCache } from "./dictationPhotoCache"
import { clearHistoryCache } from "./historyCache"

/**
 * The app's one progress provider. Boot configures it with the signed-in
 * identity; screens keep importing a stable object and never see how it was
 * assembled.
 */

let configured: ApiProgressProvider | null = null

export function configureProgressProvider(
  provider: ApiProgressProvider | null,
): void {
  // Feature 71/77: signing out or replacing the signed-in provider clears the
  // in-memory Profile history lists, daily tasks and private dictation photos.
  if (provider === null || configured !== provider) {
    clearHistoryCache()
    clearDailyTasksCache()
    clearDictationPhotoCache()
  }

  configured = provider
}

export function activeProgressProvider(): ApiProgressProvider {
  if (configured === null) {
    throw new Error("The progress provider is not configured")
  }

  return configured
}

function requireProvider(): ApiProgressProvider {
  return activeProgressProvider()
}

export const progressProvider: ProgressProvider = {
  getProfile: () => requireProvider().getProfile(),
  createProfile: (profile) => requireProvider().createProfile(profile),
  updateProfile: (id, patch) => requireProvider().updateProfile(id, patch),
  getProgress: (profileId, wordId) =>
    requireProvider().getProgress(profileId, wordId),
  getAllProgress: (profileId) => requireProvider().getAllProgress(profileId),
  getIntroductions: (profileId) =>
    requireProvider().getIntroductions(profileId),
  commitSession: (payload) => requireProvider().commitSession(payload),
  saveChallenge: (payload) => requireProvider().saveChallenge(payload),
  listChallenges: (before) => requireProvider().listChallenges(before),
  getDailyTasks: (force) => requireProvider().getDailyTasks(force),
  getShop: () => requireProvider().getShop(),
  purchaseShopItem: (itemId) => requireProvider().purchaseShopItem(itemId),
  useOwnedCard: (cardId) => requireProvider().useOwnedCard(cardId),
  incrementMetric: (profileId, name, delta) =>
    requireProvider().incrementMetric(profileId, name, delta),
  getMetrics: (profileId) => requireProvider().getMetrics(profileId),
  getExams: () => requireProvider().getExams(),
  getExam: (topicId) => requireProvider().getExam(topicId),
  submitExam: (submission) => requireProvider().submitExam(submission),
  applyCare: (action) => requireProvider().applyCare(action),
  feedBuddy: () => requireProvider().feedBuddy(),
  selectBuddy: (avatarId) => requireProvider().selectBuddy(avatarId),
  saveDictation: (input) => requireProvider().saveDictation(input),
  listDictations: (before) => requireProvider().listDictations(before),
  getDictation: (id) => requireProvider().getDictation(id),
  getDictationPhoto: (id) => requireProvider().getDictationPhoto(id),
  deleteDictation: (id) => requireProvider().deleteDictation(id),
  uploadAvatar: (file) => requireProvider().uploadAvatar(file),
  removeAvatar: () => requireProvider().removeAvatar(),
  importLegacyProgress: (payload) =>
    requireProvider().importLegacyProgress(payload),
  getDevice: (key) => requireProvider().getDevice(key),
  setDevice: (key, value) => requireProvider().setDevice(key, value),
}
