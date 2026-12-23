import { useState } from "react"

import { topicIdFromTrophy } from "@shared/badges"

import { badgeCopyForId, badgeImageUrlForId } from "../domain/badgeView"
import { useLocale } from "../i18n/LocaleProvider"

/**
 * Feature 37. The summary strip: badges this saved outcome crossed a threshold
 * for. It renders nothing when the commit was queued or crossed nothing, and
 * it disappears on reload because badges keep no seen state.
 */
export function NewBadgeStrip({ ids }: { ids: readonly string[] }) {
  const { t } = useLocale()

  if (ids.length === 0) {
    return null
  }

  return (
    <section className="new-badge-strip" aria-labelledby="new-badge-title">
      <span id="new-badge-title" className="eyebrow">
        {t("badges.newBadge")}
      </span>
      <ul>
        {ids.map((id) => (
          <NewBadgeItem key={id} id={id} />
        ))}
      </ul>
    </section>
  )
}

function NewBadgeItem({ id }: { id: string }) {
  const { locale, t } = useLocale()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const imageSrc = badgeImageUrlForId(id)
  const trophy = topicIdFromTrophy(id) !== null

  return (
    <li>
      {imageSrc !== null && failedSrc !== imageSrc ? (
        <img
          className="new-badge-mark"
          src={imageSrc}
          alt=""
          aria-hidden="true"
          onError={() => setFailedSrc(imageSrc)}
        />
      ) : (
        <span aria-hidden="true">{trophy ? "🏆" : "🏅"}</span>
      )}
      {badgeCopyForId(id, locale, t).name}
    </li>
  )
}
