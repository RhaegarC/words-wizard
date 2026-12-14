import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { progressProvider } from "../api/provider"
import { useLocale } from "../i18n/LocaleProvider"

/**
 * Feature 43. The photo is private, so it is fetched with the bearer token and
 * rendered from an object URL; the URL is revoked on unmount and on a retry.
 * A `lazy` thumbnail is not fetched until its slot scrolls into view.
 *
 * Feature 50. An `expandable` photo (the record detail, never a list
 * thumbnail) opens a modal overlay over the viewport. The overlay reuses the
 * same object URL, so the bytes are never fetched twice.
 */
export function DictationPhoto({
  id,
  alt,
  className,
  lazy = false,
  expandable = false,
}: {
  id: string
  alt: string
  className?: string
  lazy?: boolean
  expandable?: boolean
}) {
  const { t } = useLocale()
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [inView, setInView] = useState(!lazy)
  const [open, setOpen] = useState(false)
  const slot = useRef<HTMLSpanElement>(null)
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
    if (!lazy || inView || slot.current === null) return

    if (typeof IntersectionObserver === "undefined") {
      setInView(true)
      return
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setInView(true)
        observer.disconnect()
      }
    })

    observer.observe(slot.current)

    return () => observer.disconnect()
  }, [inView, lazy])

  useEffect(() => {
    if (!inView) return

    let active = true
    let objectUrl: string | null = null

    setError(false)
    setUrl(null)

    progressProvider
      .getDictationPhoto(id)
      .then(({ blob }) => {
        if (!active) return

        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((caught: unknown) => {
        console.error("[dictation] Could not load the photo", caught)

        if (active) setError(true)
      })

    return () => {
      active = false
      if (objectUrl !== null) URL.revokeObjectURL(objectUrl)
    }
  }, [attempt, id, inView])

  if (lazy) {
    return (
      <span ref={slot} className={className} aria-hidden="true">
        {url === null ? null : (
          <img
            src={url}
            alt={alt}
            loading="lazy"
            className="dictation-thumb-img"
          />
        )}
      </span>
    )
  }

  if (error) {
    return (
      <div className={className}>
        <p role="alert" className="field-hint">
          {t("dictationReview.photoError")}
        </p>
        <button
          type="button"
          className="button secondary"
          onClick={() => setAttempt((current) => current + 1)}
        >
          {t("common.retry")}
        </button>
      </div>
    )
  }

  if (url === null) {
    return (
      <p role="status" className={className}>
        {t("common.loading")}
      </p>
    )
  }

  const photo = (
    <img src={url} alt={alt} loading="lazy" className={className} />
  )

  if (!expandable) return photo

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="dictation-photo-button"
        aria-label={t("dictationReview.viewPhoto")}
        onClick={() => setOpen(true)}
      >
        {photo}
      </button>
      {open
        ? createPortal(
            <div
              className="dictation-photo-overlay"
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              onClick={closePhoto}
            >
              <button
                ref={closeButton}
                type="button"
                className="dictation-photo-close"
                aria-label={t("dictationReview.closePhoto")}
                onClick={closePhoto}
              >
                ×
              </button>
              <img
                src={url}
                alt={alt}
                className="dictation-photo-overlay-img"
                onClick={closePhoto}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
