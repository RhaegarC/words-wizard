import { useRef, useState } from "react"

import { AvatarPortrait } from "../components/AvatarPortrait"
import { AvatarStage } from "../components/AvatarStage"
import { Icon } from "../components/Icon"
import { progressProvider } from "../api/provider"
import { getAvatarSet } from "../content"
import { buddyDisplayName } from "@shared/buddies"
import {
  buddyFeedAmount,
  buddyGrowth,
  findCurrentBuddy,
  groupOwnedBuddies,
} from "@shared/buddy"
import { stageProgress } from "@shared/progression"
import type { Profile } from "@shared/types"
import { useLocale } from "../i18n/LocaleProvider"
import { stageMessageKey } from "../i18n/stages"

/**
 * PRD §7.1–§7.5, feature 57 and feature 81. Everything on this screen is
 * derived from the profile at render time; the only write is feeding the
 * current buddy. Owned buddy instances are grouped by avatar (display-only);
 * new buddies come from Buddy Eggs in the Prop Warehouse.
 */
export function CharacterScreen({
  profile,
  onProfileUpdated,
}: {
  profile: Profile
  onProfileUpdated: (profile: Profile) => void
}) {
  const { locale, t } = useLocale()
  const avatars = getAvatarSet()
  const [feedPending, setFeedPending] = useState(false)
  const [feedFailed, setFeedFailed] = useState(false)
  const feedBusy = useRef(false)

  const avatar = avatars.find((entry) => entry.id === profile.avatar)
  const builtInName = avatar
    ? buddyDisplayName(avatar, locale)
    : profile.characterName
  const currentBuddy =
    findCurrentBuddy(profile.buddies, profile.currentBuddyId, profile.avatar) ??
    null
  const feedXp = currentBuddy?.fedXp ?? profile.buddyFedXp
  const growth = buddyGrowth(feedXp)
  const progress = stageProgress(feedXp)
  const buddyName = builtInName
  const wallet = profile.xp
  const canFeed = buddyFeedAmount(feedXp, wallet) > 0
  const percent = Math.round(
    Math.min(1, Math.max(0, feedXp) / growth.target) * 100,
  )
  const grouped = groupOwnedBuddies(
    profile.buddies,
    avatars.map((entry) => entry.id),
  )
  const stageName = t(stageMessageKey(progress.stage))
  const stageStatus =
    progress.nextStage === null
      ? t("character.maxStage")
      : t("character.workingTowards", {
          next: t(stageMessageKey(progress.nextStage)),
        })
  const nextStageName =
    progress.nextStage === null
      ? t("character.maxStage")
      : t(stageMessageKey(progress.nextStage))

  function feedBuddy() {
    if (feedBusy.current || !canFeed) return

    feedBusy.current = true
    setFeedPending(true)
    setFeedFailed(false)

    void progressProvider
      .feedBuddy()
      .then(onProfileUpdated)
      .catch((reason: unknown) => {
        console.error("[character] Could not feed the buddy", reason)
        setFeedFailed(true)
      })
      .finally(() => {
        feedBusy.current = false
        setFeedPending(false)
      })
  }

  return (
    <section className="buddy">
      <div className="buddy-art">
        <AvatarStage
          avatar={avatar}
          stage={progress.stage}
          alt={`${buddyName} — ${stageName}`}
          stageLabel={stageName}
          className="buddy-stage"
        />
      </div>

      <div className="buddy-copy">
        <span className="eyebrow">{t("character.eyebrow")}</span>
        <h2 className="buddy-name">{buddyName}</h2>
        <p className="buddy-meta">
          {stageName} · {builtInName}
        </p>

        <article className="buddy-card buddy-feed">
          <header>
            <span>{t("character.nextStage")}</span>
            <b>{nextStageName}</b>
          </header>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={t("character.feedProgress", {
              xp: feedXp,
              target: growth.target,
            })}
          >
            <i style={{ width: `${percent}%` }} />
          </div>
          <small>
            {feedXp} / {growth.target} XP · {stageStatus}
          </small>
          <p className="buddy-wallet">
            {t("character.walletXp", { xp: wallet })}
          </p>
          <button
            type="button"
            className="button primary buddy-feed-button"
            disabled={!canFeed || feedPending}
            onClick={feedBuddy}
          >
            {feedPending ? t("character.working") : t("character.feed")}
          </button>
          {feedFailed ? (
            <p className="character-error" role="alert">
              {t("character.actionFailed")}
            </p>
          ) : null}
        </article>

        <aside className="buddy-stats">
          <div className="buddy-stat buddy-stat-streak">
            <Icon name="flame" />
            <b>{t("home.streakDays", { count: profile.streakCount })}</b>
            <small>
              {t("character.bestStreak", { count: profile.bestStreak })}
            </small>
          </div>
        </aside>

        <article className="buddy-card buddy-collection">
          <header>
            <span>{t("character.collection")}</span>
            <b>
              {t("character.collectionCount", {
                count: grouped.length,
                total: avatars.length,
              })}
            </b>
          </header>
          {grouped.length === 0 ? (
            <small>{t("character.collectionEmpty")}</small>
          ) : (
            <ul className="buddy-collection-list">
              {grouped.map(({ avatarId, count }) => {
                const entry = avatars.find(
                  (candidate) => candidate.id === avatarId,
                )
                const name = entry
                  ? buddyDisplayName(entry, locale)
                  : avatarId

                return (
                  <li key={avatarId}>
                    {entry ? <AvatarPortrait avatar={entry} /> : null}
                    <span>{name}</span>
                    {count > 1 ? (
                      <b className="buddy-count" aria-label={`×${count}`}>
                        ×{count}
                      </b>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
          {grouped.length >= avatars.length ? (
            <small>{t("character.collectionComplete")}</small>
          ) : null}
        </article>
      </div>
    </section>
  )
}
