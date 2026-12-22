import { STAGE_IDS, type Word } from "../types"
import {
  BADGE_DESCRIPTION_MAX,
  BADGE_NAME_MAX,
  hasBadgeCopyOverride,
  isValidBadgeIdShape,
  isValidBadgeImageUrl,
} from "../badgeContent"
import {
  headwordKey,
  isPhraseHeadword,
  isValidHeadword,
  normaliseHeadword,
} from "../headword"

import type {
  ContentBundle,
  ContentIssue,
  ContentIssueCode,
  IssueSeverity,
} from "./types"

export interface ValidateOptions {
  /** Loaded from `shared/content/rules/forbidden-terms.json`; kept out of code. */
  forbiddenTerms?: readonly string[]
  /** The Cambridge headword list; editorial, checked at `final` only. */
  allowlist?: readonly string[]
}

const WORD_TEXT_FIELDS = [
  "text",
  "phonetic",
  "partOfSpeech",
  "meaningEn",
  "meaningZh",
  "definitionEn",
  "definitionZh",
] as const

/** `http(s)://…` with a host and no whitespace. */
const ABSOLUTE_URL = /^https?:\/\/[^\s/]+(\/\S*)?$/i
const BUDDY_COLOR = /^#[0-9a-fA-F]{6}$/
const STAGE_FILE = /^(?:https?:\/\/[^\s/]+(?:\/\S*)?|[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*)$/i

function isValidStageFile(file: string): boolean {
  if (!STAGE_FILE.test(file)) return false
  return !file.split(/[/?#]/).some((part) => part === "." || part === "..")
}

/**
 * Check a bundle against the content contract (features 04, 17, and 22).
 * Returns every finding instead of throwing on the first, so an author gets
 * the whole list.
 *
 * Structural rules always fail: shape, references, duplicates, and the word
 * record. Editorial rules — allowlist, abstract coverage, the first example
 * containing the headword, forbidden IP terms — are warnings while authoring
 * (`dev`) and errors once the dataset is `final`.
 */
export function validateContent(
  bundle: ContentBundle,
  options: ValidateOptions = {},
): ContentIssue[] {
  const issues: ContentIssue[] = []
  const dataset = bundle.meta.dataset
  const editorial: IssueSeverity = dataset === "final" ? "error" : "warning"
  const allowlist =
    options.allowlist === undefined
      ? undefined
      : new Set(options.allowlist.map((word) => headwordKey(word)))
  const forbiddenTerms = options.forbiddenTerms ?? []

  const add = (
    code: ContentIssueCode,
    severity: IssueSeverity,
    file: string,
    id: string,
    message: string,
  ) => {
    issues.push({ code, severity, file, id, message })
  }

  const error = (
    code: ContentIssueCode,
    file: string,
    id: string,
    message: string,
  ) => add(code, "error", file, id, message)

  const topicsById = new Map(bundle.topics.map((topic) => [topic.id, topic]))
  const wordsById = new Map<string, Word>()

  for (const word of bundle.words) {
    if (!wordsById.has(word.id)) {
      wordsById.set(word.id, word)
    }
  }

  // Unique ids.
  for (const [file, items] of [
    ["topics", bundle.topics],
    ["packs", bundle.packs],
    ["words", bundle.words],
    ["avatars", bundle.avatars],
  ] as const) {
    for (const id of findDuplicates(items)) {
      error("duplicate-id", file, id, `Duplicate id "${id}" in ${file}.`)
    }
  }

  // A headword appears once; extra senses stay in the same row.
  const textSeen = new Map<string, string>()

  for (const word of bundle.words) {
    const key = headwordKey(word.text)
    const firstId = textSeen.get(key)

    if (firstId !== undefined) {
      error(
        "word-text-duplicate",
        "words",
        word.id,
        `Word "${word.id}" repeats the headword "${word.text}" already used by "${firstId}".`,
      )
    } else {
      textSeen.set(key, word.id)
    }
  }

  // References resolve, and every served row has a parent.
  const packedTopicIds = new Set(bundle.packs.map((pack) => pack.topicId))

  for (const topic of bundle.topics) {
    if (!packedTopicIds.has(topic.id)) {
      error(
        "topic-no-packs",
        "topics",
        topic.id,
        `Topic "${topic.id}" has no pack.`,
      )
    }
  }

  for (const pack of bundle.packs) {
    if (!topicsById.has(pack.topicId)) {
      error(
        "pack-topic-ref",
        "packs",
        pack.id,
        `Pack "${pack.id}" references unknown topic "${pack.topicId}".`,
      )
    }

    if (pack.wordIds.length === 0) {
      error("pack-no-words", "packs", pack.id, `Pack "${pack.id}" has no word.`)
    }

    for (const wordId of new Set(findDuplicates(pack.wordIds.map((id) => ({ id }))))) {
      error(
        "pack-duplicate-word",
        "packs",
        pack.id,
        `Pack "${pack.id}" lists word "${wordId}" more than once.`,
      )
    }

    for (const wordId of pack.wordIds) {
      if (!wordsById.has(wordId)) {
        error(
          "pack-word-ref",
          "packs",
          wordId,
          `Pack "${pack.id}" references unknown word "${wordId}".`,
        )
      }
    }
  }

  // A word appears in at most one live pack per topic. Cross-topic sharing is
  // by design, so the key is (topicId, wordId), not wordId alone.
  const firstPackByTopicWord = new Map<string, Map<string, string>>()

  for (const pack of bundle.packs) {
    const assigned =
      firstPackByTopicWord.get(pack.topicId) ?? new Map<string, string>()

    for (const wordId of pack.wordIds) {
      const firstPackId = assigned.get(wordId)

      if (firstPackId === undefined) {
        assigned.set(wordId, pack.id)
      } else if (firstPackId !== pack.id) {
        // A repeat inside one pack is the older, narrower rule above.
        error(
          "topic-duplicate-word",
          "packs",
          pack.id,
          `Word "${wordId}" appears in packs "${firstPackId}" and "${pack.id}" of topic "${pack.topicId}".`,
        )
      }
    }

    firstPackByTopicWord.set(pack.topicId, assigned)
  }

  for (const word of bundle.words) {
    if (word.topicIds.length === 0) {
      error(
        "word-no-topic",
        "words",
        word.id,
        `Word "${word.id}" is served without an active topic.`,
      )
    }

    for (const topicId of word.topicIds) {
      if (!topicsById.has(topicId)) {
        error(
          "word-topic-ref",
          "words",
          word.id,
          `Word "${word.id}" references unknown topic "${topicId}".`,
        )
      }
    }
  }

  // The word record itself.
  for (const word of bundle.words) {
    if (word.level !== 1 && word.level !== 2 && word.level !== 3) {
      error(
        "bad-level",
        "words",
        word.id,
        `Word "${word.id}" has level ${word.level}; expected 1, 2, or 3.`,
      )
    }

    for (const field of WORD_TEXT_FIELDS) {
      if (typeof word[field] !== "string" || word[field].trim() === "") {
        error(
          "word-empty-field",
          "words",
          word.id,
          `Word "${word.id}" has an empty "${field}".`,
        )
      }
    }

    if (word.text.trim() !== "" && !isValidHeadword(word.text)) {
      error(
        "word-invalid-headword",
        "words",
        word.id,
        `Word "${word.id}" headword "${word.text}" is not a valid word or phrase.`,
      )
    }

    if (word.image !== null && !ABSOLUTE_URL.test(word.image)) {
      error(
        "image-url",
        "words",
        word.id,
        `Word "${word.id}" image must be an absolute URL or null.`,
      )
    }

    if (word.examples.length === 0) {
      error(
        "word-no-examples",
        "words",
        word.id,
        `Word "${word.id}" has no examples.`,
      )
    } else {
      word.examples.forEach((example, index) => {
        const missing = [
          example.en.trim() === "" ? "en" : "",
          example.zh.trim() === "" ? "zh" : "",
        ].filter(Boolean)

        if (missing.length > 0) {
          error(
            "example-unpaired",
            "words",
            word.id,
            `Word "${word.id}" example ${index + 1} is missing ${missing.join(" and ")}.`,
          )
        }
      })

      const firstEnglish = word.examples[0].en

      if (
        firstEnglish.trim() !== "" &&
        !containsTerm(firstEnglish, word.text)
      ) {
        add(
          "example-missing-word",
          editorial,
          "words",
          word.id,
          `Word "${word.id}" first English example does not contain "${word.text}".`,
        )
      }
    }

    if (
      allowlist !== undefined &&
      !isPhraseHeadword(word.text) &&
      !allowlist.has(headwordKey(word.text))
    ) {
      add(
        "word-not-in-allowlist",
        editorial,
        "words",
        word.id,
        `Word "${word.id}" ("${word.text}") is not in the Cambridge allowlist.`,
      )
    }
  }

  // Forbidden IP terms, from data, never from code.
  for (const term of forbiddenTerms) {
    for (const topic of bundle.topics) {
      scanFields(
        [
          ["title", topic.title],
          ["titleZh", topic.titleZh],
          ["description", topic.description],
          ["descriptionZh", topic.descriptionZh],
        ],
        term,
        "topics",
        topic.id,
      )
    }

    for (const pack of bundle.packs) {
      scanFields(
        [
          ["title", pack.title],
          ["titleZh", pack.titleZh],
        ],
        term,
        "packs",
        pack.id,
      )
    }

    for (const word of bundle.words) {
      scanFields(
        [
          ["text", word.text],
          ["phonetic", word.phonetic],
          ["meaningEn", word.meaningEn],
          ["meaningZh", word.meaningZh],
          ["definitionEn", word.definitionEn],
          ["definitionZh", word.definitionZh],
          ...word.examples.flatMap((example, index) => [
            [`examples[${index}].en`, example.en] as const,
            [`examples[${index}].zh`, example.zh] as const,
          ]),
        ],
        term,
        "words",
        word.id,
      )
    }
  }

  // Abstract/emotional words, by topic and in each pack's final third.
  for (const topic of bundle.topics) {
    const topicWords = bundle.words.filter((word) =>
      word.topicIds.includes(topic.id),
    )

    if (topicWords.length > 0 && !hasAbstract(topicWords)) {
      add(
        "abstract-word-missing",
        editorial,
        "topics",
        topic.id,
        `Topic "${topic.id}" has no abstract/emotional word.`,
      )
    }
  }

  for (const pack of bundle.packs) {
    const start = Math.floor((pack.wordIds.length * 2) / 3)
    const finalThird = pack.wordIds
      .slice(start)
      .map((wordId) => wordsById.get(wordId))
      .filter((word): word is Word => word !== undefined)

    if (finalThird.length > 0 && !hasAbstract(finalThird)) {
      add(
        "abstract-word-missing",
        editorial,
        "packs",
        pack.id,
        `Pack "${pack.id}" final third has no abstract/emotional word.`,
      )
    }
  }

  // Avatar catalogue: variable size, but at least one active buddy; every
  // active buddy needs all five stage images. Inactive draft buddies may be
  // incomplete until an admin uploads their stages.
  if (!bundle.avatars.some((avatar) => avatar.archivedAt === null)) {
    error(
      "avatar-count",
      "avatars",
      "",
      "At least one active avatar is required.",
    )
  }

  for (const avatar of bundle.avatars) {
    if (avatar.name.trim() === "" || avatar.nameZh.trim() === "") {
      error(
        "avatar-name",
        "avatars",
        avatar.id,
        `Avatar "${avatar.id}" needs both English and Chinese names.`,
      )
    }

    if (!BUDDY_COLOR.test(avatar.color) || !BUDDY_COLOR.test(avatar.pale)) {
      error(
        "avatar-color",
        "avatars",
        avatar.id,
        `Avatar "${avatar.id}" needs valid hex colours.`,
      )
    }

    for (const stage of STAGE_IDS) {
      const file = avatar.stages[stage]
      if (file === undefined || file.trim() === "") {
        if (avatar.archivedAt === null) {
          error(
            "avatar-stage-missing",
            "avatars",
            avatar.id,
            `Avatar "${avatar.id}" is missing stage "${stage}".`,
          )
        }
        continue
      }

      if (!isValidStageFile(file.trim())) {
        error(
          "avatar-stage-invalid",
          "avatars",
          avatar.id,
          `Avatar "${avatar.id}" stage "${stage}" is not a bundled path or http(s) URL.`,
        )
      }
    }
  }

  // Feature 74: badge copy/image overrides are complete bilingual packages
  // keyed by a fixed medal id or a topic trophy id.
  const badgeOverrides = bundle.badgeOverrides ?? []
  const seenBadgeOverrides = new Set<string>()

  for (const override of badgeOverrides) {
    if (seenBadgeOverrides.has(override.badgeId)) {
      error(
        "duplicate-id",
        "badges",
        override.badgeId,
        `Duplicate badge override "${override.badgeId}".`,
      )
    }
    seenBadgeOverrides.add(override.badgeId)

    if (!isValidBadgeIdShape(override.badgeId)) {
      error(
        "badge-override-id",
        "badges",
        override.badgeId,
        `Badge override "${override.badgeId}" does not name a fixed medal or topic trophy.`,
      )
    }

    const copyValues = [
      override.nameEn,
      override.nameZh,
      override.descriptionEn,
      override.descriptionZh,
    ]
    const anyCopy = copyValues.some(
      (value) => value !== null && value.trim() !== "",
    )
    if (anyCopy) {
      const tooLong =
        (override.nameEn?.trim() ?? "").length > BADGE_NAME_MAX ||
        (override.nameZh?.trim() ?? "").length > BADGE_NAME_MAX ||
        (override.descriptionEn?.trim() ?? "").length > BADGE_DESCRIPTION_MAX ||
        (override.descriptionZh?.trim() ?? "").length > BADGE_DESCRIPTION_MAX
      if (!hasBadgeCopyOverride(override) || tooLong) {
        error(
          "badge-override-copy",
          "badges",
          override.badgeId,
          `Badge override "${override.badgeId}" needs complete bilingual names and descriptions.`,
        )
      }
    }

    if (
      override.imageUrl !== null &&
      !isValidBadgeImageUrl(override.imageUrl)
    ) {
      error(
        "badge-override-image",
        "badges",
        override.badgeId,
        `Badge override "${override.badgeId}" has an invalid image URL.`,
      )
    }
  }

  return issues

  function scanFields(
    fields: ReadonlyArray<readonly [string, string]>,
    term: string,
    file: string,
    id: string,
  ) {
    for (const [field, value] of fields) {
      if (value && containsTerm(value, term)) {
        add(
          "forbidden-term",
          editorial,
          file,
          id,
          `${id} uses forbidden term "${term}" in ${field}.`,
        )
      }
    }
  }
}

export function hasErrors(issues: readonly ContentIssue[]): boolean {
  return issues.some((issue) => issue.severity === "error")
}

function findDuplicates(items: readonly { id: string }[]): readonly string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const item of items) {
    if (seen.has(item.id)) {
      duplicates.add(item.id)
    }

    seen.add(item.id)
  }

  return [...duplicates]
}

function hasAbstract(words: readonly Word[]): boolean {
  return words.some((word) => word.tags.includes("abstract"))
}

/** Case-insensitive match on word boundaries; spaces in a phrase may be any
 * whitespace run. "build" does not match "building", and "New Zealand" needs
 * the whole phrase. */
export function containsTerm(text: string, term: string): boolean {
  const normalised = normaliseHeadword(term)

  if (normalised === "") return false

  const escaped = normalised
    .split(" ")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+")

  return new RegExp(`(^|[^a-z0-9])${escaped}(?=[^a-z0-9]|$)`, "i").test(text)
}
