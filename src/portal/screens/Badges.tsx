import { useEffect, useState } from "react"

import type { AdminBadge } from "../../shared/badgeContent"
import {
  PageHeading,
  Panel,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from "./shared"
import type { ScreenProps } from "./types"

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  collection: "Collection",
  mastery: "Mastery",
  streak: "Streak",
  sessions: "Sessions",
  reviews: "Reviews",
  topics: "Topic trophies",
}

const CATEGORY_ORDER = [
  "collection",
  "mastery",
  "streak",
  "sessions",
  "reviews",
  "topics",
] as const

function BadgeMark({ badge }: { badge: AdminBadge }) {
  if (badge.imageUrl !== null) {
    return (
      <img
        src={badge.imageUrl}
        alt=""
        className="h-10 w-10 shrink-0 rounded-lg object-contain"
      />
    )
  }

  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--admin-purple-pale)] text-lg">
      {badge.tier === "trophy" ? "🏆" : "🏅"}
    </span>
  )
}

/** Feature 74: the fixed badge catalogue and its editable copy/image overrides. */
export function Badges({ snapshot, api, navigate, report }: ScreenProps) {
  const [badges, setBadges] = useState<readonly AdminBadge[] | null>(null)
  const [error, setError] = useState(false)
  const [version, setVersion] = useState(snapshot.contentVersion)

  function load(): void {
    setError(false)
    setBadges(null)
    void api
      .listBadges()
      .then((result) => {
        setBadges(result.badges)
        setVersion(result.contentVersion)
      })
      .catch((caught: unknown) => {
        report(caught)
        setError(true)
      })
  }

  useEffect(load, [api])

  const groups =
    badges === null
      ? []
      : CATEGORY_ORDER.map((category) => ({
          category,
          rows: badges.filter((badge) => badge.category === category),
        })).filter((group) => group.rows.length > 0)

  return (
    <>
      <PageHeading
        title="Badges"
        description="Customize badge names, descriptions and pictures. Thresholds and how badges are earned stay fixed."
      />

      {error ? (
        <Panel>
          <p className="text-sm font-bold">The badge catalogue could not be loaded.</p>
          <button
            type="button"
            className={`${SECONDARY_BUTTON} mt-4`}
            onClick={load}
          >
            Try again
          </button>
        </Panel>
      ) : badges === null ? (
        <p role="status" className="text-sm font-bold text-[var(--admin-muted)]">
          Loading badges…
        </p>
      ) : (
        <div className="grid gap-6">
          <p className="text-xs font-semibold text-[var(--admin-muted)]">
            Content version {version}. Badges are derived automatically and cannot be created, deleted or awarded manually.
          </p>
          {groups.map((group) => (
            <section key={group.category}>
              <h2 className="mb-3 text-sm font-extrabold text-[var(--admin-ink)]">
                {CATEGORY_LABELS[group.category] ?? group.category}
              </h2>
              <ol className="overflow-hidden rounded-[15px] border border-[var(--admin-line)] bg-white">
                {group.rows.map((badge) => (
                  <li
                    key={badge.id}
                    className="flex flex-wrap items-center gap-3 border-b border-[var(--admin-line)] px-4 py-3 last:border-0"
                  >
                    <BadgeMark badge={badge} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-extrabold text-[var(--admin-ink)]">
                        {badge.nameEn}
                        {badge.archivedTopic ? (
                          <span className="ml-2 rounded bg-[var(--admin-muted)]/15 px-1.5 py-0.5 text-[10px] font-black uppercase text-[var(--admin-muted)]">
                            Archived topic
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-[var(--admin-muted)]">
                        {badge.nameZh} · {badge.descriptionEn}
                      </p>
                      <p className="truncate text-[10px] text-[var(--admin-muted)]">
                        {badge.id}
                        {badge.tier !== "trophy" && badge.threshold !== null
                          ? ` · ${badge.threshold}`
                          : ""}
                        {badge.override !== null
                          ? " · custom override"
                          : " · defaults"}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={PRIMARY_BUTTON}
                      onClick={() =>
                        navigate({ screen: "badge", badgeId: badge.id })
                      }
                    >
                      Edit
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  )
}
