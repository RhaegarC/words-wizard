import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

/**
 * Feature 76 has no DOM renderer tier, so the durable claims are asserted
 * against the source, the CSS and the locale catalogue the change owns.
 */

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url))

function read(relative: string): string {
  return readFileSync(join(repoRoot, relative), "utf8")
}

function source(relative: string): Record<string, unknown> {
  return JSON.parse(read(relative)) as Record<string, unknown>
}

const settings = read("src/page/screens/SettingsScreen.tsx")
const css = read("src/page/index.css")
const en = source("src/page/i18n/locales/en.json")
const zh = source("src/page/i18n/locales/zh.json")

describe("Profile heading removal and sticky tabs", () => {
  it("no longer renders the eyebrow or Profile title block", () => {
    expect(settings).not.toContain("settings-head")
    expect(settings).not.toContain("settings.eyebrow")
    expect(settings).not.toContain("settings.heading")
    expect(en["settings.eyebrow"]).toBeUndefined()
    expect(en["settings.heading"]).toBeUndefined()
    expect(zh["settings.eyebrow"]).toBeUndefined()
    expect(zh["settings.heading"]).toBeUndefined()
    expect(en["common.screen.settings"]).toBe("Profile")
    expect(zh["common.screen.settings"]).toBe("个人资料")
  })

  it("keeps the update slot and five-tab strip inside the sticky region", () => {
    const stickyStart = settings.indexOf('className="settings-sticky"')
    const updateSlot = settings.indexOf("<UpdateStatusSlot />", stickyStart)
    const tabs = settings.indexOf("settings-tabs", stickyStart)
    const stickyEnd = settings.indexOf("</div>", stickyStart)

    expect(stickyStart).toBeGreaterThan(-1)
    expect(updateSlot).toBeGreaterThan(stickyStart)
    expect(tabs).toBeGreaterThan(updateSlot)
    expect(updateSlot).toBeLessThan(stickyEnd)

    const stickyRule = css.match(/\.settings-sticky \{[^}]*\}/)?.[0] ?? ""
    expect(stickyRule).toContain("position: sticky")
    expect(stickyRule).toContain("top: 0")
  })
})

describe("User Info nickname row", () => {
  it("comes first, directly above Profile photo", () => {
    const nickname = settings.indexOf('id="settings-row-nickname"')
    const photo = settings.indexOf('t("settings.photo")')
    const language = settings.indexOf('t("settings.language")')
    const topic = settings.indexOf('t("settings.topic")')
    const account = settings.indexOf('t("auth.account")')

    expect(nickname).toBeGreaterThan(-1)
    for (const later of [photo, language, topic, account]) {
      expect(later).toBeGreaterThan(nickname)
    }
    expect(photo).toBeLessThan(language)
    expect(language).toBeLessThan(topic)
    expect(topic).toBeLessThan(account)
  })

  it("loads the nickname, validates it and saves through the profile patch", () => {
    expect(settings).toContain("useState(profile.nickname ?? profile.name)")
    expect(settings).toContain("validateCharacterName(nickname)")
    expect(settings).toContain("onSubmit={saveNickname}")
    expect(settings).toContain(
      ".updateProfile(profile.id, { nickname: value })",
    )
    expect(settings).toContain(
      "onProfileUpdated({ ...profile, name: value, nickname: value })",
    )
  })

  it("disables Save while unchanged, busy or invalid and shows inline copy", () => {
    expect(settings).toMatch(
      /disabled=\{\s*!nicknameValidation\.ok \|\|\s*!nicknameChanged \|\|\s*nicknameSaving\s*\}/,
    )
    expect(settings).toContain('aria-invalid={nicknameInvalid || nicknameSaveFailed}')
    expect(settings).toContain('role="alert"')
    expect(settings).toContain('role="status"')
    expect(settings).toContain('t("settings.nicknameError")')
    expect(settings).toContain('t("settings.nicknameSaveError")')
    expect(settings).toContain('t("settings.nicknameSaved")')
  })

  it("keeps the Account row on the Microsoft sign-in name", () => {
    const accountStart = settings.indexOf('t("auth.account")')

    expect(accountStart).toBeGreaterThan(-1)
    expect(settings.slice(accountStart)).toContain("auth.displayName")
  })

  it("feeds profile.name to the greeting, sidebar, chip and initials", () => {
    expect(read("src/page/screens/HomeScreen.tsx")).toContain(
      '{t("home.welcomeBack")}, {profile.name}!',
    )
    expect(read("src/page/shell/AppShell.tsx")).toContain(
      "{avatarInitials(profile.name)}",
    )
    expect(read("src/page/shell/AppShell.tsx")).toContain(
      "<b>{profile.name}</b>",
    )
    expect(read("src/page/components/ProfileLink.tsx")).toContain(
      "{avatarInitials(profile.name)}",
    )
    expect(read("src/page/components/ProfileLink.tsx")).toContain(
      "{profile.name}",
    )
    expect(settings).toContain("{avatarInitials(profile.name)}")
  })

  it("captures the account display name at creation with validation", () => {
    const create = read("src/page/screens/CreateScreen.tsx")

    expect(create).toContain("useAuth()")
    expect(create).toContain("validateCharacterName(auth.displayName)")
    expect(create).toContain("nickname: accountName.ok ? accountName.value : undefined")
  })
})

describe("User Info label alignment", () => {
  it("right-aligns labels in the two-column table", () => {
    const base = css.slice(0, css.indexOf("@media (max-width: 650px)"))
    const rule = base.match(/\.settings-row-label \{[^}]*\}/)?.[0] ?? ""

    expect(rule).toContain("justify-content: flex-end")
    expect(rule).toContain("text-align: right")
  })

  it("returns to left alignment in the narrow stacked layout", () => {
    const stacked = css.slice(css.indexOf("@media (max-width: 650px)"))
    const rule = stacked.match(/\.settings-row-label \{[^}]*\}/)?.[0] ?? ""

    expect(rule).toContain("justify-content: flex-start")
    expect(rule).toContain("text-align: left")
    expect(css).not.toMatch(/\.settings-row-label\s*\{[^}]*white-space:\s*nowrap/)
  })
})

describe("nickname copy and key parity", () => {
  it("has every nickname string in both locales", () => {
    for (const key of [
      "settings.nickname",
      "settings.nicknamePlaceholder",
      "settings.nicknameHint",
      "settings.nicknameSave",
      "settings.nicknameSaving",
      "settings.nicknameSaved",
      "settings.nicknameError",
      "settings.nicknameSaveError",
    ]) {
      expect(typeof en[key], `en:${key}`).toBe("string")
      expect((en[key] as string).trim(), `en:${key}`).not.toBe("")
      expect(typeof zh[key], `zh:${key}`).toBe("string")
      expect((zh[key] as string).trim(), `zh:${key}`).not.toBe("")
    }

    expect(en["settings.nickname"]).toBe("Nickname")
    expect(zh["settings.nickname"]).toBe("昵称")
  })

  it("keeps both dictionaries on the same key set", () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
  })
})
