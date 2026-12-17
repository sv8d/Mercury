# MERCURY foundation bake-off harness.
# Measures launch-to-window time, process-tree memory, and idle CPU for a browser
# executable. Engine-agnostic: works for Firefox-based and Chromium-based builds.
#
# Example:
#   .\bench.ps1 -Name zen -Exe E:\b\zen\engine\obj-...\dist\bin\zen.exe `
#               -ProfileDir E:\bench\zen-profile -Url about:blank -Samples 3
#
# -Engine selects the profile argument style: "chromium" (default,
# --user-data-dir) or "firefox" (-profile).
#
# Notes:
# - "Cold" = first launch with the given profile directory; "warm" = later launches.
# - Window readiness is approximated by a non-zero MainWindowHandle plus a
#   non-empty title. Time to *usable* UI still needs a manual/interactive check.
# - The OS file cache cannot be flushed without admin rights, so cold-start
#   numbers are comparable across candidates but not true disk-cold starts.

param(
  [Parameter(Mandatory = $true)][string]$Name,
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$ProfileDir,
  [string]$Url = "about:blank",
  [string[]]$ExtraArgs = @(),
  [int]$Samples = 3,
  [int]$IdleSeconds = 30,
  [int]$SettleSeconds = 10,
  [ValidateSet("chromium", "firefox")][string]$Engine = "chromium",
  [string]$OutDir = "E:\mercury\validation\results"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $ProfileDir | Out-Null
New-Item -ItemType Directory -Force $OutDir | Out-Null
$profileArg = if ($Engine -eq "firefox") { "-profile `"$ProfileDir`"" } else { "--user-data-dir=`"$ProfileDir`"" }

function Get-ProcessTree([int]$RootId) {
  $all = Get-CimInstance Win32_Process
  $ids = [System.Collections.Generic.List[int]]::new()
  $ids.Add($RootId)
  $changed = $true
  while ($changed) {
    $changed = $false
    foreach ($p in $all) {
      if ($ids.Contains([int]$p.ParentProcessId) -and -not $ids.Contains([int]$p.ProcessId)) {
        $ids.Add([int]$p.ProcessId)
        $changed = $true
      }
    }
  }
  return $ids
}

function Measure-Tree([int]$RootId) {
  $ids = Get-ProcessTree $RootId
  $ws = 0L; $priv = 0L; $cpu = 0.0; $count = 0
  foreach ($id in $ids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p) {
      $ws += $p.WorkingSet64
      $priv += $p.PrivateMemorySize64
      $cpu += $p.TotalProcessorTime.TotalSeconds
      $count++
    }
  }
  return [pscustomobject]@{ Processes = $count; WorkingSetMB = [math]::Round($ws / 1MB, 1); PrivateMB = [math]::Round($priv / 1MB, 1); CpuSeconds = [math]::Round($cpu, 2) }
}

function Stop-Tree([int]$RootId) {
  foreach ($id in (Get-ProcessTree $RootId)) {
    Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 3
}

$results = @()
for ($sample = 1; $sample -le $Samples; $sample++) {
  $firstLaunch = -not (Test-Path (Join-Path $ProfileDir "bench-launched"))
  $args = @($profileArg, $Url) + $ExtraArgs
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $proc = Start-Process -FilePath $Exe -ArgumentList $args -PassThru
  $rootId = $proc.Id
  try { [void]$proc.WaitForInputIdle(30000) } catch { }
  $handle = 0
  while ($sw.Elapsed.TotalSeconds -lt 60) {
    $p = Get-Process -Id $rootId -ErrorAction SilentlyContinue
    if ($p -and $p.MainWindowHandle -ne 0 -and $p.MainWindowTitle) {
      $handle = $p.MainWindowHandle
      break
    }
    Start-Sleep -Milliseconds 100
  }
  $sw.Stop()
  if ($handle -eq 0) {
    Write-Warning "$Name sample ${sample}: window not detected within 60s"
  }
  Start-Sleep -Seconds $SettleSeconds
  $settled = Measure-Tree $rootId
  $idleBefore = $settled.CpuSeconds
  Start-Sleep -Seconds $IdleSeconds
  $after = Measure-Tree $rootId
  $idleCpu = [math]::Round($after.CpuSeconds - $idleBefore, 2)
  $results += [pscustomobject]@{
    Name = $Name
    Sample = $sample
    Launch = if ($firstLaunch) { "cold-profile" } else { "warm-profile" }
    TimeToWindowMs = [int]$sw.Elapsed.TotalMilliseconds
    Processes = $settled.Processes
    WorkingSetMB = $settled.WorkingSetMB
    PrivateMB = $settled.PrivateMB
    IdleCpuSeconds = $idleCpu
    IdleCpuPercent = [math]::Round(100.0 * $idleCpu / $IdleSeconds, 2)
    Exe = $Exe
    Engine = $Engine
    Url = $Url
    Timestamp = (Get-Date).ToString("o")
  }
  New-Item -ItemType File -Force (Join-Path $ProfileDir "bench-launched") | Out-Null
  Stop-Tree $rootId
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$csv = Join-Path $OutDir "bench-$Name-$stamp.csv"
$results | Export-Csv -NoTypeInformation -Path $csv
$results | Format-Table -AutoSize
Write-Output "RESULT_CSV=$csv"
