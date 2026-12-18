import { Icon } from "../components/Icon"
import { previewWordIds, estimatedMinutes } from "@shared/session"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import { useSession } from "../session/SessionProvider"

/**
 * Feature 62. Random Practice's front door: the rule, the sampled deck size
 * and Start. The provider has already built the run's plan from the per-mount
 * nonce, so Start enters the first puzzle and a resume keeps the same deck.
 */
export function RandomPracticeLandingScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const { ready, plan, state, start, resume, speechAvailable } = useSession()

  if (!ready) {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("session.loading")}
        </p>
      </section>
    )
  }

  if (state.phase !== "idle") {
    return (
      <section className="session-intro">
        <p className="session-lead">{t("session.inProgress")}</p>
        <button type="button" className="button primary" onClick={resume}>
          {t("common.continue")}
        </button>
      </section>
    )
  }

  if (plan.words.length === 0) {
    return (
      <section className="session-intro">
        <p className="session-lead">{t("free.unavailable")}</p>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("free.back")}
        </button>
      </section>
    )
  }

  const wordCount = previewWordIds(plan, 8).length

  return (
    <section className="session-intro">
      <div className="session-orbit" aria-hidden="true">
        <Icon name="book" size={38} />
      </div>

      <span className="eyebrow">{t("session.hub.freeTitle")}</span>
      <h2 className="session-title">{t("free.title")}</h2>
      <p className="session-lead">{t("free.lead")}</p>

      <ul className="random-practice-rules">
        <li>{t("free.ruleWords")}</li>
        <li>
          {speechAvailable
            ? t("free.ruleWithVoice")
            : t("free.ruleWithoutVoice")}
        </li>
      </ul>

      <div className="session-plan">
        <span>
          <b>{wordCount}</b>
          {t("free.wordsLabel")}
        </span>
        <span>
          <b>{plan.words.length}</b>
          {t("free.puzzlesLabel")}
        </span>
        <span>
          <b>{estimatedMinutes(plan)}</b>
          {t("session.planMinutes")}
        </span>
      </div>

      <div className="random-practice-actions">
        <button type="button" className="button primary" onClick={start}>
          <Icon name="play" size={19} />
          {t("free.start")}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("free.back")}
        </button>
      </div>
    </section>
  )
}
