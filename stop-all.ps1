# 停止全部服务
# 用法：.\stop-all.ps1
foreach ($name in @('apimain', 'hbbr', 'hbbs')) {
  $procs = Get-Process -Name $name -ErrorAction SilentlyContinue
  if ($procs) {
    $procs | Stop-Process -Force
    Write-Host "已停止 $name（$($procs.Count) 个进程）"
  } else {
    Write-Host "$name 本来就没在运行"
  }
}
