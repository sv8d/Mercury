# Builds the MERCURY installer:
#   1. generates a clean seeded profile template (fresh profile + theme +
#      chrome JS loader + prefs, no user data)
#   2. compiles installer\MERCURY-Setup.exe with Inno Setup
#
# Usage: powershell -ExecutionPolicy Bypass -File installer\make-installer.ps1
# Optional: -SkipTemplate to reuse an existing profile-template.
param(
  [string]$AppDir = "E:\browsers\firefox-src\firefox-162.0\obj-mercury\dist\bin",
  [string]$BenchProfile = "E:\bench\mercury-built-profile",
  [switch]$SkipTemplate
)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$installerDir = Join-Path $repo "installer"
$templateDir = Join-Path $installerDir "profile-template"
$exe = Join-Path $AppDir "firefox.exe"
if (-not (Test-Path $exe)) { Write-Error "app not found: $exe (build MERCURY first)"; exit 1 }

function Stop-Mercury {
  $running = Get-Process firefox -ErrorAction SilentlyContinue
  if ($running) {
    $running | ForEach-Object { $_.CloseMainWindow() | Out-Null }
    Start-Sleep -Seconds 4
    Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
  }
}

function Invoke-MercuryProfile([string]$ProfileDir, [int]$WaitSec = 12) {
  Stop-Mercury
  $env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "0"
  $p = Start-Process -FilePath $exe -ArgumentList @("-profile", "`"$ProfileDir`"", "-no-remote") -PassThru
  Start-Sleep -Seconds $WaitSec
  Stop-Mercury
  Write-Output "profile run done: $ProfileDir"
}

if (-not $SkipTemplate) {
  # Start from a clean template directory (safety: only ever this subpath).
  $expected = [IO.Path]::GetFullPath((Join-Path $installerDir "profile-template"))
  $resolved = [IO.Path]::GetFullPath($templateDir)
  if ($resolved -ne $expected) { Write-Error "unexpected template path: $resolved"; exit 1 }
  if (Test-Path $templateDir) { Remove-Item $templateDir -Recurse -Force }
  New-Item -ItemType Directory -Force $templateDir | Out-Null

  # 1. Let the binary create a fresh profile skeleton.
  Invoke-MercuryProfile $templateDir 12

  # 2. Inject the fx-autoconfig loader (utils + resources) from the bench profile.
  $chromeDir = Join-Path $templateDir "chrome"
  New-Item -ItemType Directory -Force $chromeDir | Out-Null
  Copy-Item (Join-Path $BenchProfile "chrome\utils") (Join-Path $chromeDir "utils") -Recurse -Force
  if (Test-Path (Join-Path $BenchProfile "chrome\resources")) {
    Copy-Item (Join-Path $BenchProfile "chrome\resources") (Join-Path $chromeDir "resources") -Recurse -Force
  }

  # 2b. Drop the Sidebery XPI into the template profile (AddonManager adopts
  #     it on next launch; distribution/extensions installs do not fire here).
  $sideberyXpi = Join-Path $AppDir "browser\distribution\extensions\{3c078156-979c-498b-8990-85f7987dd929}.xpi"
  if (-not (Test-Path $sideberyXpi)) {
    $sideberyXpi = "E:\browsers\sidebery\dist\sidebery-5.7.0.zip"
  }
  $extDir = Join-Path $templateDir "extensions"
  New-Item -ItemType Directory -Force $extDir | Out-Null
  Copy-Item $sideberyXpi (Join-Path $extDir "{3c078156-979c-498b-8990-85f7987dd929}.xpi") -Force
  Write-Output "sidebery xpi seeded into template profile"

  # 2c. Same drop-in for uBlock Origin (from the bench profile), so fresh
  #     installs get ad blocking out of the box.
  $uboSrc = Join-Path $BenchProfile "extensions\uBlock0@raymondhill.net.xpi"
  if (Test-Path $uboSrc) {
    Copy-Item $uboSrc (Join-Path $extDir "uBlock0@raymondhill.net.xpi") -Force
    Write-Output "ublock xpi seeded into template profile"
  } else {
    Write-Output "WARNING: uBlock XPI not found at $uboSrc - template will ship without it"
  }

  # 3. Deploy theme + chrome JS + user.js via the launcher (it also launches).
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo "validation\librewolf\run-mercury-built.ps1") -ProfileDir $templateDir
  Start-Sleep -Seconds 12
  Stop-Mercury

  # 3b. Apply the strengthened uBO filter selection to the template profile
  #     (persists in its extension storage, kept during cleanup below).
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo "validation\librewolf\capture-built-firefox.ps1") -ProfileDir $templateDir -Probe -ProbeScript ubo-fix-probe.js
  # Restore the full user.js (the capture harness writes a subset).
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo "validation\librewolf\run-mercury-built.ps1") -ProfileDir $templateDir
  Start-Sleep -Seconds 12
  Stop-Mercury

  # 4. Make sure the loader is enabled, then strip runtime junk for a clean seed.
  $userJs = Join-Path $templateDir "user.js"
  $uc = Get-Content $userJs -Raw
  if ($uc -notmatch "userChromeJS\.enabled") {
    Add-Content -Path $userJs -Value 'user_pref("userChromeJS.enabled", true);' -Encoding ASCII
  }
  foreach ($junk in @("cache2", "startupCache", "safebrowsing", "thumbnails", "shadercache", "sessionstore-backups")) {
    $j = Join-Path $templateDir $junk
    if (Test-Path $j) { Remove-Item $j -Recurse -Force }
  }
  # Force AddonManager to rescan extensions/ on the installed profile's first
  # run (the template's extensions.json carries template-absolute paths).
  foreach ($f in @("extensions.json", "extension-preferences.json", "extension-settings.json")) {
    $ef = Join-Path $templateDir $f
    if (Test-Path $ef) { Remove-Item $ef -Force }
  }
  Get-ChildItem $templateDir -File -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -like "*.sqlite*" -or $_.Name -like "sessionstore*" -or $_.Name -like "compatibility.ini" -or $_.Name -eq ".parentlock"
  } | Remove-Item -Force -ErrorAction SilentlyContinue
  Get-ChildItem $templateDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
    $_.Name -like "*.sqlite-wal" -or $_.Name -like "*.sqlite-shm" -or $_.Name -like "*.sqlite-journal"
  } | Remove-Item -Force -ErrorAction SilentlyContinue
  Write-Output "template ready: $templateDir"
}

# Bundle uBO into the app's distribution/extensions as well (redundant with
# the seeded profile drop-in; helps profiles created outside the template).
$distExt = Join-Path $AppDir "browser\distribution\extensions"
New-Item -ItemType Directory -Force $distExt | Out-Null
$uboAppSrc = Join-Path $BenchProfile "extensions\uBlock0@raymondhill.net.xpi"
if (Test-Path $uboAppSrc) {
  Copy-Item $uboAppSrc (Join-Path $distExt "uBlock0@raymondhill.net.xpi") -Force
  Write-Output "ublock bundled into distribution\extensions"
}

# Locate Inno Setup compiler.
$iscc = @(
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
  "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
  "C:\Program Files\Inno Setup 6\ISCC.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { Write-Error "ISCC.exe not found - install Inno Setup 6 (winget install JRSoftware.InnoSetup)"; exit 1 }

New-Item -ItemType Directory -Force (Join-Path $installerDir "Output") | Out-Null
& $iscc "/DAppDir=$AppDir" "/DTemplateDir=$templateDir" (Join-Path $installerDir "mercury.iss")
if ($LASTEXITCODE -ne 0) { Write-Error "ISCC failed with exit code $LASTEXITCODE"; exit 1 }
$setup = Join-Path $installerDir "Output\MERCURY-Setup.exe"
Write-Output "installer built: $setup ($([Math]::Round((Get-Item $setup).Length / 1MB, 1)) MB)"
