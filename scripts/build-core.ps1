param(
  [ValidateSet("Debug","Release")]
  [string]$Configuration = "Debug"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$coreDir = Join-Path $repoRoot "core"
if (-not (Test-Path $coreDir)) { throw "Missing core/. Run scaffolding that copies codex-rs into core/ first." }

Push-Location $coreDir
try {
  if ($Configuration -eq "Release") {
    cargo build --release -p codex-cli --bin codex
    $bin = Join-Path $coreDir "target\\release\\codex.exe"
  } else {
    cargo build -p codex-cli --bin codex
    $bin = Join-Path $coreDir "target\\debug\\codex.exe"
  }
} finally {
  Pop-Location
}

if (-not (Test-Path $bin)) { throw "Expected codex binary not found: $bin" }

$outDir = Join-Path $repoRoot "artifacts\\bin"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
Copy-Item -Force $bin (Join-Path $outDir "codex.exe")

Write-Host "Built: $bin"
Write-Host "Copied to: $outDir\\codex.exe"

