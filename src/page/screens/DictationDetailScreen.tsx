import { useEffect, useState } from "react"

import {
  formatDictationDate,
  type DictationDetail,
} from "@shared/dictation"

import { ApiError } from "../api/client"
import { progressProvider } from "../api/provider"
import { DictationPhoto } from "../components/DictationPhoto"
import { useLocale } from "../i18n/LocaleProvider"
import { useRouter } from "../router/RouterContext"

type LoadState = "loading" | "ready" | "not-found" | "error"

/** One saved dictation: the ordered words beside the private photo. */
export function DictationDetailScreen({
  dictationId,
}: {
  dictationId: string
}) {
  const { t, locale } = useLocale()
  const { navigate } = useRouter()
  const [detail, setDetail] = useState<DictationDetail | null>(null)
  const [state, setState] = useState<LoadState>("loading")
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(false)

  useEffect(() => {
    let active = true

    progressProvider
      .getDictation(dictationId)
      .then((record) => {
        if (!active) return

        setDetail(record)
        setState("ready")
      })
      .catch((caught: unknown) => {
        console.error("[dictation] Could not load the record", caught)

        if (!active) return

        setState(
          caught instanceof ApiError && caught.status === 404
            ? "not-found"
            : "error",
        )
      })

    return () => {
      active = false
    }
  }, [dictationId])

  const backToDictations = () =>
    navigate({ id: "settings", tab: "dictations" })

  const remove = async () => {
    if (!window.confirm(t("dictationReview.deleteConfirm"))) return

    setDeleting(true)
    setDeleteError(false)

    try {
      await progressProvider.deleteDictation(dictationId)
      backToDictations()
    } catch (caught) {
      console.error("[dictation] Could not delete the record", caught)
      setDeleteError(true)
      setDeleting(false)
    }
  }

  if (state === "loading") {
    return (
      <section className="word-page">
        <button
          type="button"
          className="dictation-detail-back"
          onClick={backToDictations}
        >
          <span aria-hidden="true">←</span> {t("dictationReview.back")}
        </button>
        <p role="status" className="session-loading">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  if (state !== "ready" || detail === null) {
    return (
      <section className="word-page">
        <p role="alert">
          {state === "not-found"
            ? t("dictationReview.notFound")
            : t("dictationReview.loadError")}
        </p>
        <button
          type="button"
          className="button secondary"
          onClick={backToDictations}
        >
          {t("dictationReview.back")}
        </button>
      </section>
    )
  }

  const title =
    locale === "zh" ? detail.topicTitleZh : detail.topicTitle
  const date = formatDictationDate(detail.createdAt, locale)

  return (
    <section className="word-page">
      <button
        type="button"
        className="dictation-detail-back"
        onClick={backToDictations}
      >
        <span aria-hidden="true">←</span> {t("dictationReview.back")}
      </button>
      <header>
        <span className="eyebrow">{date}</span>
        <h2>{title}</h2>
        <p>
          {t("dictationReview.wordCount", {
            count: detail.wordCount,
          })}
        </p>
      </header>

      <div className="dictation-detail-grid">
        <div>
          <h3 className="session-title">
            {t("dictationReview.wordsTitle")}
          </h3>
          <ol className="dictation-word-list" role="list">
            {detail.words.map((word, index) => (
              <li key={word.wordId}>{`${index + 1}. ${word.text}`}</li>
            ))}
          </ol>
        </div>

        <DictationPhoto
          id={detail.id}
          alt={t("dictationReview.photoAlt")}
          className="dictation-detail-photo"
          expandable
        />
      </div>

      {deleteError ? (
        <p role="alert">{t("dictationReview.deleteError")}</p>
      ) : null}

      <button
        type="button"
        className="button secondary"
        disabled={deleting}
        onClick={() => void remove()}
      >
        {deleting ? t("dictationReview.deleting") : t("dictationReview.delete")}
      </button>
    </section>
  )
}
