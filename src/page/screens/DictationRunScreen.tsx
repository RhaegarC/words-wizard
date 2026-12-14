import { useEffect } from "react"

import {
  dictationClue,
  type DictationDifficulty,
  type DictationWord,
} from "@shared/dictation"

import { useDictation } from "../dictation/DictationProvider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * The run never renders the spelling. The chosen difficulty decides how much
 * of the picture/meaning clue is visible; the countdown and Next complete the
 * screen.
 */
export function DictationRunScreen() {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const {
    phase,
    selected,
    index,
    secondsLeft,
    runDifficulty,
    next,
    retrySpeech,
  } = useDictation()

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
        {word === undefined ? null : (
          <DictationClue word={word} difficulty={runDifficulty} />
        )}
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

      {word === undefined ? null : (
        <DictationClue word={word} difficulty={runDifficulty} />
      )}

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
 * The visible clue for the current word, limited by the run's difficulty:
 * Beginner shows the picture (or emoji fallback) and the Chinese meaning,
 * Intermediate the picture only, Expert nothing. The image is decorative so
 * the accessible name never reveals the English spelling.
 */
function DictationClue({
  word,
  difficulty,
}: {
  word: DictationWord
  difficulty: DictationDifficulty
}) {
  const clue = dictationClue(difficulty)

  if (!clue.image && !clue.meaning) {
    return null
  }

  return (
    <div className="dictation-clue">
      {clue.image ? (
        word.image ? (
          <img src={word.image} alt="" className="dictation-clue-art" />
        ) : (
          <span className="dictation-clue-emoji" aria-hidden="true">
            {word.emoji ?? "📘"}
          </span>
        )
      ) : null}
      {clue.meaning && word.meaningZh ? (
        <p className="dictation-clue-meaning" lang="zh">
          {word.meaningZh}
        </p>
      ) : null}
    </div>
  )
}
