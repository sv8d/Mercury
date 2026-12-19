# Launches the portable LibreWolf with Marionette and captures the window.
# Usage: capture-librewolf.ps1 [-Out ...] [-ProfileDir ...] [-Url ...]
param(
  [string]$Out = "E:\mercury\validation\ui-prototype\capture-librewolf.png",
  [string]$LibreWolfBin = "E:\browsers\librewolf\librewolf-162.0-1\LibreWolf\librewolf.exe",
  [string]$ProfileDir = "E:\bench\librewolf-test-profile",
  [int]$MarionettePort = 2829,
  [string]$Url = "",
  [string]$ThemePath = "E:\mercury\validation\librewolf\userChrome.css"
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"

$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
if (Test-Path $ThemePath) {
  Copy-Item $ThemePath (Join-Path $chromeDir "userChrome.css") -Force
}
$userJs = @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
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
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);'
) -join "`r`n"
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value $userJs -Encoding ASCII

Get-Process librewolf -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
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
  Get-Process librewolf -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  exit 1
}

$node = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $node)) { $node = "node" }
& $node (Join-Path $repo "validation\capture-chrome.js") $MarionettePort $Out
$exit = $LASTEXITCODE
Get-Process librewolf -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
exit $exit
