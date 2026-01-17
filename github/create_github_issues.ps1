<#
PowerShell helper to create GitHub issues and a Project board for Phase 1.
Prerequisites:
- Install the GitHub CLI (gh) and authenticate: gh auth login
- Ensure this repository exists on GitHub and you have push/admin rights
- Edit the $Repo variable below to match "owner/repo" if needed
Run from repository root: .\github\create_github_issues.ps1
#>

param(
    [string]$Repo = "OWNER/REPO"  # Change to your GitHub repo (e.g. justin/RoboMill)
)

$issuesPath = Join-Path $PSScriptRoot "phase1_issues.json"
if (-not (Test-Path $issuesPath)) { Write-Error "Issues file not found: $issuesPath"; exit 1 }

try {
    $issues = Get-Content $issuesPath -Raw | ConvertFrom-Json
} catch {
    Write-Error "Failed to parse JSON: $_"; exit 1
}

Write-Host "Using repo: $Repo"

# Create some common labels if they don't exist
$labels = @("phase1","week0","week1","week2","week3","week4","week5","env","research","learning","scaffold","skeleton","viewport","art","assets","materials","ui","feature")
foreach ($label in $labels) {
    gh label create $label --color FFE0A3 --description "Phase 1 label: $label" --repo $Repo 2>$null | Out-Null
}

# Create a project board (classic) for Phase 1
try {
    gh project create "RoboMill Phase 1" --body "Project board for RoboMill Phase 1 tasks" --repo $Repo
} catch {
    Write-Warning "Project creation may have failed or already exists: $_"
}

# Create issues
foreach ($issue in $issues) {
    $title = $issue.title
    $body = $issue.body
    $labels = $issue.labels -join ","
    Write-Host "Creating issue: $title"
    gh issue create --repo $Repo --title $title --body $body --label $labels
}

Write-Host "Done. Review the repository on GitHub and move issues into the project columns as needed."
