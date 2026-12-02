# 把 DSH 主窗口拉到前台（点击胶囊时的兜底路径；
# 正常情况下浮层通过常驻 watch.ps1 的 stdin 触发，几乎不会走到这里）。
$ErrorActionPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MyIslFg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
}
"@

$targets = Get-Process -Name 'DeepSeek Harness' | Where-Object {
  $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like '*DeepSeek Harness*'
}
$p = $targets | Select-Object -First 1
if (-not $p) { exit }

[MyIslFg]::keybd_event(0x12, 0, 0, [IntPtr]::Zero)
[MyIslFg]::keybd_event(0x12, 0, 2, [IntPtr]::Zero)
if ([MyIslFg]::IsIconic($p.MainWindowHandle)) { [MyIslFg]::ShowWindow($p.MainWindowHandle, 9) | Out-Null }
[MyIslFg]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
