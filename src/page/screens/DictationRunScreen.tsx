import { useEffect } from "react"

import type { DictationWord } from "@shared/dictation"

import { useDictation } from "../dictation/DictationProvider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * The run never renders the spelling. The picture (or emoji) and the Chinese
 * meaning are the visible clues; the countdown and Next complete the screen.
 */
export function DictationRunScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const { phase, selected, index, secondsLeft, next, retrySpeech } =
    useDictation()

  useEffect(() => {
    if (phase === "idle") {
      navigate({ id: "session-dictation" })
    } else if (phase === "summary" || phase === "saved") {
      navigate({ id: "session-dictation-summary" })
    }
  }, [navigate, phase])

  if (phase === "idle" || phase === "summary" || phase === "saved") {
    return (
      <section className="session-intro">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const total = selected.length
  const word = selected[index]

  if (phase === "speech-error") {
    return (
      <section className="session-intro">
        <span className="eyebrow">
          {t("dictation.wordOf", { current: index + 1, total })}
        </span>
        {word === undefined ? null : <DictationClue word={word} />}
        <h2 className="session-title">{t("dictation.speechFailedTitle")}</h2>
        <p className="session-lead">{t("dictation.speechFailedBody")}</p>
        <button type="button" className="button primary" onClick={retrySpeech}>
          {t("dictation.tryAgain")}
        </button>
      </section>
    )
  }

  return (
    <section className="session-intro">
      <span className="eyebrow">
        {t("dictation.wordOf", { current: index + 1, total })}
      </span>
      <h2 className="session-title">
        {phase === "reading"
          ? t("dictation.reading")
          : t("dictation.writing")}
      </h2>

      {word === undefined ? null : <DictationClue word={word} />}

      {phase === "writing" ? (
        <p
          className="dictation-countdown"
          role="timer"
          aria-label={t("dictation.secondsLeft", { count: secondsLeft })}
        >
          {secondsLeft}
        </p>
      ) : null}

      <button
        type="button"
        className="button primary"
        disabled={phase !== "writing"}
        onClick={next}
      >
        {t("dictation.nextWord")}
      </button>
    </section>
  )
}

/**
 * The visible clue for the current word: image, else emoji, else the book
 * placeholder, plus the Chinese meaning. The image is decorative so the
 * accessible name never reveals the English spelling.
 */
function DictationClue({ word }: { word: DictationWord }) {
  return (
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
  )
}
