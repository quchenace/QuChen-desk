# QuChen-desk 客户端安装脚本
# 用法：右键「使用 PowerShell 运行」，或在管理员 PowerShell 里执行 .\install.ps1
# 作用：写服务器配置、创建开始菜单与桌面快捷方式、设置开机自启、首次启动。

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

# ===== 服务器配置（改这里即可换服务器）=====
$RENDEZVOUS = 'frp-any.com:19549'
$API_SERVER = 'http://frp-any.com:19549'
$PUBKEY     = 'DiTt+kxjc16UM7q+zTmnSfBCnsQLLCX5bX4Lo++36vM='
$APP        = 'QuChen-desk'
# 无人值守访问密码：留空 = 关闭（每次连接需被控端点击接受）
# 填了 = 管理员可随时接入，无需对方确认（RustDesk 官方无人值守功能）
$UNATTENDED = ''

Write-Host "=== $APP 安装 ===" -ForegroundColor Cyan

# 1. 写客户端配置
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
image-quality = 'best'
"@
Set-Content -Path (Join-Path $cfgDir 'RustDesk2.toml') -Value $toml -Encoding UTF8
Write-Host "  配置已写入 $cfgDir\RustDesk2.toml"

# 1b. 无人值守访问（可选）
$mainToml = Join-Path $cfgDir 'RustDesk.toml'
if ($UNATTENDED -and (Test-Path $mainToml)) {
  $mt = Get-Content $mainToml -Raw
  $mt = $mt -replace "password\s*=\s*''", "password = '$UNATTENDED'"
  [System.IO.File]::WriteAllText($mainToml, $mt, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "  已设置无人值守访问密码"
} elseif ($UNATTENDED) {
  Write-Host "  无人值守：首次启动客户端后再运行一次本脚本才会生效" -ForegroundColor Yellow
}

# 2. 桌面与开始菜单快捷方式
$exe = Join-Path $here 'QuChen-desk.exe'
if (-not (Test-Path $exe)) { throw "找不到 QuChen-desk.exe，请把安装包解压完整后再运行" }

$shell = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk1 = Join-Path $desktop "$APP.lnk"
$sc = $shell.CreateShortcut($lnk1); $sc.TargetPath = $exe; $sc.WorkingDirectory = $here; $sc.Description = 'QuChen 远程桌面'; $sc.Save()
Write-Host "  桌面快捷方式已创建"

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$lnk2 = Join-Path $startMenu "$APP.lnk"
$sc2 = $shell.CreateShortcut($lnk2); $sc2.TargetPath = $exe; $sc2.WorkingDirectory = $here; $sc2.Description = 'QuChen 远程桌面'; $sc2.Save()
Write-Host "  开始菜单快捷方式已创建"

# 3. 开机自启
$runKey = 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
Set-ItemProperty -Path $runKey -Name $APP -Value "`"$exe`""
Write-Host "  已设置开机自启"

# 4. 更新检查（后台静默）
$updater = Join-Path $here 'update-check.ps1'
if (Test-Path $updater) {
  $vbs = Join-Path $here 'run-hidden.vbs'
  if (Test-Path $vbs) {
    Set-ItemProperty -Path $runKey -Name "$APP-Update" -Value "`"$($env:SystemRoot)\System32\wscript.exe`" `"$vbs`" `"$updater`""
    Write-Host "  已设置更新自检"
  }
}

Write-Host ''
Write-Host "安装完成。服务器：$RENDEZVOUS" -ForegroundColor Green
Write-Host "正在启动 $APP ..."
Start-Process -FilePath $exe | Out-Null
