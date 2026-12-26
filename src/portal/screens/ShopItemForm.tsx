import { useEffect, useRef, useState, type FormEvent } from "react"

import { formatCoins } from "../../shared/coins"
import type { ShopItem, ShopItemInput, ShopItemPatch } from "../../shared/shop"
import { shopItemKindLabel, systemItemEmoji } from "../../shared/systemItems"
import {
  FormField,
  INPUT_CLASS,
  IssueList,
  NotFoundPanel,
  PageHeading,
  PRIMARY_BUTTON,
  Panel,
  SECONDARY_BUTTON,
  issueMessages,
} from "./shared"
import type { ScreenProps } from "./types"

/** Feature 72: create/edit one shop card, including its image and active flag. */
export function ShopItemForm({ route, api, navigate, notify, report }: ScreenProps) {
  const itemId = route.screen === "shopItem" ? route.itemId : null
  const [item, setItem] = useState<ShopItem | null>(null)
  const [loading, setLoading] = useState(itemId !== null)
  const [missing, setMissing] = useState(false)
  const [values, setValues] = useState({
    titleEn: "",
    titleZh: "",
    descriptionEn: "",
    descriptionZh: "",
    priceCoins: "0",
    stock: "0",
    active: false,
  })
  const [issues, setIssues] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (itemId === null) return
    let active = true
    setLoading(true)
    setMissing(false)
    void api
      .getShopItem(itemId)
      .then(({ item: loaded }) => {
        if (!active) return
        setItem(loaded)
        setValues({
          titleEn: loaded.titleEn,
          titleZh: loaded.titleZh,
          descriptionEn: loaded.descriptionEn,
          descriptionZh: loaded.descriptionZh,
          priceCoins: formatCoins(loaded.priceCoins),
          stock: String(loaded.stock),
          active: loaded.active,
        })
        setLoading(false)
      })
      .catch((caught: unknown) => {
        if (!active) return
        report(caught)
        setMissing(true)
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [api, itemId, report])

  if (missing) return <NotFoundPanel message="That shop card does not exist." />
  if (loading) {
    return (
      <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
        Loading shop card…
      </p>
    )
  }

  function payload(): ShopItemInput {
    return {
      titleEn: values.titleEn.trim(),
      titleZh: values.titleZh.trim(),
      descriptionEn: values.descriptionEn.trim(),
      descriptionZh: values.descriptionZh.trim(),
      priceCoins: Number(values.priceCoins),
      stock: Number(values.stock),
      active: values.active,
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setIssues([])

    try {
      if (itemId === null) {
        await api.createShopItem({ ...payload(), active: false })
        notify("Shop card created. Open it to upload its image and activate it.")
        navigate({ screen: "shop" })
        return
      }

      const result =
        item !== null && item.kind !== "card"
          ? await api.updateShopItem(itemId, {
              priceCoins: Number(values.priceCoins),
              stock: Number(values.stock),
              active: values.active,
            } satisfies ShopItemPatch)
          : await api.updateShopItem(itemId, payload())
      setItem(result.item)
      notify(
        item !== null && item.kind !== "card"
          ? "System item saved."
          : "Shop card saved.",
      )
      navigate({ screen: "shop" })
    } catch (caught) {
      setIssues(issueMessages(caught))
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function uploadImage(file: File): Promise<void> {
    if (itemId === null) return
    setImageBusy(true)
    setImageError(false)
    try {
      const result = await api.uploadShopItemImage(itemId, file)
      setItem(result.item)
      notify("Shop card image saved.")
    } catch (caught) {
      setImageError(true)
      report(caught)
    } finally {
      setImageBusy(false)
    }
  }

  async function removeImage(): Promise<void> {
    if (itemId === null) return
    setImageBusy(true)
    setImageError(false)
    try {
      const result = await api.removeShopItemImage(itemId)
      setItem(result.item)
      notify("Shop card image removed.")
    } catch (caught) {
      setImageError(true)
      report(caught)
    } finally {
      setImageBusy(false)
    }
  }

  const isSystem = item !== null && item.kind !== "card"
  const hasUploadedImage =
    item?.imageUrl != null && /^https?:\/\//i.test(item.imageUrl)

  return (
    <>
      <PageHeading
        title={
          itemId === null
            ? "New shop card"
            : isSystem
              ? "Edit system item"
              : "Edit shop card"
        }
        description={
          isSystem
            ? "Built-in item: price, stock, active state and image are editable."
            : "Reward card content, coin price, stock and image."
        }
      />

      <IssueList issues={issues} />

      <form onSubmit={(event) => void save(event)} className="grid gap-5">
        <Panel>
          {isSystem ? (
            <div className="mb-4 rounded-xl border border-[var(--admin-line)] bg-[var(--admin-canvas)] p-4">
              <span className="text-[10px] font-black uppercase tracking-wider text-[var(--admin-purple)]">
                {shopItemKindLabel(item.kind)}
              </span>
              <p className="mt-1 text-sm font-extrabold">
                {item.titleEn} · {item.titleZh}
              </p>
              <p className="mt-1 text-xs text-[var(--admin-muted)]">
                {item.descriptionEn}
              </p>
              <p className="text-xs text-[var(--admin-muted)]">
                {item.descriptionZh}
              </p>
              <p className="mt-2 text-[11px] font-semibold text-[var(--admin-muted)]">
                Built-in copy and effect are fixed.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="English title">
                  <input
                    className={INPUT_CLASS}
                    required
                    value={values.titleEn}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        titleEn: event.target.value,
                      }))
                    }
                    placeholder="No Homework Today"
                  />
                </FormField>
                <FormField label="Chinese title">
                  <input
                    className={INPUT_CLASS}
                    required
                    value={values.titleZh}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        titleZh: event.target.value,
                      }))
                    }
                    placeholder="今天免作业"
                  />
                </FormField>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField label="English description">
                  <input
                    className={INPUT_CLASS}
                    required
                    value={values.descriptionEn}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        descriptionEn: event.target.value,
                      }))
                    }
                  />
                </FormField>
                <FormField label="Chinese description">
                  <input
                    className={INPUT_CLASS}
                    required
                    value={values.descriptionZh}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        descriptionZh: event.target.value,
                      }))
                    }
                  />
                </FormField>
              </div>
            </>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <FormField label="Price (coins)">
              <input
                className={INPUT_CLASS}
                type="number"
                min={0}
                step={0.01}
                required
                value={values.priceCoins}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    priceCoins: event.target.value,
                  }))
                }
              />
            </FormField>
            <FormField label="Stock">
              <input
                className={INPUT_CLASS}
                type="number"
                min={0}
                step={1}
                required
                value={values.stock}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    stock: event.target.value,
                  }))
                }
              />
            </FormField>
          </div>

          {itemId === null ? (
            <p className="mt-4 text-xs font-semibold text-[var(--admin-muted)]">
              Create the card first, then upload its image and activate it.
            </p>
          ) : (
            <label className="mt-4 flex items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={values.active}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    active: event.target.checked,
                  }))
                }
              />
              Active in the child shop (requires an image)
            </label>
          )}
        </Panel>

        {itemId === null ? null : (
          <Panel>
            <h2 className="text-sm font-extrabold">
              {isSystem ? "Item image" : "Card image"}
            </h2>
            <p className="mt-1 text-xs text-[var(--admin-muted)]">
              {isSystem
                ? "Optional image overrides the built-in default. JPEG, PNG or WebP, up to 2 MB."
                : "JPEG, PNG or WebP, up to 2 MB. Active cards require an image."}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {hasUploadedImage ? (
                <img
                  src={item!.imageUrl!}
                  alt=""
                  className="h-28 w-28 rounded-xl border border-[var(--admin-line)] object-cover"
                />
              ) : (
                <span className="grid h-28 w-28 place-items-center rounded-xl border border-dashed border-[var(--admin-line)] bg-[var(--admin-canvas)] text-3xl">
                  {systemItemEmoji(item?.kind ?? "card")}
                </span>
              )}
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={imageBusy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ""
                    if (file !== undefined) void uploadImage(file)
                  }}
                />
                <button
                  type="button"
                  className={PRIMARY_BUTTON}
                  disabled={imageBusy}
                  onClick={() => fileInput.current?.click()}
                >
                  {imageBusy
                    ? "Uploading…"
                    : hasUploadedImage
                      ? "Replace image"
                      : "Upload image"}
                </button>
                {hasUploadedImage ? (
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    disabled={imageBusy || item!.active}
                    onClick={() => void removeImage()}
                  >
                    Remove image
                  </button>
                ) : null}
              </div>
            </div>
            {imageError ? (
              <p role="alert" className="mt-3 text-xs font-bold text-[var(--admin-coral)]">
                The image could not be saved.
              </p>
            ) : null}
          </Panel>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
            {busy ? "Saving…" : itemId === null ? "Create card" : "Save"}
          </button>
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => navigate({ screen: "shop" })}
          >
            Cancel
          </button>
        </div>
      </form>
    </>
  )
}
