# Applies the MERCURY source patches to a Firefox/LibreWolf source tree.
#
#   powershell -ExecutionPolicy Bypass -File apply-mercury-patches.ps1 -Src E:\browsers\firefox-src\firefox-162.0
#
# Idempotent: each patch checks whether it was already applied.
# Currently: the Places history gate (per-tab / per-site / global pause).
param(
  [Parameter(Mandatory = $true)][string]$Src
)
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$places = Join-Path $Src "toolkit\components\places"

if (-not (Test-Path $places)) { Write-Error "Not a Firefox source tree: $Src"; exit 1 }

# 1. Policy header.
Copy-Item (Join-Path $here "MercuryHistoryPolicy.h") (Join-Path $places "MercuryHistoryPolicy.h") -Force
Write-Output "policy header: copied"

# 2. Export it from moz.build.
$mozBuild = Join-Path $places "moz.build"
$mb = Get-Content $mozBuild -Raw
if ($mb -notmatch "MercuryHistoryPolicy\.h") {
  $mb = $mb -replace '(?m)^(\s*"INativePlacesEventCallback\.h",\r?\n)', "`$1        `"MercuryHistoryPolicy.h`",`r`n"
  if ($mb -match "MercuryHistoryPolicy\.h") {
    [IO.File]::WriteAllText($mozBuild, $mb, (New-Object System.Text.UTF8Encoding($false)))
    Write-Output "moz.build: added MercuryHistoryPolicy.h"
  } else {
    Write-Error "moz.build: EXPORTS.mozilla.places anchor not found"
    exit 1
  }
} else {
  Write-Output "moz.build: already patched"
}

# 3. Gate in History::VisitURI (the single choke point for recorded visits).
$history = Join-Path $places "History.cpp"
$h = Get-Content $history -Raw
if ($h -notmatch "MercuryHistoryShouldExcludeURI") {
  $h = $h -replace '(#include "mozilla/Attributes\.h")', "`$1`r`n#include `"mozilla/places/MercuryHistoryPolicy.h`""
  $needle = @'
  if (IsShuttingDown()) {
    return NS_OK;
  }
'@
  $replacement = @'
  if (IsShuttingDown()) {
    return NS_OK;
  }

  // MERCURY history policy: the single choke point for all recorded visits
  // (content-process IPC path and parent-process docshell path alike).
  if (MercuryHistoryShouldExcludeURI(aURI)) {
    return NS_OK;
  }
'@
  $visitIdx = $h.IndexOf("History::VisitURI(")
  $idx = if ($visitIdx -ge 0) { $h.IndexOf($needle, $visitIdx) } else { -1 }
  if ($idx -lt 0) { Write-Error "History.cpp: VisitURI anchor not found"; exit 1 }
  $h = $h.Substring(0, $idx) + $replacement + $h.Substring($idx + $needle.Length)
  [IO.File]::WriteAllText($history, $h, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "History.cpp: gate inserted"
} else {
  Write-Output "History.cpp: already patched"
}



