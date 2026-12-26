import { useEffect, useState } from "react"

import { formatCoins } from "../../shared/coins"
import type { ShopItem } from "../../shared/shop"
import { shopItemKindLabel, systemItemEmoji } from "../../shared/systemItems"
import {
  PageHeading,
  Panel,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "./shared"
import type { ScreenProps } from "./types"

/** Feature 72: admin list of virtual reward cards. */
export function ShopItems({ api, navigate, report }: ScreenProps) {
  const [items, setItems] = useState<readonly ShopItem[] | null>(null)
  const [error, setError] = useState(false)

  const load = () => {
    setError(false)
    setItems(null)
    void api
      .listShopItems()
      .then((result) => setItems(result.items))
      .catch((caught: unknown) => {
        report(caught)
        setError(true)
      })
  }

  useEffect(load, [api])

  return (
    <>
      <PageHeading
        title="Shop"
        description="Virtual reward cards children can buy with coins."
        action={
          <button
            type="button"
            className={PRIMARY_BUTTON}
            onClick={() => navigate({ screen: "shopNew" })}
          >
            New card
          </button>
        }
      />

      {error ? (
        <Panel>
          <p className="text-sm font-bold">The shop could not be loaded.</p>
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4`}
            onClick={load}
          >
            Try again
          </button>
        </Panel>
      ) : items === null ? (
        <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
          Loading shop cards…
        </p>
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-sm font-bold">No shop cards yet.</p>
          <p className="mt-1 text-xs text-[var(--admin-muted)]">
            Create the first reward card for children to buy.
          </p>
        </Panel>
      ) : (
        <ol className="overflow-hidden rounded-[15px] border border-[var(--admin-line)] bg-white">
          {items.map((item) => (
            <li
              key={item.id}
              className="border-b border-[var(--admin-line)] last:border-0"
            >
              <button
                type="button"
                className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-[var(--admin-canvas)]"
                onClick={() =>
                  navigate({ screen: "shopItem", itemId: item.id })
                }
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--admin-purple-pale)] text-lg">
                  {item.imageUrl !== null &&
                  /^https?:\/\//i.test(item.imageUrl) ? (
                    <img
                      src={item.imageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    systemItemEmoji(item.kind)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold text-[var(--admin-ink)]">
                    {item.titleEn}
                  </span>
                  <span className="block truncate text-xs text-[var(--admin-muted)]">
                    {shopItemKindLabel(item.kind)} · {item.titleZh} ·{" "}
                    {item.descriptionEn}
                  </span>
                </span>
                <span className="text-right text-[11px] font-bold text-[var(--admin-muted)]">
                  {formatCoins(item.priceCoins)}{" "}
                  {item.priceCoins === 1 ? "coin" : "coins"} · stock {item.stock}
                  <br />
                  {item.active ? "Active" : "Inactive"}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  )
}
