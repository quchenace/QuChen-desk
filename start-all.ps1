# QuChen full stack launcher (silent, no console windows)
# All services run hidden in background; logs go to logs\
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dev = 'D:\QUCHENALL\QuChenDev'
$node = Join-Path $dev '.tools\node-v24.22.3-win-x64\node.exe'
$log = Join-Path $root 'logs'
if (-not (Test-Path $log)) { New-Item -ItemType Directory -Path $log | Out-Null }

function Start-Hidden([string]$file, [string[]]$argList, [string]$workDir, [string]$outName) {
  Start-Process -FilePath $file -ArgumentList $argList -WorkingDirectory $workDir `
    -RedirectStandardOutput (Join-Path $log "$outName.out") `
    -RedirectStandardError  (Join-Path $log "$outName.err") `
    -WindowStyle Hidden | Out-Null
}

function Test-Port([int]$p) {
  [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)
}

Write-Host '=== QuChen stack ==='

if (Test-Port 8788) { Write-Host '  8788 account   already running' }
else { Start-Hidden $node @('server.mjs') (Join-Path $dev 'QuChen-Account') 'account'; Start-Sleep -Milliseconds 900; Write-Host '  8788 account   started' }

if (Test-Port 9990) { Write-Host '  9990 web       already running' }
else { Start-Hidden $node @((Join-Path $dev '_src\QuChen-Web\server.js')) (Join-Path $dev '_src\QuChen-Web') 'web'; Start-Sleep -Milliseconds 900; Write-Host '  9990 web       started' }

$srv = Join-Path $root 'server\x86_64'
$api = Join-Path $root 'api\release'
if (Test-Port 21114) { Write-Host '  21114 admin    already running' }
else { Start-Hidden (Join-Path $api 'apimain.exe') @() $api 'api'; Start-Sleep -Milliseconds 1200; Write-Host '  21114 admin    started' }
if (Test-Port 21116) { Write-Host '  21116 id-srv   already running' }
else { Start-Hidden (Join-Path $srv 'hbbs.exe') @('-r','192.168.0.107:21117') $srv 'hbbs'; Start-Sleep -Milliseconds 900; Write-Host '  21116 id-srv   started' }
if (Test-Port 21117) { Write-Host '  21117 relay    already running' }
else { Start-Hidden (Join-Path $srv 'hbbr.exe') @() $srv 'hbbr'; Start-Sleep -Milliseconds 900; Write-Host '  21117 relay    started' }

if (Test-Port 9991) { Write-Host '  9991 gateway  already running' }
else { Start-Hidden $node @((Join-Path $root 'mux.mjs')) $root 'mux'; Start-Sleep -Milliseconds 900; Write-Host '  9991 gateway  started' }

Write-Host ''
Write-Host '=== ports ==='
foreach ($p in 8788, 9990, 21114, 21116, 21117, 9991) {
  $state = if (Test-Port $p) { 'OK' } else { 'DOWN' }
  Write-Host ("  {0}  {1}" -f $p, $state)
}
