# Installs the MERCURY Sidebery fork into the MERCURY Browser profile and
# launches it. Requires a build with MOZ_REQUIRE_SIGNING= (unsigned add-ons).
# Usage: powershell -ExecutionPolicy Bypass -File finalize-sidebery.ps1
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$id = "{3c078156-979c-498b-8990-85f7987dd929}"
$profile = "E:\bench\mercury-built-profile"
$xpi = Join-Path $profile "extensions\$id.xpi"
$built = "E:\browsers\sidebery\dist\sidebery-5.7.0.zip"
$backup = "E:\bench\sidebery-store-backup.xpi"

if (-not (Test-Path $built)) { Write-Error "Sidebery build not found: $built (run npm run build.ext in E:\browsers\sidebery)"; exit 1 }
$running = Get-Process firefox -ErrorAction SilentlyContinue
if ($running) {
  $running | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  Start-Sleep -Seconds 4
  Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 1
}
if ((Test-Path $xpi) -and -not (Test-Path $backup)) {
  Copy-Item $xpi $backup -Force
}
Copy-Item $built $xpi -Force
Write-Output "Sidebery fork installed into $profile"

# Also ship it with the browser: distribution extensions are installed into
# every new profile (this is how LibreWolf bundles uBO).
$dist = "E:\browsers\firefox-src\firefox-162.0\obj-mercury\dist\bin\browser\distribution\extensions"
if (Test-Path (Split-Path $dist -Parent)) {
  New-Item -ItemType Directory -Force $dist | Out-Null
  Copy-Item $built (Join-Path $dist "$id.xpi") -Force
  Write-Output "Sidebery fork bundled into distribution\extensions"
}

& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo "validation\librewolf\run-mercury-built.ps1")
