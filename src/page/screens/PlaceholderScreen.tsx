import { useLocale } from "../i18n/LocaleProvider"
import type { Route } from "../router/routes"

/** The feature that replaces each placeholder, so a dead end is never silent. */
const FEATURE_FOR_ROUTE: Record<Route["id"], string> = {
  home: "11",
  topics: "06",
  session: "07",
  "session-intro": "07",
  "session-exercise": "07–08",
  "session-summary": "09",
  "session-hub": "34",
  "session-free": "34",
  "session-free-pack": "34",
  "session-free-exercise": "34",
  "session-free-summary": "34",
  "session-exam": "35",
  "session-exam-part": "35",
  "session-exam-summary": "35",
  "session-dictation": "42",
  "session-dictation-run": "42",
  "session-dictation-summary": "42",
  dictations: "43",
  "dictation-detail": "43",
  "session-challenge": "53",
  "session-challenge-run": "53",
  "session-challenge-summary": "53",
  challenges: "53",
  words: "12",
  "word-detail": "12",
  character: "10",
  review: "13",
  "review-exercise": "13",
  "review-summary": "13",
  badges: "37",
  settings: "14",
  create: "06",
  install: "15",
  signin: "24",
}

/**
 * Every route has a target from the day the shell lands. Each one names the
 * feature that will build it, so a placeholder never looks like a finished
 * screen and a link is never dead.
 */
export function PlaceholderScreen({ route }: { route: Route }) {
  const { t } = useLocale()

  return (
    <section className="placeholder-screen">
      <p className="placeholder-badge">{t("common.placeholder.badge")}</p>
      <p className="placeholder-copy">
        {t("common.placeholder.copy", {
          feature: FEATURE_FOR_ROUTE[route.id],
        })}
      </p>

      {route.id === "words" ? (
        <p className="placeholder-detail">
          {t("common.placeholder.tab", {
            tab: t(
              route.tab === "collection"
                ? "common.tab.collection"
                : "common.tab.wordbook",
            ),
          })}
        </p>
      ) : null}

      {route.id === "word-detail" ? (
        <p className="placeholder-detail">
          {t("common.placeholder.wordId", { wordId: route.wordId })}
        </p>
      ) : null}
    </section>
  )
}
