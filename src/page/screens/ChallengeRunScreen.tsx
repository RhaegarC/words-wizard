import { useEffect, type FormEvent } from "react"

import {
  appendChallengeLetter,
  challengeTypedLetter,
  formatChallengeClock,
  removeChallengeLetter,
} from "@shared/challenge"

import { useChallenge } from "../challenge/ChallengeProvider"
import { ChallengeKeyboard } from "../components/ChallengeKeyboard"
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

  useEffect(() => {
    if (phase !== "running") return

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const target = event.target
      if (target instanceof HTMLElement && target.closest("button") !== null) {
        return
      }

      if (event.key === "Backspace") {
        event.preventDefault()
        setInput((current) => removeChallengeLetter(current))
        return
      }

      if (event.key === "Enter") {
        event.preventDefault()
        submit()
        return
      }

      const letter = challengeTypedLetter(event.key)

      if (letter !== null) {
        event.preventDefault()
        setInput((current) => appendChallengeLetter(current, letter))
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [phase, setInput, submit])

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

  function onKeyLetter(letter: string) {
    setInput((current) => appendChallengeLetter(current, letter))
  }

  function onKeyBackspace() {
    setInput((current) => removeChallengeLetter(current))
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

      <ChallengeKeyboard
        onLetter={onKeyLetter}
        onBackspace={onKeyBackspace}
        onSubmit={submit}
      />
    </section>
  )
}
