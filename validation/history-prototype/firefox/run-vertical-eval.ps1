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

# Keep the theme in the profile so probes measure the styled UI.
$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
Copy-Item (Join-Path $repo "validation\theme\userChrome.css") (Join-Path $chromeDir "userChrome.css") -Force
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
  'user_pref("zen.tabs.vertical", true);',
  'user_pref("sidebar.verticalTabs", false);',
  'user_pref("zen.view.sidebar-expanded", true);',
  'user_pref("zen.view.use-single-toolbar", false);',
  'user_pref("layout.css.prefers-color-scheme.content-override", 1);',
  'user_pref("browser.theme.content-theme", 1);',
  'user_pref("browser.theme.toolbar-theme", 1);',
  'user_pref("ui.systemUsesDarkTheme", 0);',
  'user_pref("extensions.activeThemeID", "default-theme@mozilla.org");',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("marionette.enabled", true);',
  "user_pref(`"marionette.port`", $MarionettePort);",
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);'
) -Encoding ASCII

$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$beforeIds = @(Get-Process zen -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$proc = Start-Process -FilePath $ZenBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette") -PassThru -WindowStyle Hidden

$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try { $s = New-Object System.Net.Sockets.TcpClient; $s.Connect("127.0.0.1", $MarionettePort); $s.Close(); $connected = $true; break } catch { }
}
if (-not $connected) {
  Write-Error "Marionette not reachable"
  Get-Process zen -ErrorAction SilentlyContinue |
    Where-Object { $beforeIds -notcontains $_.Id } |
    Stop-Process -Force -ErrorAction SilentlyContinue
  exit 1
}

$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
& $node $scriptPath $MarionettePort
$exit = $LASTEXITCODE
# Stop only the processes started by this run, not the user's browser.
Get-Process zen -ErrorAction SilentlyContinue |
  Where-Object { $beforeIds -notcontains $_.Id } |
  Stop-Process -Force -ErrorAction SilentlyContinue
exit $exit
