# Sends real keystrokes to a running browser window (SendKeys syntax).
# Usage: powershell -ExecutionPolicy Bypass -File send-keys.ps1 -Keys "%{UP}"
param(
  [string]$Keys = "%{UP}",
  [string]$ProcessName = "firefox"
)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName Microsoft.VisualBasic
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class MercuryWin32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
'@
$p = Get-Process $ProcessName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Error "no window for $ProcessName"; exit 1 }
[MercuryWin32]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
[MercuryWin32]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
try { [Microsoft.VisualBasic.Interaction]::AppActivate($p.Id) } catch { }
Start-Sleep -Milliseconds 600
$fg = [MercuryWin32]::GetForegroundWindow()
$fgProc = (Get-Process -Id ((Get-Process | Where-Object { $_.MainWindowHandle -eq $fg } | Select-Object -First 1).Id) -ErrorAction SilentlyContinue).ProcessName
Write-Output "foreground=$fgProc (want $ProcessName)"
[System.Windows.Forms.SendKeys]::SendWait($Keys)
Write-Output "sent $Keys"
