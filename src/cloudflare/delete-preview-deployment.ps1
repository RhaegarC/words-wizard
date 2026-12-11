param(
    [Parameter(Mandatory = $true)]
    [string]$ProjectName
)

$ErrorActionPreference = "Stop"

# 1. Get all deployments
Write-Host "Fetching deployments for project: $ProjectName ..."
$rawJson = npx --no-install wrangler pages deployment list --project-name $ProjectName --json
if ($LASTEXITCODE -ne 0) { throw "Failed to list deployments." }

$deployments = $rawJson | ConvertFrom-Json

# 2. Find Production deployment (retain, do not delete)
$prod = $deployments | Where-Object { $_.Environment -eq "Production" } | Select-Object -First 1
if (-not $prod) {
    throw "No production deployment found for '$ProjectName'. Aborting to avoid accidental deletion of online version."
}
$prodId = $prod.Id
Write-Host "Production deployment (retained): $prodId"

# 3. Filter Preview deployments. The @() keeps .Count valid for a single row.
# Only an explicit Preview environment is deleted; anything else is retained.
$previews = @($deployments | Where-Object { $_.Environment -eq "Preview" })
if ($previews.Count -eq 0) {
    Write-Host "No preview deployments to delete."
    exit 0
}

Write-Host "Found $($previews.Count) preview deployment(s) to delete."

# 4. Loop to delete
$failed = @()
$index = 0
foreach ($d in $previews) {
    $index++
    $id = $d.Id
    Write-Host "[$index/$($previews.Count)] Deleting $id ..."

    # --force skips confirmation prompt and alias check; </dev/null equivalent in PowerShell is $null pipe
    $null | npx --no-install wrangler pages deployment delete $id --project-name $ProjectName --force 2>&1 | Out-Null

    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Failed to delete: $id"
        $failed += $id
    }
}

# 5. Summary
if ($failed.Count -gt 0) {
    Write-Warning "The following deployments failed to delete:"
    $failed | ForEach-Object { Write-Warning $_ }
    exit 1
} else {
    Write-Host "Done. Deleted $($previews.Count) preview deployment(s), production deployment retained."
}