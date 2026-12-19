import { useEffect, useRef, useState } from "react"

import {
  appendSpellingLetter,
  removeSpellingLetter,
} from "@shared/spellingInput"
import type { Word } from "@shared/types"

import { wordMeaning } from "../i18n/content"
import { useLocale } from "../i18n/LocaleProvider"
import type { ExerciseAnswer, SpellingExercise } from "../modes"
import { SpellingKeyboard } from "./SpellingKeyboard"
import { useSpellingKeys } from "./useSpellingKeys"
import { WordArtwork } from "./WordArtwork"

/**
 * Feature 65: the typed spelling exercise used by every session context. The
 * read-only answer field and shared in-app keyboard avoid the system keyboard;
 * retry clears the typed answer while feedback is disabled.
 */
export function SpellingExerciseView({
  exercise,
  word,
  disabled,
  onAnswer,
}: {
  exercise: SpellingExercise
  word: Word
  disabled: boolean
  onAnswer: (answer: ExerciseAnswer) => void
}) {
  const { locale, t } = useLocale()
  const [value, setValue] = useState("")
  const wasDisabled = useRef(disabled)

  useEffect(() => {
    if (wasDisabled.current && !disabled) {
      setValue("")
    }

    wasDisabled.current = disabled
  }, [disabled])

  const canSubmit = !disabled && value.trim() !== ""
  const submit = () => {
    if (!canSubmit) return

    onAnswer({ kind: "spelling", answer: value })
  }

  useSpellingKeys({
    active: !disabled,
    onLetter: (letter) =>
      setValue((current) => appendSpellingLetter(current, letter)),
    onBackspace: () =>
      setValue((current) => removeSpellingLetter(current)),
    onSubmit: submit,
  })

  return (
    <div className="exercise-card spelling-exercise">
      <div className="exercise-art">
        <WordArtwork word={word} alt="" className="exercise-art-inner" />
      </div>
      <p className="meaning-clue">{wordMeaning(word, locale)}</p>
      <p className="exercise-prompt">{t("exercise.spellingPrompt")}</p>
      {exercise.firstLetter ? (
        <p className="spelling-hint">
          {t("exercise.firstLetter", { letter: exercise.firstLetter })}
        </p>
      ) : null}
      <form
        className="challenge-form"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <input
          className="challenge-input"
          type="text"
          value={value}
          readOnly
          inputMode="none"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          lang={locale}
          aria-label={t("exercise.spellingLabel")}
          autoFocus
        />
      </form>
      <SpellingKeyboard
        onLetter={(letter) =>
          setValue((current) => appendSpellingLetter(current, letter))
        }
        onBackspace={() =>
          setValue((current) => removeSpellingLetter(current))
        }
        onSubmit={submit}
        submitLabel={t("exercise.spellSubmit")}
        disabled={disabled}
        submitDisabled={!canSubmit}
      />
    </div>
  )
}
