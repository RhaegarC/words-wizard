import { slugify } from "./adminWrite"
import type { StageId } from "./types"
import { STAGE_IDS } from "./types"
import type { Locale } from "./types"

/**
 * Feature 73 — the admin-managed buddy catalogue domain shared by the Worker
 * and the portal. Pure types, validation and catalogue helpers only.
 */

export const BUDDY_NAME_MAX = 40
export const BUDDY_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
export const DEFAULT_BUDDY_COLOR = "#7059dc"
export const DEFAULT_BUDDY_PALE = "#eeeafd"

export interface AdminBuddy {
  id: string
  name: string
  nameZh: string
  color: string
  pale: string
  sortOrder: number
  archivedAt: number | null
  stages: Partial<Record<StageId, string>>
}

export interface BuddyCreateInput {
  name: string
  nameZh: string
  color: string
  pale: string
}

export type BuddyPatchInput = Partial<BuddyCreateInput>

export interface BuddyOrderPayload {
  ids: string[]
}

export type BuddyInputIssue =
  | "invalid-payload"
  | "unknown-field"
  | "missing-field"
  | "too-long"
  | "invalid-color"
  | "empty-patch"
  | "invalid-ids"

export type ParsedBuddy<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly BuddyInputIssue[] }

const CREATE_FIELDS = new Set(["name", "nameZh", "color", "pale"])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function addUnknownFields(
  body: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  issues: BuddyInputIssue[],
): void {
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) issues.push("unknown-field")
  }
}

function nameField(
  body: Record<string, unknown>,
  key: "name" | "nameZh",
  issues: BuddyInputIssue[],
): string | undefined {
  const raw = body[key]
  if (typeof raw !== "string" || raw.trim() === "") {
    issues.push("missing-field")
    return undefined
  }

  const value = raw.trim()
  if ([...value].length > BUDDY_NAME_MAX) {
    issues.push("too-long")
    return undefined
  }

  return value
}

export function isValidBuddyColor(value: string): boolean {
  return BUDDY_COLOR_PATTERN.test(value)
}

function colorField(
  body: Record<string, unknown>,
  key: "color" | "pale",
  issues: BuddyInputIssue[],
): string | undefined {
  const raw = body[key]
  if (typeof raw !== "string" || !isValidBuddyColor(raw.trim())) {
    issues.push("invalid-color")
    return undefined
  }

  return raw.trim()
}

export function parseBuddyCreate(body: unknown): ParsedBuddy<BuddyCreateInput> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }

  const issues: BuddyInputIssue[] = []
  addUnknownFields(body, CREATE_FIELDS, issues)
  const name = nameField(body, "name", issues)
  const nameZh = nameField(body, "nameZh", issues)
  const color = colorField(body, "color", issues)
  const pale = colorField(body, "pale", issues)

  if (issues.length > 0) return { ok: false, issues }
  return {
    ok: true,
    value: { name: name!, nameZh: nameZh!, color: color!, pale: pale! },
  }
}

export function parseBuddyPatch(body: unknown): ParsedBuddy<BuddyPatchInput> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }
  if (Object.keys(body).length === 0) {
    return { ok: false, issues: ["empty-patch"] }
  }

  const issues: BuddyInputIssue[] = []
  addUnknownFields(body, CREATE_FIELDS, issues)
  const value: BuddyPatchInput = {}

  if ("name" in body) {
    const parsed = nameField(body, "name", issues)
    if (parsed !== undefined) value.name = parsed
  }
  if ("nameZh" in body) {
    const parsed = nameField(body, "nameZh", issues)
    if (parsed !== undefined) value.nameZh = parsed
  }
  if ("color" in body) {
    const parsed = colorField(body, "color", issues)
    if (parsed !== undefined) value.color = parsed
  }
  if ("pale" in body) {
    const parsed = colorField(body, "pale", issues)
    if (parsed !== undefined) value.pale = parsed
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value }
}

export function parseBuddyOrder(body: unknown): ParsedBuddy<BuddyOrderPayload> {
  if (!isRecord(body)) return { ok: false, issues: ["invalid-payload"] }

  const issues: BuddyInputIssue[] = []
  addUnknownFields(body, new Set(["ids"]), issues)
  const raw = body.ids

  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    raw.some((id) => typeof id !== "string" || id.trim() === "")
  ) {
    issues.push("invalid-ids")
  } else if (new Set(raw).size !== raw.length) {
    issues.push("invalid-ids")
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, value: { ids: raw as string[] } }
}

/** A stable slug id, then `-2`, `-3`, …; non-Latin names fall back to buddy-N. */
export function buddyIdFor(
  name: string,
  taken: ReadonlySet<string>,
): string {
  const base = slugify(name)

  if (base !== "") {
    const candidate = base
    if (!taken.has(candidate)) return candidate

    let suffix = 2
    while (taken.has(`${candidate}-${suffix}`)) suffix += 1
    return `${candidate}-${suffix}`
  }

  let number = 1
  while (taken.has(`buddy-${number}`)) number += 1
  return `buddy-${number}`
}

export function hasAllStages(
  stages: Partial<Record<StageId, string>>,
): boolean {
  return STAGE_IDS.every((stage) => {
    const file = stages[stage]
    return typeof file === "string" && file.trim() !== ""
  })
}

export function activeBuddies<T extends { archivedAt: number | null }>(
  list: readonly T[],
): T[] {
  return list.filter((entry) => entry.archivedAt === null)
}

/** The catalogue's localized name, falling back to the other language or id. */
export function buddyDisplayName(
  avatar: { id: string; name: string; nameZh: string },
  locale: Locale,
): string {
  const primary = (locale === "zh" ? avatar.nameZh : avatar.name).trim()
  if (primary !== "") return primary

  const other = (locale === "zh" ? avatar.name : avatar.nameZh).trim()
  if (other !== "") return other

  return avatar.id
}

export interface BuddyListResponse {
  contentVersion: string
  buddies: AdminBuddy[]
}

export interface BuddyReadResponse {
  contentVersion: string
  buddy: AdminBuddy
}

export interface BuddyWriteResponse {
  contentVersion: string
  warnings: import("./content/types").ContentIssue[]
  buddy?: AdminBuddy
  buddies?: AdminBuddy[]
}
