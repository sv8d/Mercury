# Launch the source-built Zen with Marionette and run the history-gate test.
#
# Usage (from E:\mercury):
#   powershell -NoProfile -ExecutionPolicy Bypass -File validation/history-prototype/firefox/run-test.ps1 -ZenBin <path-to-Zen.exe>
#
# The script:
#   1. starts the fixture HTTP server (validation/history-prototype/fixture/serve.py) on 127.0.0.1:8791 if not running
#   2. starts the given Zen binary with --marionette and a clean test profile
#   3. waits for the Marionette port (default 2828) and runs test-history.js

param(
  [string]$ZenBin = "",
  [int]$MarionettePort = 2828,
  [string]$ProfileDir = "E:\bench\zen-gate-test-profile"
)

$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$fixtureDir = Join-Path $repo "validation\history-prototype\fixture"

if (-not $ZenBin) {
  # Find a likely source-built Zen.exe under the Zen source tree.
  $candidates = Get-ChildItem -Path "E:\browsers\zen" -Recurse -Filter "Zen.exe" -ErrorAction SilentlyContinue
  if ($candidates.Count -gt 0) {
    $ZenBin = $candidates[0].FullName
  } else {
    Write-Error "ZenBin not found. Pass -ZenBin <path>."
    exit 1
  }
}
if (-not (Test-Path $ZenBin)) {
  Write-Error "ZenBin does not exist: $ZenBin"
  exit 1
}

# 1. Fixture server (python3 from MozillaBuild or system).
$python = "C:\mozilla-build\python3\python3.exe"
if (-not (Test-Path $python)) { $python = "python" }
$fixtureLog = Join-Path $env:TEMP "mercury_fixture_server.log"
$fixtureErr = Join-Path $env:TEMP "mercury_fixture_server.err.log"
$fixtureProc = Start-Process -FilePath $python -ArgumentList "`"$fixtureDir\serve.py`"" -WorkingDirectory $fixtureDir -RedirectStandardOutput $fixtureLog -RedirectStandardError $fixtureErr -PassThru -WindowStyle Hidden

# Wait for the fixture server to come up.
$up = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect("127.0.0.1", 8791)
    $client.Close()
    $up = $true
    break
  } catch { }
}
if (-not $up) { Write-Error "Fixture server did not start"; exit 1 }

# 2. Prepare a clean profile dir.
if (-not (Test-Path $ProfileDir)) { New-Item -ItemType Directory -Path $ProfileDir -Force | Out-Null }

# Prefs for a headless-ish first run: Marionette on, no first-run wizards,
# no update checks, and the history-gate defaults off.
$userJs = @(
  'user_pref("marionette.enabled", true);',
  "user_pref(`"marionette.port`", $MarionettePort);",
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("app.update.disabledForTesting", true);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("mercury.history.tab_paused", false);',
  'user_pref("mercury.history.pause_all", false);',
  'user_pref("mercury.history.paused_sites", "");'
) -join "`r`n"
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value $userJs -Encoding ASCII

$zenArgs = @(
  "`"$ZenBin`"",
  "-profile", "`"$ProfileDir`"",
  "-no-remote",
  "-marionette"
)

# 3. Start Zen with the profile.
$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$zenProc = Start-Process -FilePath $ZenBin -ArgumentList $zenArgs -PassThru -WindowStyle Hidden

# Wait for Marionette to accept connections.
$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try {
    $socket = New-Object System.Net.Sockets.TcpClient
    $socket.Connect("127.0.0.1", $MarionettePort)
    $socket.Close()
    $connected = $true
    break
  } catch { }
}
if (-not $connected) {
  Write-Error "Marionette not reachable on port $MarionettePort. Zen output may be in $ProfileDir."
  exit 1
}

# 4. Run the test client.
$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
& $node (Join-Path $repo "validation\history-prototype\firefox\test-history.js") $MarionettePort

$exit = $LASTEXITCODE
Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($fixtureProc) { Stop-Process -Id $fixtureProc.Id -Force -ErrorAction SilentlyContinue }
exit $exit
