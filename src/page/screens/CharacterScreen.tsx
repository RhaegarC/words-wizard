import { useRef, useState } from "react"

import { AvatarPortrait } from "../components/AvatarPortrait"
import { AvatarStage } from "../components/AvatarStage"
import { Icon } from "../components/Icon"
import { progressProvider } from "../api/provider"
import { getActiveAvatars, getAvatarSet } from "../content"
import { buddyDisplayName } from "@shared/buddies"
import {
  buddyFeedAmount,
  buddyGrowth,
  canSelectNewBuddy,
  collectionBuddies,
  uncollectedAvatarIds,
} from "@shared/buddy"
import { stageProgress } from "@shared/progression"
import type { Profile } from "@shared/types"
import { useLocale } from "../i18n/LocaleProvider"
import { stageMessageKey } from "../i18n/stages"

/**
 * PRD §7.1–§7.5 and feature 57. Everything on this screen is derived from the
 * profile at render time; the writes are feeding the current buddy and
 * selecting a new buddy after Legendary.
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
  const activeAvatars = getActiveAvatars()
  const [feedPending, setFeedPending] = useState(false)
  const [feedFailed, setFeedFailed] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectPending, setSelectPending] = useState(false)
  const [selectFailed, setSelectFailed] = useState(false)
  const feedBusy = useRef(false)
  const selectBusy = useRef(false)

  const avatar = avatars.find((entry) => entry.id === profile.avatar)
  const builtInName = avatar
    ? buddyDisplayName(avatar, locale)
    : profile.characterName
  const currentBuddy =
    profile.buddies.find((buddy) => buddy.avatarId === profile.avatar) ??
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
  const collection = collectionBuddies(profile.buddies)
  const avatarIds = activeAvatars.map((entry) => entry.id)
  const uncollected = uncollectedAvatarIds(avatarIds, profile.buddies)
  const showSelect = canSelectNewBuddy(currentBuddy, profile.buddies, avatarIds)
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

  function chooseBuddy(avatarId: string) {
    if (selectBusy.current) return

    selectBusy.current = true
    setSelectPending(true)
    setSelectFailed(false)

    void progressProvider
      .selectBuddy(avatarId)
      .then((updated) => {
        onProfileUpdated(updated)
        setPickerOpen(false)
      })
      .catch((reason: unknown) => {
        console.error("[character] Could not select the buddy", reason)
        setSelectFailed(true)
      })
      .finally(() => {
        selectBusy.current = false
        setSelectPending(false)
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
                count: collection.length,
                total: activeAvatars.length,
              })}
            </b>
          </header>
          {collection.length === 0 ? (
            <small>{t("character.collectionEmpty")}</small>
          ) : (
            <ul className="buddy-collection-list">
              {collection.map((buddy) => {
                const entry = avatars.find(
                  (candidate) => candidate.id === buddy.avatarId,
                )
                const name = entry
                  ? buddyDisplayName(entry, locale)
                  : buddy.avatarId

                return (
                  <li key={buddy.avatarId}>
                    {entry ? <AvatarPortrait avatar={entry} /> : null}
                    <span>{name}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {collection.length >= activeAvatars.length ? (
            <small>{t("character.collectionComplete")}</small>
          ) : null}
          {showSelect ? (
            <button
              type="button"
              className="button secondary"
              disabled={selectPending}
              onClick={() => setPickerOpen((open) => !open)}
            >
              {t("character.selectNewBuddy")}
            </button>
          ) : null}
          {pickerOpen && showSelect ? (
            <div
              className="buddy-picker"
              role="group"
              aria-label={t("character.chooseBuddy")}
            >
              {uncollected.map((avatarId) => {
                const entry = avatars.find(
                  (candidate) => candidate.id === avatarId,
                )

                if (entry === undefined) return null

                return (
                  <button
                    key={avatarId}
                    type="button"
                    className="buddy-picker-option"
                    disabled={selectPending}
                    onClick={() => chooseBuddy(avatarId)}
                  >
                    <AvatarPortrait avatar={entry} />
                    <span>{buddyDisplayName(entry, locale)}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
          {selectPending ? <small>{t("character.working")}</small> : null}
          {selectFailed ? (
            <p className="character-error" role="alert">
              {t("character.actionFailed")}
            </p>
          ) : null}
        </article>
      </div>
    </section>
  )
}
