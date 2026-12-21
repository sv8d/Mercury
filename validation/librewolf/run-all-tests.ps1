# MERCURY regression suite.
#   Quick (default): static checks only - fast, no browser launch.
#   -Full: also launches the browser for the live probes (slow, ~10 min).
# Usage: powershell -ExecutionPolicy Bypass -File run-all-tests.ps1 [-Full]
param([switch]$Full)
$ErrorActionPreference = "Stop"
$repo = "E:\mercury"
$js = Join-Path $repo "validation\librewolf\chrome-js\mercury.uc.js"
$css = Join-Path $repo "validation\librewolf\userChrome.css"
$content = Join-Path $repo "validation\librewolf\userContent.css"
$results = @()

function Add-Result($name, $ok, $info = "") {
  $script:results += [pscustomobject]@{ Test = $name; Result = if ($ok) { "PASS" } else { "FAIL" }; Info = $info }
}

# 1. Chrome JS parses.
& node --check $js 2>$null
Add-Result "chrome JS syntax" ($LASTEXITCODE -eq 0)

# 2. CSS braces balanced.
foreach ($f in @($css, $content)) {
  $text = [IO.File]::ReadAllText($f)
  $open = ([regex]::Matches($text, '\{')).Count
  $close = ([regex]::Matches($text, '\}')).Count
  Add-Result ("braces balanced: " + (Split-Path $f -Leaf)) ($open -eq $close) "$open/$close"
}

# 3. No BOM in files the build tools parse.
foreach ($f in @($js, $css, $content)) {
  $bytes = [IO.File]::ReadAllBytes($f)
  $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
  Add-Result ("no BOM: " + (Split-Path $f -Leaf)) (-not $hasBom)
}

# 4. Theme keeps the native-shape contract (no blanket geometry reset).
$themeCss = [IO.File]::ReadAllText($css)
Add-Result "no universal border-radius reset" (-not ($themeCss -match '(?m)^\s*\*\s*\{[^}]*border-radius'))

if ($Full) {
  $runner = Join-Path $repo "validation\librewolf\capture-built-firefox.ps1"
  $probes = @(
    @{ Name = "history gate (native)"; Script = "gate-probe.js" },
    @{ Name = "pause/hibernate UX"; Script = "history-pause-probe.js" },
    @{ Name = "content prefers-dark"; Script = "prefers-dark-probe.js" },
    @{ name = "search engines"; Script = "search-engines-probe.js" }
  )
  foreach ($probe in $probes) {
    Get-Process firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $out = & powershell -ExecutionPolicy Bypass -File $runner -Probe -ProbeScript $probe.Script 2>&1 | Out-String
    $ok = $out -match 'PASS|"plain"|"pausedTab"|"pausedSite"|"pausedGlobal"|"resumed"|Google' -and $out -notmatch 'FATAL|SOCKET_ERROR'
    Add-Result $probe.Name $ok ($out.Trim() -split "`n" | Select-Object -Last 1)
  }
}

$results | Format-Table -AutoSize
$failed = ($results | Where-Object Result -eq "FAIL").Count
Write-Output ("{0} passed, {1} failed" -f ($results.Count - $failed), [int]$failed)
exit $failed

