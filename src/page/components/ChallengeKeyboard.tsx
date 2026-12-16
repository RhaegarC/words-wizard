import { useLocale } from "../i18n/LocaleProvider"

const LETTER_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
] as const

/**
 * Feature 54: the in-app keyboard for the timed challenge. Pointer presses
 * keep focus on the answer field so a physical keyboard still types.
 */
export function ChallengeKeyboard({
  onLetter,
  onBackspace,
  onSubmit,
}: {
  onLetter: (letter: string) => void
  onBackspace: () => void
  onSubmit: () => void
}) {
  const { t } = useLocale()

  function keepFocus(event: { preventDefault: () => void }) {
    event.preventDefault()
  }

  return (
    <div
      className="challenge-keyboard"
      role="group"
      aria-label={t("challenge.keyboardLabel")}
    >
      {LETTER_ROWS.map((row, rowIndex) => (
        <div className="challenge-keyboard-row" key={rowIndex}>
          {row.map((letter) => (
            <button
              key={letter}
              type="button"
              className="challenge-key"
              onMouseDown={keepFocus}
              onClick={() => onLetter(letter)}
            >
              {letter}
            </button>
          ))}
          {rowIndex === LETTER_ROWS.length - 1 ? (
            <button
              type="button"
              className="challenge-key challenge-key-backspace"
              aria-label={t("challenge.backspace")}
              onMouseDown={keepFocus}
              onClick={onBackspace}
            >
              <span aria-hidden="true">⌫</span>
            </button>
          ) : null}
        </div>
      ))}
      <div className="challenge-keyboard-row">
        <button
          type="button"
          className="challenge-key challenge-key-submit"
          onMouseDown={keepFocus}
          onClick={onSubmit}
        >
          {t("challenge.submit")}
        </button>
      </div>
    </div>
  )
}
