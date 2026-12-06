' QuChen-desk launcher
' Runs the update check first (blocks when a forced update is available),
' then starts the client. ASCII only: VBScript reads host-encoded files.
Set sh  = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
ps  = dir & "\update-check.ps1"
exe = dir & "\QuChen-desk.exe"

If Not fso.FileExists(exe) Then
  MsgBox "QuChen-desk.exe not found in " & dir, 16, "QuChen-desk"
  WScript.Quit 1
End If

If fso.FileExists(ps) Then
  ' 0 = hidden, True = wait: a forced update must finish before the client starts
  sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps & """", 0, True
End If

sh.Run """" & exe & """", 1, False
