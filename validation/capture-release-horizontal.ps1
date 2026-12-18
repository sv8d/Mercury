# Capture the installed Zen release in horizontal-tabs mode (reference).
param(
  [string]$Out = "E:\mercury\validation\ui-prototype\zen-release-horizontal.png"
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$ProfileDir = "E:\bench\zen-horizontal-ref-profile"
$ZenBin = "E:\bench\zen-app\zen.exe"
if (-not (Test-Path $ZenBin)) { Write-Error "installed Zen not found"; exit 1 }
New-Item -ItemType Directory -Force $ProfileDir | Out-Null
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("zen.tabs.vertical", false);',
  'user_pref("sidebar.verticalTabs", false);',
  'user_pref("zen.view.sidebar-expanded", false);',
  'user_pref("zen.view.use-single-toolbar", false);',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("marionette.enabled", true);',
  'user_pref("marionette.port", 2828);',
  'user_pref("remote.experimental.dynamicstart.prompt.enabled", false);'
) -Encoding ASCII

Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
$proc = Start-Process -FilePath $ZenBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote", "-marionette") -PassThru

$connected = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try { $s = New-Object System.Net.Sockets.TcpClient; $s.Connect("127.0.0.1", 2828); $s.Close(); $connected = $true; break } catch { }
}
if (-not $connected) {
  Write-Error "Marionette not reachable"
  Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  exit 1
}
$node = "C:\Program Files\nodejs\node.exe"
& $node (Join-Path $repo "validation\capture-chrome.js") 2828 $Out "about:blank"
Get-Process zen -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
