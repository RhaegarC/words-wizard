import { useEffect, useRef, useState, type FormEvent } from "react"

import {
  hasBadgeCopyOverride,
  type AdminBadge,
  type BadgeCopyInput,
} from "../../shared/badgeContent"
import { AdminRequestError } from "../api"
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

/** Feature 74: edit one badge's copy and image; thresholds/ids stay read-only. */
export function BadgeForm({
  route,
  snapshot,
  api,
  navigate,
  refresh,
  notify,
  report,
}: ScreenProps) {
  const badgeId = route.screen === "badge" ? route.badgeId : ""
  const [badge, setBadge] = useState<AdminBadge | null>(null)
  const [version, setVersion] = useState(snapshot.contentVersion)
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [values, setValues] = useState({
    nameEn: "",
    nameZh: "",
    descriptionEn: "",
    descriptionZh: "",
  })
  const [issues, setIssues] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setMissing(false)
    void api
      .getBadge(badgeId)
      .then(({ badge: loaded, contentVersion }) => {
        if (!active) return
        setBadge(loaded)
        setVersion(contentVersion)
        setValues({
          nameEn: loaded.nameEn,
          nameZh: loaded.nameZh,
          descriptionEn: loaded.descriptionEn,
          descriptionZh: loaded.descriptionZh,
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
  }, [api, badgeId, report])

  if (missing) return <NotFoundPanel message="That badge does not exist." />
  if (loading || badge === null) {
    return (
      <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
        Loading badge…
      </p>
    )
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setIssues([])
    const copy: BadgeCopyInput = {
      nameEn: values.nameEn.trim(),
      nameZh: values.nameZh.trim(),
      descriptionEn: values.descriptionEn.trim(),
      descriptionZh: values.descriptionZh.trim(),
    }

    try {
      const result = await api.updateBadgeCopy(badgeId, copy, version)
      setVersion(result.contentVersion)
      setBadge(result.badge)
      setValues({
        nameEn: result.badge.nameEn,
        nameZh: result.badge.nameZh,
        descriptionEn: result.badge.descriptionEn,
        descriptionZh: result.badge.descriptionZh,
      })
      await refresh()
      notify("Badge saved. Children see the new copy immediately.")
      navigate({ screen: "badges" })
    } catch (caught) {
      setIssues(issueMessages(caught))
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function clearCopy(): Promise<void> {
    if (
      !window.confirm(
        "Reset this badge's name and description to the built-in defaults?",
      )
    ) {
      return
    }
    setBusy(true)
    setIssues([])
    try {
      const result = await api.updateBadgeCopy(badgeId, null, version)
      setVersion(result.contentVersion)
      setBadge(result.badge)
      setValues({
        nameEn: result.badge.nameEn,
        nameZh: result.badge.nameZh,
        descriptionEn: result.badge.descriptionEn,
        descriptionZh: result.badge.descriptionZh,
      })
      await refresh()
      notify("Badge copy reset to defaults.")
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  function imageFailure(caught: unknown): void {
    if (caught instanceof AdminRequestError) {
      if (
        caught.status === 401 ||
        caught.status === 403 ||
        caught.code === "conflict"
      ) {
        report(caught)
        return
      }
      setImageError(caught.message)
      return
    }
    setImageError("The image could not be saved.")
    report(caught)
  }

  async function uploadImage(file: File): Promise<void> {
    setImageBusy(true)
    setImageError(null)
    try {
      const result = await api.uploadBadgeImage(badgeId, file, version)
      setVersion(result.contentVersion)
      setBadge(result.badge)
      await refresh()
      notify("Badge image saved.")
    } catch (caught) {
      imageFailure(caught)
    } finally {
      setImageBusy(false)
    }
  }

  async function removeImage(): Promise<void> {
    if (
      !window.confirm("Remove the custom badge image and restore its emoji mark?")
    ) {
      return
    }
    setImageBusy(true)
    setImageError(null)
    try {
      const result = await api.removeBadgeImage(badgeId, version)
      setVersion(result.contentVersion)
      setBadge(result.badge)
      await refresh()
      notify("Badge image removed; the emoji mark is back.")
    } catch (caught) {
      imageFailure(caught)
    } finally {
      setImageBusy(false)
    }
  }

  const copyOverride = hasBadgeCopyOverride(badge.override)

  return (
    <>
      <PageHeading
        title="Edit badge"
        description="Customize the bilingual copy and picture; the earning rule stays fixed."
      />

      <IssueList issues={issues} />

      <div className="grid gap-5">
        <Panel>
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-black uppercase text-[var(--admin-muted)]">Badge id</dt>
              <dd className="font-semibold text-[var(--admin-ink)]">{badge.id}</dd>
            </div>
            <div>
              <dt className="font-black uppercase text-[var(--admin-muted)]">Category / tier</dt>
              <dd className="font-semibold text-[var(--admin-ink)]">
                {badge.category} · {badge.tier}
                {badge.archivedTopic ? " · archived topic" : ""}
              </dd>
            </div>
            {badge.topicTitle === undefined ? null : (
              <div>
                <dt className="font-black uppercase text-[var(--admin-muted)]">Topic</dt>
                <dd className="font-semibold text-[var(--admin-ink)]">
                  {badge.topicTitle} · {badge.topicTitleZh}
                </dd>
              </div>
            )}
            <div>
              <dt className="font-black uppercase text-[var(--admin-muted)]">Earning rule (read-only)</dt>
              <dd className="font-semibold text-[var(--admin-ink)]">
                {badge.fact}
                {badge.threshold === null ? "" : ` ≥ ${badge.threshold}`}
              </dd>
            </div>
          </dl>
        </Panel>

        <form onSubmit={(event) => void save(event)} className="grid gap-5">
          <Panel>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="English name">
                <input
                  className={INPUT_CLASS}
                  required
                  value={values.nameEn}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      nameEn: event.target.value,
                    }))
                  }
                />
              </FormField>
              <FormField label="Chinese name">
                <input
                  className={INPUT_CLASS}
                  required
                  value={values.nameZh}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      nameZh: event.target.value,
                    }))
                  }
                />
              </FormField>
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
            <p className="mt-3 text-xs font-semibold text-[var(--admin-muted)]">
              {copyOverride
                ? "Using a custom copy override."
                : "Using the built-in default copy."}{" "}
              Saving writes both languages; thresholds and ids cannot be edited.
            </p>
          </Panel>

          <Panel>
            <h2 className="text-sm font-extrabold">Badge image</h2>
            <p className="mt-1 text-xs text-[var(--admin-muted)]">
              Optional JPEG, PNG or WebP up to 2 MB. Without an image the existing emoji mark is shown.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {badge.imageUrl === null ? (
                <span className="grid h-24 w-24 place-items-center rounded-xl border border-dashed border-[var(--admin-line)] bg-[var(--admin-canvas)] text-4xl">
                  {badge.tier === "trophy" ? "🏆" : "🏅"}
                </span>
              ) : (
                <img
                  src={badge.imageUrl}
                  alt=""
                  className="h-24 w-24 rounded-xl border border-[var(--admin-line)] object-contain p-1"
                />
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
                    : badge.imageUrl === null
                      ? "Upload image"
                      : "Replace image"}
                </button>
                {badge.imageUrl === null ? null : (
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    disabled={imageBusy}
                    onClick={() => void removeImage()}
                  >
                    Remove image
                  </button>
                )}
              </div>
            </div>
            {imageError === null ? null : (
              <p role="alert" className="mt-3 text-xs font-bold text-[var(--admin-coral)]">
                {imageError}
              </p>
            )}
          </Panel>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </button>
            {copyOverride ? (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                disabled={busy}
                onClick={() => void clearCopy()}
              >
                Reset copy to defaults
              </button>
            ) : null}
            <button
              type="button"
              className={SECONDARY_BUTTON}
              onClick={() => navigate({ screen: "badges" })}
            >
              Back to Badges
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
