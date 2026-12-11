#!/usr/bin/env bash
set -euo pipefail

# Usage: ./delete-preview-deployment.sh <project-name> [parallelism]
project="${1:?usage: $0 <project-name> [parallelism]}"
parallel="${2:-5}"

if ! [[ "$parallel" =~ ^[1-9][0-9]*$ ]]; then
  echo "parallelism must be a positive integer, got '$parallel'" >&2
  exit 2
fi

# Get all deployments (JSON format)
echo "Fetching deployments for project: $project ..."
deployments=$(npx --no-install wrangler pages deployment list \
  --project-name "$project" --json)

# Node is already required by npx/wrangler; parsing with it avoids a jq install.
read_deployments='const rows = JSON.parse(require("node:fs").readFileSync(0, "utf8"));'

# Find production deployment ID (keep it, do not delete)
prod_id=$(printf '%s' "$deployments" | node -e "
$read_deployments
const prod = rows.find((row) => row.Environment === \"Production\");
if (prod) process.stdout.write(prod.Id);
")

if [ -z "$prod_id" ]; then
  echo "No production deployment found for '$project' - aborting." >&2
  echo "This script retains the production deployment; please confirm the project name and re-run." >&2
  exit 1
fi

# Extract Preview deployment IDs. Anything that is not explicitly Preview is
# retained, so a new environment value can never be deleted by accident.
to_delete=$(printf '%s' "$deployments" | node -e "
$read_deployments
for (const row of rows) {
  if (row.Environment === \"Preview\") console.log(row.Id);
}
")
count=$(printf '%s\n' "$to_delete" | grep -c . || true)

if [ "$count" -eq 0 ]; then
  echo "No preview deployments to delete. Production: $prod_id"
  exit 0
fi

echo "Production deployment: $prod_id. Preparing to delete $count preview deployments..."

# Delete in parallel, collect failed IDs
failed=$(printf '%s\n' "$to_delete" | xargs -P "$parallel" -I{} \
  sh -c 'npx --no-install wrangler pages deployment delete "$1" --project-name "$2" --force >/dev/null 2>&1 </dev/null || echo "$1"' _ {} "$project")

if [ -n "$failed" ]; then
  echo "The following deployments failed to delete:" >&2
  printf '%s\n' "$failed" >&2
  exit 1
fi

echo "Done. Deleted $count preview deployments (production deployment retained)."