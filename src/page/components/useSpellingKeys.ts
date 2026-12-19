import { useEffect } from "react"

import { spellingTypedLetter } from "@shared/spellingInput"

/**
 * Feature 58: hardware-keyboard handling shared by the typed-spelling screens.
 * Works while `active`; ignores modifier shortcuts and leaves a focused key
 * button to its native activation.
 */
export function useSpellingKeys({
  active,
  onLetter,
  onBackspace,
  onSubmit,
}: {
  active: boolean
  onLetter: (letter: string) => void
  onBackspace: () => void
  onSubmit: () => void
}): void {
  useEffect(() => {
    if (!active) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const target = event.target
      if (target instanceof HTMLElement && target.closest("button") !== null) {
        return
      }

      if (event.key === "Backspace") {
        event.preventDefault()
        onBackspace()
        return
      }

      if (event.key === "Enter") {
        event.preventDefault()
        onSubmit()
        return
      }

      const letter = spellingTypedLetter(event.key)

      if (letter !== null) {
        event.preventDefault()
        onLetter(letter)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [active, onBackspace, onLetter, onSubmit])
}
