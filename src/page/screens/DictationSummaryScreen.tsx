import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react"

import { DICTATION_MAX_BYTES, dictationXp } from "@shared/dictation"

import { Icon } from "../components/Icon"
import { useDictation } from "../dictation/DictationProvider"
import { normalisePhoto } from "../domain/photo"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * The run's completion and the one requirement left: a photo of the paper.
 * A retry reuses the record id generated when the run started.
 */
export function DictationSummaryScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const {
    phase,
    selected,
    photo,
    saving,
    saveError,
    runDifficulty,
    setPhoto,
    save,
  } = useDictation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState(false)
  const xp = dictationXp(runDifficulty)

  useEffect(() => {
    if (phase === "idle") {
      navigate({ id: "session-dictation" })
    } else if (
      phase === "reading" ||
      phase === "writing" ||
      phase === "speech-error"
    ) {
      navigate({ id: "session-dictation-run" })
    }
  }, [navigate, phase])

  useEffect(() => {
    if (photo === null) {
      setPreview(null)
      return
    }

    const url = URL.createObjectURL(photo)
    setPreview(url)

    return () => URL.revokeObjectURL(url)
  }, [photo])

  if (phase === "saved") {
    return (
      <section className="session-intro">
        <div className="session-orbit" aria-hidden="true">
          <Icon name="check" size={38} />
        </div>
        <h2 className="session-title">{t("dictation.saved")}</h2>
        <p className="session-lead">{t("dictation.savedLead")}</p>
        <p className="session-lead">
          {t("dictation.xpReward", { count: xp })}
        </p>
        <button
          type="button"
          className="button primary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("dictation.done")}
        </button>
      </section>
    )
  }

  if (phase !== "summary") {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const choose = (capture: boolean) => {
    const input = inputRef.current
    if (input === null) return

    if (capture) {
      input.setAttribute("capture", "environment")
    } else {
      input.removeAttribute("capture")
    }

    input.click()
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (file === undefined) return

    setPhotoError(false)

    try {
      const normalised = await normalisePhoto(file)

      if (normalised.size > DICTATION_MAX_BYTES) {
        throw new Error("The normalised photo is too large.")
      }

      setPhoto(normalised)
    } catch (error) {
      console.error("[dictation] Could not read the photo", error)
      setPhotoError(true)
    }
  }

  return (
    <section className="session-intro">
      <span className="eyebrow">{t("dictation.eyebrow")}</span>
      <h2 className="session-title">{t("dictation.summaryTitle")}</h2>
      <p className="session-lead">
        {t("dictation.summaryLead", { count: selected.length })}
      </p>
      <p className="session-lead">
        {t("dictation.xpReward", { count: xp })}
      </p>

      <h3 className="session-title">{t("dictation.photoTitle")}</h3>
      <p className="session-lead">{t("dictation.photoLead")}</p>

      <div className="dictation-photo">
        {preview === null ? null : <img src={preview} alt="" />}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => void onFile(event)}
        />
        <div className="dictation-actions">
          {preview === null ? (
            <>
              <button
                type="button"
                className="button primary"
                onClick={() => choose(false)}
              >
                {t("dictation.choosePhoto")}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => choose(true)}
              >
                {t("dictation.takePhoto")}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="button secondary"
                onClick={() => choose(false)}
              >
                {t("dictation.replace")}
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => setPhoto(null)}
              >
                {t("dictation.remove")}
              </button>
            </>
          )}
        </div>
      </div>

      {photo === null ? (
        <p className="field-hint">{t("dictation.photoRequired")}</p>
      ) : null}
      {photoError ? <p role="alert">{t("dictation.photoError")}</p> : null}
      {saveError ? <p role="alert">{t("dictation.saveError")}</p> : null}

      <button
        type="button"
        className="button primary"
        disabled={photo === null || saving}
        onClick={() => void save()}
      >
        {saving ? t("dictation.saving") : t("dictation.save")}
      </button>
    </section>
  )
}
