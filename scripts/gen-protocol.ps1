Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$codex = Join-Path $repoRoot "artifacts\\bin\\codex.exe"
if (-not (Test-Path $codex)) {
  throw "Missing artifacts/bin/codex.exe. Run: scripts/build-core.ps1"
}

$outDir = Join-Path $repoRoot "desktop\\src\\protocol"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

& $codex app-server generate-ts --out $outDir
if ($LASTEXITCODE -ne 0) { throw "generate-ts failed with exit code $LASTEXITCODE" }

Write-Host "Generated TS protocol into: $outDir"

