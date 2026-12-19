import { useLocale } from "../i18n/LocaleProvider"
import type { KeyboardAction } from "./exerciseFeedback"

const LETTER_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
] as const

/**
 * Features 54/58/69: the in-app keyboard for every typed-spelling screen
 * (session spelling, timed challenge and topic exam). Pointer presses keep
 * focus on the answer field so a physical keyboard still types. `disabled`
 * disables the letter and Backspace keys; `submitDisabled` disables only the
 * confirm key. `action` adds the feedback action (Next, Try again, Got it)
 * beside Check while feedback is shown.
 */
export function SpellingKeyboard({
  onLetter,
  onBackspace,
  onSubmit,
  submitLabel,
  disabled = false,
  submitDisabled = disabled,
  action = null,
}: {
  onLetter: (letter: string) => void
  onBackspace: () => void
  onSubmit: () => void
  submitLabel: string
  disabled?: boolean
  submitDisabled?: boolean
  action?: KeyboardAction | null
}) {
  const { t } = useLocale()

  function keepFocus(event: { preventDefault: () => void }) {
    event.preventDefault()
  }

  return (
    <div
      className="spelling-keyboard"
      role="group"
      aria-label={t("common.keyboardLabel")}
    >
      {LETTER_ROWS.map((row, rowIndex) => (
        <div className="spelling-keyboard-row" key={rowIndex}>
          {row.map((letter) => (
            <button
              key={letter}
              type="button"
              className="spelling-key"
              disabled={disabled}
              onMouseDown={keepFocus}
              onClick={() => onLetter(letter)}
            >
              {letter}
            </button>
          ))}
          {rowIndex === LETTER_ROWS.length - 1 ? (
            <button
              type="button"
              className="spelling-key spelling-key-backspace"
              aria-label={t("common.backspace")}
              disabled={disabled}
              onMouseDown={keepFocus}
              onClick={onBackspace}
            >
              <span aria-hidden="true">⌫</span>
            </button>
          ) : null}
        </div>
      ))}
      <div className="spelling-keyboard-row">
        <button
          type="button"
          className="spelling-key spelling-key-space"
          disabled={disabled}
          onMouseDown={keepFocus}
          onClick={() => onLetter(" ")}
        >
          {t("common.space")}
        </button>
        <button
          type="button"
          className="spelling-key spelling-key-submit"
          disabled={submitDisabled}
          onMouseDown={keepFocus}
          onClick={onSubmit}
        >
          {submitLabel}
        </button>
        {action === null ? null : (
          <button
            type="button"
            className="spelling-key spelling-key-action"
            onMouseDown={keepFocus}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  )
}
