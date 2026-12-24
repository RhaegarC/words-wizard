import type { DailyTasks } from "@shared/dailyTasks"
import { utc8DayKey } from "@shared/dailyTasks"

/**
 * Feature 77: in-memory daily-task cache for the signed-in app session,
 * keyed by profile identity and the Worker's fixed UTC+8 day. Task-producing
 * mutations and sign-out clear it; a reload starts empty.
 */

const cache = new Map<string, DailyTasks>()
let generation = 0

function keyFor(identity: string, now: number): string {
  return `${identity}:${utc8DayKey(now)}`
}

/** Feature 77: callers read this before a request and skip writing on change. */
export function dailyTasksCacheGeneration(): number {
  return generation
}

export function readDailyTasksCache(
  identity: string,
  now: number,
): DailyTasks | null {
  const day = utc8DayKey(now)
  const cached = cache.get(`${identity}:${day}`)

  return cached !== undefined && cached.day === day ? cached : null
}

export function writeDailyTasksCache(
  identity: string,
  now: number,
  tasks: DailyTasks,
): void {
  const key = keyFor(identity, now)

  // Keep only the current day for this identity.
  const prefix = `${identity}:`
  for (const existing of [...cache.keys()]) {
    if (existing.startsWith(prefix) && existing !== key) {
      cache.delete(existing)
    }
  }

  cache.set(key, tasks)
}

export function clearDailyTasksCache(identity?: string): void {
  generation += 1

  if (identity === undefined) {
    cache.clear()
    return
  }

  const prefix = `${identity}:`
  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix)) {
      cache.delete(key)
    }
  }
}
