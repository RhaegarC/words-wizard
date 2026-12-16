import { useEffect } from "react"

import type { DictationDifficulty } from "@shared/dictation"

import { Icon } from "../components/Icon"
import { useSpeechAvailability } from "../components/useSpeechAvailability"
import { useDictation } from "../dictation/DictationProvider"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"
import { useRouter } from "../router/RouterContext"

const DIFFICULTY_LEVELS: readonly {
  id: DictationDifficulty
  label: MessageKey
  body: MessageKey
}[] = [
  {
    id: "beginner",
    label: "dictation.beginner",
    body: "dictation.beginnerBody",
  },
  {
    id: "intermediate",
    label: "dictation.intermediate",
    body: "dictation.intermediateBody",
  },
  { id: "expert", label: "dictation.expert", body: "dictation.expertBody" },
]

/** Feature 42: the instructions and the one user gesture that starts speech. */
export function DictationLandingScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const {
    ready,
    loadError,
    pool,
    phase,
    difficulty,
    setDifficulty,
    start,
    reload,
  } = useDictation()
  const speech = useSpeechAvailability()

  // A direct visit to run/summary without a selection returns here; an active
  // run that somehow reaches this screen continues on its own route.
  useEffect(() => {
    if (phase === "reading" || phase === "writing" || phase === "speech-error") {
      navigate({ id: "session-dictation-run" })
    } else if (phase === "summary" || phase === "saved") {
      navigate({ id: "session-dictation-summary" })
    }
  }, [navigate, phase])

  if (!ready) {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  if (loadError) {
    return (
      <section className="session-intro">
        <p role="alert">{t("dictation.loadError")}</p>
        <button type="button" className="button primary" onClick={reload}>
          {t("common.retry")}
        </button>
      </section>
    )
  }

  if (pool.length === 0) {
    return (
      <section className="session-intro">
        <h2 className="session-title">{t("dictation.emptyTitle")}</h2>
        <p className="session-lead">{t("dictation.noWords")}</p>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("dictation.backHome")}
        </button>
      </section>
    )
  }

  if (!speech.available) {
    return (
      <section className="session-intro">
        <h2 className="session-title">{t("dictation.hubTitle")}</h2>
        <p role="alert" className="session-lead">
          {t("dictation.noSpeech")}
        </p>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("dictation.backHome")}
        </button>
      </section>
    )
  }

  return (
    <section className="session-intro">
      <div className="session-orbit" aria-hidden="true">
        <Icon name="volume" size={38} />
      </div>

      <span className="eyebrow">{t("dictation.eyebrow")}</span>
      <h2 className="session-title">{t("dictation.landingTitle")}</h2>
      <p className="session-lead">{t("dictation.landingLead")}</p>

      <p className="session-lead">
        {t("dictation.poolSize", { count: pool.length })}
      </p>

      <div className="dictation-difficulty">
        <h3 id="dictation-difficulty-title" className="dictation-difficulty-title">
          {t("dictation.difficultyTitle")}
        </h3>
        <div
          className="dictation-difficulty-options"
          role="radiogroup"
          aria-labelledby="dictation-difficulty-title"
        >
          {DIFFICULTY_LEVELS.map((level) => (
            <button
              key={level.id}
              type="button"
              role="radio"
              aria-checked={difficulty === level.id}
              className="dictation-difficulty-option"
              onClick={() => setDifficulty(level.id)}
            >
              <b>{t(level.label)}</b>
              <small>{t(level.body)}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="dictation-landing-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => {
            if (start()) {
              navigate({ id: "session-dictation-run" })
            }
          }}
        >
          {t("dictation.start")}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("dictation.backHome")}
        </button>
      </div>
    </section>
  )
}
