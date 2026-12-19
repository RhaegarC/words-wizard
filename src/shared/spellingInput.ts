/**
 * Feature 58 — the shared answer-editing rules for every typed-spelling
 * screen (timed challenge and topic exam), used by the in-app keyboard, the
 * hardware keyboard and the tests.
 */

/** A letter key appends one lowercase letter to the answer. */
export function appendSpellingLetter(input: string, letter: string): string {
  return input + letter.toLowerCase()
}

/** Backspace removes the last character; an empty answer stays empty. */
export function removeSpellingLetter(input: string): string {
  return input.slice(0, -1)
}

/** A physical keyboard letter maps to its lowercase answer letter. */
export function spellingTypedLetter(key: string): string | null {
  return /^[a-zA-Z]$/.test(key) ? key.toLowerCase() : null
}
