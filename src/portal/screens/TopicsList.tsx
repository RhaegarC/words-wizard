import { useState } from "react"

import type { AdminPack, AdminSnapshot, AdminTopic } from "../../shared/admin"
import { saveBlob } from "../download"
import {
  DANGER_BUTTON,
  IssueList,
  PageHeading,
  PRIMARY_BUTTON,
  Panel,
  SECONDARY_BUTTON,
  issueMessages,
} from "./shared"
import type { ScreenProps } from "./types"

/**
 * The topics list: one card per live topic in curated order, with the two
 * counts a teacher needs before opening it, and the archive action.
 */
export function TopicsList({
  snapshot,
  api,
  navigate,
  refresh,
  report,
}: ScreenProps) {
  const [busy, setBusy] = useState<{ id: string; action: string } | null>(null)
  const [activationIssues, setActivationIssues] = useState<string[]>([])

  const topics = snapshot.topics
    .filter((topic) => topic.archivedAt === null)
    .sort(byOrder)
  const livePacks = snapshot.packs.filter((pack) => pack.archivedAt === null)

  async function archive(topic: AdminTopic): Promise<void> {
    const confirmed = window.confirm(
      `Archive “${topic.title}”? Its packs and words are hidden from children. You can restore it from the Archived view.`,
    )
    if (!confirmed) return

    setActivationIssues([])
    setBusy({ id: topic.id, action: "archive" })

    try {
      await api.setTopicArchived(topic.id, true, snapshot.contentVersion)
      await refresh()
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(null)
    }
  }

  async function downloadScript(topic: AdminTopic): Promise<void> {
    setActivationIssues([])
    setBusy({ id: topic.id, action: "script" })

    try {
      const blob = await api.downloadUpdateScript(topic.id)
      saveBlob(blob, `draft-${topic.id}-words.sql`)
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(null)
    }
  }

  async function activate(topic: AdminTopic): Promise<void> {
    setBusy({ id: topic.id, action: "active" })
    setActivationIssues([])

    try {
      await api.activateTopic(topic.id, snapshot.contentVersion)
      await refresh()
    } catch (caught) {
      setActivationIssues(issueMessages(caught))
      report(caught)
    } finally {
      setBusy(null)
    }
  }

  async function discard(topic: AdminTopic): Promise<void> {
    const confirmed = window.confirm(
      `Discard “${topic.title}”? This permanently deletes the draft topic, its packs and its draft-only words. Active topics and shared words are not affected.`,
    )
    if (!confirmed) return

    setActivationIssues([])
    setBusy({ id: topic.id, action: "discard" })

    try {
      await api.discardTopic(topic.id, snapshot.contentVersion)
      await refresh()
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeading
        title="Topics"
        description="Manage the worlds learners choose from."
        action={
          <button
            type="button"
            className={PRIMARY_BUTTON}
            onClick={() => navigate({ screen: "topicNew" })}
          >
            New topic
          </button>
        }
      />

      <IssueList issues={activationIssues} />

      {topics.length === 0 ? (
        <Panel>
          <p className="text-sm font-bold">No topics yet.</p>
          <p className="mt-1 text-xs text-[var(--admin-muted)]">
            Create the first topic to start building the vocabulary.
          </p>
          <button
            type="button"
            className={`${PRIMARY_BUTTON} mt-4`}
            onClick={() => navigate({ screen: "topicNew" })}
          >
            New topic
          </button>
        </Panel>
      ) : (
        <ul className="grid gap-4">
          {topics.map((topic) => {
            const packs = livePacks.filter((pack) => pack.topicId === topic.id)

            return (
              <li
                key={topic.id}
                className="rounded-[15px] border border-[var(--admin-line)] bg-white p-5"
              >
                <div className="flex flex-wrap items-start gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--admin-purple-pale)] text-2xl">
                    {topic.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-extrabold text-[var(--admin-ink)]">
                        {topic.title}
                      </h2>
                      {topic.status === "draft" ? (
                        <span className="rounded-md bg-[var(--admin-amber-pale)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[var(--admin-amber)]">
                          Draft
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-[var(--admin-muted)]">
                      {topic.titleZh}
                    </p>
                    <p className="mt-1 truncate text-xs text-[var(--admin-muted)]">
                      {topic.description}
                    </p>
                    <p className="mt-2 text-[11px] font-bold text-[var(--admin-muted)]">
                      {packs.length} {packs.length === 1 ? "pack" : "packs"} ·{" "}
                      {wordCount(snapshot, packs)}{" "}
                      {wordCount(snapshot, packs) === 1 ? "word" : "words"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-[var(--admin-purple)] hover:bg-[var(--admin-purple-pale)]"
                      onClick={() =>
                        navigate({ screen: "topic", topicId: topic.id })
                      }
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-[var(--admin-purple)] hover:bg-[var(--admin-purple-pale)]"
                      onClick={() =>
                        navigate({ screen: "packs", topicId: topic.id })
                      }
                    >
                      View packs
                    </button>
                    {topic.status === "draft" ? (
                      <>
                        <button
                          type="button"
                          className={`${SECONDARY_BUTTON} px-2.5 py-1.5 text-xs`}
                          disabled={busy?.id === topic.id}
                          onClick={() => void downloadScript(topic)}
                        >
                          {busy?.id === topic.id && busy.action === "script"
                            ? "Downloading…"
                            : "Download UPDATE script"}
                        </button>
                        <button
                          type="button"
                          className={`${PRIMARY_BUTTON} px-2.5 py-1.5 text-xs`}
                          disabled={busy?.id === topic.id}
                          onClick={() => void activate(topic)}
                        >
                          {busy?.id === topic.id && busy.action === "active"
                            ? "Activating…"
                            : "Active"}
                        </button>
                        <button
                          type="button"
                          className={`${DANGER_BUTTON} px-2.5 py-1.5 text-xs`}
                          disabled={busy?.id === topic.id}
                          onClick={() => void discard(topic)}
                        >
                          {busy?.id === topic.id && busy.action === "discard"
                            ? "Discarding…"
                            : "Discard draft"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={`${DANGER_BUTTON} px-2.5 py-1.5 text-xs`}
                        disabled={busy?.id === topic.id}
                        onClick={() => void archive(topic)}
                      >
                        {busy?.id === topic.id && busy.action === "archive"
                          ? "Archiving…"
                          : "Archive"}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function byOrder(left: AdminTopic, right: AdminTopic): number {
  return left.sortOrder - right.sortOrder || left.id.localeCompare(right.id)
}

/** Distinct words across the topic's live packs. */
function wordCount(
  snapshot: AdminSnapshot,
  packs: readonly AdminPack[],
): number {
  const packIds = new Set(packs.map((pack) => pack.id))
  const words = new Set<string>()

  for (const membership of snapshot.memberships) {
    if (!packIds.has(membership.packId)) continue
    for (const wordId of membership.wordIds) words.add(wordId)
  }

  return words.size
}
