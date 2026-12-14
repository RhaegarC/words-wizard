import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import {
  formatDictationDate,
  type DictationDetail,
  type DictationProfile,
  type DictationSummary,
} from "../../shared/dictation"
import type { AdminApi } from "../api"
import {
  INPUT_CLASS,
  PRIMARY_BUTTON,
  PageHeading,
  Panel,
  SECONDARY_BUTTON,
} from "./shared"
import type { ScreenProps } from "./types"

/**
 * Feature 43. The first staff-facing view of child data: a name search, a
 * read-only history and the private photo. There is no edit or delete here.
 */
export function Dictations({ route, api, navigate }: ScreenProps) {
  if (route.screen === "dictationChild") {
    return <ChildHistory oid={route.oid} api={api} navigate={navigate} />
  }

  if (route.screen === "dictationRecord") {
    return (
      <RecordDetail
        oid={route.oid}
        id={route.id}
        api={api}
        navigate={navigate}
      />
    )
  }

  return <ChildSearch api={api} navigate={navigate} />
}

function ChildSearch({
  api,
  navigate,
}: {
  api: AdminApi
  navigate: ScreenProps["navigate"]
}) {
  const [query, setQuery] = useState("")
  const [profiles, setProfiles] = useState<DictationProfile[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  const search = async () => {
    const text = query.trim()

    if (text.length < 2 || busy) return

    setBusy(true)
    setError(false)

    try {
      setProfiles((await api.searchProfiles(text)).profiles)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Dictations"
        description="Find a child by name to review their handwritten dictation records. Staff access is read-only."
      />

      <form
        className="mb-5 flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <input
          className={`${INPUT_CLASS} min-w-[260px] flex-1`}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search a child's name (at least two characters)…"
          aria-label="Search children by name"
        />
        <button
          type="submit"
          className={PRIMARY_BUTTON}
          disabled={busy || query.trim().length < 2}
        >
          {busy ? "Searching…" : "Search"}
        </button>
      </form>

      {error ? (
        <Banner message="The child search failed. Try again." />
      ) : null}

      {profiles === null ? (
        <Panel>
          <p className="text-sm font-bold">No child selected.</p>
          <p className="mt-1 text-xs text-[var(--admin-muted)]">
            Search by the child's character name to open their dictation
            history.
          </p>
        </Panel>
      ) : profiles.length === 0 ? (
        <Panel>
          <p className="text-sm font-bold">No child matches that name.</p>
        </Panel>
      ) : (
        <ul className="grid gap-3">
          {profiles.map((profile) => (
            <li key={profile.oid}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-4 rounded-[15px] border border-[var(--admin-line)] bg-white px-5 py-4 text-left"
                onClick={() =>
                  navigate({ screen: "dictationChild", oid: profile.oid })
                }
              >
                <span>
                  <span className="block text-sm font-extrabold">
                    {profile.characterName}
                  </span>
                  <span className="mt-1 block text-[11px] text-[var(--admin-muted)]">
                    Last seen {dateOf(profile.lastSeenAt)}
                  </span>
                </span>
                <span className="text-xs font-black text-[var(--admin-purple)]">
                  Open
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function ChildHistory({
  oid,
  api,
  navigate,
}: {
  oid: string
  api: AdminApi
  navigate: ScreenProps["navigate"]
}) {
  const [items, setItems] = useState<DictationSummary[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let active = true

    api
      .listChildDictations(oid)
      .then((page) => {
        if (!active) return

        setItems([...page.items])
        setCursor(page.nextCursor)
        setReady(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setReady(true)
        }
      })

    return () => {
      active = false
    }
  }, [api, oid])

  const loadMore = async () => {
    if (cursor === null || loadingMore) return

    setLoadingMore(true)

    try {
      const page = await api.listChildDictations(oid, cursor)
      setItems((current) => [...current, ...page.items])
      setCursor(page.nextCursor)
    } catch {
      setError(true)
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Dictation history"
        description="Read-only. Photos are streamed to staff; there is no public URL."
        action={
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => navigate({ screen: "dictations" })}
          >
            Back to search
          </button>
        }
      />

      <p className="mb-4 text-[11px] text-[var(--admin-muted)]">
        Child id: <code>{oid}</code>
      </p>

      {!ready ? (
        <Panel>
          <p className="text-sm font-bold">Loading the history…</p>
        </Panel>
      ) : error && items.length === 0 ? (
        <Banner message="The history could not be loaded." />
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-sm font-bold">No dictations yet.</p>
        </Panel>
      ) : (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="flex w-full items-center gap-4 rounded-[15px] border border-[var(--admin-line)] bg-white px-4 py-3 text-left"
                onClick={() =>
                  navigate({
                    screen: "dictationRecord",
                    oid,
                    id: item.id,
                  })
                }
              >
                <ChildPhoto
                  api={api}
                  oid={oid}
                  id={item.id}
                  alt=""
                  className="h-16 w-20 shrink-0 rounded-lg object-cover"
                />
                <span>
                  <span className="block text-sm font-extrabold">
                    {item.topicTitle}
                  </span>
                  <span className="mt-1 block text-[11px] text-[var(--admin-muted)]">
                    {dateOf(item.createdAt)} · {item.wordCount} words
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {cursor === null ? null : (
        <button
          type="button"
          className={`${SECONDARY_BUTTON} mt-4`}
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      )}
    </>
  )
}

function RecordDetail({
  oid,
  id,
  api,
  navigate,
}: {
  oid: string
  id: string
  api: AdminApi
  navigate: ScreenProps["navigate"]
}) {
  const [detail, setDetail] = useState<DictationDetail | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true

    api
      .getChildDictation(oid, id)
      .then((record) => {
        if (active) setDetail(record)
      })
      .catch(() => {
        if (active) setError(true)
      })

    return () => {
      active = false
    }
  }, [api, id, oid])

  if (error) {
    return (
      <>
        <PageHeading title="Dictation" description="The record could not be loaded." />
        <button
          type="button"
          className={SECONDARY_BUTTON}
          onClick={() => navigate({ screen: "dictationChild", oid })}
        >
          Back to the history
        </button>
      </>
    )
  }

  if (detail === null) {
    return (
      <>
        <PageHeading title="Dictation" description="Loading the record…" />
      </>
    )
  }

  return (
    <>
      <PageHeading
        title={detail.topicTitle}
        description={`${dateOf(detail.createdAt)} · ${detail.wordCount} words`}
        action={
          <button
            type="button"
            className={SECONDARY_BUTTON}
            onClick={() => navigate({ screen: "dictationChild", oid })}
          >
            Back to the history
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <h2 className="text-sm font-extrabold">Words</h2>
          <ol
            className="mt-3 flex list-none flex-wrap gap-x-4 gap-y-1.5 text-sm font-semibold"
            role="list"
          >
            {detail.words.map((word, index) => (
              <li key={word.wordId}>{`${index + 1}. ${word.text}`}</li>
            ))}
          </ol>
        </Panel>

        <Panel>
          <h2 className="text-sm font-extrabold">Handwriting</h2>
          <ChildPhoto
            api={api}
            oid={oid}
            id={id}
            alt="Handwriting paper"
            className="mt-3 max-h-[420px] w-full rounded-xl border border-[var(--admin-line)] object-contain"
            expandable
          />
        </Panel>
      </div>
    </>
  )
}

function ChildPhoto({
  api,
  oid,
  id,
  alt,
  className,
  expandable = false,
}: {
  api: AdminApi
  oid: string
  id: string
  alt: string
  className: string
  expandable?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  function closePhoto() {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeButton.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closePhoto()
    }

    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [open])

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null

    setUrl(null)
    setError(false)

    api
      .getChildDictationPhoto(oid, id)
      .then((blob) => {
        if (!active) return

        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => {
        if (active) setError(true)
      })

    return () => {
      active = false
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
    }
  }, [api, attempt, id, oid])

  if (error) {
    return (
      <div className={className}>
        <p className="text-xs font-bold">The photo could not be loaded.</p>
        <button
          type="button"
          className="mt-2 text-xs font-black text-[var(--admin-purple)]"
          onClick={() => setAttempt((current) => current + 1)}
        >
          Retry
        </button>
      </div>
    )
  }

  if (url === null) {
    return <p className={className}>Loading photo…</p>
  }

  const photo = <img src={url} alt={alt} loading="lazy" className={className} />

  if (!expandable) return photo

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left"
        aria-label="View the photo full screen"
        onClick={() => setOpen(true)}
      >
        {photo}
      </button>
      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4"
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              onClick={closePhoto}
            >
              <button
                ref={closeButton}
                type="button"
                className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-2xl leading-none text-[var(--admin-ink)]"
                aria-label="Close the photo"
                onClick={closePhoto}
              >
                ×
              </button>
              <img
                src={url}
                alt={alt}
                className="max-h-[92vh] max-w-[96vw] cursor-zoom-out rounded-xl object-contain"
                onClick={closePhoto}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

function Banner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mb-5 rounded-[15px] border border-[var(--admin-coral)]/20 bg-[var(--admin-coral-pale)] px-5 py-3 text-sm font-semibold text-[var(--admin-coral)]"
    >
      {message}
    </div>
  )
}

function dateOf(timestamp: number): string {
  return formatDictationDate(timestamp, "en")
}
