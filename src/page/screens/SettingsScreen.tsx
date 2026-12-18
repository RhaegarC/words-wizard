import { useEffect, useState } from "react"
import { avatarInitials, avatarUrl } from "../avatar"

import { Icon } from "../components/Icon"
import { LegacyImportCard } from "../components/LegacyImportCard"
import { UpdateStatusSlot } from "../components/UpdateStatusSlot"
import { getContentMeta, getTopic } from "../content"
import { progressProvider } from "../api/provider"
import { Outbox } from "../api/outbox"
import { useAuth } from "../auth/AuthProvider"
import { APP_VERSION } from "@shared/app"
import type { Profile } from "@shared/types"
import { useLocale } from "../i18n/LocaleProvider"
import type { Locale } from "../i18n/locale"
import { useRouter } from "../router/RouterContext"

type PhotoError = "photo" | "save"
type LocaleChoice = { id: Locale; label: string }

const LOCALE_CHOICES: readonly LocaleChoice[] = [
  { id: "en", label: "English" },
  { id: "zh", label: "中文" },
]

/**
 * Feature 14, consolidated by feature 38. Profile edits the language, photo
 * and topic, shows the badge shelf, opens the legacy import card, and signs
 * out. Feature 57 removed the buddy name/avatar edits so the collection is
 * protected; the buddy can only change by reaching Legendary.
 */
export function SettingsScreen({
  profile,
  onProfileUpdated,
}: {
  profile: Profile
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
  const hasStoredPhoto =
    profile.userAvatarKey !== null && profile.userAvatarKey !== undefined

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
    setRemovePhoto(false)
    setPhotoFile(file)
  }

  const requestRemovePhoto = () => {
    setPhotoError(null)
    setPhotoFile(null)
    setPhotoPreview(null)
    setRemovePhoto(true)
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

  const savePhoto = () => {
    if (photoSaving) {
      return
    }

    const wantsPhoto = photoFile !== null || (removePhoto && hasStoredPhoto)
    if (!wantsPhoto) {
      return
    }

    setPhotoError(null)
    setPhotoSaving(true)

    const action =
      photoFile !== null
        ? progressProvider.uploadAvatar(photoFile)
        : progressProvider.removeAvatar()

    void action
      .then((updated) => {
        onProfileUpdated({ ...profile, ...updated })
        setPhotoFile(null)
        setRemovePhoto(false)
        navigate({ id: "home" })
      })
      .catch((reason: unknown) => {
        console.error("[settings] Could not save the photo", reason)
        setPhotoError("photo")
      })
      .finally(() => setPhotoSaving(false))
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

  return (
    <section className="settings-page">
      <div className="settings-head">
        <div>
          <span className="eyebrow">{t("settings.eyebrow")}</span>
          <div className="settings-title-row">
            <h2 className="settings-title">{t("settings.heading")}</h2>
            <a
              className="button secondary settings-badges-link"
              href="#/badges"
            >
              {t("badges.title")}
            </a>
          </div>
        </div>
      </div>

      <UpdateStatusSlot />

      <div className="settings-grid">
        <div className="settings-stack">
          <article className="settings-card" aria-labelledby="settings-language">
            <header>
              <Icon name="globe" />
              <div>
                <h3 id="settings-language">{t("settings.language")}</h3>
                <p>{t("settings.languageHint")}</p>
              </div>
            </header>

            <div
              className="language-toggle"
              role="group"
              aria-labelledby="settings-language"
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
          </article>

          <article className="settings-card" aria-labelledby="settings-topic">
            <header>
              <Icon name="image" />
              <div>
                <h3 id="settings-topic">{t("settings.changeTopic")}</h3>
                <p>{t("settings.currentTopic", { topic: topicTitle })}</p>
              </div>
            </header>

            <p className="settings-copy">{t("settings.changeTopicHint")}</p>
            <button
              type="button"
              className="button secondary"
              onClick={() => navigate({ id: "topics", from: "settings" })}
            >
              {t("settings.changeTopic")}
            </button>
          </article>

          <article
            className="settings-card"
            aria-labelledby="settings-dictations"
          >
            <header>
              <Icon name="volume" />
              <div>
                <h3 id="settings-dictations">
                  {t("dictationReview.cardTitle")}
                </h3>
                <p>{t("dictationReview.cardBody")}</p>
              </div>
            </header>

            <button
              type="button"
              className="button secondary"
              onClick={() => navigate({ id: "dictations" })}
            >
              {t("dictationReview.cardTitle")}
            </button>
          </article>

          <article
            className="settings-card"
            aria-labelledby="settings-challenges"
          >
            <header>
              <Icon name="flame" />
              <div>
                <h3 id="settings-challenges">{t("challenge.cardTitle")}</h3>
                <p>{t("challenge.cardBody")}</p>
              </div>
            </header>

            <button
              type="button"
              className="button secondary"
              onClick={() => navigate({ id: "challenges" })}
            >
              {t("challenge.cardTitle")}
            </button>
          </article>
        </div>

        <form
          className="settings-card"
          aria-labelledby="settings-photo"
          onSubmit={(event) => {
            event.preventDefault()
            savePhoto()
          }}
          noValidate
        >
          <header>
            <Icon name="user" />
            <div>
              <h3 id="settings-photo">{t("settings.photo")}</h3>
              <p>{t("settings.photoHint")}</p>
            </div>
          </header>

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
                {photo !== null
                  ? t("settings.changePhoto")
                  : t("settings.choosePhoto")}
                <input
                  type="file"
                  className="sr-only"
                  accept="image/jpeg,image/png,image/webp"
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
                  onClick={requestRemovePhoto}
                >
                  {t("settings.removePhoto")}
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="submit"
            className="button primary"
            disabled={
              photoSaving || (!photoFile && !(removePhoto && hasStoredPhoto))
            }
          >
            {photoSaving ? t("create.saving") : t("settings.save")}
          </button>

          {photoError !== null ? (
            <p className="form-error" role="alert">
              {photoError === "photo"
                ? t("settings.photoError")
                : t("settings.saveError")}
            </p>
          ) : null}
        </form>

        <LegacyImportCard />

        <article className="settings-card" aria-labelledby="settings-account">
          <header>
            <Icon name="user" />
            <div>
              <h3 id="settings-account">{t("auth.account")}</h3>
              <p>{t("auth.signedInAs", { name: auth.displayName || "—" })}</p>
            </div>
          </header>

          <p className="settings-copy">{t("auth.privacyNotice")}</p>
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
        </article>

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
