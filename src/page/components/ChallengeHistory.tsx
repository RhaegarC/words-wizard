import {
  challengeResultScore,
  formatChallengeClock,
  formatChallengeDate,
  type ChallengeHistoryItem,
} from "@shared/challenge"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import { useHistoryList } from "./useHistoryList"

/**
 * Feature 64/71: the owner's timed-challenge history embedded in the Profile
 * Challenges tab. Mounting only when the tab is active gives the lazy first
 * load; the list uses the in-memory session cache and five records per page.
 */
export function ChallengeHistory({ profileId }: { profileId: string }) {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const { items, cursor, ready, error, loadingMore, loadMore, retry } =
    useHistoryList<ChallengeHistoryItem>(
      "challenges",
      profileId,
      progressProvider.listChallenges,
    )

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
        <button type="button" className="button primary" onClick={retry}>
          {t("common.retry")}
        </button>
      </div>
    )
  }

  return (
    <div className="settings-history">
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
