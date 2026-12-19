/**
 * Feature 58/68 — the shared answer-editing and matching rules for every
 * typed-spelling screen (session spelling, timed challenge, topic exam), used
 * by the in-app keyboard, the hardware keyboard and the tests.
 */

/** A letter key appends one lowercase letter; Space appends a space. */
export function appendSpellingLetter(input: string, letter: string): string {
  return input + letter.toLowerCase()
}

/** Backspace removes the last character; an empty answer stays empty. */
export function removeSpellingLetter(input: string): string {
  return input.slice(0, -1)
}

/** A physical letter maps to its lowercase form; the space bar maps to a space. */
export function spellingTypedLetter(key: string): string | null {
  if (key === " ") return " "

  return /^[a-zA-Z]$/.test(key) ? key.toLowerCase() : null
}

/**
 * Feature 68 — compare words and phrases by trimming, case-folding and
 * collapsing runs of whitespace to one space.
 */
export function normaliseSpellingAnswer(value: string): string {
  return value.trim().toLocaleLowerCase("en").replace(/\s+/g, " ")
}
