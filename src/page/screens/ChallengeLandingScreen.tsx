import { useEffect } from "react"

import { CHALLENGE_SCORE_LIMIT } from "@shared/challenge"

import { useChallenge } from "../challenge/ChallengeProvider"
import { Icon } from "../components/Icon"
import { useSpeechAvailability } from "../components/useSpeechAvailability"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/** Feature 53: the challenge rules and the gesture that starts speech. */
export function ChallengeLandingScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const { ready, loadError, pool, phase, start, reload } = useChallenge()
  const speech = useSpeechAvailability()

  useEffect(() => {
    if (phase === "running") {
      navigate({ id: "session-challenge-run" })
    } else if (phase === "summary" || phase === "saved") {
      navigate({ id: "session-challenge-summary" })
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
        <p role="alert">{t("challenge.loadError")}</p>
        <button type="button" className="button primary" onClick={reload}>
          {t("common.retry")}
        </button>
      </section>
    )
  }

  if (pool.length === 0) {
    return (
      <section className="session-intro">
        <h2 className="session-title">{t("challenge.emptyTitle")}</h2>
        <p className="session-lead">{t("challenge.noWords")}</p>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("challenge.backHome")}
        </button>
      </section>
    )
  }

  if (!speech.available) {
    return (
      <section className="session-intro">
        <h2 className="session-title">{t("challenge.landingTitle")}</h2>
        <p role="alert" className="session-lead">
          {t("challenge.noSpeech")}
        </p>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("challenge.backHome")}
        </button>
      </section>
    )
  }

  return (
    <section className="session-intro">
      <div className="session-orbit" aria-hidden="true">
        <Icon name="flame" size={38} />
      </div>

      <span className="eyebrow">{t("challenge.eyebrow")}</span>
      <h2 className="session-title">{t("challenge.landingTitle")}</h2>
      <p className="session-lead">{t("challenge.landingLead")}</p>

      <ul className="challenge-rules">
        <li>{t("challenge.ruleClock")}</li>
        <li>{t("challenge.ruleCorrect")}</li>
        <li>{t("challenge.ruleWrong")}</li>
        <li>{t("challenge.ruleScore")}</li>
        <li>
          {t("challenge.ruleLimit", { limit: CHALLENGE_SCORE_LIMIT })}
        </li>
        <li>{t("challenge.ruleBonus")}</li>
        <li>{t("challenge.ruleReadOnce")}</li>
      </ul>

      <p className="session-lead">
        {t("challenge.poolSize", { count: pool.length })}
      </p>

      <div className="challenge-actions">
        <button
          type="button"
          className="button primary"
          onClick={() => {
            if (start()) {
              navigate({ id: "session-challenge-run" })
            }
          }}
        >
          {t("challenge.start")}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("challenge.backHome")}
        </button>
      </div>
    </section>
  )
}
