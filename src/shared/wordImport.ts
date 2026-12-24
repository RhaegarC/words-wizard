import type { ContentIssue } from "./content/types"
import {
  headwordKey,
  isValidHeadword,
  normaliseHeadword,
} from "./headword"

/**
 * Feature 61. Pure helpers for pasted word import, the downloaded UPDATE
 * script, and Active validation of a draft topic. Nothing here reads storage.
 */

export const WORD_IMPORT_PACK_SIZE = 5
export const WORD_IMPORT_MIN_PACK_SIZE = 5
export const WORD_IMPORT_MAX_PACK_SIZE = 20
export const WORD_IMPORT_MAX_WORDS = 200

/** Feature 63: the per-pack word count is a whole number from 5 to 20. */
export function isValidWordImportPackSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= WORD_IMPORT_MIN_PACK_SIZE &&
    value <= WORD_IMPORT_MAX_PACK_SIZE
  )
}

export interface ImportPackPreview {
  title: string
  titleZh: string
  words: string[]
}

export interface WordImportPreview {
  /** All accepted headwords (new and existing) in first-appearance order, capped at 200. */
  words: string[]
  /** Accepted headwords that already exist in the library and will be reused. */
  linkedExisting: string[]
  duplicateInput: string[]
  invalidTokens: string[]
  overflow: string[]
  packs: ImportPackPreview[]
}

export interface ImportWordFields {
  id: string
  text: string
  phonetic: string | null
  part_of_speech: string | null
  meaning_en: string | null
  meaning_zh: string | null
  definition_en: string | null
  definition_zh: string | null
  examples: string | null
  emoji: string | null
  level: number
  tags: string | null
  image?: string | null
}

export interface ImportMissingColumn {
  column: string
  value: string
}

const EXPLICIT_SEPARATOR = /[\r\n,;/]/

function normaliseExisting(
  existingHeadwords: readonly string[],
): ReadonlySet<string> {
  return new Set(
    existingHeadwords.map((word) => headwordKey(word)).filter(Boolean),
  )
}

function previewFromTokens(
  rawTokens: readonly string[],
  existingHeadwords: readonly string[],
  packSize: number = WORD_IMPORT_PACK_SIZE,
): WordImportPreview {
  const existing = normaliseExisting(existingHeadwords)
  const seen = new Set<string>()
  const words: string[] = []
  const linkedExisting: string[] = []
  const duplicateInput: string[] = []
  const invalidTokens: string[] = []
  const overflow: string[] = []

  for (const raw of rawTokens) {
    const token = normaliseHeadword(raw)

    if (token === "") continue

    if (!isValidHeadword(token)) {
      invalidTokens.push(token)
      continue
    }

    const key = headwordKey(token)

    if (seen.has(key)) {
      duplicateInput.push(token)
      continue
    }

    seen.add(key)

    if (words.length >= WORD_IMPORT_MAX_WORDS) {
      overflow.push(token)
      continue
    }

    words.push(token)
    if (existing.has(key)) linkedExisting.push(token)
  }

  return {
    words,
    linkedExisting,
    duplicateInput,
    invalidTokens,
    overflow,
    packs: buildImportPacks(words, packSize),
  }
}

/**
 * Parse pasted text and preview the import. An explicit separator (newline,
 * comma, semicolon or `/`) makes spaces part of a phrase; with none present,
 * the old whitespace split still applies to plain word lists.
 */
export function previewWordImport(
  input: string,
  existingHeadwords: readonly string[],
  packSize: number = WORD_IMPORT_PACK_SIZE,
): WordImportPreview {
  return previewFromTokens(
    EXPLICIT_SEPARATOR.test(input)
      ? input.split(/[\r\n,;/]+/)
      : input.split(/\s+/),
    existingHeadwords,
    packSize,
  )
}

/** Recheck an explicit token list (the parse preview's kept headwords). */
export function previewWordImportTokens(
  tokens: readonly string[],
  existingHeadwords: readonly string[],
  packSize: number = WORD_IMPORT_PACK_SIZE,
): WordImportPreview {
  return previewFromTokens(tokens, existingHeadwords, packSize)
}

export function buildImportPacks(
  words: readonly string[],
  packSize: number = WORD_IMPORT_PACK_SIZE,
): ImportPackPreview[] {
  const size = isValidWordImportPackSize(packSize)
    ? packSize
    : WORD_IMPORT_PACK_SIZE
  const packs: ImportPackPreview[] = []

  for (let start = 0; start < words.length; start += size) {
    const number = packs.length + 1

    packs.push({
      title: `Pack ${number}`,
      titleZh: `第 ${number} 包`,
      words: [...words.slice(start, start + size)],
    })
  }

  return packs
}

type MissingKey =
  | "phonetic"
  | "part_of_speech"
  | "meaning_en"
  | "meaning_zh"
  | "definition_en"
  | "definition_zh"
  | "examples"
  | "emoji"
  | "tags"

const TEXT_MISSING_COLUMNS: readonly (readonly [MissingKey, string])[] = [
  ["phonetic", "phonetic"],
  ["part_of_speech", "part_of_speech"],
  ["meaning_en", "meaning_en"],
  ["meaning_zh", "meaning_zh"],
  ["definition_en", "definition_en"],
  ["definition_zh", "definition_zh"],
  ["examples", "examples"],
  ["emoji", "emoji"],
  ["tags", "tags"],
]

const MISSING_LITERAL: Readonly<Record<MissingKey, string>> = {
  phonetic: "''",
  part_of_speech: "''",
  meaning_en: "''",
  meaning_zh: "''",
  definition_en: "''",
  definition_zh: "''",
  examples: "'[]'",
  emoji: "''",
  tags: "'[]'",
}

function isMissing(value: string | null | undefined): boolean {
  return value === null || value === undefined || value.trim() === ""
}

/** The missing/NULL fillable columns for one draft word, in stable order. */
export function missingColumnsForWord(
  word: ImportWordFields,
): ImportMissingColumn[] {
  const columns: ImportMissingColumn[] = []

  for (const [key, column] of TEXT_MISSING_COLUMNS) {
    if (isMissing(word[key])) {
      columns.push({ column, value: MISSING_LITERAL[key] })
    }
  }

  return columns
}

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

export function updateScriptFilename(topicId: string): string {
  return `draft-${topicId}-words.sql`
}

/**
 * Generate the downloadable UPDATE script for a draft topic (feature 63:
 * statements only). Only incomplete words get a statement, only missing
 * columns are assigned, and no topic status or content version is touched.
 */
export function generateWordsUpdateScript(
  _topicId: string,
  _topicTitle: string,
  words: readonly ImportWordFields[],
): string {
  const statements: string[] = []

  for (const word of words) {
    const missing = missingColumnsForWord(word)

    if (missing.length === 0) continue

    statements.push(
      `UPDATE words SET ${missing
        .map((entry) => `${entry.column} = ${entry.value}`)
        .join(", ")}, updated_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE id = ${sqlString(word.id)};`,
    )
  }

  return statements.join("\n")
}

export interface DraftActivationInput {
  topicId: string
  packs: readonly { id: string; wordIds: readonly string[] }[]
  words: readonly ImportWordFields[]
  /** Reused existing words already complete under live content rules. */
  exemptWordIds?: ReadonlySet<string>
  /** Archived shared words cannot be activated into a live topic. */
  archivedWordIds?: ReadonlySet<string>
}

function parseExamples(
  raw: string | null,
): { entries: { en: string; zh: string }[]; valid: boolean } {
  if (isMissing(raw)) return { entries: [], valid: false }

  try {
    const parsed: unknown = JSON.parse(raw!)
    if (!Array.isArray(parsed)) return { entries: [], valid: false }

    const entries: { en: string; zh: string }[] = []
    for (const entry of parsed) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return { entries, valid: false }
      }
      const record = entry as { en?: unknown; zh?: unknown }
      entries.push({
        en: typeof record.en === "string" ? record.en : "",
        zh: typeof record.zh === "string" ? record.zh : "",
      })
    }

    return { entries, valid: true }
  } catch {
    return { entries: [], valid: false }
  }
}

function tagsValid(raw: string | null): boolean {
  if (isMissing(raw)) return false

  try {
    const parsed: unknown = JSON.parse(raw!)
    return (
      Array.isArray(parsed) &&
      parsed.every((tag) => typeof tag === "string" && tag.trim() !== "")
    )
  } catch {
    return false
  }
}

/**
 * Validate a draft topic for Active. Structural errors only; editorial
 * warnings are left to the existing content validator.
 */
export function activationIssues(input: DraftActivationInput): ContentIssue[] {
  const issues: ContentIssue[] = []
  const add = (
    code: ContentIssue["code"],
    file: string,
    id: string,
    message: string,
  ): void => {
    issues.push({ code, severity: "error", file, id, message })
  }
  const wordsById = new Map(input.words.map((word) => [word.id, word]))

  if (input.packs.length === 0) {
    add(
      "topic-no-packs",
      "topics",
      input.topicId,
      `Topic "${input.topicId}" has no pack.`,
    )
  }

  const seenTopicWords = new Map<string, string>()

  for (const pack of input.packs) {
    if (pack.wordIds.length === 0) {
      add(
        "pack-no-words",
        "packs",
        pack.id,
        `Pack "${pack.id}" has no word.`,
      )
    }

    const seenInPack = new Set<string>()

    for (const wordId of pack.wordIds) {
      if (seenInPack.has(wordId)) {
        add(
          "pack-duplicate-word",
          "packs",
          pack.id,
          `Pack "${pack.id}" lists word "${wordId}" more than once.`,
        )
      }
        seenInPack.add(wordId)

      if (!wordsById.has(wordId)) {
        add(
          "pack-word-ref",
          "packs",
          wordId,
          `Pack "${pack.id}" references unknown word "${wordId}".`,
        )
        continue
      }

      const firstPack = seenTopicWords.get(wordId)

      if (firstPack !== undefined && firstPack !== pack.id) {
        add(
          "topic-duplicate-word",
          "packs",
          pack.id,
          `Word "${wordId}" appears in packs "${firstPack}" and "${pack.id}" of topic "${input.topicId}".`,
        )
      } else {
        seenTopicWords.set(wordId, pack.id)
      }
    }
  }

  for (const word of input.words) {
    if (input.archivedWordIds?.has(word.id)) {
      add(
        "word-archived",
        "words",
        word.id,
        `Word "${word.id}" is archived and cannot be activated in a topic.`,
      )
      continue
    }

    if (input.exemptWordIds?.has(word.id)) continue

    for (const field of [
      ["text", word.text],
      ["phonetic", word.phonetic],
      ["partOfSpeech", word.part_of_speech],
      ["meaningEn", word.meaning_en],
      ["meaningZh", word.meaning_zh],
      ["definitionEn", word.definition_en],
      ["definitionZh", word.definition_zh],
    ] as const) {
      if (isMissing(field[1])) {
        add(
          "word-empty-field",
          "words",
          word.id,
          `Word "${word.id}" has an empty "${field[0]}".`,
        )
      }
    }

    if (isMissing(word.emoji)) {
      add(
        "word-no-emoji",
        "words",
        word.id,
        `Word "${word.id}" has no emoji.`,
      )
    }

    if (word.level !== 1 && word.level !== 2 && word.level !== 3) {
      add(
        "bad-level",
        "words",
        word.id,
        `Word "${word.id}" has level ${word.level}; expected 1, 2, or 3.`,
      )
    }

    const examples = parseExamples(word.examples)

    if (!examples.valid || examples.entries.length === 0) {
      add(
        "word-no-examples",
        "words",
        word.id,
        `Word "${word.id}" has no examples.`,
      )
    } else {
      examples.entries.forEach((example, index) => {
        const missing = [
          example.en.trim() === "" ? "en" : "",
          example.zh.trim() === "" ? "zh" : "",
        ].filter(Boolean)

        if (missing.length > 0) {
          add(
            "example-unpaired",
            "words",
            word.id,
            `Word "${word.id}" example ${index + 1} is missing ${missing.join(" and ")}.`,
          )
        }
      })
    }

    if (!tagsValid(word.tags)) {
      add(
        "word-invalid-tags",
        "words",
        word.id,
        `Word "${word.id}" has invalid tags.`,
      )
    }
  }

  return issues
}
