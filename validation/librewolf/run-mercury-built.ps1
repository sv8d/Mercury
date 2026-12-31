# Launches portable LibreWolf with the MERCURY profile (theme + chrome JS
# + prefs). This is the "use it like a normal browser" entry point.
# Usage: powershell -ExecutionPolicy Bypass -File validation\librewolf\run-librewolf.ps1
param(
  [string]$LibreWolfBin = "E:\browsers\firefox-src\firefox-162.0\obj-mercury\dist\bin\firefox.exe",
  [string]$ProfileDir = "E:\bench\mercury-built-profile",
  [string]$ThemePath = "E:\mercury\validation\librewolf\userChrome.css"
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"

if (-not (Test-Path $LibreWolfBin)) { Write-Error "LibreWolf binary not found: $LibreWolfBin"; exit 1 }
New-Item -ItemType Directory -Force $ProfileDir | Out-Null

# Theme.
$chromeDir = Join-Path $ProfileDir "chrome"
New-Item -ItemType Directory -Force $chromeDir | Out-Null
Copy-Item $ThemePath (Join-Path $chromeDir "userChrome.css") -Force
$contentSrc = Join-Path $repo "validation\librewolf\userContent.css"
if (Test-Path $contentSrc) {
  Copy-Item $contentSrc (Join-Path $chromeDir "userContent.css") -Force
}

# Chrome JS (fx-autoconfig).
$jsSrc = Join-Path $repo "validation\librewolf\chrome-js"
$jsDst = Join-Path $chromeDir "JS"
New-Item -ItemType Directory -Force $jsDst | Out-Null
if (Test-Path $jsSrc) {
  Copy-Item (Join-Path $jsSrc "*.uc.js") $jsDst -Force
}

# Prefs.
Set-Content -Path (Join-Path $ProfileDir "user.js") -Value @(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
  # Compact chrome: native compact density (slim urlbar, small buttons) and
  # expose it in the Customize toolbar dropdown.
  'user_pref("browser.uidensity", 1);',
  'user_pref("browser.compactmode.show", true);',
  # Allow our own unsigned extension builds.
  'user_pref("xpinstall.signatures.required", false);',
  # Auto-enable the Sidebery drop-in (foreign installs are disabled by default).
  'user_pref("extensions.autoDisableScopes", 0);',
  # Let the chrome layer show through the content (homepage artwork).
  'user_pref("browser.tabs.allow_transparent_browser", true);',
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("browser.toolbars.bookmarks.visibility", "always");',
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("app.update.disabledForTesting", true);',
  'user_pref("layout.css.prefers-color-scheme.content-override", 1);',
  'user_pref("browser.theme.content-theme", 1);',
  'user_pref("browser.theme.toolbar-theme", 1);',
  'user_pref("ui.systemUsesDarkTheme", 0);',
  # Ad/tracker blocking: strict content blocking plus a filtering DNS resolver.
  'user_pref("browser.contentblocking.category", "strict");',
  'user_pref("privacy.trackingprotection.enabled", true);',
  'user_pref("privacy.trackingprotection.socialtracking.enabled", true);',
  'user_pref("network.trr.mode", 2);',
  'user_pref("network.trr.uri", "https://dns.adguard-dns.com/dns-query");',
  # Stronger blocking: no third-party cookies, no notification/geo prompts.
  'user_pref("network.cookie.cookieBehavior", 5);',
  'user_pref("permissions.default.desktop-notification", 2);',
  'user_pref("geo.enabled", false);',
  'user_pref("dom.disable_window_move_resize", true);',
  # Speed / memory: unload idle tabs, drop bfcache viewers, no preloads.
  'user_pref("browser.tabs.unloadOnLowMemory", true);',
  'user_pref("browser.tabs.min_inactive_duration_before_unload", 1800000);',
  'user_pref("browser.sessionhistory.max_total_viewers", 0);',
  'user_pref("browser.newtab.preload", false);',
  'user_pref("browser.newtabpage.activity-stream.prerender", false);',
  'user_pref("dom.ipc.processPrelaunch.enabled", false);',
  'user_pref("dom.ipc.processCount", 4);',
  # Memory caps that don't change behaviour: smaller in-memory caches and undo buffers.
  'user_pref("browser.cache.memory.capacity", 65536);',
  'user_pref("media.memory_cache_max_size", 4096);',
  'user_pref("browser.sessionstore.max_tabs_undo", 5);',
  'user_pref("browser.sessionstore.max_windows_undo", 1);',
  'user_pref("media.autoplay.default", 5);',
  'user_pref("media.autoplay.blocking_policy", 2);',
  # Perceived speed: restore tabs lazily, prefetch what you are likely to open.
  'user_pref("browser.sessionstore.restore_on_demand", true);',
  'user_pref("browser.sessionstore.restore_tabs_lazily", true);',
  'user_pref("browser.urlbar.speculativeConnect.enabled", true);',
  # Firefox Suggest / urlbar suggestions fully off: no keystrokes to search
  # engines, no Merino/quick-suggest, no history/bookmark dropdowns.
  'user_pref("browser.urlbar.suggest.searches", false);',
  'user_pref("browser.urlbar.suggest.history", false);',
  'user_pref("browser.urlbar.suggest.bookmark", false);',
  'user_pref("browser.urlbar.suggest.openpage", false);',
  'user_pref("browser.urlbar.suggest.remotetab", false);',
  'user_pref("browser.urlbar.suggest.topsites", false);',
  'user_pref("browser.urlbar.suggest.engines", false);',
  'user_pref("browser.urlbar.suggest.recentsearches", false);',
  'user_pref("browser.urlbar.suggest.clipboard", false);',
  'user_pref("browser.urlbar.suggest.calculator", false);',
  'user_pref("browser.urlbar.suggest.quickactions", false);',
  'user_pref("browser.urlbar.suggest.weather", false);',
  'user_pref("browser.urlbar.suggest.trending", false);',
  'user_pref("browser.urlbar.suggest.temporal", false);',
  'user_pref("browser.urlbar.suggest.quicksuggest.all", false);',
  'user_pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);',
  'user_pref("browser.urlbar.suggest.quicksuggest.sponsored", false);',
  'user_pref("browser.urlbar.quicksuggest.online.enabled", false);',
  'user_pref("browser.urlbar.quickSuggestOnlineAvailable", false);',
  'user_pref("browser.urlbar.quicksuggest.enabled", false);',
  'user_pref("network.prefetch-next", true);',
  'user_pref("network.dns.disablePrefetch", false);',
  'user_pref("browser.tabs.remote.warmup.enabled", false);',
  'user_pref("dom.ipc.processCount", 4);',
  # Memory caps that don't change behaviour: smaller in-memory caches and undo buffers.
  'user_pref("browser.cache.memory.capacity", 65536);',
  'user_pref("media.memory_cache_max_size", 4096);',
  'user_pref("browser.sessionstore.max_tabs_undo", 5);',
  'user_pref("browser.sessionstore.max_windows_undo", 1);'
) -Encoding ASCII

# Stop any running instance: close the window gracefully first, so the
# session and extension state are written cleanly; force only as a fallback.
$running = Get-Process firefox -ErrorAction SilentlyContinue
if ($running) {
  $running | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  Start-Sleep -Seconds 4
  Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
}
$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "0"
Start-Process -FilePath $LibreWolfBin -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote")
Write-Output "Launched LibreWolf with MERCURY profile $ProfileDir"










