' QuChen hidden launcher
' 用途：让 .cmd 后台静默运行，不弹黑窗。
' 用法：wscript.exe run-hidden.vbs "D:\path\to\script.cmd"
Set sh = CreateObject("WScript.Shell")
Set args = WScript.Arguments
If args.Count = 0 Then WScript.Quit 1
cmdPath = args(0)
' 0 = 隐藏窗口, False = 不等待
sh.Run "cmd.exe /c """ & cmdPath & """", 0, False
