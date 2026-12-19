import { isPhraseHeadword, normaliseHeadword } from "@shared/headword"
import type { Word } from "@shared/types"

import { buildOptions, rngFor } from "./options"
import type {
  ExerciseAnswer,
  ExerciseModule,
  FillBlankExercise,
} from "./types"

/**
 * The first English example with the target word removed on a word boundary.
 * A plural of the word is blanked as one token ("eyes" for "eye"), because
 * content authors write natural sentences and the validator only reports a
 * missing citation form editorially, never rejects the word.
 */
export const fillBlank: ExerciseModule<FillBlankExercise> = {
  mode: "fillBlank",

  build(context) {
    for (const example of context.word.examples) {
      const parts = extractBlank(example.en, context.word.text)

      if (parts === null) {
        continue
      }

      const { answerId, options } = buildOptions({
        word: context.word,
        words: context.words,
        rng: rngFor(context, "fillBlank"),
        label: (word) => word.text,
      })

      return {
        mode: "fillBlank",
        wordId: context.word.id,
        answerId,
        options,
        before: parts.before,
        after: parts.after,
        translationZh: example.zh,
        firstLetter: null,
      }
    }

    // `buildExercise` checks `canFillBlank` first, so this is reachable only
    // through a direct module call with unusable content.
    throw new Error(
      `No example for "${context.word.id}" contains "${context.word.text}".`,
    )
  },

  check(exercise: FillBlankExercise, answer: ExerciseAnswer) {
    return answer.kind === "choice" && answer.optionId === exercise.answerId
  },

  hint1(exercise: FillBlankExercise) {
    const answer = exercise.options.find(
      (option) => option.id === exercise.answerId,
    )

    return {
      ...exercise,
      firstLetter: answer?.label?.charAt(0) ?? null,
    }
  },
}

/**
 * Whether any example can produce a blank. The content validator treats a
 * missing word as an editorial finding, so a served word may fail this; the
 * registry substitutes a mode every word supports rather than throwing.
 */
export function canFillBlank(word: Word): boolean {
  return word.examples.some(
    (example) => extractBlank(example.en, word.text) !== null,
  )
}

/**
 * The forms an authored example may use for a citation word. The exact form
 * comes first, so "An eye." keeps its singular; the regular plurals let
 * "Close your eyes." blank the whole inflected token.
 */
function boundaryForms(word: string): string[] {
  const forms = [word, `${word}s`, `${word}es`]

  if (/[^aeiou]y$/i.test(word)) {
    forms.push(`${word.slice(0, -1)}ies`)
  }

  return forms
}

/**
 * Split a sentence around the first case-insensitive, whole-word occurrence of
 * `word` or one of its regular plural forms. `null` means neither appears on a
 * boundary.
 */
export function extractBlank(
  sentence: string,
  word: string,
): { before: string; after: string } | null {
  const target = normaliseHeadword(word)

  if (target === "") {
    return null
  }

  const escaped = isPhraseHeadword(target)
    ? target
        .split(" ")
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("\\s+")
    : boundaryForms(target)
        .map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|")
  const match = new RegExp(
    `(^|[^a-zA-Z0-9])(${escaped})(?=[^a-zA-Z0-9]|$)`,
    "i",
  ).exec(sentence)

  if (!match) {
    return null
  }

  const start = match.index + match[1].length
  const end = start + match[2].length

  return {
    before: sentence.slice(0, start),
    after: sentence.slice(end),
  }
}
