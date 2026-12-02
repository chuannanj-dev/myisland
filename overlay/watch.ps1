# MyIsland 常驻监视脚本：每 150ms 输出一行 "<dshForeground> <fullscreen>"，
# 并从 stdin 接收 "activate" 把 DSH 主窗口拉到前台。
# 常驻是刻意的：每次点击都冷启动 PowerShell 要 ~1 秒，常驻进程让激活瞬时完成。
$ErrorActionPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MyIslWatch {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
}
"@

# DSH 主窗口标题形如 "<会话名> - DeepSeek Harness"；我们的浮层窗口无标题，
# 按标题匹配就不会把自己误认成主窗口（也免去慢速的 WMI 查询）。
$script:mainPid = 0
$script:mainHwnd = [IntPtr]::Zero
function Find-MainWindow {
  $script:mainPid = 0
  $script:mainHwnd = [IntPtr]::Zero
  Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like '*DeepSeek Harness*') {
      $script:mainPid = $_.Id
      $script:mainHwnd = $_.MainWindowHandle
    }
  }
}
Find-MainWindow

function Activate-Main {
  if ($script:mainPid -eq 0 -or $script:mainHwnd -eq [IntPtr]::Zero) { Find-MainWindow }
  if ($script:mainHwnd -eq [IntPtr]::Zero) { return }
  # 只在真最小化时还原：SW_RESTORE 会把最大化窗口缩回普通窗口
  if ([MyIslWatch]::IsIconic($script:mainHwnd)) { [MyIslWatch]::ShowWindow($script:mainHwnd, 9) | Out-Null }
  # 先点一下 Alt 骗过 Windows 的前台锁定，再抢焦点
  [MyIslWatch]::keybd_event(0x12, 0, 0, [IntPtr]::Zero)
  [MyIslWatch]::keybd_event(0x12, 0, 2, [IntPtr]::Zero)
  [MyIslWatch]::SetForegroundWindow($script:mainHwnd) | Out-Null
}

$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$pending = $reader.ReadLineAsync()

$tick = 0
while ($true) {
  $fg = 0
  $full = 0
  $h = [MyIslWatch]::GetForegroundWindow()
  if ($h -ne [IntPtr]::Zero -and $h -ne [MyIslWatch]::GetShellWindow()) {
    $r = New-Object MyIslWatch+RECT
    if ([MyIslWatch]::GetWindowRect($h, [ref]$r)) {
      $mon = [MyIslWatch]::MonitorFromWindow($h, 2)
      $mi = New-Object MyIslWatch+MONITORINFO
      $mi.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($mi)
      if ([MyIslWatch]::GetMonitorInfo($mon, [ref]$mi)) {
        $t = 2
        if ([Math]::Abs($r.L - $mi.rcMonitor.L) -le $t -and [Math]::Abs($r.T - $mi.rcMonitor.T) -le $t -and
            [Math]::Abs($r.R - $mi.rcMonitor.R) -le $t -and [Math]::Abs($r.B - $mi.rcMonitor.B) -le $t) { $full = 1 }
      }
    }
    $pid2 = 0
    [MyIslWatch]::GetWindowThreadProcessId($h, [ref]$pid2) | Out-Null
    if ($script:mainPid -ne 0 -and [int]$pid2 -eq $script:mainPid) { $fg = 1 }
  }

  # stdin: "activate"（非阻塞异步读）
  if ($pending -and $pending.IsCompleted) {
    $line = $pending.Result
    if ($line -eq $null) {
      $pending = $null
    } else {
      $pending = $reader.ReadLineAsync()
      if ($line.Trim() -eq 'activate') { Activate-Main }
    }
  }

  # 主窗口可能被重建 / pid 变化，每 ~5 秒重扫一次
  $tick++
  if ($tick % 20 -eq 0) { Find-MainWindow }

  [Console]::Out.WriteLine("$fg $full")
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 150
}
