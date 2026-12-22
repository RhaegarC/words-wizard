import { useEffect } from "react"

import { challengeResultScore, formatChallengeClock } from "@shared/challenge"

import { useChallenge } from "../challenge/ChallengeProvider"
import { NewBadgeStrip } from "../components/NewBadgeStrip"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * Feature 53: the result and its save. The run is saved automatically; Done
 * waits for a successful save, and a failure retries with the same id.
 */
export function ChallengeSummaryScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const {
    phase,
    correctCount,
    incorrectCount,
    durationSeconds,
    xpEarned,
    result,
    newBadges,
    saving,
    saveError,
    retrySave,
  } = useChallenge()

  useEffect(() => {
    if (phase === "idle") {
      navigate({ id: "session-challenge" })
    } else if (phase === "running") {
      navigate({ id: "session-challenge-run" })
    }
  }, [navigate, phase])

  if (phase !== "summary" && phase !== "saved") {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const earnedXp = result?.xpEarned ?? xpEarned
  const score = challengeResultScore(
    result?.correctCount ?? correctCount,
    result?.incorrectCount ?? incorrectCount,
    result?.durationSeconds ?? durationSeconds,
  )

  return (
    <section className="summary">
      <p className="summary-art" aria-hidden="true">
        ⏱️
      </p>

      <span className="eyebrow">{t("challenge.eyebrow")}</span>
      <h2 className="summary-title">{t("challenge.summaryTitle")}</h2>

      <div className="summary-grid">
        <span className="summary-score">
          <b>{score}</b>
          <small>{t("challenge.scoreLabel")}</small>
        </span>
        <span>
          <b>{correctCount}</b>
          <small>{t("challenge.correctLabel")}</small>
        </span>
        <span>
          <b>{incorrectCount}</b>
          <small>{t("challenge.incorrectLabel")}</small>
        </span>
        <span>
          <b>{formatChallengeClock(durationSeconds)}</b>
          <small>{t("challenge.timeLabel")}</small>
        </span>
        <span>
          <b>{earnedXp}</b>
          <small>{t("challenge.xpLabel")}</small>
        </span>
      </div>

      <NewBadgeStrip ids={newBadges} />

      <p className="session-save-status" role="status" aria-live="polite">
        {saving ? t("challenge.saving") : null}
        {phase === "saved" ? t("challenge.saved") : null}
      </p>

      {saveError ? (
        <>
          <p role="alert" className="session-error">
            {t("challenge.saveError")}
          </p>
          <button
            type="button"
            className="button primary wide"
            onClick={retrySave}
          >
            {t("challenge.retrySave")}
          </button>
        </>
      ) : phase === "saved" ? (
        <button
          type="button"
          className="button primary wide"
          onClick={() => navigate({ id: "session-hub" })}
        >
          {t("challenge.done")}
        </button>
      ) : (
        <button type="button" className="button primary wide" disabled>
          {t("challenge.saving")}
        </button>
      )}
    </section>
  )
}
