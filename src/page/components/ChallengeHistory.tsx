import { useEffect, useState } from "react"

import {
  challengeResultScore,
  formatChallengeClock,
  formatChallengeDate,
  type ChallengeHistoryItem,
} from "@shared/challenge"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/**
 * Feature 64: the owner's timed-challenge history embedded in the Profile
 * Challenges tab. Mounting only when the tab is active gives the lazy first
 * load; each key is requested at ten records per page.
 */
export function ChallengeHistory() {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const [items, setItems] = useState<readonly ChallengeHistoryItem[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    setReady(false)
    setError(false)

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
  }, [reloadKey])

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
      <div className="settings-history">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </div>
    )
  }

  if (error && items.length === 0) {
    return (
      <div className="settings-history">
        <p role="alert">{t("challenge.historyLoadError")}</p>
        <button
          type="button"
          className="button primary"
          onClick={() => setReloadKey((key) => key + 1)}
        >
          {t("common.retry")}
        </button>
      </div>
    )
  }

  return (
    <div className="settings-history">
      <header>
        <span className="eyebrow">{t("challenge.cardTitle")}</span>
        <h3>{t("challenge.historyTitle")}</h3>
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
                  score: challengeResultScore(
                    item.correctCount,
                    item.incorrectCount,
                  ),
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
    </div>
  )
}
