import { normaliseSpellingAnswer } from "@shared/spellingInput"

import type {
  ExerciseAnswer,
  ExerciseModule,
  SpellingExercise,
} from "./types"

/**
 * Feature 65: typed spelling with the shared in-app keyboard. The internal
 * mode id stays `spellingBuilder` for content/session compatibility; there
 * are no letter tiles or random distractors.
 */
export const spellingBuilder: ExerciseModule<SpellingExercise> = {
  mode: "spellingBuilder",

  build(context) {
    return {
      mode: "spellingBuilder",
      wordId: context.word.id,
      answer: context.word.text,
      firstLetter: null,
    }
  },

  check(exercise: SpellingExercise, answer: ExerciseAnswer) {
    if (answer.kind !== "spelling") {
      return false
    }

    const typed = normaliseSpellingAnswer(answer.answer)

    if (typed === "") {
      return false
    }

    return typed === normaliseSpellingAnswer(exercise.answer)
  },

  hint1(exercise: SpellingExercise) {
    return { ...exercise, firstLetter: exercise.answer.charAt(0) }
  },
}
