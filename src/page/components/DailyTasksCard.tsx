import { useEffect, useState } from "react"

import {
  DAILY_TASK_IDS,
  taskOneRoute,
  type DailyTaskId,
  type DailyTasks,
} from "@shared/dailyTasks"
import type { Profile } from "@shared/types"

import { progressProvider } from "../api/provider"
import { getPacksByTopic } from "../content"
import { useLocale } from "../i18n/LocaleProvider"
import type { MessageKey } from "../i18n/messages"
import type { Route } from "../router/routes"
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

/**
 * Feature 59. Home's Daily tasks card: three derived tasks for the Worker's
 * UTC+8 day, each with a shortcut, plus the completed state when all three
 * are done. The read happens on every mount (Home re-mounts after returning
 * from an activity), and a failure retries without blocking the rest of Home.
 */
export function DailyTasksCard({ profile }: { profile: Profile }) {
  const { t } = useLocale()
  const { navigate } = useRouter()
  const [tasks, setTasks] = useState<DailyTasks | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    setTasks(null)
    setFailed(false)

    void progressProvider
      .getDailyTasks()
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

  const livePackCount =
    profile.currentTopicId === null
      ? 0
      : getPacksByTopic(profile.currentTopicId).length
  const routeFor = (id: DailyTaskId): Route => {
    if (id === "dictation") return { id: "session-dictation" }
    if (id === "challenge") return { id: "session-challenge" }

    return {
      id:
        tasks === null
          ? "session"
          : taskOneRoute({
              noNewWords: tasks.noNewWords,
              livePackCount,
            }),
    }
  }

  return (
    <section className="daily-tasks" aria-labelledby="daily-tasks-title">
      <header>
        <h2 id="daily-tasks-title">{t("dailyTasks.title")}</h2>
        {tasks === null ? null : (
          <span className="time-pill">
            {t("dailyTasks.progress", {
              completed: tasks.completedCount,
              total: DAILY_TASK_IDS.length,
            })}
          </span>
        )}
      </header>

      {failed ? (
        <div className="daily-tasks-error">
          <p className="form-error" role="alert">
            {t("dailyTasks.loadError")}
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={() => setReloadKey((key) => key + 1)}
          >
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
                    onClick={() => navigate(routeFor(id))}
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
    </section>
  )
}
