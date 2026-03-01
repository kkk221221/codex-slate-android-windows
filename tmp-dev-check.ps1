$env:PATH = "C:\Users\kkk\AppData\Local\Microsoft\WinGet\Packages\pnpm.pnpm_Microsoft.Winget.Source_8wekyb3d8bbwe;C:\Users\kkk\.cargo\bin;" + $env:PATH
Set-Location D:\github\codex\codex-full
$stdout = Join-Path $PWD 'dev-check.out.log'
$stderr = Join-Path $PWD 'dev-check.err.log'
if (Test-Path $stdout) { Remove-Item $stdout -Force }
if (Test-Path $stderr) { Remove-Item $stderr -Force }
$proc = Start-Process powershell -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','.\scripts\dev-desktop.ps1') -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
Start-Sleep -Seconds 25
$appServer = Get-CimInstance Win32_Process | Where-Object { $_.Name -ieq 'codex.exe' -and $_.CommandLine -match 'app-server' } | Select-Object ProcessId,CommandLine
$electron = Get-CimInstance Win32_Process | Where-Object { $_.Name -ieq 'electron.exe' } | Select-Object -First 5 ProcessId,CommandLine
Write-Output 'APP_SERVER_PROCESSES:'
$appServer | Format-List | Out-String | Write-Output
Write-Output 'ELECTRON_PROCESSES:'
$electron | Format-List | Out-String | Write-Output
if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force }
# cleanup likely child codex/electron/node from this run
Get-CimInstance Win32_Process | Where-Object { ($_.Name -ieq 'codex.exe' -and $_.CommandLine -match 'app-server') -or ($_.Name -ieq 'electron.exe' -and $_.CommandLine -match 'codex-full') -or ($_.Name -ieq 'node.exe' -and $_.CommandLine -match 'codex-full\\desktop') } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
