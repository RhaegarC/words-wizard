import { useEffect, type FormEvent } from "react"

import { formatChallengeClock } from "@shared/challenge"

import { useChallenge } from "../challenge/ChallengeProvider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * Feature 53: the timed run. The clue is the picture (or emoji) and the Chinese
 * meaning; the English spelling is never shown before the answer.
 */
export function ChallengeRunScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const { phase, word, secondsLeft, input, setInput, feedback, submit } =
    useChallenge()

  useEffect(() => {
    if (phase === "idle") {
      navigate({ id: "session-challenge" })
    } else if (phase === "summary" || phase === "saved") {
      navigate({ id: "session-challenge-summary" })
    }
  }, [navigate, phase])

  if (phase !== "running" || word === null) {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }

  return (
    <section className="session-intro challenge-run">
      <p
        className="challenge-clock"
        role="timer"
        aria-label={t("challenge.clockLabel", { count: secondsLeft })}
      >
        {formatChallengeClock(secondsLeft)}
      </p>

      <div className="dictation-clue">
        {word.image ? (
          <img src={word.image} alt="" className="dictation-clue-art" />
        ) : (
          <span className="dictation-clue-emoji" aria-hidden="true">
            {word.emoji ?? "📘"}
          </span>
        )}
        {word.meaningZh ? (
          <p className="dictation-clue-meaning" lang="zh">
            {word.meaningZh}
          </p>
        ) : null}
      </div>

      <form className="challenge-form" onSubmit={onSubmit}>
        <input
          className="challenge-input"
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={t("challenge.typeAnswer")}
          aria-label={t("challenge.typeAnswer")}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
        <button type="submit" className="button primary">
          {t("challenge.submit")}
        </button>
      </form>

      <p className="challenge-feedback" role="status" aria-live="polite">
        {feedback === null
          ? null
          : feedback.correct
            ? t("challenge.feedbackCorrect", { word: feedback.spelling })
            : t("challenge.feedbackWrong", { word: feedback.spelling })}
      </p>
    </section>
  )
}
