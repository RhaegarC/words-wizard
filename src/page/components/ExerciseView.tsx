import type { Word } from "@shared/types"
import { getWord } from "../content"
import { useLocale } from "../i18n/LocaleProvider"
import type {
  ChoiceExercise,
  Exercise,
  ExerciseAnswer,
} from "../modes"

import type { ExerciseFeedback } from "./exerciseFeedback"
import { Icon } from "./Icon"
import { SpellingExerciseView } from "./SpellingExerciseView"
import { WordArtwork } from "./WordArtwork"

export interface ExerciseViewProps {
  exercise: Exercise
  word: Word
  disabled: boolean
  /** The choice the child picked, highlighted through the feedback panel. */
  selectedOptionId: string | null
  speechAvailable: boolean
  /** Feedback shown by the typed-spelling keyboard (feature 69). */
  feedback?: ExerciseFeedback | null
  /** The raw answer; the mode module checks it in the host. */
  onAnswer: (answer: ExerciseAnswer) => void
  onSpeak: () => void
}

/**
 * Renders the exercise body for its mode. The host never looks inside a mode;
 * it asks the module for an `Exercise` and hands it here.
 */
export function ExerciseView({
  exercise,
  word,
  disabled,
  selectedOptionId,
  speechAvailable,
  feedback = null,
  onAnswer,
  onSpeak,
}: ExerciseViewProps) {
  const { t } = useLocale()

  switch (exercise.mode) {
    case "pictureMatch":
      return (
        <div className="exercise-card">
          <div className="exercise-art">
            <WordArtwork word={word} alt="" className="exercise-art-inner" />
          </div>
          <p className="exercise-prompt">{t("exercise.picturePrompt")}</p>
          <ChoiceOptions
            exercise={exercise}
            disabled={disabled}
            selectedId={selectedOptionId}
            picture={false}
            onAnswer={onAnswer}
          />
        </div>
      )

    case "wordToMeaning":
      return (
        <div className="exercise-card">
          <div className="word-heading">
            <h2>{word.text}</h2>
            <ListenButton
              disabled={!speechAvailable}
              label={`${t("session.listen")}: ${word.text}`}
              onSpeak={onSpeak}
            />
          </div>
          <p className="phonetic">{word.phonetic}</p>
          <p className="exercise-prompt">{t("exercise.meaningPrompt")}</p>
          <ChoiceOptions
            exercise={exercise}
            disabled={disabled}
            selectedId={selectedOptionId}
            picture={false}
            onAnswer={onAnswer}
          />
        </div>
      )

    case "spellingBuilder":
      return (
        <SpellingExerciseView
          exercise={exercise}
          word={word}
          disabled={disabled}
          feedback={feedback}
          onAnswer={onAnswer}
        />
      )

    case "fillBlank":
      return (
        <div className="exercise-card">
          <p className="fill-sentence">
            {exercise.before}
            <b aria-label={t("exercise.blank")}>______</b>
            {exercise.after}
          </p>
          <p className="exercise-translation" lang="zh">
            {exercise.translationZh}
          </p>
          <p className="exercise-prompt">{t("exercise.fillBlankPrompt")}</p>
          <ChoiceOptions
            exercise={exercise}
            disabled={disabled}
            selectedId={selectedOptionId}
            picture={false}
            onAnswer={onAnswer}
          />
        </div>
      )

    case "listenChoose":
      return (
        <div className="exercise-card exercise-listen-card">
          <ListenButton
            disabled={!speechAvailable}
            label={t("exercise.playWord")}
            onSpeak={onSpeak}
            large
          />
          {/* If audio fails, IPA is the fallback cue — never the spelling. */}
          {speechAvailable ? null : (
            <p className="phonetic">{word.phonetic}</p>
          )}
          <p className="exercise-prompt">{t("exercise.listenPrompt")}</p>
          <ChoiceOptions
            exercise={exercise}
            disabled={disabled}
            selectedId={selectedOptionId}
            picture={exercise.presentation === "picture"}
            onAnswer={onAnswer}
          />
        </div>
      )
  }
}

function ChoiceOptions({
  exercise,
  disabled,
  selectedId,
  picture,
  onAnswer,
}: {
  exercise: ChoiceExercise
  disabled: boolean
  selectedId: string | null
  picture: boolean
  onAnswer: (answer: ExerciseAnswer) => void
}) {
  const { t } = useLocale()
  // The host owns the selection so the hint can keep that option in place.
  const choose = (optionId: string) => onAnswer({ kind: "choice", optionId })

  if (picture) {
    return (
      <div
        className="picture-options"
        role="group"
        aria-label={t("exercise.chooseOne")}
      >
        {exercise.options.map((option, index) => (
          <PictureOption
            key={option.id}
            disabled={disabled}
            label={t("exercise.pictureOption", { index: index + 1 })}
            selected={option.id === selectedId}
            onChoose={() => choose(option.id)}
            wordId={option.wordId}
          />
        ))}
      </div>
    )
  }

  return (
    <div
      className="answers"
      role="group"
      aria-label={t("exercise.chooseOne")}
    >
      {exercise.options.map((option, index) => (
        <button
          key={option.id}
          type="button"
          className={`option-button ${
            option.id === selectedId ? "option-button-selected" : ""
          }`}
          disabled={disabled}
          onClick={() => choose(option.id)}
        >
          <i aria-hidden="true">{String.fromCharCode(65 + index)}</i>
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  )
}

function PictureOption({
  wordId,
  label,
  disabled,
  selected,
  onChoose,
}: {
  wordId: string
  label: string
  disabled: boolean
  selected: boolean
  onChoose: () => void
}) {
  const word = getWord(wordId)

  if (!word) {
    return null
  }

  return (
    <button
      type="button"
      className={`option-picture ${selected ? "option-button-selected" : ""}`}
      disabled={disabled}
      aria-label={label}
      onClick={onChoose}
    >
      <WordArtwork word={word} alt="" className="option-art" />
    </button>
  )
}

function ListenButton({
  disabled,
  label,
  large = false,
  onSpeak,
}: {
  disabled: boolean
  label: string
  large?: boolean
  onSpeak: () => void
}) {
  return (
    <button
      type="button"
      className={`listen-button ${large ? "listen big" : ""}`}
      disabled={disabled}
      aria-label={label}
      onClick={onSpeak}
    >
      <Icon name="volume" />
      {large ? <span>{label}</span> : null}
    </button>
  )
}
