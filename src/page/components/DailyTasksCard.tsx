import { useEffect, useRef, useState } from "react"

import {
  DAILY_TASK_IDS,
  type DailyTaskId,
  type DailyTasks,
} from "@shared/dailyTasks"
import type { Profile } from "@shared/types"

import { progressProvider } from "../api/provider"
import { getPacksByTopic } from "../content"
import { dailyTaskRoute } from "../domain/dailyTaskRoute"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"
import { useRouter } from "../router/RouterContext"
import { Icon } from "./Icon"

const TASK_COPY: Record<
  DailyTaskId,
  { label: MessageKey; shortcut: MessageKey }
> = {
  newWords: {
    label: "dailyTasks.newWords",
    shortcut: "dailyTasks.goNewWords",
  },
  dictation: {
    label: "dailyTasks.dictation",
    shortcut: "dailyTasks.goDictation",
  },
  challenge: {
    label: "dailyTasks.challenge",
    shortcut: "dailyTasks.goChallenge",
  },
}

const POPOVER_ID = "daily-tasks-popover"

/**
 * Features 59/70/77. Home's Daily tasks control: a compact X/3 card immediately
 * left of Streak that opens a dropdown with the three tasks for the Worker's
 * UTC+8 day, each with its shortcut, plus the completed state when all three
 * are done. The provider serves the in-memory per-profile/day cache on
 * remounts; Retry forces a fresh read, and a failure retries without blocking
 * the rest of Home.
 */
export function DailyTasksCard({ profile }: { profile: Profile }) {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const [tasks, setTasks] = useState<DailyTasks | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const forceRefresh = useRef(false)

  useEffect(() => {
    let active = true
    const force = forceRefresh.current
    forceRefresh.current = false

    setTasks(null)
    setFailed(false)

    void progressProvider
      .getDailyTasks(force)
      .then((next) => {
        if (active) setTasks(next)
      })
      .catch((error: unknown) => {
        console.error("[daily tasks] Could not read today's tasks", error)

        if (active) setFailed(true)
      })

    return () => {
      active = false
    }
  }, [profile.id, reloadKey])

  useEffect(() => {
    if (!open) {
      return
    }

    const closeOnOutside = (event: PointerEvent) => {
      if (
        rootRef.current !== null &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return
      }

      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener("pointerdown", closeOnOutside)
    document.addEventListener("keydown", closeOnEscape)

    return () => {
      document.removeEventListener("pointerdown", closeOnOutside)
      document.removeEventListener("keydown", closeOnEscape)
    }
  }, [open])

  const total = DAILY_TASK_IDS.length
  const loading = tasks === null && !failed
  const progress =
    tasks === null
      ? null
      : t("dailyTasks.progress", {
          completed: tasks.completedCount,
          total,
        })
  const livePackCount =
    profile.currentTopicId === null
      ? 0
      : getPacksByTopic(profile.currentTopicId).length
  const label = failed
    ? t("dailyTasks.errorLabel")
    : tasks === null
      ? t("dailyTasks.loadingLabel")
      : t("dailyTasks.cardLabel", {
          completed: tasks.completedCount,
          total,
        })
  const triggerClass = [
    "top-stat",
    "top-stat-daily",
    "daily-tasks-trigger",
    loading ? "is-loading" : "",
    failed ? "is-error" : "",
    tasks?.done ? "is-done" : "",
  ]
    .filter(Boolean)
    .join(" ")

  const selectTask = (id: DailyTaskId) => {
    setOpen(false)
    navigate(dailyTaskRoute(id, tasks, livePackCount))
  }

  const retry = () => {
    forceRefresh.current = true
    setTasks(null)
    setFailed(false)
    setReloadKey((key) => key + 1)
  }

  return (
    <div className="top-daily-tasks" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClass}
        aria-label={label}
        aria-expanded={open}
        aria-controls={POPOVER_ID}
        aria-busy={loading || undefined}
        onClick={() => setOpen((value) => !value)}
      >
        {failed ? (
          <span className="daily-tasks-error-mark" aria-hidden="true">
            !
          </span>
        ) : loading ? (
          <span className="daily-tasks-spinner" aria-hidden="true" />
        ) : (
          <Icon name="check" />
        )}
        <b aria-hidden="true">{failed ? "—" : (progress ?? "…")}</b>
        <small>{t("dailyTasks.title")}</small>
      </button>

      <div
        id={POPOVER_ID}
        className="daily-tasks-popover"
        role="region"
        aria-label={t("dailyTasks.title")}
        hidden={!open}
      >
        <div className="daily-tasks-popover-head">
          <b>{t("dailyTasks.title")}</b>
          {progress === null ? null : (
            <span className="time-pill">{progress}</span>
          )}
        </div>

        {failed ? (
          <div className="daily-tasks-error">
            <p className="form-error" role="alert">
              {t("dailyTasks.loadError")}
            </p>
            <button type="button" className="button secondary" onClick={retry}>
              {t("common.retry")}
            </button>
          </div>
        ) : tasks === null ? (
          <p role="status" className="daily-tasks-loading">
            {t("common.loading")}
          </p>
        ) : (
          <>
            <ul className="daily-tasks-list">
              {DAILY_TASK_IDS.map((id) => {
                const done = tasks[id]

                return (
                  <li
                    key={id}
                    className={`daily-task${done ? " daily-task-done" : ""}`}
                    data-done={done}
                  >
                    <span className="daily-task-mark" aria-hidden="true">
                      {done ? <Icon name="check" size={15} /> : null}
                    </span>
                    <span className="daily-task-copy">
                      <b>{t(TASK_COPY[id].label)}</b>
                      <small>
                        {done ? t("dailyTasks.done") : t("dailyTasks.todo")}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="button secondary daily-task-go"
                      onClick={() => selectTask(id)}
                    >
                      {t(TASK_COPY[id].shortcut)}
                      <Icon name="arrow" size={15} />
                    </button>
                  </li>
                )
              })}
            </ul>

            {tasks.done ? (
              <p className="daily-tasks-complete" role="status">
                <Icon name="check" size={17} />
                {t("dailyTasks.complete")}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
