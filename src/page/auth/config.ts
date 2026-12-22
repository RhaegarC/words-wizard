/**
 * Build-time Entra configuration. A missing value stops boot with a named
 * error rather than rendering a sign-in button that cannot work.
 *
 * There is no client secret: this is a public browser application, and the
 * scope is the API's `access_as_user`.
 */

export const AUTH_ENV_KEYS = [
  "VITE_ENTRA_CLIENT_ID",
  "VITE_ENTRA_TENANT_ID",
  "VITE_ENTRA_SCOPE",
  "VITE_API_BASE_URL",
  "VITE_AVATAR_BASE_URL",
] as const

export type AuthEnvKey = typeof AUTH_ENV_KEYS[number]

export type AuthEnv = Partial<Record<AuthEnvKey, string | undefined>>

export interface AuthConfig {
  readonly clientId: string
  readonly tenantId: string
  readonly apiBaseUrl: string
  /** Where stored avatar keys are served from. */
  readonly avatarBaseUrl: string
  readonly authority: string
  readonly redirectUri: string
  readonly postLogoutRedirectUri: string
  readonly scopes: readonly string[]
}

export class AuthConfigError extends Error {
  constructor(readonly key: string, problem = "Missing or blank") {
    super(`${problem} configuration: ${key}`)
    this.name = "AuthConfigError"
  }
}

function isLoopbackOrigin(origin: string): boolean {
  let hostname: string
  try {
    hostname = new URL(origin).hostname.toLowerCase()
  } catch {
    return false
  }

  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  )
}

export function readAuthConfig(
  env: AuthEnv,
  origin: string,
): AuthConfig {
  const value = (key: AuthEnvKey): string => {
    const raw = env[key]?.trim()

    if (raw === undefined || raw === "") {
      throw new AuthConfigError(key)
    }

    return raw
  }

  const clientId = value("VITE_ENTRA_CLIENT_ID")
  const tenantId = value("VITE_ENTRA_TENANT_ID")
  const scope = value("VITE_ENTRA_SCOPE")
  const apiBaseUrl = value("VITE_API_BASE_URL").replace(/\/+$/, "")
  const redirectUri = `${origin.replace(/\/+$/, "")}/`

  // Optional: production sets the bucket's public domain; local reads the
  // same objects through the Worker's public route. A loopback page ignores
  // a configured production domain so a copied .env cannot point local avatar
  // keys at the production bucket (where the local object does not exist).
  const configuredAvatarBase = env.VITE_AVATAR_BASE_URL
    ?.trim()
    .replace(/\/+$/, "")
  const avatarBaseUrl =
    !isLoopbackOrigin(origin) && configuredAvatarBase
      ? configuredAvatarBase
      : `${apiBaseUrl}/v1/avatars`
  return {
    clientId,
    tenantId,
    apiBaseUrl,
    avatarBaseUrl,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    redirectUri,
    postLogoutRedirectUri: redirectUri,
    scopes: ["openid", "profile", scope],
  }
}

/** The app reads `import.meta.env`; tests pass their own object. */
export function authConfigFromEnv(
  env: AuthEnv = import.meta.env as AuthEnv,
): AuthConfig {
  return readAuthConfig(env, window.location.origin)
}
