# Launch the MERCURY test build: source-built Zen with the MERCURY theme
# and the history-pause prefs preloaded.
#
# Usage (from anywhere):
#   powershell -ExecutionPolicy Bypass -File validation\run-mercury-test.ps1
param(
  [string]$ZenBin = "E:\browsers\zen\engine\obj-x86_64-pc-windows-msvc\dist\bin\zen.exe",
  [string]$ProfileDir = "E:\bench\mercury-test-profile"
)
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$theme = Join-Path $repo "validation\theme\userChrome.css"

if (-not (Test-Path $ZenBin)) { Write-Error "Zen binary not found: $ZenBin"; exit 1 }
New-Item -ItemType Directory -Force $ProfileDir | Out-Null

# user.js: theme support + history-pause prefs + clean first run.
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
  'user_pref("zen.tabs.vertical", false);',
  'user_pref("sidebar.verticalTabs", false);',
  'user_pref("zen.view.sidebar-expanded", true);',
  'user_pref("zen.view.use-single-toolbar", false);',
  'user_pref("mercury.history.tab_paused", false);',
  'user_pref("mercury.history.paused_sites", "");',
  'user_pref("mercury.history.pause_all", false);',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("app.update.disabledForTesting", true);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("layout.css.prefers-color-scheme.content-override", 1);',
  'user_pref("browser.theme.content-theme", 1);',
  'user_pref("browser.theme.toolbar-theme", 1);',
  'user_pref("ui.systemUsesDarkTheme", 0);',
  'user_pref("extensions.activeThemeID", "default-theme@mozilla.org");'
) -Encoding ASCII

# Theme.
$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
Copy-Item $theme (Join-Path $chromeDir "userChrome.css") -Force

Start-Process -FilePath $ZenBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote")
Write-Output "Launched $ZenBin with profile $ProfileDir"
