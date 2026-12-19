/**
 * Feature 68 — shared headword rules for words and multi-word phrases.
 * Display keeps the teacher's casing and single spaces; comparisons use the
 * case-folded key.
 */

export const HEADWORD_MAX_WORDS = 5
export const HEADWORD_MAX_LENGTH = 60

const HEADWORD_WORD = /^[A-Za-z]+(?:['-][A-Za-z]+)*$/

/** Trim and collapse runs of whitespace to single spaces; keep casing. */
export function normaliseHeadword(value: string): string {
  return value.trim().replace(/\s+/g, " ")
}

/** The comparison key: normalised, then case-folded. */
export function headwordKey(value: string): string {
  return normaliseHeadword(value).toLocaleLowerCase("en")
}

/** One to five words, letters with internal apostrophes/hyphens, ≤60 chars. */
export function isValidHeadword(value: string): boolean {
  const normalised = normaliseHeadword(value)

  if (normalised === "" || normalised.length > HEADWORD_MAX_LENGTH) {
    return false
  }

  const words = normalised.split(" ")

  return (
    words.length >= 1 &&
    words.length <= HEADWORD_MAX_WORDS &&
    words.every((word) => HEADWORD_WORD.test(word))
  )
}

/** True when the normalised headword is multi-word. */
export function isPhraseHeadword(value: string): boolean {
  return normaliseHeadword(value).includes(" ")
}
