import { describe, expect, it } from "vitest"

import {
  validateServerChallengePayload,
  type ServerChallengePayload,
} from "../challenge"
import { METRIC_NAMES } from "../metrics"
import { validateServerSessionPayload } from "../sessionPayload"

const NOW = 1_760_000_000_000
const HOUR = 3_600_000
const DAY = 24 * HOUR

function payload(): ServerChallengePayload {
  return {
    session: {
      id: "challenge-1",
      kind: "challenge",
      localDate: "2026-10-30",
      contentVersion: "0.3.0",
      xpEarned: 7,
      finishedAt: NOW,
    },
    now: NOW,
    profile: {
      xp: 107,
      lastPracticeAt: NOW,
      lastWakeAt: null,
      frozenDays: 0,
      careTokens: 0,
      sessionsSinceLastToken: 1,
      completedSessions: 5,
      streakCount: 1,
      bestStreak: 2,
      lastStreakDate: "2026-10-30",
      lastMonthlyReviewAt: null,
    },
    progress: [
      {
        wordId: "w1",
        status: "learning",
        strength: 0.4,
        nextReviewAt: NOW + DAY,
        correctCount: 1,
        wrongCount: 0,
        firstSeenAt: NOW,
        lastSeenAt: NOW,
        masteryXpAwarded: false,
      },
    ],
    introductions: [],
    metrics: {
      [METRIC_NAMES.sessionCompleted]: 1,
      [METRIC_NAMES.xpEarned]: 7,
    },
    challenge: {
      correctCount: 2,
      incorrectCount: 1,
      durationSeconds: 60,
      startedAt: NOW - 60_000,
    },
  }
}

function issues(change: (value: ServerChallengePayload) => void) {
  const value = payload()
  change(value)
  return validateServerChallengePayload(value, NOW)
}

describe("validateServerChallengePayload", () => {
  it("accepts a complete challenge payload", () => {
    expect(validateServerChallengePayload(payload(), NOW)).toEqual([])
    expect(validateServerSessionPayload(payload(), NOW)).not.toContain(
      "session-kind-invalid",
    )
  })

  it("requires the challenge session kind", () => {
    expect(issues((p) => (p.session.kind = "daily"))).toContain(
      "challenge-kind-invalid",
    )
  })

  it("requires a challenge block", () => {
    const value = payload() as unknown as Record<string, unknown>
    delete value.challenge

    expect(validateServerChallengePayload(value, NOW)).toContain(
      "challenge-invalid",
    )
  })

  it("refuses negative or non-integer counts and durations", () => {
    expect(issues((p) => (p.challenge.correctCount = -1))).toContain(
      "challenge-invalid",
    )
    expect(issues((p) => (p.challenge.incorrectCount = 1.5))).toContain(
      "challenge-invalid",
    )
    expect(issues((p) => (p.challenge.durationSeconds = -1))).toContain(
      "challenge-invalid",
    )
  })

  it("requires a clock-window start that is not after the finish", () => {
    expect(issues((p) => (p.challenge.startedAt = NOW - 2 * DAY))).toContain(
      "clock-out-of-range",
    )
    expect(issues((p) => (p.challenge.startedAt = NOW + HOUR))).toContain(
      "challenge-invalid",
    )
  })

  it("accepts a zero-answer history-only payload", () => {
    expect(
      issues((p) => {
        p.progress = []
        p.session.xpEarned = 0
        p.metrics = {}
        p.challenge.correctCount = 0
        p.challenge.incorrectCount = 0
      }),
    ).toEqual([])
  })

  it("allows up to 200 progress rows and rejects 201", () => {
    const rows = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...payload().progress[0]!,
        wordId: `w-${index + 1}`,
      }))

    expect(issues((p) => (p.progress = rows(200)))).not.toContain(
      "progress-too-many",
    )
    expect(issues((p) => (p.progress = rows(201)))).toContain(
      "progress-too-many",
    )
  })
})
