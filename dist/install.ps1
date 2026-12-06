# QuChen-desk client installer
# Usage: right-click -> Run with PowerShell, or run in an elevated shell.
# ASCII only on purpose: PowerShell 5.1 parses .ps1 as ANSI and non-ASCII text breaks it.

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

# ===== server settings =====
$RENDEZVOUS = 'frp-any.com:19549'
$API_SERVER = 'http://frp-any.com:19549'
$PUBKEY     = 'DiTt+kxjc16UM7q+zTmnSfBCnsQLLCX5bX4Lo++36vM='
$APP        = 'QuChen-desk'
# Unattended access password: empty = off (peer must click accept each time).
# Set a value = admin can connect anytime without the peer confirming.
$UNATTENDED = ''

Write-Host "=== $APP installer ===" -ForegroundColor Cyan

# 1. client config
$cfgDir = Join-Path $env:APPDATA 'RustDesk\config'
if (-not (Test-Path $cfgDir)) { New-Item -ItemType Directory -Path $cfgDir -Force | Out-Null }

$toml = @"
rendezvous_server = '$RENDEZVOUS'

[options]
custom-rendezvous-server = '$RENDEZVOUS'
key = '$PUBKEY'
api-server = '$API_SERVER'
enable-custom-fps = 'Y'
custom-fps = '144'
enable-custom-image-quality = 'Y'
custom-image-quality = '100'
image-quality = 'best'
enable-hwcodec = 'Y'
hwcodec-name = 'auto'
enable-abr = 'Y'
"@
Set-Content -Path (Join-Path $cfgDir 'RustDesk2.toml') -Value $toml -Encoding UTF8
Write-Host "  config written: $cfgDir\RustDesk2.toml"

# 1b. unattended access (optional; needs an existing RustDesk.toml)
$mainToml = Join-Path $cfgDir 'RustDesk.toml'
if ($UNATTENDED) {
  if (Test-Path $mainToml) {
    $mt = Get-Content $mainToml -Raw
    $mt = $mt -replace "password\s*=\s*''", "password = '$UNATTENDED'"
    [System.IO.File]::WriteAllText($mainToml, $mt, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "  unattended password set"
  } else {
    Write-Host "  unattended: run this script again after the client starts once" -ForegroundColor Yellow
  }
}

# 2. shortcuts go through the launcher so the update check always runs first
$exe = Join-Path $here 'QuChen-desk.exe'
if (-not (Test-Path $exe)) { throw "QuChen-desk.exe not found - extract the whole package first" }

$launcher = Join-Path $here 'launcher.vbs'
$wscript  = Join-Path $env:SystemRoot 'System32\wscript.exe'
$shell    = New-Object -ComObject WScript.Shell

$desktop = [Environment]::GetFolderPath('Desktop')
$lnk1 = Join-Path $desktop "$APP.lnk"
$sc = $shell.CreateShortcut($lnk1)
$sc.TargetPath = $wscript
$sc.Arguments = "`"$launcher`""
$sc.WorkingDirectory = $here
$sc.IconLocation = "$exe,0"
$sc.Description = $APP
$sc.Save()
Write-Host "  desktop shortcut created"

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$lnk2 = Join-Path $startMenu "$APP.lnk"
$sc2 = $shell.CreateShortcut($lnk2)
$sc2.TargetPath = $wscript
$sc2.Arguments = "`"$launcher`""
$sc2.WorkingDirectory = $here
$sc2.IconLocation = "$exe,0"
$sc2.Description = $APP
$sc2.Save()
Write-Host "  start menu shortcut created"

# 3. autostart also goes through the launcher (so a forced update at boot still blocks)
$runKey = 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
Set-ItemProperty -Path $runKey -Name $APP -Value "`"$wscript`" `"$launcher`""
Write-Host "  autostart set (via launcher)"

# 4. legacy update entry from older builds is no longer needed
Remove-ItemProperty -Path $runKey -Name "$APP-Update" -ErrorAction SilentlyContinue

Write-Host ''
Write-Host "Done. Server: $RENDEZVOUS" -ForegroundColor Green
Write-Host "Starting $APP ..."
Start-Process -FilePath $wscript -ArgumentList "`"$launcher`""
