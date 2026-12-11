#!/usr/bin/env bash
set -euo pipefail

# Usage: ./delete-preview-deployment.sh <project-name> [parallelism]
project="${1:?usage: $0 <project-name> [parallelism]}"
parallel="${2:-5}"

if ! [[ "$parallel" =~ ^[1-9][0-9]*$ ]]; then
  echo "parallelism must be a positive integer, got '$parallel'" >&2
  exit 2
fi

list_deployments() {
  npx --no-install wrangler pages deployment list \
    --project-name "$project" --environment "$1" --json
}

# Node is already required by npx/wrangler; parsing with it avoids a jq install.
read_deployments='const rows = JSON.parse(require("node:fs").readFileSync(0, "utf8"));'

echo "Fetching the production deployment for $project ..."
prod_id=$(list_deployments production | node -e "
$read_deployments
const prod = rows.find((row) => row.Environment === 'Production');
if (prod) process.stdout.write(prod.Id);
")

if [ -z "$prod_id" ]; then
  echo "No production deployment found for '$project' - aborting." >&2
  echo "This script retains the production deployment; please confirm the project name and re-run." >&2
  exit 1
fi

echo "Production deployment: $prod_id. Deleting Preview deployments ..."

deleted=0
failed_ids=""

# Wrangler returns one page of at most 25 deployments and exposes no page
# flag. Deleting a page shifts the next page into view, so list and delete
# until the Preview list is empty. Failed ids are excluded from later pages
# and reported at the end; a page with no success stops instead of spinning.
while :; do
  previews=$(list_deployments preview)

  ids=$(printf '%s' "$previews" | FAILED_IDS="$failed_ids" node -e "
$read_deployments
const failed = new Set((process.env.FAILED_IDS ?? '').split(/\s+/).filter(Boolean));
for (const row of rows) {
  if (row.Environment === 'Preview' && !failed.has(row.Id)) console.log(row.Id);
}
")
  count=$(printf '%s\n' "$ids" | grep -c . || true)
  if [ "$count" -eq 0 ]; then
    break
  fi

  echo "Deleting $count preview deployment(s) ..."

  page_failed=$(printf '%s\n' "$ids" | xargs -P "$parallel" -I{} \
    sh -c 'npx --no-install wrangler pages deployment delete "$1" --project-name "$2" --force >/dev/null 2>&1 </dev/null || echo "$1"' _ {} "$project")

  failed_count=$(printf '%s\n' "$page_failed" | grep -c . || true)
  deleted=$((deleted + count - failed_count))

  if [ -n "$page_failed" ]; then
    failed_ids="$failed_ids
$page_failed"
  fi

  if [ "$failed_count" -eq "$count" ]; then
    break
  fi
done

if [ -n "$(printf '%s' "$failed_ids" | tr -d '[:space:]')" ]; then
  echo "The following deployments failed to delete:" >&2
  printf '%s\n' "$failed_ids" | grep . >&2
  exit 1
fi

echo "Done. Deleted $deleted preview deployments (production deployment retained)."
