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

# 4. Alt+Click opens links in the glance overlay (chrome-js/mercury.uc.js
#    exposes window.mercuryGlance for this).
$clicks = Join-Path $Src "browser\actors\ClickHandlerParent.sys.mjs"
$c = Get-Content $clicks -Raw
if ($c -notmatch "MERCURY: Alt\+Click") {
  $anchor = @'
    if (window.openLinkIn === undefined) {
      return;
    }
'@
  $replacement = @'
    if (window.openLinkIn === undefined) {
      return;
    }

    // MERCURY: Alt+Click opens the link in the glance overlay instead of the
    // default action (save / open in current tab).
    if (
      data.altKey &&
      data.href &&
      !data.ctrlKey &&
      !data.shiftKey &&
      !data.metaKey &&
      data.button == 0
    ) {
      try {
        window.mercuryGlance?.open(data.href);
      } catch (ex) {
        console.error(ex);
      }
      return;
    }
'@
  $idx = $c.IndexOf($anchor)
  if ($idx -lt 0) { Write-Error "ClickHandlerParent.sys.mjs: anchor not found"; exit 1 }
  $c = $c.Substring(0, $idx) + $replacement + $c.Substring($idx + $anchor.Length)
  [IO.File]::WriteAllText($clicks, $c, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "ClickHandlerParent.sys.mjs: glance on Alt+Click inserted"
} else {
  Write-Output "ClickHandlerParent.sys.mjs: already patched"
}

# 5. Windows Hello largeBlob: do not forward largeBlob requests to the
#    platform authenticator (it rejects them with InvalidStateError, which
#    breaks passkey creation for RPs that ask for it, e.g. Google).
$waService = Join-Path $Src "dom\webauthn\WinWebAuthnService.cpp"
$w = Get-Content $waService -Raw
if ($w -notmatch "MERCURY: leave largeBlobSupport") {
  $pairs = @(
    @("largeBlobSupport = WEBAUTHN_LARGE_BLOB_SUPPORT_REQUIRED;", "/* MERCURY: largeBlob not forwarded to Windows Hello. */ (void)largeBlobSupportRequired;"),
    @("largeBlobSupport = WEBAUTHN_LARGE_BLOB_SUPPORT_PREFERRED;", "/* MERCURY: see REQUIRED replacement above. */"),
    @("credLargeBlobOperation = WEBAUTHN_CRED_LARGE_BLOB_OPERATION_GET;", "/* MERCURY: operation stays NONE. */"),
    @("credLargeBlobOperation = WEBAUTHN_CRED_LARGE_BLOB_OPERATION_SET;", "/* MERCURY: operation stays NONE. */")
  )
  foreach ($pair in $pairs) {
    if ($w.IndexOf($pair[0]) -lt 0) { Write-Output "WinWebAuthnService.cpp: pattern not found (skipped): $($pair[0])"; continue }
    $w = $w.Replace($pair[0], $pair[1])
  }
  [IO.File]::WriteAllText($waService, $w, (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "WinWebAuthnService.cpp: largeBlob forwarding disabled"
} else {
  Write-Output "WinWebAuthnService.cpp: already patched"
}



