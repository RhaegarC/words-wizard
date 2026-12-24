import { useEffect, useState } from "react"

import { formatCoins } from "@shared/coins"

import {
  localizeShopItem,
  ownedCardAvailable,
  purchaseBlockReason,
  type OwnedCard,
  type ShopItem,
  type ShopState,
} from "@shared/shop"
import type { Profile } from "@shared/types"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"
import type { ShopTab } from "../router/routes"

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
    onProfileUpdated({ ...profile, coins: next.coins })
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
    if (!window.confirm(t("shop.confirmUse", { title: text.title }))) {
      return
    }

    setBusy(card.id)
    setError(null)
    setNotice(null)
    try {
      const next = await progressProvider.useOwnedCard(card.id)
      applyState(next)
      setNotice(t("shop.usedNotice"))
    } catch (caught) {
      console.error("[shop] Could not use the card", caught)
      setError(t("shop.useError"))
    } finally {
      setBusy(null)
    }
  }

  const coins = state?.coins ?? profile.coins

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

                    return (
                      <li key={item.id} className="shop-card">
                        <div className="shop-card-art">
                          {item.imageUrl === null ? (
                            <span aria-hidden="true">🎁</span>
                          ) : (
                            <img src={item.imageUrl} alt="" />
                          )}
                        </div>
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

                  return (
                    <li key={card.id} className="shop-card">
                      <div className="shop-card-art">
                        {card.imageUrl === null ? (
                          <span aria-hidden="true">🎁</span>
                        ) : (
                          <img src={card.imageUrl} alt="" />
                        )}
                      </div>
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
                            disabled={busy !== null}
                            onClick={() => void use(card)}
                          >
                            {busy === card.id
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
