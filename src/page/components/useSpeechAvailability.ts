import { useEffect, useState } from "react"

import { listVoices, resolveSpeechAvailability, speechSupported } from "../speech"

export interface LiveSpeech {
  available: boolean
  /** False while the browser has not produced any voices yet (iOS Safari). */
  loaded: boolean
}

/**
 * Voices may arrive after mount (iOS Safari), so the flag is refreshed on
 * `voiceschanged`. A loaded list with no English voice disables listening.
 */
export function useSpeechAvailability(): LiveSpeech {
  const read = (): LiveSpeech => {
    const voices = listVoices()

    return {
      available: resolveSpeechAvailability(speechSupported(), voices),
      loaded: voices.length > 0,
    }
  }

  const [speech, setSpeech] = useState<LiveSpeech>(read)

  useEffect(() => {
    if (!speechSupported()) {
      return
    }

    const update = () => setSpeech(read())

    update()
    window.speechSynthesis.addEventListener("voiceschanged", update)

    return () =>
      window.speechSynthesis.removeEventListener("voiceschanged", update)
  }, [])

  return speech
}
