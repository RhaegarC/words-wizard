# Bug 12 — Local avatars load from the production R2 domain

> Severity: Normal · Status: In review — [PR #221](https://github.com/RhaegarC/words-wizard/pull/221)
> Reported: 2026-12-22 · Feature: 26 (profile photo), local development

## Summary

When the child app or portal runs locally on `http://localhost`, a stored profile avatar renders as
`https://avatars.nioh.uk/avatars/<oid>/<uuid>.jpg` and fails with 404. The uploaded object exists
only in the local `AVATARS` R2 emulation; the browser asks the production R2 custom domain for it.
This is the local avatar half of the Bug 11 image-host family.

## Environment

- Local development: Worker on `http://localhost:8787`, child app on `http://localhost:8443`
  and/or portal on `http://localhost:8444`
- Local `.env` carrying the production value `VITE_AVATAR_BASE_URL=https://avatars.nioh.uk`
- Local D1 and emulated R2 (`src/worker/.wrangler/state/`)
- Chromium

## Steps to reproduce

1. Start the local Worker and child app with a local `.env` that includes
   `VITE_AVATAR_BASE_URL=https://avatars.nioh.uk`.
2. Upload a profile photo; the key is stored in the local `AVATARS` bucket.
3. Inspect the avatar `<img src>` on Home/Profile/My Buddy or in the portal.

## Expected

On localhost the avatar URL uses the local API route, for example
`http://localhost:8787/v1/avatars/avatars/<oid>/<uuid>.jpg`, and the image loads in both apps.

## Actual

The avatar URL is `https://avatars.nioh.uk/avatars/<oid>/<uuid>.jpg`; the production bucket does
not contain the locally uploaded object, so the image returns 404.

## Triage

- Security: none. No data is exposed; only a wrong avatar host is used in local development.
- Severity: **Normal** — local profile photos are broken, production is unaffected.
- Fix branch `fix/local-image-origin` off `develop` (same local-image-host PR as Bug 11).

## Root cause

`readAuthConfig` trusted `VITE_AVATAR_BASE_URL` unconditionally. Production sets it to the R2
custom domain `https://avatars.nioh.uk`, and a local `.env` copied from those values points local
avatar keys at the production bucket even though the page is running on a loopback origin and the
Worker serves locally uploaded objects at `<VITE_API_BASE_URL>/v1/avatars/...`.

## Fix

- `src/page/auth/config.ts`: on loopback origins (`localhost`, `*.localhost`, `127.0.0.1`, `::1`),
  ignore `VITE_AVATAR_BASE_URL` and build `avatarBaseUrl` as `<VITE_API_BASE_URL>/v1/avatars`.
  Non-local origins keep using the configured production avatar domain.
- `.env.example` and `docs/develop/page.md`: document that local/loopback ignores the production
  avatar base and uses the API route (which works against both local and remote APIs).

## Verification

- Unit test in `src/page/test/auth/config.test.ts` covers `localhost`, `127.0.0.1` and `[::1]`
  with `VITE_AVATAR_BASE_URL=https://avatars.nioh.uk`, asserting the API route is used, while the
  existing production-origin test still uses the configured avatar domain.
- `cd src && pnpm exec vitest run page/test/auth/config.test.ts page/test/scripts` and
  `pnpm typecheck` pass.
- Local check after restarting `pnpm dev` (Vite reads `.env` at startup): an uploaded avatar
  loads from `http://localhost:8787/v1/avatars/...`.
