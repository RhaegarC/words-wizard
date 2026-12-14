import { useEffect, useState } from "react"

import {
  formatChallengeClock,
  formatChallengeDate,
  type ChallengeHistoryItem,
} from "@shared/challenge"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/** Feature 53: the owner's timed-challenge history, newest first, paged. */
export function ChallengesScreen() {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const [items, setItems] = useState<readonly ChallengeHistoryItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let active = true

    progressProvider
      .listChallenges()
      .then((page) => {
        if (!active) return

        setItems(page.items)
        setCursor(page.nextCursor)
        setReady(true)
      })
      .catch((caught: unknown) => {
        console.error("[challenge] Could not load the history", caught)

        if (active) {
          setError(true)
          setReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const loadMore = async () => {
    if (cursor === null || loadingMore) return

    setLoadingMore(true)

    try {
      const page = await progressProvider.listChallenges(cursor)
      setItems((current) => [...current, ...page.items])
      setCursor(page.nextCursor)
    } catch (caught: unknown) {
      console.error("[challenge] Could not load more history", caught)
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }

  if (!ready) {
    return (
      <section className="word-page">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  if (error && items.length === 0) {
    return (
      <section className="word-page">
        <p role="alert">{t("challenge.historyLoadError")}</p>
        <button
          type="button"
          className="button primary"
          onClick={() => window.location.reload()}
        >
          {t("common.retry")}
        </button>
      </section>
    )
  }

  return (
    <section className="word-page">
      <header>
        <span className="eyebrow">{t("challenge.cardTitle")}</span>
        <h2>{t("challenge.historyTitle")}</h2>
        <p>{t("challenge.historyLead")}</p>
      </header>

      {items.length === 0 ? (
        <>
          <p className="session-lead">{t("challenge.empty")}</p>
          <button
            type="button"
            className="button secondary"
            onClick={() => navigate({ id: "session-hub" })}
          >
            {t("challenge.backHome")}
          </button>
        </>
      ) : (
        <ul className="dictation-list">
          {items.map((item) => (
            <li key={item.id} className="challenge-history-row">
              <b>{formatChallengeDate(item.finishedAt, locale)}</b>
              <small>
                {t("challenge.rowCounts", {
                  correct: item.correctCount,
                  incorrect: item.incorrectCount,
                  time: formatChallengeClock(item.durationSeconds),
                  xp: item.xpEarned,
                })}
              </small>
            </li>
          ))}
        </ul>
      )}

      {cursor === null ? null : (
        <button
          type="button"
          className="button secondary"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? t("common.loading") : t("challenge.loadMore")}
        </button>
      )}
    </section>
  )
}
