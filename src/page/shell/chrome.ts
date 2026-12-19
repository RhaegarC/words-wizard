import type { Route } from "../router/routes"

/**
 * Feature 58: routes whose shell top bar omits the avatar + display-name
 * chip. Home already omitted it (feature 56); the other four are the main
 * pages whose own content carries the page identity.
 */
const CHIP_HIDDEN_ROUTES: ReadonlySet<Route["id"]> = new Set<Route["id"]>([
  "home",
  "session-hub",
  "words",
  "character",
  "settings",
])

export function hidesProfileChip(routeId: Route["id"]): boolean {
  return CHIP_HIDDEN_ROUTES.has(routeId)
}
