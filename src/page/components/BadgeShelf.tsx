import { useState } from "react"

import {
  TOPIC_CATEGORY,
  type BadgeDefinition,
} from "@shared/badges"
import type { Profile } from "@shared/types"

import { useBadgeFacts } from "./useBadgeFacts"
import { BADGE_CATEGORY_KEYS } from "../domain/badges"
import { badgeCopy, badgeImageUrlForId, earnedBadgeGroups } from "../domain/badgeView"
import { useLocale } from "../i18n/LocaleProvider"

/**
 * Features 37/38/71. The shelf shows only earned badges: medals grouped by
 * the fact they count, and one trophy per completed topic. Locked badges and
 * empty categories are omitted, with a short empty state when none are earned.
 */
export function BadgeShelf({ profile }: { profile: Profile }) {
  const { t } = useLocale()
  const { facts, failed } = useBadgeFacts(profile)

  if (failed) {
    return (
      <section className="badges-screen">
        <p className="form-error" role="alert">
          {t("errors.generic")}
        </p>
      </section>
    )
  }

  if (facts === null) {
    return (
      <section className="badges-screen">
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const { medals, trophies } = earnedBadgeGroups(facts)
  const empty = medals.length === 0 && trophies.length === 0

  return (
    <section className="badges-screen">
      {empty ? (
        <p className="badges-empty">{t("badges.empty")}</p>
      ) : (
        <>
          {medals.map((group) => (
            <section
              key={group.category}
              className="badge-category"
              aria-labelledby={`badge-category-${group.category}`}
            >
              <h3 id={`badge-category-${group.category}`}>
                {t(BADGE_CATEGORY_KEYS[group.category])}
              </h3>
              <div className="badge-grid">
                {group.definitions.map((definition) => (
                  <BadgeTile key={definition.id} definition={definition} />
                ))}
              </div>
            </section>
          ))}

          {trophies.length > 0 ? (
            <section
              className="badge-category"
              aria-labelledby="badge-category-topics"
            >
              <h3 id="badge-category-topics">
                {t(BADGE_CATEGORY_KEYS[TOPIC_CATEGORY])}
              </h3>
              <div className="badge-grid">
                {trophies.map((definition) => (
                  <BadgeTile key={definition.id} definition={definition} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </section>
  )
}

function BadgeTile({ definition }: { definition: BadgeDefinition }) {
  const { locale, t } = useLocale()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const copy = badgeCopy(definition, locale, t)
  const trophy = definition.tier === "trophy"
  const imageSrc = badgeImageUrlForId(definition.id)

  return (
    <article className="badge-tile" data-state="earned">
      {imageSrc !== null && failedSrc !== imageSrc ? (
        <img
          className="badge-mark badge-mark-image"
          src={imageSrc}
          alt=""
          aria-hidden="true"
          onError={() => setFailedSrc(imageSrc)}
        />
      ) : (
        <span className="badge-mark" aria-hidden="true">
          {trophy ? "🏆" : "🏅"}
        </span>
      )}
      <b>{copy.name}</b>
      <p>{copy.description}</p>
      <span className="badge-status">{t("badges.earned")}</span>
    </article>
  )
}
