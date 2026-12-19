import {
  formatDictationDate,
  type DictationSummary,
} from "@shared/dictation"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import { DictationPhoto } from "./DictationPhoto"
import { useHistoryList } from "./useHistoryList"

/**
 * Feature 64/71: the owner's saved dictations embedded in the Profile
 * Dictations tab. Mounting only when the tab is active gives the lazy first
 * load; the list uses the in-memory session cache and five records per page.
 */
export function DictationHistory({ profileId }: { profileId: string }) {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const { items, cursor, ready, error, loadingMore, loadMore, retry } =
    useHistoryList<DictationSummary>(
      "dictations",
      profileId,
      progressProvider.listDictations,
    )

  const dateOf = (createdAt: number) =>
    formatDictationDate(createdAt, locale)
  const titleOf = (item: DictationSummary) =>
    locale === "zh" ? item.topicTitleZh : item.topicTitle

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
        <p role="alert">{t("dictationReview.loadError")}</p>
        <button type="button" className="button primary" onClick={retry}>
          {t("common.retry")}
        </button>
      </div>
    )
  }

  return (
    <div className="settings-history">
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
    </div>
  )
}
