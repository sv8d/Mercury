# Launches the portable LibreWolf with Marionette and captures the window.
# Usage: capture-librewolf.ps1 [-Out ...] [-ProfileDir ...] [-Url ...]
param(
  [string]$Out = "E:\mercury\validation\ui-prototype\capture-librewolf.png",
  [string]$LibreWolfBin = "E:\browsers\firefox-src\firefox-162.0\obj-mercury\dist\bin\firefox.exe",
  [string]$ProfileDir = "E:\bench\mercury-built-profile",
  [int]$MarionettePort = 2829,
  [string]$Url = "",
  [string]$ThemePath = "E:\mercury\validation\librewolf\userChrome.css",
  [switch]$Probe,
  [switch]$VerticalTabs,
  [string]$ProbeScript = "memory-probe.js"
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"

$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
if (Test-Path $ThemePath) {
  Copy-Item $ThemePath (Join-Path $chromeDir "userChrome.css") -Force
}
$contentSrc = Join-Path $repo "validation\librewolf\userContent.css"
if (Test-Path $contentSrc) {
  Copy-Item $contentSrc (Join-Path $chromeDir "userContent.css") -Force
}
# Deploy MERCURY chrome JS (loaded by fx-autoconfig).
$jsSrc = Join-Path $repo "validation\librewolf\chrome-js"
$jsDst = Join-Path $chromeDir "JS"
New-Item -ItemType Directory -Force $jsDst | Out-Null
if (Test-Path $jsSrc) {
  Copy-Item (Join-Path $jsSrc "*.uc.js") $jsDst -Force
}
$userJs = @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
  'user_pref("browser.toolbars.bookmarks.visibility", "always");',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("app.update.disabledForTesting", true);',
  'user_pref("layout.css.prefers-color-scheme.content-override", 1);',
  'user_pref("browser.theme.content-theme", 1);',
  'user_pref("browser.theme.toolbar-theme", 1);',
  'user_pref("ui.systemUsesDarkTheme", 0);',
  'user_pref("marionette.enabled", true);',
  "user_pref(`"marionette.port`", $MarionettePort);",
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);',
  # Vertical tabs sidebar for testing.
  $(if ($VerticalTabs) { 'user_pref("sidebar.verticalTabs", true);', 'user_pref("sidebar.revamp", true);' }),
  # Ad/tracker blocking: strict content blocking plus a filtering DNS resolver.
  'user_pref("browser.contentblocking.category", "strict");',
  'user_pref("privacy.trackingprotection.enabled", true);',
  'user_pref("privacy.trackingprotection.socialtracking.enabled", true);',
  'user_pref("network.trr.mode", 2);',
  'user_pref("network.trr.uri", "https://dns.adguard-dns.com/dns-query");',
  # Speed / memory: unload idle tabs, drop bfcache viewers, no preloads.
  'user_pref("browser.tabs.unloadOnLowMemory", true);',
  'user_pref("browser.tabs.min_inactive_duration_before_unload", 1800000);',
  'user_pref("browser.sessionhistory.max_total_viewers", 0);',
  'user_pref("browser.newtab.preload", false);',
  'user_pref("browser.newtabpage.activity-stream.prerender", false);',
  'user_pref("dom.ipc.processPrelaunch.enabled", false);',
  'user_pref("dom.ipc.processCount", 4);',
  'user_pref("media.autoplay.default", 5);',
  'user_pref("media.autoplay.blocking_policy", 2);'
) -join "`r`n"
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value $userJs -Encoding ASCII

Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$args = @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette", "-width", "1280", "-height", "900")
if ($Url) { $args += $Url }
$proc = Start-Process -FilePath $LibreWolfBin -ArgumentList $args -PassThru
$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try { $s = New-Object System.Net.Sockets.TcpClient; $s.Connect("127.0.0.1", $MarionettePort); $s.Close(); $connected = $true; break } catch { }
}
if (-not $connected) {
  Write-Error "Marionette not reachable"
  Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  exit 1
}

$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
if ($Probe) {
  & $node (Join-Path $repo ("validation\librewolf\" + $ProbeScript)) $MarionettePort
} else {
  & $node (Join-Path $repo "validation\capture-chrome.js") $MarionettePort $Out
}
$exit = $LASTEXITCODE
Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
exit $exit






