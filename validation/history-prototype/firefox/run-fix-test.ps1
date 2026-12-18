# Launch Zen with Marionette and run fix-test.js (style experiment + capture).
param(
  [string]$Out = "E:\mercury\validation\ui-prototype\fix-test.png",
  [string]$ZenBin = "E:\browsers\zen\engine\obj-x86_64-pc-windows-msvc\dist\bin\zen.exe",
  [string]$ProfileDir = "E:\bench\zen-gate-test-profile",
  [int]$MarionettePort = 2828
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
Copy-Item (Join-Path $repo "validation\theme\userChrome.css") (Join-Path $chromeDir "userChrome.css") -Force
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
  'user_pref("zen.tabs.vertical", false);',
  'user_pref("sidebar.verticalTabs", false);',
  'user_pref("zen.view.sidebar-expanded", true);',
  'user_pref("zen.view.use-single-toolbar", false);',
  'user_pref("layout.css.prefers-color-scheme.content-override", 1);',
  'user_pref("browser.theme.content-theme", 1);',
  'user_pref("browser.theme.toolbar-theme", 1);',
  'user_pref("ui.systemUsesDarkTheme", 0);',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("marionette.enabled", true);',
  "user_pref(`"marionette.port`", $MarionettePort);",
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);'
) -Encoding ASCII

Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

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
& $node (Join-Path $repo "validation\history-prototype\firefox\fix-test.js") $MarionettePort $Out
$exit = $LASTEXITCODE
Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
exit $exit
