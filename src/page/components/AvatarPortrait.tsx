import { useState } from "react"

import { assetSrc } from "@shared/content/artwork"
import { buddyDisplayName } from "@shared/buddies"
import type { Avatar } from "@shared/content/types"
import { useLocale } from "../i18n/LocaleProvider"

/**
 * The single portrait a buddy is identified by. Feature 73 uses the adult
 * stage when present; a missing file falls back to the localized initial on
 * the avatar's pale colour, matching `AvatarStage`.
 */
export function AvatarPortrait({ avatar }: { avatar: Avatar }) {
  const { locale } = useLocale()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const src = assetSrc(avatar.stages.adult)
  const name = buddyDisplayName(avatar, locale)

  if (src === null || failedSrc === src) {
    return (
      <span
        className="avatar-tile"
        style={{ background: avatar.pale, color: avatar.color }}
        aria-hidden="true"
      >
        {name.charAt(0)}
      </span>
    )
  }

  return (
    <img
      className="avatar-tile avatar-portrait"
      src={src}
      alt=""
      aria-hidden="true"
      style={{ background: avatar.pale }}
      onError={() => setFailedSrc(src)}
    />
  )
}
