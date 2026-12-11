# Cloudflare scripts

Two scripts delete every **preview** deployment of a Pages project. The
production deployment is always retained.

## Before you run

- **Wrangler must be installed** (`pnpm install` in `src/`) and authenticated
  against the Cloudflare account that owns the Pages project.
- **Node reads Wrangler's JSON**, so `jq` is not needed. Bash needs the usual
  GNU tools (`xargs`, `grep`).
- **The scripts are destructive.** A deleted preview deployment cannot be
  restored, and both scripts exit before deleting anything if no production
  deployment is found.
- Run the commands from this folder (`src/cloudflare`). `npx --no-install`
  resolves the package's Wrangler from the parent `src/`, and running from
  `src` with `cloudflare/...` works too.

The Pages projects in this repository are `words-wizard-user` (child app) and
`words-wizard-admin` (admin portal).

## Bash

1. Grant execution permission:
   ```bash
   chmod +x delete-preview-deployment.sh
   ```
2. Run the script with the project name. An optional second argument sets how
   many deletions run in parallel (default `5`):
   ```bash
   ./delete-preview-deployment.sh words-wizard-user
   ./delete-preview-deployment.sh words-wizard-admin 10
   ```

The second argument is parallelism, not a number of deployments to keep — every
preview deployment is deleted.

## PowerShell

```powershell
.\delete-preview-deployment.ps1 -ProjectName "words-wizard-user"
.\delete-preview-deployment.ps1 -ProjectName "words-wizard-admin"
```

The PowerShell script deletes one deployment at a time and has no parallelism
parameter. If script execution is blocked by policy, bypass it for this process
only, still from this folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\delete-preview-deployment.ps1 -ProjectName "words-wizard-user"
powershell -ExecutionPolicy Bypass -File .\delete-preview-deployment.ps1 -ProjectName "words-wizard-admin"
```

## What both scripts do

1. Fetch the production deployment with `--environment production` and abort
   if there is none.
2. Repeatedly list Preview deployments with `--environment preview`, delete
   them with `--force`, and list again until none remain. Wrangler returns at
   most 25 per call, so a single pass would miss the rest of a large project.
3. Only `Preview` is deleted. Production and any other environment value are
   retained.
4. Exit non-zero and print the ids that failed. A failed id is not retried, so
   a persistent failure cannot make the loop spin.
