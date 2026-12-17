# Time from process launch to a Marionette-ready browser (usable UI proxy
# when no interactive window handle is available in this session).
param(
  [string]$Exe = "E:\browsers\zen\engine\obj-x86_64-pc-windows-msvc\dist\bin\zen.exe",
  [string]$ProfileDir = "E:\bench\zen-ready-profile",
  [int]$Port = 2828,
  [int]$Samples = 2
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $ProfileDir | Out-Null
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("app.update.disabledForTesting", true);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("browser.aboutwelcome.enabled", false);'
) -Encoding ASCII
$procName = [System.IO.Path]::GetFileNameWithoutExtension($Exe)
foreach ($sample in 1..$Samples) {
  $before = @(Get-Process -Name $procName -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $proc = Start-Process -FilePath $Exe -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette") -PassThru
  $ready = $false
  while ($sw.Elapsed.TotalSeconds -lt 90) {
    Start-Sleep -Milliseconds 100
    try {
      $c = New-Object System.Net.Sockets.TcpClient
      $c.Connect("127.0.0.1", $Port)
      $c.Close()
      $ready = $true
      break
    } catch { }
  }
  $sw.Stop()
  $ms = [int]$sw.Elapsed.TotalMilliseconds
  Get-Process -Name $procName -ErrorAction SilentlyContinue |
    Where-Object { $before -notcontains $_.Id } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 3
  if ($ready) {
    Write-Output "SAMPLE=$sample MARIONETTE_READY_MS=$ms"
  } else {
    Write-Output "SAMPLE=$sample MARIONETTE_NOT_READY_WITHIN_90S"
  }
}
