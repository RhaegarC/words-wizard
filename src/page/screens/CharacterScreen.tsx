import { useRef, useState } from "react"

import { AvatarPortrait } from "../components/AvatarPortrait"
import { AvatarStage } from "../components/AvatarStage"
import { Icon } from "../components/Icon"
import { useCareAction } from "../components/useCareAction"
import { progressProvider } from "../api/provider"
import { config } from "@shared/config"
import { getAvatarSet } from "../content"
import {
  canFreeze,
  canQuickWake,
  deriveCharacterState,
} from "@shared/character"
import {
  buddyFeedAmount,
  buddyGrowth,
  canSelectNewBuddy,
  collectionBuddies,
  uncollectedAvatarIds,
} from "@shared/buddy"
import { stageProgress } from "@shared/progression"
import type { CharacterCondition, Profile } from "@shared/types"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"
import { stageMessageKey } from "../i18n/stages"

const STATE_KEYS: Record<CharacterCondition, MessageKey> = {
  awake: "character.awake",
  sleepy: "character.sleepy",
  sleeping: "character.sleeping",
}

/**
 * PRD §7.1–§7.5 and feature 57. Everything on this screen is derived from the
 * profile at render time; the writes are the two Care Token spends, feeding
 * the current buddy, and selecting a new buddy after Legendary.
 */
export function CharacterScreen({
  profile,
  onProfileUpdated,
}: {
  profile: Profile
  onProfileUpdated: (profile: Profile) => void
}) {
  const { locale, t } = useLocale()
  const { pending, failed, run } = useCareAction(profile, onProfileUpdated)
  const avatars = getAvatarSet()
  const [feedPending, setFeedPending] = useState(false)
  const [feedFailed, setFeedFailed] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectPending, setSelectPending] = useState(false)
  const [selectFailed, setSelectFailed] = useState(false)
  const feedBusy = useRef(false)
  const selectBusy = useRef(false)

  const now = Date.now()
  const character = deriveCharacterState(profile, now)
  const avatar = avatars.find((entry) => entry.id === profile.avatar)
  const builtInName = avatar
    ? locale === "zh"
      ? avatar.nameZh
      : avatar.name
    : profile.characterName
  const currentBuddy =
    profile.buddies.find((buddy) => buddy.avatarId === profile.avatar) ??
    null
  const feedXp = currentBuddy?.fedXp ?? profile.buddyFedXp
  const growth = buddyGrowth(feedXp)
  const progress = stageProgress(feedXp)
  const buddyName = currentBuddy?.name ?? builtInName
  const wallet = profile.xp
  const canFeed = buddyFeedAmount(feedXp, wallet) > 0
  const percent = Math.round(
    Math.min(1, Math.max(0, feedXp) / growth.target) * 100,
  )
  const collection = collectionBuddies(profile.buddies)
  const avatarIds = avatars.map((entry) => entry.id)
  const uncollected = uncollectedAvatarIds(avatarIds, profile.buddies)
  const showSelect = canSelectNewBuddy(currentBuddy, profile.buddies, avatarIds)
  const stageName = t(stageMessageKey(character.stage))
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
  const freeze = canFreeze(profile, now)
  const wake = canQuickWake(profile, now)
  const working = pending !== null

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
      <div className={`buddy-art ${character.state}`}>
        <AvatarStage
          avatar={avatar}
          stage={character.stage}
          alt={`${buddyName} — ${stageName}`}
          stageLabel={stageName}
          className="buddy-stage"
        />
        {character.state === "awake" ? null : (
          <span className="sleep-mark">
            <Icon name="moon" />{" "}
            {character.state === "sleeping" ? "Z z z" : "…"}
          </span>
        )}
      </div>

      <div className="buddy-copy">
        <span className="eyebrow">{t("character.eyebrow")}</span>
        <h2 className="buddy-name">{buddyName}</h2>
        <p className="buddy-meta">
          {stageName} · {builtInName}
        </p>
        <p
          className={`buddy-state character-state-${character.state}`}
          role="status"
        >
          {t(STATE_KEYS[character.state])}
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

        <div className="vitality">
          <header>
            <span>{t("character.vitality")}</span>
            <b>
              {character.state === "awake"
                ? t("character.vitalityAwake")
                : character.state === "sleepy"
                  ? t("character.vitalitySleepy")
                  : t("character.vitalitySleeping")}
            </b>
          </header>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={character.vitality}
            aria-label={t("character.vitality")}
          >
            <i style={{ width: `${character.vitality}%` }} />
          </div>
        </div>

        <aside className="buddy-stats">
          <div className="buddy-stat buddy-stat-tokens">
            <Icon name="heart" />
            <b>
              {profile.careTokens} / {config.careTokens.cap}
            </b>
            <small>
              {t("character.tokensProgress", {
                count: profile.sessionsSinceLastToken,
                total: config.careTokens.sessionsPerToken,
              })}
            </small>
          </div>
          <div className="buddy-stat buddy-stat-streak">
            <Icon name="flame" />
            <b>{t("home.streakDays", { count: profile.streakCount })}</b>
            <small>
              {t("character.bestStreak", { count: profile.bestStreak })}
            </small>
          </div>
        </aside>

        <div className="care-actions">
          {freeze.allowed ? (
            <button
              type="button"
              className="button secondary"
              disabled={working}
              onClick={() => run("freeze")}
            >
              <Icon name="shield" size={17} />{" "}
              {pending === "freeze"
                ? t("character.working")
                : t("character.freeze")}
            </button>
          ) : null}

          {wake.allowed ? (
            <button
              type="button"
              className="button primary"
              disabled={working}
              onClick={() => run("wake")}
            >
              {pending === "wake" ? t("character.working") : t("character.wake")}
            </button>
          ) : null}
        </div>

        {freeze.allowed ? (
          <p className="buddy-hint">{t("character.freezeHint")}</p>
        ) : null}
        {wake.allowed ? (
          <p className="buddy-hint">{t("character.wakeHint")}</p>
        ) : null}
        <p className="buddy-hint">
          {profile.careTokens === 0
            ? t("character.noTokens")
            : t("character.freeRevival")}
        </p>

        {failed ? (
          <p className="character-error" role="alert">
            {t("character.actionFailed")}
          </p>
        ) : null}

        <article className="buddy-card buddy-collection">
          <header>
            <span>{t("character.collection")}</span>
            <b>
              {t("character.collectionCount", {
                count: collection.length,
                total: avatars.length,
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
                const name =
                  buddy.name ??
                  (entry
                    ? locale === "zh"
                      ? entry.nameZh
                      : entry.name
                    : buddy.avatarId)

                return (
                  <li key={buddy.avatarId}>
                    {entry ? <AvatarPortrait avatar={entry} /> : null}
                    <span>{name}</span>
                  </li>
                )
              })}
            </ul>
          )}
          {collection.length >= avatars.length ? (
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
                    <span>
                      {locale === "zh" ? entry.nameZh : entry.name}
                    </span>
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
