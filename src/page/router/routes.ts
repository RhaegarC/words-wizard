/**
 * The route table from PRD Appendix A.2. Every route is a hash fragment, so the
 * parser is pure and needs no server rewrite. Adding a route here without adding
 * it to `Route` — or vice versa — is a compile error.
 */
import type { MessageKey } from "../i18n/messages"

export type WordsTab = "collection" | "wordbook"

export type ShopTab = "shop" | "warehouse"

export const SHOP_TABS: readonly ShopTab[] = ["shop", "warehouse"]

export function isShopTab(value: string | null): value is ShopTab {
  return value !== null && (SHOP_TABS as readonly string[]).includes(value)
}

export type ShopRoute = {
  id: "shop"
  tab: ShopTab
}

export type SettingsTab =
  | "user"
  | "dictations"
  | "challenges"
  | "badges"
  | "about"

export const SETTINGS_TABS: readonly SettingsTab[] = [
  "user",
  "dictations",
  "challenges",
  "badges",
  "about",
]

export function isSettingsTab(value: string | null): value is SettingsTab {
  return value !== null && (SETTINGS_TABS as readonly string[]).includes(value)
}

export type SettingsRoute = {
  id: "settings"
  tab: SettingsTab
}

export type WordsRoute = {
  id: "words"
  tab: WordsTab
}

export type WordDetailRoute = {
  id: "word-detail"
  wordId: string
  /** The tab the child opened the word from; back returns there. */
  tab?: WordsTab
}

/** The topic picker can be reached from Settings, where back returns there. */
export type TopicsRoute = {
  id: "topics"
  from?: "settings"
}

export type Route =
  | { id: "home" }
  | TopicsRoute
  | { id: "session" }
  | { id: "session-intro" }
  | { id: "session-exercise" }
  | { id: "session-summary" }
  | { id: "session-hub" }
  | { id: "session-free" }
  | { id: "session-free-exercise" }
  | { id: "session-free-summary" }
  | { id: "session-exam" }
  | { id: "session-exam-part"; index: number }
  | { id: "session-exam-summary" }
  | { id: "session-dictation" }
  | { id: "session-dictation-run" }
  | { id: "session-dictation-summary" }
  | { id: "dictation-detail"; dictationId: string }
  | { id: "session-challenge" }
  | { id: "session-challenge-run" }
  | { id: "session-challenge-summary" }
  | SettingsRoute
  | ShopRoute
  | WordsRoute
  | WordDetailRoute
  | { id: "character" }
  | { id: "review" }
  | { id: "review-exercise" }
  | { id: "review-summary" }
  | { id: "create" }
  | { id: "install" }
  | { id: "signin" }

export type RouteId = Route["id"]

/** One canonical route per screen, used by tests and the dev route table. */
export const ROUTE_SAMPLES: readonly Route[] = [
  { id: "home" },
  { id: "topics" },
  { id: "topics", from: "settings" },
  { id: "session" },
  { id: "session-intro" },
  { id: "session-exercise" },
  { id: "session-summary" },
  { id: "session-hub" },
  { id: "session-free" },
  { id: "session-free-exercise" },
  { id: "session-free-summary" },
  { id: "session-exam" },
  { id: "session-exam-part", index: 0 },
  { id: "session-exam-summary" },
  { id: "session-dictation" },
  { id: "session-dictation-run" },
  { id: "session-dictation-summary" },
  { id: "dictation-detail", dictationId: "dictation-1" },
  { id: "session-challenge" },
  { id: "session-challenge-run" },
  { id: "session-challenge-summary" },
  { id: "words", tab: "collection" },
  { id: "words", tab: "wordbook" },
  { id: "word-detail", wordId: "w-build" },
  { id: "character" },
  { id: "review" },
  { id: "review-exercise" },
  { id: "review-summary" },
  { id: "settings", tab: "user" },
  { id: "settings", tab: "dictations" },
  { id: "settings", tab: "challenges" },
  { id: "settings", tab: "badges" },
  { id: "settings", tab: "about" },
  { id: "shop", tab: "shop" },
  { id: "shop", tab: "warehouse" },
  { id: "create" },
  { id: "install" },
  { id: "signin" },
]

const SIMPLE_HASHES: Record<
  Exclude<
    RouteId,
    | "words"
    | "word-detail"
    | "session-exam-part"
    | "dictation-detail"
    | "settings"
    | "shop"
  >,
  string
> = {
  home: "#/home",
  topics: "#/topics",
  session: "#/session",
  "session-intro": "#/session/intro",
  "session-exercise": "#/session/exercise",
  "session-summary": "#/session/summary",
  "session-hub": "#/session/hub",
  "session-free": "#/session/free",
  "session-free-exercise": "#/session/free/exercise",
  "session-free-summary": "#/session/free/summary",
  "session-exam": "#/session/exam",
  "session-exam-summary": "#/session/exam/summary",
  "session-dictation": "#/session/dictation",
  "session-dictation-run": "#/session/dictation/run",
  "session-dictation-summary": "#/session/dictation/summary",
  "session-challenge": "#/session/challenge",
  "session-challenge-run": "#/session/challenge/run",
  "session-challenge-summary": "#/session/challenge/summary",
  character: "#/character",
  review: "#/review",
  "review-exercise": "#/review/exercise",
  "review-summary": "#/review/summary",
  create: "#/create",
  install: "#/install",
  signin: "#/signin",
}

const TITLE_KEYS: Record<Exclude<RouteId, "words">, MessageKey> = {
  home: "common.screen.home",
  topics: "common.screen.topics",
  session: "common.screen.session",
  "session-intro": "common.screen.sessionIntro",
  "session-exercise": "common.screen.sessionExercise",
  "session-summary": "common.screen.sessionSummary",
  "session-hub": "common.screen.sessionHub",
  "session-free": "common.screen.sessionFree",
  "session-free-exercise": "common.screen.sessionFree",
  "session-free-summary": "common.screen.sessionFree",
  "session-exam": "common.screen.sessionExam",
  "session-exam-part": "common.screen.sessionExam",
  "session-exam-summary": "common.screen.sessionExamSummary",
  "session-dictation": "common.screen.dictation",
  "session-dictation-run": "common.screen.dictation",
  "session-dictation-summary": "common.screen.dictation",
  "dictation-detail": "common.screen.dictations",
  "session-challenge": "common.screen.challenge",
  "session-challenge-run": "common.screen.challenge",
  "session-challenge-summary": "common.screen.challenge",
  "word-detail": "common.screen.wordDetail",
  character: "common.screen.character",
  review: "common.screen.review",
  "review-exercise": "common.screen.review",
  "review-summary": "common.screen.reviewSummary",
  settings: "common.screen.settings",
  shop: "common.screen.shop",
  create: "common.screen.create",
  install: "common.screen.install",
  signin: "common.screen.signin",
}

export function buildHash(route: Route): string {
  if (route.id === "words") {
    return `#/words?tab=${route.tab}`
  }

  if (route.id === "word-detail") {
    const base = `#/words/${encodeURIComponent(route.wordId)}`

    return route.tab === undefined ? base : `${base}?tab=${route.tab}`
  }

  if (route.id === "settings") {
    return `#/settings?tab=${route.tab}`
  }

  if (route.id === "shop") {
    return `#/shop?tab=${route.tab}`
  }

  if (route.id === "topics") {
    return route.from === "settings"
      ? "#/topics?from=settings"
      : SIMPLE_HASHES.topics
  }

  if (route.id === "session-exam-part") {
    return `#/session/exam/part/${route.index}`
  }

  if (route.id === "dictation-detail") {
    return `#/dictations/${encodeURIComponent(route.dictationId)}`
  }

  return SIMPLE_HASHES[route.id]
}

/**
 * Return the route a hash names, or `null` when it names nothing supported.
 * Unknown hashes are resolved by the boot guard, never thrown on.
 */
export function parseHash(hash: string): Route | null {
  const split = splitHash(hash)

  if (!split) {
    return null
  }

  const segments = split.path.slice(1).split("/")

  switch (segments[0]) {
    case "home":
      return onlyOneSegment(segments) ? { id: "home" } : null
    case "topics": {
      if (!onlyOneSegment(segments)) {
        return null
      }

      const from = new URLSearchParams(split.query).get("from")

      return from === "settings"
        ? { id: "topics", from: "settings" }
        : { id: "topics" }
    }
    case "character":
      return onlyOneSegment(segments) ? { id: "character" } : null
    case "review":
      if (onlyOneSegment(segments)) {
        return { id: "review" }
      }

      if (segments.length !== 2) {
        return null
      }

      switch (segments[1]) {
        case "exercise":
          return { id: "review-exercise" }
        case "summary":
          return { id: "review-summary" }
        default:
          return null
      }
    case "settings": {
      if (!onlyOneSegment(segments)) return null

      const rawTab = new URLSearchParams(split.query).get("tab")

      return {
        id: "settings",
        tab: isSettingsTab(rawTab) ? rawTab : "user",
      }
    }
    case "badges":
      return onlyOneSegment(segments)
        ? { id: "settings", tab: "badges" }
        : null
    case "shop": {
      if (!onlyOneSegment(segments)) return null
      const rawTab = new URLSearchParams(split.query).get("tab")
      return { id: "shop", tab: isShopTab(rawTab) ? rawTab : "shop" }
    }
    case "create":
      return onlyOneSegment(segments) ? { id: "create" } : null
    case "install":
      return onlyOneSegment(segments) ? { id: "install" } : null
    case "signin":
      return onlyOneSegment(segments) ? { id: "signin" } : null
    case "session":
      return parseSession(segments)
    case "words":
      return parseWords(segments, split.query)
    case "dictations":
      if (onlyOneSegment(segments)) {
        return { id: "settings", tab: "dictations" }
      }
      if (segments.length !== 2 || segments[1] === "") return null

      return { id: "dictation-detail", dictationId: segments[1] }
    case "challenges":
      return onlyOneSegment(segments)
        ? { id: "settings", tab: "challenges" }
        : null
    default:
      return null
  }
}

export function titleKeyFor(route: Route): MessageKey {
  if (route.id === "words") {
    return route.tab === "collection"
      ? "words.collectionTitle"
      : "words.wordBookTitle"
  }

  return TITLE_KEYS[route.id]
}

/** The screen a back affordance returns to, or `null` when there is none. */
export function parentOf(route: Route): Route | null {
  switch (route.id) {
    case "home":
    case "create":
    case "signin":
      return null
    case "word-detail":
      return { id: "words", tab: route.tab ?? "collection" }
    case "session-intro":
    case "session-exercise":
      return { id: "session" }
    case "session-hub":
      return { id: "home" }
    case "session-dictation":
      return { id: "session-hub" }
    case "session-dictation-run":
    case "session-dictation-summary":
      return { id: "session-dictation" }
    case "session-challenge":
      return { id: "session-hub" }
    case "session-challenge-run":
    case "session-challenge-summary":
      return { id: "session-challenge" }
    case "session-exam":
      return { id: "session-hub" }
    case "session-exam-part":
    case "session-exam-summary":
      return { id: "session-exam" }
    case "session-free":
      return { id: "session-hub" }
    case "session-free-exercise":
    case "session-free-summary":
      return { id: "session-free" }
    case "dictation-detail":
      return { id: "settings", tab: "dictations" }
    case "review-exercise":
      return { id: "review" }
    case "topics":
      return route.from === "settings"
        ? { id: "settings", tab: "user" }
        : { id: "home" }
    case "session":
    case "session-summary":
    case "words":
    case "character":
    case "review":
      return { id: "settings", tab: "user" }
    case "shop":
      return { id: "home" }
    case "review-summary":
    case "settings":
    case "install":
      return { id: "home" }
  }
}

type SplitHash = {
  path: string
  query: string
}

function splitHash(hash: string): SplitHash | null {
  if (!hash.startsWith("#")) {
    return null
  }

  const raw = hash.slice(1)

  if (raw === "" || raw === "/") {
    return null
  }

  const queryStart = raw.indexOf("?")
  const rawPath = queryStart === -1 ? raw : raw.slice(0, queryStart)
  const query = queryStart === -1 ? "" : raw.slice(queryStart + 1)

  if (!rawPath.startsWith("/")) {
    return null
  }

  const path =
    rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath

  return { path, query }
}

function onlyOneSegment(segments: string[]): boolean {
  return segments.length === 1
}

function parseSession(segments: string[]): Route | null {
  if (segments.length === 1) {
    return { id: "session" }
  }

  if (segments.length === 2) {
    switch (segments[1]) {
      case "hub":
        return { id: "session-hub" }
      case "free":
        return { id: "session-free" }
      case "intro":
        return { id: "session-intro" }
      case "exercise":
        return { id: "session-exercise" }
      case "summary":
        return { id: "session-summary" }
      case "dictation":
        return { id: "session-dictation" }
      case "challenge":
        return { id: "session-challenge" }
    }
  }

  if (segments.length === 3 && segments[1] === "challenge") {
    switch (segments[2]) {
      case "run":
        return { id: "session-challenge-run" }
      case "summary":
        return { id: "session-challenge-summary" }
    }
  }

  if (segments.length === 3 && segments[1] === "dictation") {
    switch (segments[2]) {
      case "run":
        return { id: "session-dictation-run" }
      case "summary":
        return { id: "session-dictation-summary" }
    }
  }

  if (segments[1] === "free" && segments.length === 3) {
    switch (segments[2]) {
      case "exercise":
        return { id: "session-free-exercise" }
      case "summary":
        return { id: "session-free-summary" }
      default:
        return null
    }
  }

  if (segments[1] === "exam") {
    if (segments.length === 2) {
      return { id: "session-exam" }
    }

    if (segments.length === 3 && segments[2] === "summary") {
      return { id: "session-exam-summary" }
    }

    if (segments.length === 4 && segments[2] === "part") {
      if (!/^\d+$/.test(segments[3])) {
        return null
      }

      const index = Number(segments[3])

      return Number.isSafeInteger(index) && index >= 0
        ? { id: "session-exam-part", index }
        : null
    }
  }

  return null
}

function parseWords(segments: string[], query: string): Route | null {
  if (segments.length === 1) {
    const tab = parseTab(query)
    return tab ? { id: "words", tab } : null
  }

  if (segments.length !== 2) {
    return null
  }

  let wordId: string

  try {
    wordId = decodeURIComponent(segments[1])
  } catch {
    return null
  }

  if (wordId.trim() === "") {
    return null
  }

  const tab = parseDetailTab(query)

  if (tab === null) {
    return null
  }

  return tab === undefined
    ? { id: "word-detail", wordId }
    : { id: "word-detail", wordId, tab }
}

/** A detail route has no tab unless the hash names one, unlike `#/words`. */
function parseDetailTab(query: string): WordsTab | undefined | null {
  const tab = new URLSearchParams(query).get("tab")

  if (tab === null) {
    return undefined
  }

  return tab === "collection" || tab === "wordbook" ? tab : null
}

function parseTab(query: string): WordsTab | null {
  const tab = new URLSearchParams(query).get("tab")

  if (tab === null) {
    return "collection"
  }

  return tab === "collection" || tab === "wordbook" ? tab : null
}
