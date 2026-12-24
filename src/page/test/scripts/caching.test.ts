import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

const card = readFileSync(
  new URL("../../components/DailyTasksCard.tsx", import.meta.url),
  "utf8",
)
const provider = readFileSync(
  new URL("../../api/provider.ts", import.meta.url),
  "utf8",
)
const auth = readFileSync(
  new URL("../../auth/AuthProvider.tsx", import.meta.url),
  "utf8",
)

describe("Feature 77 cache wiring", () => {
  it("lets the daily-tasks card retry bypass the memory cache", () => {
    expect(card).toContain("getDailyTasks(force)")
    expect(card).toMatch(/const retry = \(\) => \{[\s\S]*forceRefresh\.current = true/)
  })

  it("forwards the retry flag through the progress provider facade", () => {
    expect(provider).toContain("getDailyTasks: (force) =>")
    expect(provider).toContain("getDailyTasks(force)")
  })

  it("clears session caches when the signed-in identity changes", () => {
    expect(auth).toContain("clearDailyTasksCache")
    expect(auth).toContain("clearDictationPhotoCache")
  })
})
