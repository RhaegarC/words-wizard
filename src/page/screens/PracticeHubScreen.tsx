import { useEffect, useState } from "react"

import { challengePool } from "@shared/challenge"
import type { TopicExam } from "@shared/exam"
import { randomPracticeUnlocked } from "@shared/randomPractice"
import { deriveTopicStatus } from "@shared/topicStatus"
import type { Profile } from "@shared/types"
import { progressProvider } from "../api/provider"
import { Icon } from "../components/Icon"
import { useIntroductions } from "../components/useTopicStatus"
import { useSpeechAvailability } from "../components/useSpeechAvailability"
import { getAllWords, getPacksByTopic, getWordsByTopic } from "../content"
import { TOPIC_STATUS_KEYS } from "../domain/topicStatus"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * The Practice nav's front door: a daily quest, random practice, dictation,
 * timed challenge, or the topic exam. The exam card follows the Worker's gate;
 * it stays disabled until every word in the current topic has been introduced.
 * Random Practice stays disabled with a reason until two packs of the current
 * topic are fully introduced.
 */
export function PracticeHubScreen({ profile }: { profile: Profile }) {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const [exam, setExam] = useState<TopicExam | null>(null)
  const [examError, setExamError] = useState(false)
  const [learnedCount, setLearnedCount] = useState<number | null>(null)
  const [challengeCount, setChallengeCount] = useState<number | null>(null)
  const speech = useSpeechAvailability()
  const { introductions, failed: introductionsFailed } = useIntroductions(
    profile.id,
  )

  // The dictation pool is the current topic's learned words; the challenge
  // pool is every learned word across all topics. Both cards are disabled with
  // a reason until their pool exists.
  useEffect(() => {
    const topicId = profile.currentTopicId
    let active = true

    progressProvider
      .getAllProgress(profile.id)
      .then((progress) => {
        if (!active) return

        const learned = new Set(progress.map((row) => row.wordId))
        setLearnedCount(
          topicId === null
            ? 0
            : getWordsByTopic(topicId).filter((word) => learned.has(word.id))
                .length,
        )
        setChallengeCount(challengePool(getAllWords(), learned).length)
      })
      .catch((error: unknown) => {
        console.error("[dictation] Could not read the learned words", error)

        if (active) {
          setLearnedCount(0)
          setChallengeCount(0)
        }
      })

    return () => {
      active = false
    }
  }, [profile.currentTopicId, profile.id])

  useEffect(() => {
    if (profile.currentTopicId === null) {
      return
    }

    let active = true

    progressProvider
      .getExam(profile.currentTopicId)
      .then((next) => {
        if (active) {
          setExam(next)
          setExamError(false)
        }
      })
      .catch((error: unknown) => {
        console.error("[exam] Could not read the exam gate", error)

        if (active) {
          setExamError(true)
        }
      })

    return () => {
      active = false
    }
  }, [profile.currentTopicId])

  const unlocked = exam?.gate.unlocked === true
  const status =
    profile.currentTopicId !== null &&
    introductions !== null &&
    !introductionsFailed &&
    !examError &&
    exam !== null
      ? deriveTopicStatus({
          topicId: profile.currentTopicId,
          packs: getPacksByTopic(profile.currentTopicId),
          introductions,
          exams:
            exam.state === null
              ? []
              : [
                  {
                    topicId: profile.currentTopicId,
                    completedAt: exam.state.completedAt,
                  },
                ],
        })
      : null
  const examHint =
    profile.currentTopicId === null
      ? t("exam.locked")
      : examError
        ? t("exam.error")
        : exam === null
          ? t("common.loading")
          : t("exam.gate", {
              introduced: exam.gate.introduced,
              total: exam.gate.total,
            })

  const randomUnlocked =
    profile.currentTopicId !== null &&
    introductions !== null &&
    !introductionsFailed &&
    randomPracticeUnlocked(
      profile.currentTopicId,
      getPacksByTopic(profile.currentTopicId),
      introductions,
    )
  const randomReason =
    introductions === null
      ? t("common.loading")
      : introductionsFailed
        ? t("errors.generic")
        : randomUnlocked
          ? null
          : t("free.locked")

  const dictationReason =
    learnedCount === null
      ? t("common.loading")
      : learnedCount === 0
        ? t("dictation.noWords")
        : !speech.available
          ? t("dictation.noSpeech")
          : null
  const challengeReason =
    challengeCount === null
      ? t("common.loading")
      : challengeCount === 0
        ? t("challenge.noWords")
        : !speech.available
          ? t("challenge.noSpeech")
          : null

  return (
    <section className="word-page">
      <header>
        <div>
          <span className="eyebrow">{t("session.questEyebrow")}</span>
          <h2>{t("session.hub.title")}</h2>
          <p>{t("session.hub.lead")}</p>
        </div>
      </header>

      <div className="feature-grid">
        <button
          type="button"
          className="feature-card"
          onClick={() => navigate({ id: "session" })}
        >
          <i className="feature-icon feature-icon-words" aria-hidden="true">
            <Icon name="sparkle" size={28} />
          </i>
          <span className="feature-copy">
            <small>{t("session.hub.dailyTitle")}</small>
            <b>{t("session.hub.dailyBody")}</b>
          </span>
          <Icon name="arrow" />
        </button>

        <button
          type="button"
          className="feature-card"
          disabled={dictationReason !== null}
          onClick={() => navigate({ id: "session-dictation" })}
        >
          <i className="feature-icon feature-icon-words" aria-hidden="true">
            <Icon name="volume" size={28} />
          </i>
          <span className="feature-copy">
            <small>{t("dictation.hubTitle")}</small>
            <b>{t("dictation.hubBody")}</b>
            {dictationReason === null ? null : <em>{dictationReason}</em>}
          </span>
          <Icon name="arrow" />
        </button>

        <button
          type="button"
          className="feature-card"
          disabled={challengeReason !== null}
          onClick={() => navigate({ id: "session-challenge" })}
        >
          <i className="feature-icon feature-icon-review" aria-hidden="true">
            <Icon name="flame" size={28} />
          </i>
          <span className="feature-copy">
            <small>{t("challenge.hubTitle")}</small>
            <b>{t("challenge.hubBody")}</b>
            {challengeReason === null ? null : <em>{challengeReason}</em>}
          </span>
          <Icon name="arrow" />
        </button>

        <button
          type="button"
          className="feature-card"
          disabled={randomReason !== null}
          onClick={() => navigate({ id: "session-free" })}
        >
          <i className="feature-icon feature-icon-words" aria-hidden="true">
            <Icon name="book" size={28} />
          </i>
          <span className="feature-copy">
            <small>{t("session.hub.freeTitle")}</small>
            <b>{t("session.hub.freeBody")}</b>
            {randomReason === null ? null : <em>{randomReason}</em>}
          </span>
          <Icon name="arrow" />
        </button>

        <button
          type="button"
          className="feature-card"
          disabled={!unlocked}
          onClick={() => navigate({ id: "session-exam" })}
        >
          <i className="feature-icon feature-icon-review" aria-hidden="true">
            <Icon name="shield" size={28} />
          </i>
          <span className="feature-copy">
            <small>{t("session.hub.examTitle")}</small>
            <b>{t("session.hub.examBody")}</b>
            {status === null ? null : (
              <span className="topic-status" data-status={status}>
                {t(TOPIC_STATUS_KEYS[status])}
              </span>
            )}
            <em>{examHint}</em>
          </span>
          <Icon name="arrow" />
        </button>
      </div>
    </section>
  )
}
