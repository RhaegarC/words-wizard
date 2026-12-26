import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import {
  DEFAULT_DICTATION_DIFFICULTY,
  DICTATION_WORD_LIMIT,
  dictationPool,
  dictationWritingWindowMs,
  selectDictationWords,
  type DictationDifficulty,
  type DictationWord,
} from "@shared/dictation"
import type { Profile } from "@shared/types"

import { progressProvider } from "../api/provider"
import { getWordsByTopic } from "../content"
import { checkProfileAfterSession } from "../db/lifecycle"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import { speakAsync } from "../speech"

const READING_COUNT = 3
const READING_PAUSE_MS = 1_000

export type DictationPhase =
  | "idle"
  | "reading"
  | "writing"
  | "speech-error"
  | "summary"
  | "saved"

export interface DictationContextValue {
  readonly ready: boolean
  readonly loadError: boolean
  readonly pool: readonly DictationWord[]
  readonly phase: DictationPhase
  readonly selected: readonly DictationWord[]
  readonly index: number
  readonly secondsLeft: number
  readonly photo: Blob | null
  readonly saving: boolean
  readonly saveError: boolean
  /** The landing's current selection. */
  readonly difficulty: DictationDifficulty
  /** The level captured when the run started; changing the landing cannot alter it. */
  readonly runDifficulty: DictationDifficulty
  readonly setDifficulty: (difficulty: DictationDifficulty) => void
  readonly start: () => boolean
  readonly next: () => void
  readonly retrySpeech: () => void
  readonly setPhoto: (photo: Blob | null) => void
  readonly save: () => Promise<void>
  readonly reset: () => void
  readonly reload: () => void
}

const DictationContext = createContext<DictationContextValue | null>(null)

/**
 * Feature 42. Owns the run: the learned-word pool, the selected words, the
 * reading/writing state machine, the one record id, the photo and the save.
 * Screens render this state; nothing here touches progress, XP or metrics.
 */
export function DictationProvider({
  profile,
  onProfileUpdated,
  onProfileLost,
  children,
}: {
  profile: Profile
  /** Feature 60: a saved dictation can advance the server-owned streak. */
  onProfileUpdated?: (profile: Profile) => void
  onProfileLost?: () => void
  children: ReactNode
}) {
  const { t } = useLocale()
  const { leaveGuard } = useRouter()
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [pool, setPool] = useState<readonly DictationWord[]>([])
  const [phase, setPhase] = useState<DictationPhase>("idle")
  const [selected, setSelected] = useState<readonly DictationWord[]>([])
  const [index, setIndex] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [recordId, setRecordId] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [difficulty, setDifficulty] = useState<DictationDifficulty>(
    DEFAULT_DICTATION_DIFFICULTY,
  )
  const [runDifficulty, setRunDifficulty] = useState<DictationDifficulty>(
    DEFAULT_DICTATION_DIFFICULTY,
  )
  const deadline = useRef(0)
  // The countdown and the Next button can both try to advance on the same
  // tick; the first one wins.
  const advancing = useRef(false)

  const topicId = profile.currentTopicId

  // The learned pool: the current topic's words that already have a progress
  // row. A missing topic is an empty pool, not an error.
  useEffect(() => {
    let active = true

    setReady(false)
    setLoadError(false)

    if (topicId === null) {
      setPool([])
      setReady(true)
      return
    }

    progressProvider
      .getAllProgress(profile.id)
      .then((progress) => {
        if (!active) return

        const learned = new Set(progress.map((row) => row.wordId))
        setPool(
          dictationPool(
            getWordsByTopic(topicId).map((word) => ({
              id: word.id,
              text: word.text,
              topicIds: word.topicIds,
              image: word.image,
              emoji: word.emoji,
              meaningZh: word.meaningZh,
            })),
            learned,
            topicId,
          ),
        )
        setReady(true)
      })
      .catch((error: unknown) => {
        console.error("[dictation] Could not load the learned words", error)

        if (active) {
          setLoadError(true)
          setReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [profile.id, reloadKey, topicId])

  const start = useCallback((): boolean => {
    const words = selectDictationWords(pool, DICTATION_WORD_LIMIT, Math.random)

    if (words.length === 0) {
      return false
    }

    deadline.current = 0
    advancing.current = false
    // Capture the choice: a later landing change must not alter this run.
    setRunDifficulty(difficulty)
    setSelected(words)
    setIndex(0)
    setAttempt(0)
    setSecondsLeft(0)
    setRecordId(crypto.randomUUID())
    setPhoto(null)
    setSaving(false)
    setSaveError(false)
    setPhase("reading")

    return true
  }, [difficulty, pool])

  const advance = useCallback(() => {
    if (phase !== "writing" || advancing.current) return

    advancing.current = true

    if (index + 1 >= selected.length) {
      setPhase("summary")
      return
    }

    setIndex(index + 1)
    setAttempt(0)
    setSecondsLeft(0)
    setPhase("reading")
  }, [index, phase, selected.length])

  useEffect(() => {
    advancing.current = false
  }, [index, phase])

  // Three readings, a short pause between them, then the level's writing
  // window. The abort stops the speech and the pauses when the screen leaves.
  useEffect(() => {
    if (phase !== "reading") return

    const word = selected[index]

    if (word === undefined) {
      setPhase("summary")
      return
    }

    const controller = new AbortController()
    let cancelled = false

    const run = async () => {
      for (let reading = 0; reading < READING_COUNT; reading += 1) {
        const outcome = await speakAsync(word.text, controller.signal)

        if (cancelled || outcome === "cancelled") return

        if (outcome === "failed") {
          setPhase((current) =>
            current === "reading" ? "speech-error" : current,
          )
          return
        }

        if (reading < READING_COUNT - 1) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, READING_PAUSE_MS),
          )
          if (cancelled) return
        }
      }

      if (cancelled) return

      const writingWindowMs = dictationWritingWindowMs(runDifficulty)
      deadline.current = Date.now() + writingWindowMs
      setSecondsLeft(Math.ceil(writingWindowMs / 1000))
      setPhase((current) => (current === "reading" ? "writing" : current))
    }

    void run()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [attempt, index, phase, runDifficulty, selected])

  // Wall-clock countdown: a throttled tab resumes at the real remaining time.
  useEffect(() => {
    if (phase !== "writing") return

    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((deadline.current - Date.now()) / 1000),
      )

      setSecondsLeft(remaining)

      if (remaining === 0) {
        advance()
      }
    }

    tick()
    const timer = window.setInterval(tick, 250)

    return () => window.clearInterval(timer)
  }, [advance, index, phase])

  const next = useCallback(() => {
    if (phase === "writing") advance()
  }, [advance, phase])

  const retrySpeech = useCallback(() => {
    advancing.current = false
    setAttempt((current) => current + 1)
    setPhase("reading")
  }, [])

  const reset = useCallback(() => {
    deadline.current = 0
    advancing.current = false
    setPhase("idle")
    setSelected([])
    setIndex(0)
    setAttempt(0)
    setSecondsLeft(0)
    setRecordId(null)
    setPhoto(null)
    setSaving(false)
    setSaveError(false)
    setDifficulty(DEFAULT_DICTATION_DIFFICULTY)
    setRunDifficulty(DEFAULT_DICTATION_DIFFICULTY)
  }, [])

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1)
  }, [])

  const save = useCallback(async () => {
    if (photo === null || recordId === null || topicId === null || saving) {
      return
    }

    setSaving(true)
    setSaveError(false)

    try {
      await progressProvider.saveDictation({
        id: recordId,
        topicId,
        wordIds: selected.map((word) => word.id),
        photo,
        difficulty: runDifficulty,
      })
      setPhase("saved")

      void checkProfileAfterSession(progressProvider)
        .then((check) => {
          if (check.status === "present") {
            onProfileUpdated?.(check.profile)
          } else {
            onProfileLost?.()
          }
        })
        .catch((reason: unknown) => {
          console.warn("[dictation] Could not re-read the profile", reason)
        })
    } catch (error) {
      console.error("[dictation] Could not save the run", error)
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }, [
    onProfileLost,
    onProfileUpdated,
    photo,
    recordId,
    runDifficulty,
    saving,
    selected,
    topicId,
  ])

  // A run in progress or an unsaved summary is one confirm away from being
  // discarded; the forward move to the summary never asks.
  const unsaved =
    phase === "reading" ||
    phase === "writing" ||
    phase === "speech-error" ||
    phase === "summary"

  useEffect(() => {
    if (!unsaved) {
      leaveGuard.setBeforeLeave(null)
      return
    }

    leaveGuard.setBeforeLeave((nextHash) => {
      if (nextHash === "#/session/dictation/summary") {
        return true
      }

      if (window.confirm(t("dictation.leaveConfirm"))) {
        reset()
        return true
      }

      return false
    })

    return () => leaveGuard.setBeforeLeave(null)
  }, [leaveGuard, reset, t, unsaved])

  useEffect(() => {
    if (!unsaved) return

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }

    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [unsaved])

  return (
    <DictationContext.Provider
      value={{
        ready,
        loadError,
        pool,
        phase,
        selected,
        index,
        secondsLeft,
        photo,
        saving,
        saveError,
        difficulty,
        runDifficulty,
        setDifficulty,
        start,
        next,
        retrySpeech,
        setPhoto,
        save,
        reset,
        reload,
      }}
    >
      {children}
    </DictationContext.Provider>
  )
}

export function useDictation(): DictationContextValue {
  const value = useContext(DictationContext)

  if (value === null) {
    throw new Error("useDictation must be used inside DictationProvider")
  }

  return value
}
