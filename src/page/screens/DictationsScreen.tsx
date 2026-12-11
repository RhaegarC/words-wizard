import { useEffect, useState } from "react"

import {
  formatDictationDate,
  type DictationSummary,
} from "@shared/dictation"

import { progressProvider } from "../api/provider"
import { DictationPhoto } from "../components/DictationPhoto"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

/** Feature 43: the owner's saved dictations, newest first, keyset paged. */
export function DictationsScreen() {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const [items, setItems] = useState<readonly DictationSummary[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let active = true

    progressProvider
      .listDictations()
      .then((page) => {
        if (!active) return

        setItems(page.items)
        setCursor(page.nextCursor)
        setReady(true)
      })
      .catch((caught: unknown) => {
        console.error("[dictation] Could not load the history", caught)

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
      const page = await progressProvider.listDictations(cursor)
      setItems((current) => [...current, ...page.items])
      setCursor(page.nextCursor)
    } catch (caught) {
      console.error("[dictation] Could not load more history", caught)
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }

  const dateOf = (createdAt: number) =>
    formatDictationDate(createdAt, locale)
  const titleOf = (item: DictationSummary) =>
    locale === "zh" ? item.topicTitleZh : item.topicTitle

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
        <p role="alert">{t("dictationReview.loadError")}</p>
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
        <span className="eyebrow">{t("dictationReview.cardTitle")}</span>
        <h2>{t("dictationReview.title")}</h2>
        <p>{t("dictationReview.lead")}</p>
      </header>

      {items.length === 0 ? (
        <p className="session-lead">{t("dictationReview.empty")}</p>
      ) : (
        <ul className="dictation-list">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="dictation-card"
                onClick={() =>
                  navigate({
                    id: "dictation-detail",
                    dictationId: item.id,
                  })
                }
              >
                <DictationPhoto
                  id={item.id}
                  alt=""
                  className="dictation-thumb"
                  lazy
                />
                <span className="dictation-card-copy">
                  <b>{titleOf(item)}</b>
                  <small>{dateOf(item.createdAt)}</small>
                  <small>
                    {t("dictationReview.wordCount", {
                      count: item.wordCount,
                    })}
                  </small>
                </span>
              </button>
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
          {loadingMore
            ? t("common.loading")
            : t("dictationReview.loadMore")}
        </button>
      )}
    </section>
  )
}
