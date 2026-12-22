import { useEffect, useRef, useState, type FormEvent } from "react"

import type { AdminBuddy, BuddyCreateInput } from "../../shared/buddies"
import { DEFAULT_BUDDY_COLOR, DEFAULT_BUDDY_PALE } from "../../shared/buddies"
import { STAGE_IDS, type StageId } from "../../shared/types"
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

const STAGE_LABELS: Record<StageId, string> = {
  egg: "Egg",
  hatchling: "Hatchling",
  juvenile: "Juvenile",
  adult: "Adult",
  legendary: "Legendary",
}

/** Feature 73: create/edit one buddy and its five stage images. */
export function BuddyForm({
  route,
  snapshot,
  api,
  navigate,
  refresh,
  notify,
  report,
}: ScreenProps) {
  const buddyId = route.screen === "buddy" ? route.buddyId : null
  const [buddy, setBuddy] = useState<AdminBuddy | null>(null)
  const [version, setVersion] = useState(snapshot.contentVersion)
  const [loading, setLoading] = useState(buddyId !== null)
  const [missing, setMissing] = useState(false)
  const [values, setValues] = useState({
    name: "",
    nameZh: "",
    color: DEFAULT_BUDDY_COLOR,
    pale: DEFAULT_BUDDY_PALE,
  })
  const [issues, setIssues] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageBusy, setImageBusy] = useState<StageId | null>(null)
  const inputs = useRef<Partial<Record<StageId, HTMLInputElement | null>>>({})

  useEffect(() => {
    if (buddyId === null) return
    let active = true
    setLoading(true)
    setMissing(false)
    void api
      .getBuddy(buddyId)
      .then(({ buddy: loaded, contentVersion }) => {
        if (!active) return
        setBuddy(loaded)
        setVersion(contentVersion)
        setValues({
          name: loaded.name,
          nameZh: loaded.nameZh,
          color: loaded.color,
          pale: loaded.pale,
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
  }, [api, buddyId, report])

  if (missing) return <NotFoundPanel message="That buddy does not exist." />
  if (loading) {
    return (
      <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
        Loading buddy…
      </p>
    )
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setIssues([])

    const input: BuddyCreateInput = {
      name: values.name.trim(),
      nameZh: values.nameZh.trim(),
      color: values.color.trim(),
      pale: values.pale.trim(),
    }

    try {
      if (buddyId === null) {
        const result = await api.createBuddy(input, version)
        setVersion(result.contentVersion)
        await refresh()
        notify("Buddy created inactive. Upload all five stage images, then activate it.")
        if (result.buddy !== undefined) {
          navigate({ screen: "buddy", buddyId: result.buddy.id })
        }
        return
      }

      const result = await api.updateBuddy(buddyId, input, version)
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) setBuddy(result.buddy)
      await refresh()
      notify("Buddy saved. Children see the new name and colours immediately.")
    } catch (caught) {
      setIssues(issueMessages(caught))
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

  async function upload(stage: StageId, file: File): Promise<void> {
    if (buddyId === null) return
    setImageBusy(stage)
    setImageError(null)
    try {
      const result = await api.uploadBuddyStageImage(
        buddyId,
        stage,
        file,
        version,
      )
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) setBuddy(result.buddy)
      await refresh()
      notify(`${STAGE_LABELS[stage]} image saved.`)
    } catch (caught) {
      imageFailure(caught)
    } finally {
      setImageBusy(null)
    }
  }

  async function remove(stage: StageId): Promise<void> {
    if (buddyId === null) return
    if (
      !window.confirm(
        `Remove the ${STAGE_LABELS[stage].toLowerCase()} image? The placeholder will be shown.`,
      )
    ) {
      return
    }
    setImageBusy(stage)
    setImageError(null)
    try {
      const result = await api.removeBuddyStageImage(buddyId, stage, version)
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) setBuddy(result.buddy)
      await refresh()
      notify(`${STAGE_LABELS[stage]} image removed.`)
    } catch (caught) {
      imageFailure(caught)
    } finally {
      setImageBusy(null)
    }
  }

  async function setArchived(archived: boolean): Promise<void> {
    if (buddyId === null) return
    if (
      archived &&
      !window.confirm(
        "Archive this buddy? Children cannot newly choose it, but existing owners keep it.",
      )
    ) {
      return
    }

    setBusy(true)
    try {
      const result = await api.setBuddyArchived(buddyId, archived, version)
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) setBuddy(result.buddy)
      await refresh()
      notify(archived ? "Buddy archived." : "Buddy activated.")
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  const stageCount =
    buddy === null
      ? 0
      : STAGE_IDS.filter(
          (stage) => (buddy.stages[stage] ?? "").trim() !== "",
        ).length

  return (
    <>
      <PageHeading
        title={buddyId === null ? "New buddy" : "Edit buddy"}
        description="Catalogue names, presentation colours and five independent stage images."
      />

      <IssueList issues={issues} />

      <form onSubmit={(event) => void save(event)} className="grid gap-5">
        <Panel>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="English name">
              <input
                className={INPUT_CLASS}
                required
                value={values.name}
                onChange={(event) =>
                  setValues((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Nova"
              />
            </FormField>
            <FormField label="Chinese name">
              <input
                className={INPUT_CLASS}
                required
                value={values.nameZh}
                onChange={(event) =>
                  setValues((current) => ({ ...current, nameZh: event.target.value }))
                }
                placeholder="诺娃"
              />
            </FormField>
            <FormField label="Accent colour" hint="Hex colour, e.g. #7059dc">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Accent colour picker"
                  value={/^#[0-9a-fA-F]{6}$/.test(values.color) ? values.color : DEFAULT_BUDDY_COLOR}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, color: event.target.value }))
                  }
                  className="h-10 w-12 rounded-lg border border-[var(--admin-line)]"
                />
                <input
                  className={INPUT_CLASS}
                  value={values.color}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, color: event.target.value }))
                  }
                />
              </div>
            </FormField>
            <FormField label="Pale colour" hint="Hex tile background, e.g. #eeeafd">
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pale colour picker"
                  value={/^#[0-9a-fA-F]{6}$/.test(values.pale) ? values.pale : DEFAULT_BUDDY_PALE}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, pale: event.target.value }))
                  }
                  className="h-10 w-12 rounded-lg border border-[var(--admin-line)]"
                />
                <input
                  className={INPUT_CLASS}
                  value={values.pale}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, pale: event.target.value }))
                  }
                />
              </div>
            </FormField>
          </div>
          {buddyId === null ? (
            <p className="mt-4 text-xs font-semibold text-[var(--admin-muted)]">
              Create the buddy first, then upload all five stage images and activate it.
            </p>
          ) : (
            <p className="mt-4 text-xs font-semibold text-[var(--admin-muted)]">
              {buddy?.archivedAt === null ? "Active" : "Inactive"} · stages {stageCount}/{STAGE_IDS.length}
            </p>
          )}
        </Panel>

        {buddyId === null || buddy === null ? null : (
          <Panel>
            <h2 className="text-sm font-extrabold">Stage images</h2>
            <p className="mt-1 text-xs text-[var(--admin-muted)]">
              JPEG, PNG or WebP, up to 2 MB each. Active buddies require all five stages.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {STAGE_IDS.map((stage) => {
                const file = buddy.stages[stage]
                const src = /^https?:\/\//i.test(file ?? "") ? file! : null
                const busyStage = imageBusy === stage

                return (
                  <article
                    key={stage}
                    className="rounded-xl border border-[var(--admin-line)] p-3"
                  >
                    <h3 className="text-xs font-black uppercase text-[var(--admin-ink)]">
                      {STAGE_LABELS[stage]}
                    </h3>
                    <div className="mt-2 flex items-center gap-3">
                      {src === null ? (
                        <span
                          className="grid h-16 w-16 shrink-0 place-items-center rounded-xl text-lg font-black"
                          style={{ background: buddy.pale, color: buddy.color }}
                        >
                          {buddy.name.charAt(0)}
                        </span>
                      ) : (
                        <img
                          src={src}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div className="flex flex-col gap-1.5">
                        <input
                          ref={(element) => {
                            inputs.current[stage] = element
                          }}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={busyStage}
                          onChange={(event) => {
                            const fileInput = event.target.files?.[0]
                            event.target.value = ""
                            if (fileInput !== undefined) void upload(stage, fileInput)
                          }}
                        />
                        <button
                          type="button"
                          className={SECONDARY_BUTTON}
                          disabled={busyStage}
                          onClick={() => inputs.current[stage]?.click()}
                        >
                          {busyStage ? "Uploading…" : file ? "Replace" : "Upload"}
                        </button>
                        {file ? (
                          <button
                            type="button"
                            className={SECONDARY_BUTTON}
                            disabled={busyStage || buddy.archivedAt === null}
                            title={
                              buddy.archivedAt === null
                                ? "Archive the buddy before removing stage images"
                                : undefined
                            }
                            onClick={() => void remove(stage)}
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
            {imageError === null ? null : (
              <p role="alert" className="mt-3 text-xs font-bold text-[var(--admin-coral)]">
                {imageError}
              </p>
            )}
          </Panel>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
            {busy ? "Saving…" : buddyId === null ? "Create buddy" : "Save"}
          </button>
          {buddyId !== null && buddy !== null ? (
            buddy.archivedAt === null ? (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                disabled={busy}
                onClick={() => void setArchived(true)}
              >
                Archive
              </button>
            ) : (
              <button
                type="button"
                className={SECONDARY_BUTTON}
                disabled={busy || stageCount < STAGE_IDS.length}
                title={
                  stageCount < STAGE_IDS.length
                    ? "Upload all five stage images first"
                    : undefined
                }
                onClick={() => void setArchived(false)}
              >
                Activate
              </button>
            )
          ) : null}
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => navigate({ screen: "buddies" })}
          >
            Cancel
          </button>
        </div>
      </form>
    </>
  )
}
