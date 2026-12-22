import { useState, type CSSProperties, type FormEvent } from "react"

import { AvatarPortrait } from "../components/AvatarPortrait"
import { Brand } from "../components/Brand"
import { Icon } from "../components/Icon"
import { getActiveAvatars } from "../content"
import { progressProvider } from "../api/provider"
import { useAuth } from "../auth/AuthProvider"
import { autoImportLegacy } from "../db/legacyImport"
import {
  buildNewProfile,
  validateAvatarId,
  validateCharacterName,
} from "@/domain/firstRun"
import type { Profile } from "@shared/types"
import { buddyDisplayName } from "@shared/buddies"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"

type CreateError = "avatar" | "save"

const ERROR_KEYS: Record<CreateError, MessageKey> = {
  avatar: "create.error.avatar",
  save: "create.error.save",
}

/**
 * The only blocking gate in the product. Feature 73 removes the buddy-name
 * input: the chosen active avatar's catalogue name is authoritative.
 */
export function CreateScreen({
  onCreated,
}: {
  onCreated: (profile: Profile) => void
}) {
  const { locale, t } = useLocale()
  const auth = useAuth()
  const avatars = getActiveAvatars()
  const [avatarId, setAvatarId] = useState<string | null>(null)
  const [error, setError] = useState<CreateError | null>(null)
  const [saving, setSaving] = useState(false)

  const selected = avatars.find((avatar) => avatar.id === avatarId) ?? null
  const selectedName = selected ? buddyDisplayName(selected, locale) : null

  const chooseAvatar = (id: string) => {
    setAvatarId(id)
    setError((current) => (current === "avatar" ? null : current))
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (saving) {
      return
    }

    const avatarResult = validateAvatarId(avatarId ?? "")

    if (!avatarResult.ok) {
      setError("avatar")
      return
    }

    setError(null)
    setSaving(true)

    const accountName = validateCharacterName(auth.displayName)
    const draft = buildNewProfile(
      {
        characterName: avatarResult.avatar.name,
        avatar: avatarResult.avatar.id,
        nickname: accountName.ok ? accountName.value : undefined,
      },
      Date.now(),
      locale,
    )

    void progressProvider
      .createProfile(draft)
      .then(async (created) => {
        // A new identity's Mission 1 import runs here, not at boot. A failed
        // import must not turn a successful save into a save error, so the
        // helper's outcome is the only thing consulted.
        const imported = await autoImportLegacy(progressProvider)
        onCreated(
          imported.status === "imported" ? imported.summary.profile : created,
        )
      })
      .catch((reason: unknown) => {
        console.error("[create] Could not save the profile", reason)
        setError("save")
        setSaving(false)
      })
  }

  return (
    <main className="creation">
      <header className="creation-top">
        <Brand />
        <span className="creation-tagline">{t("create.tagline")}</span>
      </header>

      <form className="creation-card" onSubmit={submit} noValidate>
        <div className="creation-copy">
          <span className="eyebrow">{t("create.eyebrow")}</span>
          <h1>{t("create.heading")}</h1>
          <p className="creation-lead">{t("create.subheading")}</p>

          {error !== null ? (
            <p id="create-error" className="form-error" role="alert">
              {t(ERROR_KEYS[error])}
            </p>
          ) : null}
        </div>

        <div className="avatar-builder">
          <div
            className="avatar-preview"
            style={selected ? { background: selected.pale } : undefined}
          >
            {selected ? (
              <AvatarPortrait avatar={selected} />
            ) : (
              <span className="avatar-preview-mark" aria-hidden="true">
                ?
              </span>
            )}
          </div>

          <fieldset className="avatar-fieldset">
            <legend className="field-label">{t("create.avatarLabel")}</legend>
            <div className="avatar-list">
              {avatars.map((avatar) => {
                const active = avatarId === avatar.id

                return (
                  <label
                    key={avatar.id}
                    className="avatar-choice"
                    data-selected={active || undefined}
                    style={
                      {
                        "--swatch": avatar.color,
                        "--pale": avatar.pale,
                      } as CSSProperties
                    }
                  >
                    <input
                      type="radio"
                      name="avatar"
                      value={avatar.id}
                      checked={active}
                      onChange={() => chooseAvatar(avatar.id)}
                    />
                    <AvatarPortrait avatar={avatar} />
                    <span className="avatar-choice-name">
                      {buddyDisplayName(avatar, locale)}
                    </span>
                    {active ? (
                      <b className="avatar-check" aria-hidden="true">
                        <Icon name="check" size={13} />
                      </b>
                    ) : null}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <strong className="selected-name">{selectedName ?? " "}</strong>

          <button
            type="submit"
            className="button primary wide"
            disabled={saving}
          >
            {saving ? t("create.saving") : t("create.meet")}{" "}
            <Icon name="arrow" />
          </button>
        </div>
      </form>

      <p className="safe">
        <Icon name="shield" size={15} /> {t("create.safe")}
      </p>
    </main>
  )
}
