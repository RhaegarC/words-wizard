import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react"

import {
  CHALLENGE_FEEDBACK_MS,
  CHALLENGE_START_SECONDS,
  buildChallengeResult,
  challengeDeltaSeconds,
  challengeDurationSeconds,
  challengePool,
  challengeScoreLimitReached,
  createChallengeQueue,
  gradeChallengeAnswer,
  type ChallengeAnswer,
  type ChallengeHistoryItem,
  type ChallengeWord,
} from "@shared/challenge"
import { factsAfterSession, newlyEarned } from "@shared/badges"
import { buildSessionCommit } from "@shared/progression"
import { localDateKey } from "@shared/time"
import type { ChallengeCommitPayload } from "@shared/provider"
import type { Profile, Progress } from "@shared/types"

import { readBadgeFacts } from "../api/badgeFacts"
import { progressProvider } from "../api/provider"
import { getAllWords, getContentMeta } from "../content"
import { checkProfileAfterSession } from "../db/lifecycle"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import { speakAsync } from "../speech"

export type ChallengePhase = "idle" | "running" | "summary" | "saved"

export interface ChallengeFeedback {
  readonly correct: boolean
  /** The correct spelling, shown only after the answer. */
  readonly spelling: string
}

export interface ChallengeContextValue {
  readonly ready: boolean
  readonly loadError: boolean
  readonly pool: readonly ChallengeWord[]
  readonly phase: ChallengePhase
  readonly word: ChallengeWord | null
  readonly secondsLeft: number
  readonly input: string
  readonly feedback: ChallengeFeedback | null
  readonly correctCount: number
  readonly incorrectCount: number
  readonly durationSeconds: number
  readonly xpEarned: number
  readonly result: ChallengeHistoryItem | null
  readonly newBadges: readonly string[]
  readonly saving: boolean
  readonly saveError: boolean
  readonly start: () => boolean
  readonly setInput: Dispatch<SetStateAction<string>>
  readonly submit: () => void
  readonly retrySave: () => void
  readonly reload: () => void
  readonly reset: () => void
}

const ChallengeContext = createContext<ChallengeContextValue | null>(null)

function historyOnlyPayload(input: {
  id: string
  finishedAt: number
  startedAt: number
  durationSeconds: number
  profile: Profile
  contentVersion: string
}): ChallengeCommitPayload {
  const { profile } = input

  return {
    profileId: profile.id,
    now: input.finishedAt,
    session: {
      id: input.id,
      kind: "challenge",
      localDate: localDateKey(input.finishedAt),
      contentVersion: input.contentVersion,
      finishedAt: input.finishedAt,
    },
    xpEarned: 0,
    profile: {
      xp: profile.xp,
      lastPracticeAt: input.finishedAt,
      lastWakeAt: profile.lastWakeAt,
      frozenDays: profile.frozenDays,
      careTokens: profile.careTokens,
      sessionsSinceLastToken: profile.sessionsSinceLastToken,
      completedSessions: profile.completedSessions,
      lastMonthlyReviewAt: profile.lastMonthlyReviewAt,
    },
    progress: [],
    introductions: [],
    metrics: {},
    challenge: {
      correctCount: 0,
      incorrectCount: 0,
      durationSeconds: input.durationSeconds,
      startedAt: input.startedAt,
    },
  }
}

/**
 * Feature 53. Owns one timed challenge for its three routes: the learned-word
 * pool across every topic, the queue, the wall-clock deadline, the answers,
 * the commit and the history save. Nothing here touches storage directly.
 */
export function ChallengeProvider({
  profile,
  onProfileUpdated,
  onProfileLost,
  children,
}: {
  profile: Profile
  onProfileUpdated?: (profile: Profile) => void
  onProfileLost?: () => void
  children: ReactNode
}) {
  const { t } = useLocale()
  const { leaveGuard } = useRouter()
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [pool, setPool] = useState<readonly ChallengeWord[]>([])
  const [phase, setPhase] = useState<ChallengePhase>("idle")
  const [word, setWord] = useState<ChallengeWord | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(CHALLENGE_START_SECONDS)
  const [input, setInput] = useState("")
  const [feedback, setFeedback] = useState<ChallengeFeedback | null>(null)
  const [correctCount, setCorrectCount] = useState(0)
  const [incorrectCount, setIncorrectCount] = useState(0)
  const [durationSeconds, setDurationSeconds] = useState(0)
  const [xpEarned, setXpEarned] = useState(0)
  const [result, setResult] = useState<ChallengeHistoryItem | null>(null)
  const [newBadges, setNewBadges] = useState<readonly string[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)

  const phaseRef = useRef<ChallengePhase>("idle")
  const wordRef = useRef<ChallengeWord | null>(null)
  const queueRef = useRef<(() => ChallengeWord | null) | null>(null)
  const progressRef = useRef<readonly Progress[]>([])
  const answersRef = useRef<ChallengeAnswer[]>([])
  const correctRef = useRef(0)
  const incorrectRef = useRef(0)
  const startedAtRef = useRef(0)
  const deadlineRef = useRef(0)
  const idRef = useRef("")
  const payloadRef = useRef<ChallengeCommitPayload | null>(null)
  const savingRef = useRef(false)
  const speechAbortRef = useRef<AbortController | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let active = true

    setReady(false)
    setLoadError(false)

    progressProvider
      .getAllProgress(profile.id)
      .then((progress) => {
        if (!active) return

        progressRef.current = progress
        const learned = new Set(progress.map((row) => row.wordId))
        setPool(challengePool(getAllWords(), learned))
        setReady(true)
      })
      .catch((error: unknown) => {
        console.error("[challenge] Could not load the learned words", error)

        if (active) {
          setLoadError(true)
          setReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [profile.id, reloadKey])

  const stopSpeech = useCallback(() => {
    speechAbortRef.current?.abort()
    speechAbortRef.current = null
  }, [])

  const speakWord = useCallback((next: ChallengeWord) => {
    speechAbortRef.current?.abort()
    const controller = new AbortController()
    speechAbortRef.current = controller

    // A TTS failure is non-fatal: the clue remains and the run continues.
    void speakAsync(next.text, controller.signal).catch(() => undefined)
  }, [])

  const clearFeedbackTimer = useCallback(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
    }
  }, [])

  const performSave = useCallback(
    async (payload: ChallengeCommitPayload, progression: boolean) => {
      if (savingRef.current) return

      savingRef.current = true
      setSaving(true)
      setSaveError(false)

      const factsBefore = progression
        ? readBadgeFacts(profile).catch((reason: unknown) => {
            console.warn("[challenge] Could not read badge facts", reason)
            return null
          })
        : Promise.resolve(null)

      try {
        const response = await progressProvider.saveChallenge(payload)

        setResult(response.challenge)
        setXpEarned(response.challenge.xpEarned)

        if (progression) {
          const before = await factsBefore

          if (before !== null) {
            setNewBadges(
              newlyEarned(before, factsAfterSession(before, payload)),
            )
          }
        }

        phaseRef.current = "saved"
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
            console.warn("[challenge] Could not re-read the profile", reason)
          })
      } catch (error) {
        console.error("[challenge] Could not save the run", error)
        setSaveError(true)
      } finally {
        savingRef.current = false
        setSaving(false)
      }
    },
    [onProfileLost, onProfileUpdated, profile],
  )

  const finish = useCallback(() => {
    if (phaseRef.current !== "running") return

    phaseRef.current = "summary"
    setPhase("summary")
    stopSpeech()
    clearFeedbackTimer()

    const finishedAt = Date.now()
    const duration = challengeDurationSeconds(
      startedAtRef.current,
      finishedAt,
    )
    setDurationSeconds(duration)

    const correct = correctRef.current
    const incorrect = incorrectRef.current
    const answers = answersRef.current
    const contentVersion = getContentMeta().contentVersion
    let payload: ChallengeCommitPayload
    let xp = 0

    if (answers.length > 0) {
      const sessionResult = buildChallengeResult({
        id: idRef.current,
        startedAt: startedAtRef.current,
        finishedAt,
        answers,
      })
      const built = buildSessionCommit(
        sessionResult,
        profile,
        progressRef.current,
        finishedAt,
        { contentVersion },
      )

      payload = {
        ...built.payload,
        challenge: {
          correctCount: correct,
          incorrectCount: incorrect,
          durationSeconds: duration,
          startedAt: startedAtRef.current,
        },
      }
      xp = built.summary.xpEarned
    } else {
      payload = historyOnlyPayload({
        id: idRef.current,
        finishedAt,
        startedAt: startedAtRef.current,
        durationSeconds: duration,
        profile,
        contentVersion,
      })
    }

    setXpEarned(xp)
    payloadRef.current = payload
    void performSave(payload, answers.length > 0)
  }, [clearFeedbackTimer, performSave, profile, stopSpeech])

  const start = useCallback((): boolean => {
    const queue = createChallengeQueue(pool, Math.random)
    const first = queue()

    if (first === null) return false

    const now = Date.now()

    queueRef.current = queue
    wordRef.current = first
    answersRef.current = []
    correctRef.current = 0
    incorrectRef.current = 0
    startedAtRef.current = now
    deadlineRef.current = now + CHALLENGE_START_SECONDS * 1000
    idRef.current = crypto.randomUUID()
    payloadRef.current = null

    clearFeedbackTimer()
    setWord(first)
    setCorrectCount(0)
    setIncorrectCount(0)
    setInput("")
    setFeedback(null)
    setResult(null)
    setNewBadges([])
    setDurationSeconds(0)
    setXpEarned(0)
    setSaving(false)
    setSaveError(false)
    setSecondsLeft(CHALLENGE_START_SECONDS)
    phaseRef.current = "running"
    setPhase("running")

    speakWord(first)
    return true
  }, [clearFeedbackTimer, pool, speakWord])

  const submit = useCallback(() => {
    if (phaseRef.current !== "running" || wordRef.current === null) return

    const now = Date.now()

    if (now >= deadlineRef.current) {
      finish()
      return
    }

    const current = wordRef.current
    const grade = gradeChallengeAnswer(input, current.text)

    if (grade === "empty") return

    const correct = grade === "correct"

    answersRef.current.push({ wordId: current.id, correct })

    if (correct) {
      correctRef.current += 1
      setCorrectCount((count) => count + 1)
    } else {
      incorrectRef.current += 1
      setIncorrectCount((count) => count + 1)
    }

    deadlineRef.current += challengeDeltaSeconds(correct) * 1000
    setInput("")
    setFeedback({ correct, spelling: current.text })

    // Feature 75: crossing the limit ends the run before another word loads.
    if (challengeScoreLimitReached(correctRef.current, incorrectRef.current)) {
      finish()
      return
    }

    clearFeedbackTimer()
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null)
      feedbackTimerRef.current = null
    }, CHALLENGE_FEEDBACK_MS)

    if (Date.now() >= deadlineRef.current) {
      finish()
      return
    }

    const next = queueRef.current?.() ?? null

    if (next === null) {
      finish()
      return
    }

    wordRef.current = next
    setWord(next)
    speakWord(next)
  }, [clearFeedbackTimer, finish, input, speakWord])

  // Wall-clock countdown: a throttled background tab resumes at the real time.
  useEffect(() => {
    if (phase !== "running") return

    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((deadlineRef.current - Date.now()) / 1000),
      )

      setSecondsLeft(remaining)

      if (Date.now() >= deadlineRef.current) {
        finish()
      }
    }

    tick()
    const timer = window.setInterval(tick, 250)

    return () => window.clearInterval(timer)
  }, [finish, phase])

  const retrySave = useCallback(() => {
    const payload = payloadRef.current

    if (payload === null) return

    void performSave(
      payload,
      payload.challenge.correctCount + payload.challenge.incorrectCount > 0,
    )
  }, [performSave])

  const reset = useCallback(() => {
    stopSpeech()
    clearFeedbackTimer()
    phaseRef.current = "idle"
    wordRef.current = null
    queueRef.current = null
    answersRef.current = []
    correctRef.current = 0
    incorrectRef.current = 0
    payloadRef.current = null
    savingRef.current = false
    setPhase("idle")
    setWord(null)
    setCorrectCount(0)
    setIncorrectCount(0)
    setInput("")
    setFeedback(null)
    setDurationSeconds(0)
    setXpEarned(0)
    setResult(null)
    setNewBadges([])
    setSaving(false)
    setSaveError(false)
    setSecondsLeft(CHALLENGE_START_SECONDS)
  }, [clearFeedbackTimer, stopSpeech])

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1)
  }, [])

  useEffect(
    () => () => {
      stopSpeech()
      clearFeedbackTimer()
    },
    [clearFeedbackTimer, stopSpeech],
  )

  const unsaved = phase === "running" || phase === "summary"

  useEffect(() => {
    if (!unsaved) {
      leaveGuard.setBeforeLeave(null)
      return
    }

    leaveGuard.setBeforeLeave((nextHash) => {
      if (nextHash === "#/session/challenge/summary") {
        return true
      }

      if (window.confirm(t("challenge.leaveConfirm"))) {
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

  const value = useMemo(
    () => ({
      ready,
      loadError,
      pool,
      phase,
      word,
      secondsLeft,
      input,
      feedback,
      correctCount,
      incorrectCount,
      durationSeconds,
      xpEarned,
      result,
      newBadges,
      saving,
      saveError,
      start,
      setInput,
      submit,
      retrySave,
      reload,
      reset,
    }),
    [
      ready,
      loadError,
      pool,
      phase,
      word,
      secondsLeft,
      input,
      feedback,
      correctCount,
      incorrectCount,
      durationSeconds,
      xpEarned,
      result,
      newBadges,
      saving,
      saveError,
      start,
      submit,
      retrySave,
      reload,
      reset,
    ],
  )

  return (
    <ChallengeContext.Provider value={value}>
      {children}
    </ChallengeContext.Provider>
  )
}

export function useChallenge(): ChallengeContextValue {
  const value = useContext(ChallengeContext)

  if (value === null) {
    throw new Error("useChallenge must be used inside ChallengeProvider")
  }

  return value
}
