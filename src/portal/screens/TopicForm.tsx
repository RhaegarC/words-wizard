import { useMemo, useState, type FormEvent } from "react"

import type { AdminTopic } from "../../shared/admin"
import type { TopicCreatePayload } from "../../shared/adminWrite"
import {
  WORD_IMPORT_MAX_PACK_SIZE,
  WORD_IMPORT_MAX_WORDS,
  WORD_IMPORT_MIN_PACK_SIZE,
  WORD_IMPORT_PACK_SIZE,
  isValidWordImportPackSize,
  previewWordImport,
  previewWordImportTokens,
} from "../../shared/wordImport"
import { saveBlob } from "../download"
import {
  DANGER_BUTTON,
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

const EMPTY: TopicCreatePayload = {
  title: "",
  titleZh: "",
  icon: "",
  description: "",
  descriptionZh: "",
}

/**
 * The topic editor, used for both create and edit. New topics are created as
 * drafts (feature 61): an optional Import words section parses pasted words
 * into a preview and configurable-sized packs (feature 63), and the saved draft
 * can be edited, downloaded as an UPDATE script, activated or discarded.
 */
export function TopicForm({
  route,
  snapshot,
  api,
  navigate,
  refresh,
  notify,
  report,
}: ScreenProps) {
  const topicId = route.screen === "topic" ? route.topicId : null
  const existing =
    topicId === null
      ? undefined
      : snapshot.topics.find((topic) => topic.id === topicId)

  const [values, setValues] = useState<TopicCreatePayload>(() =>
    existing === undefined ? EMPTY : fromTopic(existing),
  )
  const [issues, setIssues] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [importText, setImportText] = useState("")
  const [removed, setRemoved] = useState<string[]>([])
  const [packSizeInput, setPackSizeInput] = useState(
    String(WORD_IMPORT_PACK_SIZE),
  )
  const parsedPackSize = Number(packSizeInput)
  const packSizeValid = isValidWordImportPackSize(parsedPackSize)
  const packSize = packSizeValid ? parsedPackSize : WORD_IMPORT_PACK_SIZE
  const packSizeInvalid = !packSizeValid && importText.trim() !== ""
  const existingHeadwords = useMemo(
    () => snapshot.words.map((word) => word.text),
    [snapshot.words],
  )
  const preview = useMemo(() => {
    const base = previewWordImport(importText, existingHeadwords, packSize)
    if (removed.length === 0) return base

    const kept = [...base.words, ...base.overflow].filter(
      (word) => !removed.includes(word),
    )
    const rebuilt = previewWordImportTokens(
      kept,
      existingHeadwords,
      packSize,
    )

    return {
      ...base,
      words: rebuilt.words,
      linkedExisting: rebuilt.linkedExisting,
      overflow: rebuilt.overflow,
      packs: rebuilt.packs,
    }
  }, [existingHeadwords, importText, packSize, removed])

  if (topicId !== null && existing === undefined) {
    return <NotFoundPanel message="That topic does not exist." />
  }

  if (existing !== undefined && existing.archivedAt !== null) {
    return (
      <Panel>
        <p className="text-sm font-bold">This topic is archived.</p>
        <p className="mt-1 text-xs text-[var(--admin-muted)]">
          Restore it from the Archived view before editing.
        </p>
        <button
          type="button"
          className={`${SECONDARY_BUTTON} mt-4`}
          onClick={() => navigate({ screen: "archived", tab: "topics" })}
        >
          Open Archived
        </button>
      </Panel>
    )
  }

  function set<K extends keyof TopicCreatePayload>(
    key: K,
    value: TopicCreatePayload[K],
  ): void {
    setValues((current) => ({ ...current, [key]: value }))
  }

  function changeImport(value: string): void {
    setImportText(value)
    setRemoved([])
  }

  function removeWord(word: string): void {
    setRemoved((current) => [...current, word])
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setBusy(true)
    setIssues([])

    try {
      if (existing === undefined) {
        const payload: TopicCreatePayload = {
          ...values,
          ...(preview.words.length === 0
            ? {}
            : { words: preview.words, packSize }),
        }
        await api.createTopic(payload, snapshot.contentVersion)
        await refresh()
        notify(
          `Draft topic created${preview.words.length === 0 ? "." : ` with ${preview.words.length} ${preview.words.length === 1 ? "word" : "words"}.`}`,
        )
        navigate({ screen: "topics" })
        return
      }

      const result = await api.updateTopic(
        existing.id,
        values,
        snapshot.contentVersion,
      )
      await refresh()
      notify(
        notifyMessage(
          existing.status === "draft"
            ? "Draft saved. It stays hidden from children until Active"
            : "Topic saved",
          result.warnings.length,
        ),
      )
      navigate({ screen: "topics" })
    } catch (caught) {
      setIssues(issueMessages(caught))
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function archive(): Promise<void> {
    if (existing === undefined) return

    const confirmed = window.confirm(
      `Archive “${existing.title}”? Its packs and words are hidden from children. You can restore it from the Archived view.`,
    )
    if (!confirmed) return

    setBusy(true)

    try {
      await api.setTopicArchived(existing.id, true, snapshot.contentVersion)
      await refresh()
      notify("Topic archived.")
      navigate({ screen: "topics" })
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function discard(): Promise<void> {
    if (existing === undefined) return

    const confirmed = window.confirm(
      `Discard “${existing.title}”? This permanently deletes the draft topic, its packs and its draft-only words. Active topics and shared words are not affected.`,
    )
    if (!confirmed) return

    setBusy(true)

    try {
      await api.discardTopic(existing.id, snapshot.contentVersion)
      await refresh()
      notify("Draft discarded.")
      navigate({ screen: "topics" })
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function downloadScript(): Promise<void> {
    if (existing === undefined) return

    setBusy(true)

    try {
      const blob = await api.downloadUpdateScript(existing.id)
      saveBlob(blob, `draft-${existing.id}-words.sql`)
      notify("UPDATE script downloaded.")
    } catch (caught) {
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  async function activate(): Promise<void> {
    if (existing === undefined) return

    setBusy(true)
    setIssues([])

    try {
      await api.activateTopic(existing.id, snapshot.contentVersion)
      await refresh()
      notify("Topic is active.")
      navigate({ screen: "topics" })
    } catch (caught) {
      setIssues(issueMessages(caught))
      report(caught)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeading
        title={existing === undefined ? "New topic" : "Edit topic"}
        description={
          existing === undefined
            ? "New topics are saved as drafts until you activate them."
            : existing.status === "draft"
              ? `Editing draft ${existing.title}. It is hidden from children until Active.`
              : `Editing ${existing.title}. Changes are live as soon as you save.`
        }
      />

      <IssueList issues={issues} />

      <form onSubmit={(event) => void save(event)} className="grid gap-5">
        <Panel>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="English title">
              <input
                className={INPUT_CLASS}
                required
                value={values.title}
                onChange={(event) => set("title", event.target.value)}
                placeholder="Craft & Build"
              />
            </FormField>
            <FormField label="Chinese title">
              <input
                className={INPUT_CLASS}
                required
                value={values.titleZh}
                onChange={(event) => set("titleZh", event.target.value)}
                placeholder="手工与建造"
              />
            </FormField>
            <FormField label="Icon" hint="One emoji, typed or pasted.">
              <input
                className={INPUT_CLASS}
                required
                value={values.icon}
                onChange={(event) => set("icon", event.target.value)}
                placeholder="🔨"
              />
            </FormField>
            {existing === undefined ? null : (
              <FormField label="Id" hint="Generated once and never reused.">
                <input className={INPUT_CLASS} readOnly value={existing.id} />
              </FormField>
            )}
          </div>

          <div className="mt-4 grid gap-4">
            <FormField label="English description">
              <textarea
                className={INPUT_CLASS}
                required
                rows={2}
                value={values.description}
                onChange={(event) => set("description", event.target.value)}
              />
            </FormField>
            <FormField label="Chinese description">
              <textarea
                className={INPUT_CLASS}
                required
                rows={2}
                value={values.descriptionZh}
                onChange={(event) => set("descriptionZh", event.target.value)}
              />
            </FormField>
          </div>
        </Panel>

        {existing === undefined ? (
          <Panel>
            <h2 className="text-sm font-extrabold">Import words (optional)</h2>
            <p className="mt-1 text-xs text-[var(--admin-muted)]">
              Paste words or phrases separated by new lines, commas, semicolons
              or /. A phrase keeps its spaces inside a headword (e.g. “New
              Zealand”); with none of those separators, words split on spaces.
              All accepted words are included in the topic's packs. New words
              are saved as empty draft words; existing library words reuse
              their shared word and are linked to this topic. Packs use the
              size below (default 5).
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
              <FormField label="Word list">
                <textarea
                  className={INPUT_CLASS}
                  rows={4}
                  value={importText}
                  onChange={(event) => changeImport(event.target.value)}
                  placeholder={"apple, New Zealand\nbanana / Eiffel Tower"}
                />
              </FormField>
              <FormField
                label="Words per pack"
                hint={`${WORD_IMPORT_MIN_PACK_SIZE}–${WORD_IMPORT_MAX_PACK_SIZE}, default ${WORD_IMPORT_PACK_SIZE}.`}
              >
                <input
                  className={INPUT_CLASS}
                  type="number"
                  min={WORD_IMPORT_MIN_PACK_SIZE}
                  max={WORD_IMPORT_MAX_PACK_SIZE}
                  step={1}
                  value={packSizeInput}
                  onChange={(event) => setPackSizeInput(event.target.value)}
                  aria-invalid={packSizeInvalid}
                />
              </FormField>
            </div>
            {packSizeInvalid ? (
              <p
                role="alert"
                className="mt-2 text-xs font-bold text-[var(--admin-coral)]"
              >
                Enter a whole number from {WORD_IMPORT_MIN_PACK_SIZE} to{" "}
                {WORD_IMPORT_MAX_PACK_SIZE}.
              </p>
            ) : null}

            {importText.trim() === "" ? null : (
              <div className="mt-4 grid gap-3 text-xs">
                <p className="font-bold">
                  {preview.words.length}{" "}
                  {preview.words.length === 1 ? "word" : "words"}
                  {preview.linkedExisting.length > 0
                    ? ` · ${preview.linkedExisting.length} existing (linked to this topic)`
                    : ""}
                  {preview.duplicateInput.length > 0
                    ? ` · ${preview.duplicateInput.length} repeated`
                    : ""}
                  {preview.invalidTokens.length > 0
                    ? ` · ${preview.invalidTokens.length} invalid`
                    : ""}
                  {preview.overflow.length > 0
                    ? ` · ${preview.overflow.length} over the ${WORD_IMPORT_MAX_WORDS}-word cap`
                    : ""}
                </p>

                {preview.words.length === 0 ? null : (
                  <ul className="flex flex-wrap gap-2">
                    {preview.words.map((word) => (
                      <li
                        key={word}
                        className="flex items-center gap-2 rounded-full bg-[var(--admin-purple-pale)] px-3 py-1 font-bold text-[var(--admin-purple)]"
                      >
                        {word}
                        {preview.linkedExisting.includes(word) ? (
                          <span className="font-normal opacity-70">
                            existing
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="text-[var(--admin-coral)]"
                          aria-label={`Remove ${word}`}
                          onClick={() => removeWord(word)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {preview.linkedExisting.length > 0 ? (
                  <p className="text-[var(--admin-muted)]">
                    Existing library words — linked to this topic (shared):{" "}
                    {preview.linkedExisting.join(", ")}
                  </p>
                ) : null}
                {preview.duplicateInput.length > 0 ? (
                  <p className="text-[var(--admin-muted)]">
                    Repeated in your list: {preview.duplicateInput.join(", ")}
                  </p>
                ) : null}
                {preview.invalidTokens.length > 0 ? (
                  <p className="text-[var(--admin-coral)]">
                    Invalid words: {preview.invalidTokens.join(", ")}
                  </p>
                ) : null}
                {preview.overflow.length > 0 ? (
                  <p className="text-[var(--admin-coral)]">
                    Over {WORD_IMPORT_MAX_WORDS} words, not imported:{" "}
                    {preview.overflow.join(", ")}
                  </p>
                ) : null}

                {preview.packs.length > 0 ? (
                  <div>
                    <p className="font-bold">Packs to create</p>
                    <ul className="mt-1 grid gap-1">
                      {preview.packs.map((pack) => (
                        <li key={pack.title}>
                          <b>
                            {pack.title} / {pack.titleZh}:
                          </b>{" "}
                          {pack.words.join(", ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </Panel>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className={PRIMARY_BUTTON}
            disabled={busy || packSizeInvalid}
          >
            {busy
              ? "Saving…"
              : existing === undefined
                ? "Create draft topic"
                : "Save"}
          </button>
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => navigate({ screen: "topics" })}
          >
            Cancel
          </button>
        </div>
      </form>

      {existing === undefined ? null : existing.status === "draft" ? (
        <div className="mt-8 grid gap-4 rounded-[15px] border border-[var(--admin-line)] bg-white p-5">
          <div>
            <h2 className="text-sm font-extrabold">Draft actions</h2>
            <p className="mt-1 max-w-[640px] text-xs text-[var(--admin-muted)]">
              This topic is a draft and is hidden from children. Fill the
              missing word fields, run the downloaded script against the
              database, then activate it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={SECONDARY_BUTTON}
              disabled={busy}
              onClick={() => void downloadScript()}
            >
              Download UPDATE script
            </button>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={busy}
              onClick={() => void activate()}
            >
              Active
            </button>
          </div>
          <div className="rounded-xl border border-[var(--admin-coral)]/25 p-4">
            <p className="text-xs text-[var(--admin-muted)]">
              Discard draft deletes the draft topic, its packs and its
              draft-only words. Active topics and shared words are not
              affected.
            </p>
            <button
              type="button"
              className={`${DANGER_BUTTON} mt-3`}
              disabled={busy}
              onClick={() => void discard()}
            >
              Discard draft
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-8 rounded-[15px] border border-[var(--admin-coral)]/25 bg-white p-5">
          <h2 className="text-sm font-extrabold text-[var(--admin-coral)]">
            Danger zone
          </h2>
          <p className="mt-1 max-w-[640px] text-xs text-[var(--admin-muted)]">
            Archived topics and their packs are hidden from children. You can
            restore them from the Archived view.
          </p>
          <button
            type="button"
            className={`${DANGER_BUTTON} mt-4`}
            disabled={busy}
            onClick={() => void archive()}
          >
            Archive topic
          </button>
        </div>
      )}
    </>
  )
}

function fromTopic(topic: AdminTopic): TopicCreatePayload {
  return {
    title: topic.title,
    titleZh: topic.titleZh,
    icon: topic.icon,
    description: topic.description,
    descriptionZh: topic.descriptionZh,
  }
}

function notifyMessage(action: string, warnings: number): string {
  return warnings === 0
    ? `${action}.`
    : `${action} with ${warnings} editorial ${warnings === 1 ? "warning" : "warnings"}.`
}
