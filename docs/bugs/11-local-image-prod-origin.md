# Bug 11 — Locally uploaded images are stored with the production API origin

> Severity: Normal · Status: In review — [PR #221](https://github.com/RhaegarC/words-wizard/pull/221)
> Reported: 2026-12-22 · Feature: 31 (word images), 72 (shop card images), 73 (buddy stage images)

## Summary

When the Worker is started for local development with `pnpm worker:dev`, uploaded images are
recorded with the production API origin (`http://wordsapi.nioh.uk/v1/...`) instead of the local
Worker origin (`http://localhost:8787/v1/...`). The image is stored in the local R2 bucket, but the
page running on `http://localhost:8443` or `http://localhost:8444` tries to load it from the
production host, so every locally uploaded image shows a broken/loading image. This affects word
pictures, shop card images and buddy stage images (and badge images once feature 74 lands).

## Environment

- Local development: `pnpm worker:dev` (Worker on `http://localhost:8787`), `pnpm dev`
  (`http://localhost:8443`) and/or `pnpm dev:portal` (`http://localhost:8444`)
- Local D1 and emulated R2 (`src/worker/.wrangler/state/`)
- Chromium

## Steps to reproduce

1. Apply local migrations and start the Worker with `pnpm worker:dev`, plus the child app or portal.
2. Upload an image through a local admin route (for example a shop card image
   `POST /v1/admin/shop/items/<id>/image`).
3. Inspect the returned image URL or the stored row / API response.

## Expected

The stored image URL uses the local Worker origin, for example
`http://localhost:8787/v1/shop-images/card-example/<uuid>.png`, and the image loads in the local
child app and portal.

## Actual

The stored image URL uses the production route origin, for example
`http://wordsapi.nioh.uk/v1/shop-images/card-example/<uuid>.png`. The browser on localhost requests
the image from the production host, which does not have the local object, so the image fails to
load.

## Triage

- Security: none. No data is exposed; the only effect is a wrong host in locally stored image URLs.
- Severity: **Normal** — all local image upload flows are unusable until the URL is fixed, but
  production is unaffected.
- Fix branch `fix/local-image-origin` off `develop`.

## Root cause

The Worker builds every stored image URL from the request origin (`new URL(c.req.url).origin`).
`src/worker/wrangler.jsonc` declares the production custom-domain route
`wordsapi.nioh.uk`; unless it is disabled with `--infer-origin-from-routes false`, `wrangler dev`
rewrites `request.url` and the `Host` header to that route's origin in local mode. The host-tier
test harness already passed the flag, but the interactive `worker:dev` npm script did not, so
uploads made during local development saw the production origin.

## Fix

- `src/package.json`: `worker:dev` now runs
  `wrangler dev --config worker/wrangler.jsonc --infer-origin-from-routes false`, preserving the
  real local request origin (`http://localhost:8787`) and therefore storing local image URLs.
- `docs/develop/worker.md` / `docs/operations.md`: record that `pnpm worker:dev` includes the flag
  and direct `wrangler dev` invocations must pass `--infer-origin-from-routes false` too.
- Existing local rows created before this fix still contain the old production URL; re-upload the
  image or reset the local persistence directory (the bug only affects local state).

## Verification

- Regression test in `src/page/test/scripts/deployment-config.test.ts` asserts `worker:dev`
  passes `--infer-origin-from-routes false`; it fails against the old script and passes with the
  fix.
- `cd src && pnpm exec vitest run page/test/scripts/deployment-config.test.ts` and
  `pnpm typecheck` pass.
- Local check: start `pnpm worker:dev` and upload an image; the returned/stored URL begins with
  `http://localhost:8787/v1/...` and the image loads from the local child app.
