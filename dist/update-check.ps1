# QuChen-desk 强制更新自检
# 由计划任务/启动项以隐藏方式调用；发现强制更新则拦截并只给「立即更新」。

$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$app = Join-Path $here 'QuChen-desk.exe'
$marker = Join-Path $here '.version'
$server = 'http://frp-any.com:19549'

$current = '0.1.0'
if (Test-Path $marker) { $current = (Get-Content $marker -Raw).Trim() }

try {
  $info = Invoke-RestMethod "$server/update/check" -TimeoutSec 15
} catch {
  exit 0   # 服务器不可达就不打扰用户
}

if (-not $info.version) { exit 0 }
if ($info.version -eq $current) { exit 0 }
if (-not $info.file) { exit 0 }

# 需要更新：判断是否强制
$force = [bool]$info.force
$belowMin = $false
if ($info.minVersion) {
  try { $belowMin = ([version]$current -lt [version]$info.minVersion) } catch { $belowMin = $false }
}

if (-not ($force -or $belowMin)) { exit 0 }   # 普通更新：不拦，让客户端自己提示

# 强制更新：关掉旧客户端，弹窗只留「立即更新」
Get-Process -Name 'QuChen-desk','rustdesk' -ErrorAction SilentlyContinue | Stop-Process -Force

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object Windows.Forms.Form
$form.Text = 'QuChen-desk 需要更新'
$form.Size = New-Object Drawing.Size(420, 200)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.TopMost = $true

$label = New-Object Windows.Forms.Label
$label.Text = "发现新版本 $($info.version)`n当前版本 $current，必须更新后才能继续使用。"
$label.AutoSize = $false
$label.Size = New-Object Drawing.Size(380, 80)
$label.Location = New-Object Drawing.Point(20, 20)
$form.Controls.Add($label)

if ($info.notes) {
  $note = New-Object Windows.Forms.Label
  $note.Text = [string]$info.notes
  $note.AutoSize = $false
  $note.Size = New-Object Drawing.Size(380, 40)
  $note.Location = New-Object Drawing.Point(20, 95)
  $form.Controls.Add($note)
}

$btn = New-Object Windows.Forms.Button
$btn.Text = '立即更新'
$btn.Size = New-Object Drawing.Size(140, 34)
$btn.Location = New-Object Drawing.Point(140, 140)
$btn.Add_Click({
  $form.Hide()
  $target = Join-Path $env:TEMP $info.file
  try {
    Invoke-WebRequest "$server/update/download/$($info.file)" -OutFile $target -TimeoutSec 600
    Start-Process -FilePath $target -Wait
  } catch {
    [Windows.Forms.MessageBox]::Show("更新失败：$($_.Exception.Message)", 'QuChen-desk') | Out-Null
  }
  $form.Close()
})
$form.Controls.Add($btn)
$form.Add_Shown({ $form.Activate() })
[void]$form.ShowDialog()
