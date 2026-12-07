# QuChen watchdog: keep every service listening, restart the dead ones.
# Runs every 5 minutes from a scheduled task. ASCII-only on purpose:
# PowerShell 5.1 reads .ps1 as ANSI, and non-ASCII comments break parsing.
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dev = 'D:\QUCHENALL\QuChenDev'
$node = Join-Path $dev '.tools\node-v24.22.3-win-x64\node.exe'
$logDir = Join-Path $root 'logs'
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
$logFile = Join-Path $logDir 'watchdog.log'

function Write-Log([string]$msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -Path $logFile -Value $line -Encoding UTF8
  if ((Get-Item $logFile).Length -gt 1MB) {
    Set-Content $logFile (Get-Content $logFile -Tail 2000) -Encoding UTF8
  }
}

function Test-Port([int]$p) {
  [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)
}

# No output redirection: redirected pipes stay open in the child and block the caller.
# Note: an empty -ArgumentList array makes Start-Process fail silently, so omit it.
function Launch([string]$file, [string[]]$argList, [string]$workDir) {
  if ($argList -and $argList.Count -gt 0) {
    Start-Process -FilePath $file -ArgumentList $argList -WorkingDirectory $workDir -WindowStyle Hidden | Out-Null
  } else {
    Start-Process -FilePath $file -WorkingDirectory $workDir -WindowStyle Hidden | Out-Null
  }
}

$specs = @(
  @{ Port = 8788;  File = $node;                                       Args = @('server.mjs');               Dir = (Join-Path $dev 'QuChen-Account');  Name = 'account' },
  @{ Port = 21114; File = (Join-Path $root 'api\release\apimain.exe'); Args = @();                          Dir = (Join-Path $root 'api\release');    Name = 'admin' },
  @{ Port = 21116; File = (Join-Path $root 'server\x86_64\hbbs.exe');  Args = @('-r','192.168.0.107:21117'); Dir = (Join-Path $root 'server\x86_64'); Name = 'hbbs' },
  @{ Port = 21117; File = (Join-Path $root 'server\x86_64\hbbr.exe');  Args = @();                          Dir = (Join-Path $root 'server\x86_64'); Name = 'hbbr' },
  @{ Port = 9991;  File = $node;                                       Args = @((Join-Path $root 'mux.mjs')); Dir = $root;                             Name = 'gateway' },

  # --- BilldDesk stack (primary product) ---
  @{ Port = 3306;  File = 'D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋mariadb\bin\mysqld.exe';
     Args = @('--datadir=D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋mariadb\data','--port=3306');
     Dir = 'D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋mariadb'; Name = 'mariadb' },
  @{ Port = 6379;  File = 'D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋_dl\redis\redis-server.exe';
     Args = @('--port','6379');
     Dir = 'D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋_dl\redis'; Name = 'redis' },
  @{ Port = 4300;  File = $node;
     Args = @('-r','@swc-node/register','./src/index.ts');
     Dir = 'D:\QUCHENALL\QuChenDev\BillDesk-鏈嶅姟绔痋鍐呭\billd-desk-server-main'; Name = 'billd-server' }
)

$restarts = 0
foreach ($s in $specs) {
  if (Test-Port $s.Port) { continue }
  Launch $s.File $s.Args $s.Dir
  Write-Log ("restart: {0} {1}" -f $s.Name, $s.Port)
  $restarts++
  Start-Sleep -Milliseconds 600
}

# 9990 needs the PORT env var, handled separately
if (-not (Test-Port 9990)) {
  $env:PORT = '9990'
  Launch $node @((Join-Path $dev '_src\QuChen-Web\server.js')) (Join-Path $dev '_src\QuChen-Web')
  Remove-Item Env:PORT -ErrorAction SilentlyContinue
  Write-Log 'restart: web 9990'
  $restarts++
}

if ($restarts -gt 0) {
  for ($i = 0; $i -lt 3; $i++) {
    Start-Sleep -Seconds 4
    $down = @()
    foreach ($p in 8788, 9990, 21114, 21116, 21117, 9991) {
      if (-not (Test-Port $p)) { $down += $p }
    }
    if ($down.Count -eq 0) { Write-Log "all up after $restarts restart(s)"; break }
    if ($i -eq 2) { Write-Log ("STILL DOWN: " + ($down -join ',')); break }
    foreach ($p in $down) {
      $spec = $specs | Where-Object { $_.Port -eq $p } | Select-Object -First 1
      if ($spec) { Launch $spec.File $spec.Args $spec.Dir; Write-Log "retry: $($spec.Name) $p" }
    }
  }
} else {
  Write-Log 'all services healthy'
}

