# Launch Zen (source build) with Marionette, run the gate probe once, print results.
param(
  [string]$ZenBin = "E:\browsers\zen\engine\obj-x86_64-pc-windows-msvc\dist\bin\zen.exe",
  [string]$ProfileDir = "E:\bench\zen-gate-test-profile",
  [int]$MarionettePort = 2828
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$fixtureDir = Join-Path $repo "validation\history-prototype\fixture"

# Fixture server.
$python = "C:\mozilla-build\python3\python3.exe"
if (-not (Test-Path $python)) { $python = "python" }
$fixtureLog = Join-Path $env:TEMP "mercury_fixture_probe.log"
$fixtureProc = Start-Process -FilePath $python -ArgumentList "`"$fixtureDir\serve.py`"" -WorkingDirectory $fixtureDir -RedirectStandardOutput $fixtureLog -RedirectStandardError "$fixtureLog.err" -PassThru -WindowStyle Hidden
$up = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  try { $c = New-Object System.Net.Sockets.TcpClient; $c.Connect("127.0.0.1", 8791); $c.Close(); $up = $true; break } catch { }
}
if (-not $up) { Write-Error "fixture server did not start"; exit 1 }

# Clear gate log.
Remove-Item E:\bench\mercury-gate.log -Force -ErrorAction SilentlyContinue

$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$proc = Start-Process -FilePath $ZenBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette") -PassThru -WindowStyle Hidden

$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try { $s = New-Object System.Net.Sockets.TcpClient; $s.Connect("127.0.0.1", $MarionettePort); $s.Close(); $connected = $true; break } catch { }
}
if (-not $connected) { Write-Error "Marionette not reachable"; Get-Process zen | Stop-Process -Force -ErrorAction SilentlyContinue; Stop-Process -Id $fixtureProc.Id -Force -ErrorAction SilentlyContinue; exit 1 }

$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
& $node (Join-Path $repo "validation\history-prototype\firefox\marionette-gate-probe.js") $MarionettePort "http://127.0.0.1:8791/one.html"
$probeExit = $LASTEXITCODE

Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Stop-Process -Id $fixtureProc.Id -Force -ErrorAction SilentlyContinue

Write-Output "=== GATE LOG ==="
Get-Content E:\bench\mercury-gate.log -ErrorAction SilentlyContinue
exit $probeExit
