$env:PATH = "C:\Users\kkk\AppData\Local\Microsoft\WinGet\Packages\pnpm.pnpm_Microsoft.Winget.Source_8wekyb3d8bbwe;C:\Users\kkk\.cargo\bin;" + $env:PATH
Set-Location D:\github\codex\codex-full
$out='dev-fix.out.log'
$err='dev-fix.err.log'
if (Test-Path $out) { Remove-Item $out -Force }
if (Test-Path $err) { Remove-Item $err -Force }
$p = Start-Process powershell -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','.\scripts\dev-desktop.ps1') -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
Start-Sleep -Seconds 40
$alive = -not $p.HasExited
$cacheErrors = @()
if (Test-Path $err) { $cacheErrors = Select-String -Path $err -Pattern 'Unable to create cache|Gpu Cache Creation failed|access denied|ERROR:cache_util_win' }
Write-Output "alive=$alive"
Write-Output "cacheErrorCount=$($cacheErrors.Count)"
Write-Output "--- OUT TAIL ---"
if (Test-Path $out) { Get-Content $out -Tail 30 }
Write-Output "--- ERR TAIL ---"
if (Test-Path $err) { Get-Content $err -Tail 30 }
