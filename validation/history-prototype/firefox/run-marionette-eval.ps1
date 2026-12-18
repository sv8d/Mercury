# Launch Zen with Marionette and run one debug JS client against it.
# Usage: run-marionette-eval.ps1 -Script menu-debug.js
param(
  [Parameter(Mandatory = $true)][string]$Script,
  [string]$ZenBin = "E:\browsers\zen\engine\obj-x86_64-pc-windows-msvc\dist\bin\zen.exe",
  [string]$ProfileDir = "E:\bench\zen-gate-test-profile",
  [int]$MarionettePort = 2828
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$scriptPath = Join-Path $repo "validation\history-prototype\firefox\$Script"

$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$proc = Start-Process -FilePath $ZenBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette") -PassThru -WindowStyle Hidden

$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try { $s = New-Object System.Net.Sockets.TcpClient; $s.Connect("127.0.0.1", $MarionettePort); $s.Close(); $connected = $true; break } catch { }
}
if (-not $connected) {
  Write-Error "Marionette not reachable"
  Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  exit 1
}

$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
& $node $scriptPath $MarionettePort
$exit = $LASTEXITCODE
Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
exit $exit
