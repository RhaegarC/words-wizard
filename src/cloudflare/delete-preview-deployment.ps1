param(
    [Parameter(Mandatory = $true)]
    [string]$ProjectName
)

$ErrorActionPreference = "Stop"

function Get-Deployments([string]$Environment) {
    $raw = npx --no-install wrangler pages deployment list --project-name $ProjectName --environment $Environment --json
    if ($LASTEXITCODE -ne 0) {
        [Console]::Error.WriteLine("Failed to list $Environment deployments for '$ProjectName'.")
        exit 1
    }

    # Assign first: returning an inline pipeline of ConvertFrom-Json emits the
    # JSON array as one object, which would make .Count report 1.
    $rows = $raw | ConvertFrom-Json
    return $rows
}

Write-Host "Fetching the production deployment for $ProjectName ..."
$production = @(Get-Deployments "production") |
    Where-Object { $_.Environment -eq "Production" } |
    Select-Object -First 1
if (-not $production) {
    [Console]::Error.WriteLine("No production deployment found for '$ProjectName' - aborting.")
    [Console]::Error.WriteLine("This script retains the production deployment; please confirm the project name and re-run.")
    exit 1
}

$prodId = $production.Id
Write-Host "Production deployment (retained): $prodId"

$deleted = 0
$failed = @()

# Wrangler returns one page of at most 25 deployments and exposes no page
# flag. Deleting a page shifts the next page into view, so list and delete
# until the Preview list is empty. Failed ids are excluded from later pages
# and reported at the end; a page with no success stops instead of spinning.
while ($true) {
    $previews = @(
        Get-Deployments "preview" |
            Where-Object { $_.Environment -eq "Preview" -and $failed -notcontains $_.Id }
    )
    if ($previews.Count -eq 0) { break }

    $pageDeleted = 0
    $index = 0
    foreach ($d in $previews) {
        $index++
        $id = $d.Id
        Write-Host "[$index/$($previews.Count)] Deleting $id ..."

        $null | npx --no-install wrangler pages deployment delete $id --project-name $ProjectName --force 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "Failed to delete: $id"
            $failed += $id
        } else {
            $pageDeleted++
            $deleted++
        }
    }

    if ($pageDeleted -eq 0) { break }
}

if ($failed.Count -gt 0) {
    Write-Warning "The following deployments failed to delete:"
    $failed | ForEach-Object { Write-Warning $_ }
    exit 1
}

Write-Host "Done. Deleted $deleted preview deployment(s), production deployment retained."
