import { useEffect, useState } from "react"

import type { AdminBuddy } from "../../shared/buddies"
import { STAGE_IDS } from "../../shared/types"
import {
  PageHeading,
  Panel,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "./shared"
import type { ScreenProps } from "./types"

/** Feature 73: admin list of the buddy catalogue, including archived buddies. */
export function Buddies({ snapshot, api, navigate, refresh, notify, report }: ScreenProps) {
  const [buddies, setBuddies] = useState<readonly AdminBuddy[] | null>(null)
  const [version, setVersion] = useState(snapshot.contentVersion)
  const [error, setError] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  function load(): void {
    setError(false)
    setBuddies(null)
    void api
      .listBuddies()
      .then((result) => {
        setBuddies(result.buddies)
        setVersion(result.contentVersion)
      })
      .catch((caught: unknown) => {
        report(caught)
        setError(true)
      })
  }

  useEffect(load, [api])

  async function move(index: number, delta: -1 | 1): Promise<void> {
    if (buddies === null) return
    const target = index + delta
    if (target < 0 || target >= buddies.length) return

    const next = [...buddies]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved!)
    setBusyId(moved!.id)
    try {
      const result = await api.orderBuddies(
        next.map((buddy) => buddy.id),
        version,
      )
      setVersion(result.contentVersion)
      if (result.buddies !== undefined) setBuddies(result.buddies)
      await refresh()
      notify("Buddy order saved.")
    } catch (caught) {
      report(caught)
      load()
    } finally {
      setBusyId(null)
    }
  }

  async function archive(buddy: AdminBuddy): Promise<void> {
    if (
      !window.confirm(
        `Archive “${buddy.name}”? Children cannot newly choose this buddy, but existing owners keep it.`,
      )
    ) {
      return
    }

    setBusyId(buddy.id)
    try {
      const result = await api.setBuddyArchived(buddy.id, true, version)
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) {
        setBuddies(
          (current) =>
            current?.map((entry) =>
              entry.id === buddy.id ? result.buddy! : entry,
            ) ?? current,
        )
      }
      await refresh()
      notify("Buddy archived.")
    } catch (caught) {
      report(caught)
    } finally {
      setBusyId(null)
    }
  }

  async function restore(buddy: AdminBuddy): Promise<void> {
    setBusyId(buddy.id)
    try {
      const result = await api.setBuddyArchived(buddy.id, false, version)
      setVersion(result.contentVersion)
      if (result.buddy !== undefined) {
        setBuddies(
          (current) =>
            current?.map((entry) =>
              entry.id === buddy.id ? result.buddy! : entry,
            ) ?? current,
        )
      }
      await refresh()
      notify("Buddy activated.")
    } catch (caught) {
      report(caught)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <PageHeading
        title="Buddies"
        description="Curate the buddy catalogue: names, colours, order and five stage images."
        action={
          <button
            type="button"
            className={PRIMARY_BUTTON}
            onClick={() => navigate({ screen: "buddyNew" })}
          >
            New buddy
          </button>
        }
      />

      {error ? (
        <Panel>
          <p className="text-sm font-bold">The buddy catalogue could not be loaded.</p>
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4`}
            onClick={load}
          >
            Try again
          </button>
        </Panel>
      ) : buddies === null ? (
        <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
          Loading buddies…
        </p>
      ) : buddies.length === 0 ? (
        <Panel>
          <p className="text-sm font-bold">No buddies yet.</p>
        </Panel>
      ) : (
        <ol className="overflow-hidden rounded-[15px] border border-[var(--admin-line)] bg-white">
          {buddies.map((buddy, index) => {
            const stageCount = STAGE_IDS.filter(
              (stage) => (buddy.stages[stage] ?? "").trim() !== "",
            ).length
            const busy = busyId === buddy.id
            const src = /^https?:\/\//i.test(buddy.stages.adult ?? "")
              ? buddy.stages.adult!
              : null

            return (
              <li
                key={buddy.id}
                className="flex flex-wrap items-center gap-3 border-b border-[var(--admin-line)] px-4 py-3 last:border-0"
              >
                {src === null ? (
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-base font-black"
                    style={{ background: buddy.pale, color: buddy.color }}
                  >
                    {buddy.name.charAt(0)}
                  </span>
                ) : (
                  <img
                    src={src}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[var(--admin-ink)]">
                    {buddy.name}
                  </p>
                  <p className="truncate text-xs text-[var(--admin-muted)]">
                    {buddy.nameZh} · {buddy.id} · stages {stageCount}/{STAGE_IDS.length}
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                    buddy.archivedAt === null
                      ? "bg-[var(--admin-green)]/15 text-[var(--admin-green)]"
                      : "bg-[var(--admin-muted)]/15 text-[var(--admin-muted)]"
                  }`}
                >
                  {buddy.archivedAt === null ? "Active" : "Archived"}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    aria-label={`Move ${buddy.name} up`}
                    disabled={busy || index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    aria-label={`Move ${buddy.name} down`}
                    disabled={busy || index === buddies.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={SECONDARY_BUTTON}
                    disabled={busy}
                    onClick={() =>
                      navigate({ screen: "buddy", buddyId: buddy.id })
                    }
                  >
                    Edit
                  </button>
                  {buddy.archivedAt === null ? (
                    <button
                      type="button"
                      className={SECONDARY_BUTTON}
                      disabled={busy}
                      onClick={() => void archive(buddy)}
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
                      onClick={() => void restore(buddy)}
                    >
                      Unarchive
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
}
