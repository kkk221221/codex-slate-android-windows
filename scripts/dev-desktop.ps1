Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$desktop = Join-Path $repoRoot "desktop"
if (-not (Test-Path $desktop)) { throw "Missing desktop/" }

# Ensure backend binary exists for desktop to spawn.
$codex = Join-Path $repoRoot "artifacts\\bin\\codex.exe"
if (-not (Test-Path $codex)) {
  Write-Host "Backend not built; building Debug codex.exe..." -ForegroundColor Cyan
  & (Join-Path $repoRoot "scripts\\build-core.ps1") -Configuration Debug
}

Push-Location $desktop
try {
  $env:CODEX_CLI_PATH = $codex
  pnpm dev
} finally {
  Pop-Location
}

