import { useEffect, type FormEvent } from "react"

import {
  CHALLENGE_SCORE_LIMIT,
  challengeScore,
  formatChallengeClock,
} from "@shared/challenge"
import {
  appendSpellingLetter,
  removeSpellingLetter,
} from "@shared/spellingInput"

import { useChallenge } from "../challenge/ChallengeProvider"
import { SpellingKeyboard } from "../components/SpellingKeyboard"
import { useSpellingKeys } from "../components/useSpellingKeys"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * Feature 53: the timed run. The clue is the picture (or emoji) and the Chinese
 * meaning; the English spelling is never shown before the answer.
 */
export function ChallengeRunScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const {
    phase,
    word,
    secondsLeft,
    input,
    setInput,
    feedback,
    correctCount,
    incorrectCount,
    submit,
  } = useChallenge()

  useEffect(() => {
    if (phase === "idle") {
      navigate({ id: "session-challenge" })
    } else if (phase === "summary" || phase === "saved") {
      navigate({ id: "session-challenge-summary" })
    }
  }, [navigate, phase])

  useSpellingKeys({
    active: phase === "running",
    onLetter: (letter) =>
      setInput((current) => appendSpellingLetter(current, letter)),
    onBackspace: () => setInput((current) => removeSpellingLetter(current)),
    onSubmit: submit,
  })

  if (phase !== "running" || word === null) {
    return (
      <section className="session-intro challenge-run">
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

  function onKeyLetter(letter: string) {
    setInput((current) => appendSpellingLetter(current, letter))
  }

  function onKeyBackspace() {
    setInput((current) => removeSpellingLetter(current))
  }

  const score = challengeScore(correctCount, incorrectCount)

  return (
    <section className="session-intro challenge-run">
      <div className="challenge-hud">
        <p
          className="challenge-clock"
          role="timer"
          aria-label={t("challenge.clockLabel", { count: secondsLeft })}
        >
          {formatChallengeClock(secondsLeft)}
        </p>
        <p className="challenge-score">
          <small>{t("challenge.scoreLabel")}</small>
          <b>{score}</b>
          <small>{t("challenge.scoreGoal", { limit: CHALLENGE_SCORE_LIMIT })}</small>
        </p>
      </div>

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
          readOnly
          inputMode="none"
          placeholder={t("challenge.typeAnswer")}
          aria-label={t("challenge.typeAnswer")}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
        />
      </form>

      <p className="challenge-feedback" role="status" aria-live="polite">
        {feedback === null
          ? null
          : feedback.correct
            ? t("challenge.feedbackCorrect", { word: feedback.spelling })
            : t("challenge.feedbackWrong", { word: feedback.spelling })}
      </p>

      <SpellingKeyboard
        onLetter={onKeyLetter}
        onBackspace={onKeyBackspace}
        onSubmit={submit}
        submitLabel={t("challenge.submit")}
      />
    </section>
  )
}
