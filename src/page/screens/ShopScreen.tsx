import { useEffect, useState } from "react"

import { formatCoins } from "@shared/coins"
import { boostExpiryDay, isDoubleCoinActive, isDoubleXpActive } from "@shared/boosts"
import { assetSrc } from "@shared/content/artwork"

import {
  localizeShopItem,
  ownedCardAvailable,
  purchaseBlockReason,
  shopUseBlockReason,
  type OwnedCard,
  type ShopItem,
  type ShopState,
} from "@shared/shop"
import {
  systemItemEmoji,
  type ShopItemKind,
} from "@shared/systemItems"
import type { Profile } from "@shared/types"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"
import { useRouter } from "../router/RouterContext"
import type { ShopTab } from "../router/routes"

const KIND_KEYS: Readonly<Record<ShopItemKind, MessageKey>> = {
  card: "shop.kind.card",
  double_xp: "shop.kind.double_xp",
  double_coin: "shop.kind.double_coin",
  streak_freeze: "shop.kind.streak_freeze",
  buddy_egg: "shop.kind.buddy_egg",
}

const USE_NOTICE_KEYS: Readonly<Record<ShopItemKind, MessageKey>> = {
  card: "shop.usedNotice",
  double_xp: "shop.boostActivated",
  double_coin: "shop.boostActivated",
  streak_freeze: "shop.streakRepaired",
  buddy_egg: "shop.eggHatched",
}

const USE_ERROR_KEYS: Readonly<Record<ShopItemKind, MessageKey>> = {
  card: "shop.useError",
  double_xp: "shop.boostUseError",
  double_coin: "shop.boostUseError",
  streak_freeze: "shop.streakUseError",
  buddy_egg: "shop.eggUseError",
}

type LoadState = "loading" | "ready" | "error"

/** Feature 72: the child shop and Prop Warehouse tabs. */
export function ShopScreen({
  profile,
  tab,
  onProfileUpdated,
}: {
  profile: Profile
  tab: ShopTab
  onProfileUpdated: (profile: Profile) => void
}) {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const [state, setState] = useState<ShopState | null>(null)
  const [loadState, setLoadState] = useState<LoadState>("loading")
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoadState("loading")
    setError(null)

    progressProvider
      .getShop()
      .then((next) => {
        if (!active) return
        setState(next)
        setLoadState("ready")
      })
      .catch((caught: unknown) => {
        console.error("[shop] Could not load the shop", caught)
        if (!active) return
        setLoadState("error")
      })

    return () => {
      active = false
    }
  }, [profile.id, reloadKey])

  function applyState(next: ShopState): void {
    setState(next)
    onProfileUpdated({ ...profile, ...next.profile, id: profile.id })
  }

  async function buy(item: ShopItem): Promise<void> {
    const text = localizeShopItem(item, locale)
    if (
      !window.confirm(
        t("shop.confirmBuy", {
          title: text.title,
          amount: formatCoins(item.priceCoins),
          count: item.priceCoins,
        }),
      )
    ) {
      return
    }

    setBusy(item.id)
    setError(null)
    setNotice(null)
    try {
      const next = await progressProvider.purchaseShopItem(item.id)
      applyState(next)
      setNotice(t("shop.bought"))
    } catch (caught) {
      console.error("[shop] Could not buy the card", caught)
      setError(t("shop.purchaseError"))
    } finally {
      setBusy(null)
    }
  }

  async function use(card: OwnedCard): Promise<void> {
    const text = localizeShopItem(card, locale)
    if (shopUseBlockReason(card, boostProfile, Date.now()) !== null) {
      return
    }
    if (!window.confirm(t("shop.confirmUse", { title: text.title }))) {
      return
    }

    setBusy(card.id)
    setError(null)
    setNotice(null)
    try {
      const next = await progressProvider.useOwnedCard(card.id)
      applyState(next)
      setNotice(t(USE_NOTICE_KEYS[card.kind]))
    } catch (caught) {
      console.error("[shop] Could not use the card", caught)
      setError(t(USE_ERROR_KEYS[card.kind]))
    } finally {
      setBusy(null)
    }
  }

  const coins = state?.coins ?? profile.coins
  const boostProfile = state?.profile ?? profile
  const now = Date.now()
  const doubleXpUntil = isDoubleXpActive(boostProfile, now)
    ? (boostProfile.doubleXpUntil ?? null)
    : null
  const doubleCoinUntil = isDoubleCoinActive(boostProfile, now)
    ? (boostProfile.doubleCoinUntil ?? null)
    : null

  return (
    <section className="word-page shop-page">
      <div className="shop-sticky">
        <header>
          <h2>{t("common.screen.shop")}</h2>
          <aside className="shop-coins">
            <span>
              {t("shop.coinsCount", {
                amount: formatCoins(coins),
                count: coins,
              })}
            </span>
          </aside>
        </header>

        {doubleXpUntil === null && doubleCoinUntil === null ? null : (
          <div className="shop-boosts" role="status">
            {doubleXpUntil === null ? null : (
              <span className="shop-boost-chip">
                {t("shop.boostStatus", {
                  boost: t("shop.boostDoubleXp"),
                  day: boostExpiryDay(doubleXpUntil),
                })}
              </span>
            )}
            {doubleCoinUntil === null ? null : (
              <span className="shop-boost-chip">
                {t("shop.boostStatus", {
                  boost: t("shop.boostDoubleCoin"),
                  day: boostExpiryDay(doubleCoinUntil),
                })}
              </span>
            )}
          </div>
        )}

        <nav
          className="word-tabs"
          role="tablist"
          aria-label={t("common.screen.shop")}
        >
          {(["shop", "warehouse"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`shop-tab-${id}`}
              className={tab === id ? "active" : undefined}
              aria-selected={tab === id}
              aria-controls={`shop-panel-${id}`}
              onClick={() => navigate({ id: "shop", tab: id })}
            >
              {t(id === "shop" ? "shop.tab.shop" : "shop.tab.warehouse")}
            </button>
          ))}
        </nav>
      </div>

      {state === null || loadState !== "ready" ? (
        loadState === "error" ? (
          <>
            <p role="alert">{t("shop.loadError")}</p>
            <button
              type="button"
              className="button primary"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              {t("common.retry")}
            </button>
          </>
        ) : (
          <p role="status" className="session-loading">
            {t("common.loading")}
          </p>
        )
      ) : (
        <>
          {error === null ? null : (
            <p role="alert" className="form-error shop-message">
              {error}
            </p>
          )}
          {notice === null ? null : (
            <p role="status" className="shop-message shop-notice">
              {notice}
            </p>
          )}

          <div
            role="tabpanel"
            id={`shop-panel-${tab}`}
            aria-labelledby={`shop-tab-${tab}`}
          >
            {tab === "shop" ? (
              state.items.length === 0 ? (
                <p className="session-lead">{t("shop.empty")}</p>
              ) : (
                <ul className="shop-grid">
                  {state.items.map((item) => {
                    const text = localizeShopItem(item, locale)
                    const block = purchaseBlockReason(item, coins)
                    const imageSrc =
                      item.imageUrl === null
                        ? null
                        : assetSrc(item.imageUrl)

                    return (
                      <li key={item.id} className="shop-card">
                        <div className="shop-card-art">
                          {imageSrc === null ? (
                            <span aria-hidden="true">
                              {systemItemEmoji(item.kind)}
                            </span>
                          ) : (
                            <img src={imageSrc} alt="" />
                          )}
                        </div>
                        {item.kind === "card" ? null : (
                          <small className="shop-kind">
                            {t(KIND_KEYS[item.kind])}
                          </small>
                        )}
                        <b>{text.title}</b>
                        <p>{text.description}</p>
                        <div className="shop-card-foot">
                          <div className="shop-card-meta">
                            <span className="shop-price">
                              {t("shop.price", {
                                amount: formatCoins(item.priceCoins),
                                count: item.priceCoins,
                              })}
                            </span>
                            {item.stock > 0 ? (
                              <span className="shop-stock">
                                <span aria-hidden="true">
                                  {t("shop.stockLeft", { count: item.stock })}
                                </span>
                                <span className="sr-only">
                                  {t("shop.stockLeftLabel", {
                                    title: text.title,
                                    count: item.stock,
                                  })}
                                </span>
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            className="button primary"
                            disabled={block !== null || busy !== null}
                            onClick={() => void buy(item)}
                          >
                            {block === "sold-out"
                              ? t("shop.soldOut")
                              : block === "insufficient-coins"
                                ? t("shop.insufficientCoins")
                                : busy === item.id
                                  ? t("common.loading")
                                  : t("shop.buy")}
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )
            ) : state.cards.length === 0 ? (
              <p className="session-lead">{t("shop.warehouseEmpty")}</p>
            ) : (
              <ul className="shop-grid">
                {state.cards.map((card) => {
                  const text = localizeShopItem(card, locale)
                  const available = ownedCardAvailable(card)
                  const blocked = shopUseBlockReason(card, boostProfile, now)
                  const imageSrc =
                    card.imageUrl === null
                      ? null
                      : assetSrc(card.imageUrl)

                  return (
                    <li key={card.id} className="shop-card">
                      <div className="shop-card-art">
                        {imageSrc === null ? (
                          <span aria-hidden="true">
                            {systemItemEmoji(card.kind)}
                          </span>
                        ) : (
                          <img src={imageSrc} alt="" />
                        )}
                      </div>
                      {card.kind === "card" ? null : (
                        <small className="shop-kind">
                          {t(KIND_KEYS[card.kind])}
                        </small>
                      )}
                      <b>{text.title}</b>
                      <p>{text.description}</p>
                      <div className="shop-card-foot">
                        <span
                          className={`shop-state ${available ? "available" : "used"}`}
                        >
                          {available ? t("shop.available") : t("shop.used")}
                        </span>
                        {available ? (
                          <button
                            type="button"
                            className="button primary"
                            disabled={busy !== null || blocked !== null}
                            onClick={() => void use(card)}
                          >
                            {blocked !== null
                              ? t("shop.boostActiveBlocked")
                              : busy === card.id
                                ? t("common.loading")
                                : t("shop.use")}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
