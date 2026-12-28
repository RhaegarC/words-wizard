import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

function source(relative: string): Record<string, unknown> {
  return JSON.parse(read(relative)) as Record<string, unknown>
}

describe("Feature 78 Care Token removal", () => {
  it("removes the care/dormancy modules and UI components", () => {
    for (const path of [
      "src/shared/character.ts",
      "src/shared/dormancy.ts",
      "src/page/components/SleepOverlay.tsx",
      "src/page/components/useCareAction.ts",
      "src/shared/test/character.test.ts",
    ]) {
      expect(existsSync(join(repoRoot, path)), path).toBe(false)
    }
  })

  it("shows coins in Home's top stats and removes sleep/vitality/care UI", () => {
    const home = read("src/page/screens/HomeScreen.tsx")
    const buddy = read("src/page/screens/CharacterScreen.tsx")
    const summary = read("src/page/screens/SessionSummaryScreen.tsx")
    const workerRoutes = read("src/worker/app.ts")
    const workerMe = read("src/worker/me.ts")

    expect(home).toContain('Icon name="coin"')
    expect(home).toContain("view.coins")
    expect(home).toContain('t("home.coins")')
    expect(home).not.toMatch(
      /SleepOverlay|careTokens|tokenHint|vitality|character\.awake|hero-state/,
    )
    expect(buddy).not.toMatch(
      /careTokens|frozenDays|lastWakeAt|useCareAction|canFreeze|canQuickWake|vitality|sleep-mark|care-actions|buddy-state/,
    )
    expect(summary).not.toMatch(/careToken|sessionsSinceLastToken|careTokens/)
    expect(workerRoutes).not.toContain('"/v1/me/care"')
    expect(workerMe).not.toContain('"/v1/me/care"')
  })

  it("retires care/sleep locale keys and keeps the coin label in both locales", () => {
    const en = source("src/page/i18n/locales/en.json")
    const zh = source("src/page/i18n/locales/zh.json")

    for (const key of [
      "home.careTokenCount",
      "home.tokenHint_one",
      "home.tokenHint_other",
      "home.careTokens",
      "session.careTokenProgress",
      "session.careTokenFull",
      "character.tokensProgress",
      "character.vitality",
      "character.vitalityAwake",
      "character.vitalitySleepy",
      "character.vitalitySleeping",
      "character.awake",
      "character.sleepy",
      "character.sleeping",
      "character.careTokens",
      "character.freeze",
      "character.wake",
      "character.noTokens",
      "character.freezeHint",
      "character.wakeHint",
      "character.useTokenToFreeze",
      "character.useTokenToWake",
      "character.practiceToWake",
      "character.freeRevival",
      "character.neverLost",
    ]) {
      expect(en, `en:${key}`).not.toHaveProperty(key)
      expect(zh, `zh:${key}`).not.toHaveProperty(key)
    }

    expect(en["home.coins"]).toBe("Coins")
    expect(zh["home.coins"]).toBe("金币")
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })
})
