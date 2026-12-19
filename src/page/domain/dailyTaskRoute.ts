import {
  taskOneRoute,
  type DailyTaskId,
  type DailyTasks,
} from "@shared/dailyTasks"

import type { Route } from "../router/routes"

/**
 * Feature 70: the shortcut destination for a daily task, unchanged from
 * feature 59. Task 1 needs the loaded tasks to know whether Random Practice
 * is the destination; before that it falls back to the daily session.
 */
export function dailyTaskRoute(
  id: DailyTaskId,
  tasks: DailyTasks | null,
  livePackCount: number,
): Route {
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
