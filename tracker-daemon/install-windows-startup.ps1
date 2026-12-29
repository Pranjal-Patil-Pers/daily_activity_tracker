# DayPulse Windows Auto-Start Installer
# Registers a background Scheduled Task so DayPulse tracks your Windows laptop on logon.
# Usage (PowerShell):
#   powershell -ExecutionPolicy Bypass -File .\tracker-daemon\install-windows-startup.ps1

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerJs = Join-Path $ScriptDir "src\server.js"
$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$VbsLauncher = Join-Path $ScriptDir "start-hidden.vbs"
$TaskName = "DayPulseTrackerDaemon"

if (-not (Test-Path $ServerJs)) {
  Write-Error "Could not find server.js at $ServerJs"
  exit 1
}

# Create a tiny VBScript wrapper so node.exe runs completely hidden (no console window)
$vbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "$ScriptDir"
WshShell.Run """$NodeExe"" ""$ServerJs""", 0, False
"@
Set-Content -Path $VbsLauncher -Value $vbsContent -Encoding ASCII

# Remove existing task and any running DayPulse node process if present
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
  Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like "*tracker-daemon*server.js*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

$Action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$VbsLauncher`"" -WorkingDirectory $ScriptDir
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Days 0) `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Description "DayPulse privacy-first local Windows activity & AFK tracker daemon (127.0.0.1:43210)" | Out-Null

Start-ScheduledTask -TaskName $TaskName

Write-Host ""
Write-Host "[DayPulse] Windows Tracker Daemon installed and started!" -ForegroundColor Green
Write-Host "Dashboard & API: http://127.0.0.1:43210" -ForegroundColor Cyan
Write-Host "To sync with your Mac & Pixel 10 Pro, open http://127.0.0.1:43210 and click Drive Sync (or configure Local Google Drive Mirror Path in Settings)."
