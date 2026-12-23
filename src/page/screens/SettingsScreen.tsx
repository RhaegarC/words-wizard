import { useEffect, useState, type FormEvent } from "react"
import { avatarInitials, avatarUrl } from "../avatar"

import { Icon } from "../components/Icon"
import { BadgeShelf } from "../components/BadgeShelf"
import { ChallengeHistory } from "../components/ChallengeHistory"
import { DictationHistory } from "../components/DictationHistory"
import { LegacyImportCard } from "../components/LegacyImportCard"
import { UpdateStatusSlot } from "../components/UpdateStatusSlot"
import { getContentMeta, getTopic } from "../content"
import { progressProvider } from "../api/provider"
import { Outbox } from "../api/outbox"
import { useAuth } from "../auth/AuthProvider"
import { APP_VERSION } from "@shared/app"
import { validateCharacterName } from "@shared/characterName"
import type { Profile } from "@shared/types"
import { useLocale } from "../i18n/LocaleProvider"
import type { Locale } from "../i18n/locale"
import type { MessageKey } from "../i18n/messages"
import { useRouter } from "../router/RouterContext"
import { SETTINGS_TABS, type SettingsTab } from "../router/routes"

type PhotoError = "photo" | "save"
type LocaleChoice = { id: Locale; label: string }

const LOCALE_CHOICES: readonly LocaleChoice[] = [
  { id: "en", label: "English" },
  { id: "zh", label: "中文" },
]

const TAB_LABELS: Record<SettingsTab, MessageKey> = {
  user: "settings.tab.user",
  dictations: "settings.tab.dictations",
  challenges: "settings.tab.challenges",
  badges: "settings.tab.badges",
  about: "settings.tab.about",
}

/**
 * Feature 14, consolidated by feature 38 and tabbed by feature 64. Profile
 * holds five URL-synced tabs: User Info (language, photo, topic, account),
 * Dictations and Challenges (lazy paged history), Badges (the badge shelf)
 * and About (versions, licence and legacy import). Feature 57 removed the
 * buddy name/avatar edits so the collection is protected; the buddy can only
 * change by reaching Legendary.
 */
export function SettingsScreen({
  profile,
  tab,
  onProfileUpdated,
}: {
  profile: Profile
  tab: SettingsTab
  onProfileUpdated: (profile: Profile) => void
}) {
  const { locale, setLocale, t } = useLocale()
  const { navigate } = useRouter()
  const auth = useAuth()
  const [photoError, setPhotoError] = useState<PhotoError | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [photoSaving, setPhotoSaving] = useState(false)
  const [localeFailed, setLocaleFailed] = useState(false)
  const [localeSaving, setLocaleSaving] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [pendingCommit, setPendingCommit] = useState(false)
  const [nickname, setNickname] = useState(profile.nickname ?? profile.name)
  const [nicknameSaving, setNicknameSaving] = useState(false)
  const [nicknameSaved, setNicknameSaved] = useState(false)
  const [nicknameSaveFailed, setNicknameSaveFailed] = useState(false)

  const topic =
    profile.currentTopicId === null
      ? undefined
      : getTopic(profile.currentTopicId)
  const topicTitle =
    topic === undefined
      ? t("settings.noTopic")
      : locale === "zh"
        ? topic.titleZh
        : topic.title

  // A chosen file previews from the browser; otherwise the stored key is
  // shown unless the child asked to remove it.
  const storedPhoto =
    auth.config === null
      ? null
      : avatarUrl(auth.config.avatarBaseUrl, profile.userAvatarKey)
  const photo = photoPreview ?? (removePhoto ? null : storedPhoto)

  useEffect(() => {
    setNickname(profile.nickname ?? profile.name)
    setNicknameSaved(false)
    setNicknameSaveFailed(false)
  }, [profile.id])

  useEffect(() => {
    if (!nicknameSaved) return
    const timer = window.setTimeout(() => setNicknameSaved(false), 3000)
    return () => window.clearTimeout(timer)
  }, [nicknameSaved])

  useEffect(() => {
    if (photoFile === null) {
      return
    }
    const url = URL.createObjectURL(photoFile)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const choosePhoto = (file: File | null) => {
    setPhotoError(null)
    if (file === null) {
      setPhotoFile(null)
      setPhotoPreview(null)
      return
    }
    if (photoSaving) {
      return
    }

    setRemovePhoto(false)
    setPhotoFile(file)
    setPhotoSaving(true)

    void progressProvider
      .uploadAvatar(file)
      .then((updated) => {
        onProfileUpdated({ ...profile, ...updated })
        setPhotoFile(null)
        setPhotoPreview(null)
        setRemovePhoto(false)
      })
      .catch((reason: unknown) => {
        console.error("[settings] Could not save the photo", reason)
        setPhotoError("photo")
        setPhotoFile(null)
        setPhotoPreview(null)
      })
      .finally(() => setPhotoSaving(false))
  }

  const requestRemovePhoto = () => {
    if (photoSaving) {
      return
    }

    setPhotoError(null)
    setPhotoFile(null)
    setPhotoPreview(null)
    setRemovePhoto(true)
    setPhotoSaving(true)

    void progressProvider
      .removeAvatar()
      .then((updated) => {
        onProfileUpdated({ ...profile, ...updated })
        setRemovePhoto(false)
      })
      .catch((reason: unknown) => {
        console.error("[settings] Could not save the photo", reason)
        setPhotoError("photo")
        setRemovePhoto(false)
      })
      .finally(() => setPhotoSaving(false))
  }

  const chooseLocale = (next: Locale) => {
    if (next === locale || localeSaving) {
      return
    }

    const previous = locale

    setLocaleFailed(false)
    setLocaleSaving(true)
    setLocale(next)

    void progressProvider
      .updateProfile(profile.id, { locale: next })
      .then(() => onProfileUpdated({ ...profile, locale: next }))
      .catch((reason: unknown) => {
        console.error("[settings] Could not save the language", reason)
        setLocale(previous)
        setLocaleFailed(true)
      })
      .finally(() => setLocaleSaving(false))
  }

  const requestSignOut = () => {
    setPendingCommit(new Outbox(window.localStorage).all().length > 0)
    setSignOutOpen(true)
  }

  const confirmSignOut = () => {
    setSignOutOpen(false)

    void auth.signOut().catch((reason: unknown) => {
      console.error("[settings] Could not sign out", reason)
    })
  }

  const nicknameValidation = validateCharacterName(nickname)
  const savedNickname = profile.nickname ?? profile.name
  const nicknameChanged =
    nicknameValidation.ok && nicknameValidation.value !== savedNickname
  const nicknameInvalid = !nicknameValidation.ok

  function saveNickname(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!nicknameValidation.ok || !nicknameChanged || nicknameSaving) return

    const value = nicknameValidation.value
    setNicknameSaving(true)
    setNicknameSaved(false)
    setNicknameSaveFailed(false)

    void progressProvider
      .updateProfile(profile.id, { nickname: value })
      .then(() => {
        onProfileUpdated({ ...profile, name: value, nickname: value })
        setNickname(value)
        setNicknameSaved(true)
      })
      .catch((reason: unknown) => {
        console.error("[settings] Could not save the nickname", reason)
        setNicknameSaveFailed(true)
      })
      .finally(() => setNicknameSaving(false))
  }

  const userInfoTable = (
    <div
      className="settings-table"
      role="table"
      aria-label={t("settings.tab.user")}
    >
      <div className="settings-row" role="row">
        <div
          className="settings-row-label"
          role="rowheader"
          id="settings-row-nickname"
        >
          {t("settings.nickname")}
        </div>
        <div className="settings-row-value" role="cell">
          <form className="settings-nickname-form" onSubmit={saveNickname}>
            <div className="settings-nickname-row">
              <input
                className="settings-nickname-input"
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value)
                  setNicknameSaved(false)
                  setNicknameSaveFailed(false)
                }}
                placeholder={t("settings.nicknamePlaceholder")}
                autoComplete="off"
                autoCapitalize="words"
                disabled={nicknameSaving}
                aria-labelledby="settings-row-nickname"
                aria-invalid={nicknameInvalid || nicknameSaveFailed}
                aria-describedby="settings-nickname-hint"
              />
              <button
                type="submit"
                className="button primary settings-nickname-save"
                disabled={
                  !nicknameValidation.ok ||
                  !nicknameChanged ||
                  nicknameSaving
                }
              >
                {nicknameSaving
                  ? t("settings.nicknameSaving")
                  : t("settings.nicknameSave")}
              </button>
            </div>
            <p id="settings-nickname-hint" className="settings-hint">
              {t("settings.nicknameHint")}
            </p>
            {nicknameInvalid ? (
              <p className="form-error" role="alert">
                {t("settings.nicknameError")}
              </p>
            ) : null}
            {nicknameSaveFailed ? (
              <p className="form-error" role="alert">
                {t("settings.nicknameSaveError")}
              </p>
            ) : null}
            {nicknameSaved ? (
              <p className="settings-nickname-saved" role="status">
                {t("settings.nicknameSaved")}
              </p>
            ) : null}
          </form>
        </div>
      </div>

      <div className="settings-row" role="row">
        <div className="settings-row-label" role="rowheader">
          {t("settings.photo")}
        </div>
        <div className="settings-row-value" role="cell">
          <div className="settings-row-form">
            <p className="settings-hint">{t("settings.photoHint")}</p>
            <div className="setting-photo">
              {photo !== null ? (
                <img className="setting-photo-preview" src={photo} alt="" />
              ) : (
                <span className="setting-photo-preview" aria-hidden="true">
                  {avatarInitials(profile.name)}
                </span>
              )}
              <div className="setting-photo-actions">
                <label className="button secondary">
                  {photoSaving
                    ? t("create.saving")
                    : photo !== null
                      ? t("settings.changePhoto")
                      : t("settings.choosePhoto")}
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoSaving}
                    onChange={(event) => {
                      choosePhoto(event.target.files?.[0] ?? null)
                      event.target.value = ""
                    }}
                  />
                </label>
                {photo !== null ? (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={photoSaving}
                    onClick={requestRemovePhoto}
                  >
                    {t("settings.removePhoto")}
                  </button>
                ) : null}
              </div>
            </div>
            {photoError !== null ? (
              <p className="form-error" role="alert">
                {photoError === "photo"
                  ? t("settings.photoError")
                  : t("settings.saveError")}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="settings-row" role="row">
        <div
          className="settings-row-label"
          role="rowheader"
          id="settings-row-language"
        >
          {t("settings.language")}
        </div>
        <div className="settings-row-value" role="cell">
          <p className="settings-hint">{t("settings.languageHint")}</p>
          <div
            className="language-toggle"
            role="group"
            aria-labelledby="settings-row-language"
          >
            {LOCALE_CHOICES.map((choice) => {
              const selected = locale === choice.id

              return (
                <button
                  key={choice.id}
                  type="button"
                  className={selected ? "active" : undefined}
                  aria-pressed={selected}
                  disabled={localeSaving}
                  onClick={() => chooseLocale(choice.id)}
                >
                  {choice.label}
                </button>
              )
            })}
          </div>
          {localeFailed ? (
            <p role="alert" className="form-error">
              {t("settings.localeError")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="settings-row" role="row">
        <div className="settings-row-label" role="rowheader">
          {t("settings.topic")}
        </div>
        <div className="settings-row-value" role="cell">
          <div className="settings-inline-action">
            <p className="settings-row-main">
              {t("settings.currentTopic", { topic: topicTitle })}
            </p>
            <button
              type="button"
              className="button secondary settings-inline-button"
              onClick={() => navigate({ id: "topics", from: "settings" })}
            >
              {t("settings.changeTopic")}
            </button>
          </div>
          <p className="settings-hint">{t("settings.changeTopicHint")}</p>
        </div>
      </div>

      <div className="settings-row" role="row">
        <div className="settings-row-label" role="rowheader">
          {t("auth.account")}
        </div>
        <div className="settings-row-value" role="cell">
          <p className="settings-row-main">
            {t("auth.signedInAs", { name: auth.displayName || "—" })}
          </p>
          <p className="settings-hint">{t("auth.privacyNotice")}</p>
          <a
            className="settings-link"
            href="./privacy.html"
            target="_blank"
            rel="noreferrer"
          >
            {t("auth.privacyLink")}
          </a>
          <button
            type="button"
            className="button secondary"
            onClick={requestSignOut}
          >
            {t("auth.signOut")}
          </button>
        </div>
      </div>
    </div>
  )

  const aboutCard = (
    <article className="settings-card" aria-labelledby="settings-about">
      <header>
        <Icon name="shield" />
        <div>
          <h3 id="settings-about">{t("settings.about")}</h3>
          <p>{t("settings.aboutBody")}</p>
        </div>
      </header>

      <dl className="settings-facts">
        <div>
          <dt>{t("settings.appVersion")}</dt>
          <dd>{APP_VERSION}</dd>
        </div>
        <div>
          <dt>{t("settings.contentVersion")}</dt>
          <dd>{getContentMeta().contentVersion}</dd>
        </div>
      </dl>

      <a
        className="settings-link"
        href="https://github.com/RhaegarC/words-wizard/blob/master/LICENSE"
        target="_blank"
        rel="noreferrer"
      >
        {t("settings.licence")}
      </a>
    </article>
  )

  return (
    <section className="settings-page">
      <div className="settings-sticky">
        <UpdateStatusSlot />

        <nav
          className="settings-tabs"
          role="tablist"
          aria-label={t("settings.tabsLabel")}
        >
          {SETTINGS_TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`settings-tab-${id}`}
              className={tab === id ? "active" : undefined}
              aria-selected={tab === id}
              aria-controls={`settings-panel-${id}`}
              onClick={() => navigate({ id: "settings", tab: id })}
            >
              {t(TAB_LABELS[id])}
            </button>
          ))}
        </nav>
      </div>

      <div
        role="tabpanel"
        id={`settings-panel-${tab}`}
        aria-labelledby={`settings-tab-${tab}`}
        className="settings-panel"
      >
        {tab === "user" ? (
          userInfoTable
        ) : tab === "dictations" ? (
          <DictationHistory key={profile.id} profileId={profile.id} />
        ) : tab === "challenges" ? (
          <ChallengeHistory key={profile.id} profileId={profile.id} />
        ) : tab === "badges" ? (
          <BadgeShelf profile={profile} />
        ) : (
          <div className="settings-grid">
            {aboutCard}
            <LegacyImportCard />
          </div>
        )}
      </div>

      {signOutOpen ? (
        <div
          className="modal-backdrop"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setSignOutOpen(false)
            }
          }}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-signout-title"
          >
            <h2 id="settings-signout-title" className="modal-title">
              {t("auth.signOutTitle")}
            </h2>
            <p className="modal-body">
              {pendingCommit ? t("auth.signOutPending") : t("auth.signOutBody")}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setSignOutOpen(false)}
                autoFocus
              >
                {t("auth.signOutCancel")}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={confirmSignOut}
              >
                {t("auth.signOutConfirm")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
