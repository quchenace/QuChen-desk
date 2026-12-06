# QuChen-desk forced-update check
# Called by launcher.vbs at every start (hidden). When a forced update is pending,
# the client is blocked and only "Update now" is offered.
# ASCII only: PowerShell 5.1 parses .ps1 as ANSI and non-ASCII text breaks it.

$ErrorActionPreference = 'SilentlyContinue'
$here   = Split-Path -Parent $MyInvocation.MyCommand.Path
$marker = Join-Path $here '.version'
$server = 'http://frp-any.com:19549'

$current = '0.1.0'
if (Test-Path $marker) { $current = (Get-Content $marker -Raw).Trim() }

try { $info = Invoke-RestMethod "$server/update/check" -TimeoutSec 15 } catch { exit 0 }
if (-not $info.version) { exit 0 }
if ($info.version -eq $current) { exit 0 }
if (-not $info.file) { exit 0 }

$force = [bool]$info.force
$belowMin = $false
if ($info.minVersion) {
  try { $belowMin = ([version]$current -lt [version]$info.minVersion) } catch { $belowMin = $false }
}
if (-not ($force -or $belowMin)) { exit 0 }

# forced update: stop the running client, then block until updated
Get-Process -Name 'QuChen-desk','rustdesk' -ErrorAction SilentlyContinue | Stop-Process -Force

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object Windows.Forms.Form
$form.Text = 'QuChen-desk update required'
$form.Size = New-Object Drawing.Size(440, 220)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.TopMost = $true

$label = New-Object Windows.Forms.Label
$label.AutoSize = $false
$label.Size = New-Object Drawing.Size(400, 70)
$label.Location = New-Object Drawing.Point(20, 18)
$label.Text = ("New version available: {0}`nCurrent version: {1}`nYou must update to continue." -f $info.version, $current)
$form.Controls.Add($label)

if ($info.notes) {
  $note = New-Object Windows.Forms.Label
  $note.AutoSize = $false
  $note.Size = New-Object Drawing.Size(400, 50)
  $note.Location = New-Object Drawing.Point(20, 92)
  $note.Text = [string]$info.notes
  $form.Controls.Add($note)
}

$btn = New-Object Windows.Forms.Button
$btn.Text = 'Update now'
$btn.Size = New-Object Drawing.Size(150, 36)
$btn.Location = New-Object Drawing.Point(140, 155)
$btn.Add_Click({
  $form.Hide()
  $target = Join-Path $env:TEMP $info.file
  try {
    Invoke-WebRequest "$server/update/download/$($info.file)" -OutFile $target -TimeoutSec 600
    Start-Process -FilePath $target -Wait
  } catch {
    [Windows.Forms.MessageBox]::Show(("Update failed: {0}" -f $_.Exception.Message), 'QuChen-desk') | Out-Null
  }
  $form.Close()
})
$form.Controls.Add($btn)
$form.Add_Shown({ $form.Activate() })
[void]$form.ShowDialog()
