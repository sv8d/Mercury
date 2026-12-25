# Generates the MERCURY favicon set from the three masters in E:\mercury:
#   favicon-paper.png / favicon-ink.png / favicon-roman.png
#
# Outputs:
#   - source branding: default16/32/48/64/128.png (paper), firefox.ico +
#     firefox64.ico (roman), about logos (paper/ink) and the about.png card (roman)
#   - Sidebery fork assets: src/assets/favicons/*.png (48px)
#   - base64 data URIs (32px) embedded into chrome-js/mercury.uc.js between
#     the MERCURY_FAVICON_DATA markers
#
# Usage: powershell -ExecutionPolicy Bypass -File make-favicon.ps1
param(
  [string]$MasterDir = "E:\mercury",
  [string]$BrandingDir = "E:\browsers\firefox-src\firefox-162.0\browser\branding\mercury",
  [string]$UcJs = "E:\mercury\validation\librewolf\chrome-js\mercury.uc.js",
  [string]$ForkAssets = "E:\browsers\sidebery\src\assets\favicons"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$paper = [System.Drawing.ColorTranslator]::FromHtml("#efece3")
$inkTile = [System.Drawing.ColorTranslator]::FromHtml("#1e1e1e")
$ivory = [System.Drawing.ColorTranslator]::FromHtml("#e6e4df")

function Load-Square([string]$Path) {
  $img = [System.Drawing.Bitmap]::FromFile($Path)
  # Trim transparent borders (with a small margin) so the artwork fills the
  # frame - Windows and browsers display icons full-bleed, and template
  # padding would make the mark look small next to other apps.
  $minX = $img.Width; $minY = $img.Height; $maxX = -1; $maxY = -1
  for ($y = 0; $y -lt $img.Height; $y += 2) {
    for ($x = 0; $x -lt $img.Width; $x += 2) {
      if ($img.GetPixel($x, $y).A -gt 8) {
        if ($x -lt $minX) { $minX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  if ($maxX -lt 0) {
    $minX = 0; $minY = 0; $maxX = $img.Width - 1; $maxY = $img.Height - 1
  }
  $bw = $maxX - $minX + 1
  $bh = $maxY - $minY + 1
  $margin = [int][Math]::Ceiling([Math]::Max($bw, $bh) * 0.02)
  $minX = [Math]::Max(0, $minX - $margin)
  $minY = [Math]::Max(0, $minY - $margin)
  $maxX = [Math]::Min($img.Width - 1, $maxX + $margin)
  $maxY = [Math]::Min($img.Height - 1, $maxY + $margin)
  $bw = $maxX - $minX + 1
  $bh = $maxY - $minY + 1
  $side = [Math]::Min($bw, $bh)
  $cx = $minX + [int](($bw - $side) / 2)
  $cy = $minY + [int](($bh - $side) / 2)
  $bmp = New-Object System.Drawing.Bitmap($side, $side)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.DrawImage($img, (New-Object System.Drawing.Rectangle(0, 0, $side, $side)), (New-Object System.Drawing.Rectangle($cx, $cy, $side, $side)), [System.Drawing.GraphicsUnit]::Pixel)
  $g.Dispose()
  $img.Dispose()
  return $bmp
}

function Resize-To([System.Drawing.Bitmap]$Src, [int]$Size) {
  $dst = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($Src, 0, 0, $Size, $Size)
  $g.Dispose()
  return $dst
}

function Save-Sized([System.Drawing.Bitmap]$Src, [int]$Size, [string]$Path) {
  $bmp = Resize-To $Src $Size
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

function Get-PngBytes([System.Drawing.Bitmap]$Bmp) {
  $ms = New-Object IO.MemoryStream
  $Bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $ms.Dispose()
  return $bytes
}

function Save-IcoFrom([System.Drawing.Bitmap]$Src, [int[]]$Sizes, [string]$Path) {
  $blobs = @()
  foreach ($s in $Sizes) {
    $bmp = Resize-To $Src $s
    $blobs += ,([byte[]](Get-PngBytes $bmp))
    $bmp.Dispose()
  }
  $stream = [IO.File]::Create($Path)
  $bw = New-Object IO.BinaryWriter($stream)
  $bw.Write([UInt16]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]$Sizes.Count)
  $offset = 6 + 16 * $Sizes.Count
  for ($i = 0; $i -lt $Sizes.Count; $i++) {
    $s = $Sizes[$i]
    $len = $blobs[$i].Length
    $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s }))
    $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s }))
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$len)
    $bw.Write([UInt32]$offset)
    $offset += $len
  }
  foreach ($b in $blobs) { $bw.Write($b) }
  $bw.Flush()
  $bw.Close()
  $stream.Close()
}

$masters = @{
  paper = Load-Square (Join-Path $MasterDir "favicon-paper.png")
  ink = Load-Square (Join-Path $MasterDir "favicon-ink.png")
  roman = Load-Square (Join-Path $MasterDir "favicon-roman.png")
}

# ---- Branding jar favicons (paper master, static fallback) ------------------
foreach ($s in @(16, 32, 48, 64, 128)) {
  Save-Sized $masters.paper $s (Join-Path $BrandingDir "default$s.png")
  Write-Output "default$s.png (paper)"
}

# ---- ICOs (roman master, static) ---------------------------------------------
Save-IcoFrom $masters.roman @(16, 24, 32, 48, 64, 128, 256) (Join-Path $BrandingDir "firefox.ico")
Save-IcoFrom $masters.roman @(16, 24, 32, 48, 64) (Join-Path $BrandingDir "firefox64.ico")
Write-Output "firefox.ico + firefox64.ico (roman)"
# Standalone per-version ICOs (e.g. for the desktop shortcut icon location).
foreach ($k in @("paper", "ink", "roman")) {
  Save-IcoFrom $masters[$k] @(16, 24, 32, 48, 64, 128, 256) (Join-Path $PSScriptRoot "mercury-$k.ico")
}
Write-Output "standalone mercury-{paper,ink,roman}.ico"

# ---- About logos --------------------------------------------------------------
$content = Join-Path $BrandingDir "content"
Save-Sized $masters.paper 256 (Join-Path $content "about-logo.png")
Save-Sized $masters.paper 512 (Join-Path $content "about-logo@2x.png")
Save-Sized $masters.ink 192 (Join-Path $content "about-logo-private.png")
Save-Sized $masters.ink 384 (Join-Path $content "about-logo-private@2x.png")
Write-Output "about logos (paper/ink)"

# ---- about.png card: ink tile, roman mark, serif name ------------------------
$card = New-Object System.Drawing.Bitmap(300, 236)
$cg = [System.Drawing.Graphics]::FromImage($card)
$cg.Clear($inkTile)
$dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, [System.Drawing.ColorTranslator]::FromHtml("#383838")))
for ($dy = 1; $dy -lt 236; $dy += 3) {
  for ($dx = 1; $dx -lt 300; $dx += 3) {
    $cg.FillRectangle($dot, $dx, $dy, 1, 1)
  }
}
$dot.Dispose()
$roman150 = Resize-To $masters.roman 150
$cg.DrawImage($roman150, 75, 16)
$roman150.Dispose()
$nameFont = New-Object System.Drawing.Font("Georgia", 26, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$nameBrush = New-Object System.Drawing.SolidBrush($ivory)
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$cg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$cg.DrawString("MERCURY", $nameFont, $nameBrush, (New-Object System.Drawing.PointF(150, 190)), $fmt)
$fmt.Dispose(); $nameFont.Dispose(); $nameBrush.Dispose(); $cg.Dispose()
$card.Save((Join-Path $content "about.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$card.Dispose()
Write-Output "about.png card (roman)"

# ---- Sidebery fork assets (48px) ----------------------------------------------
New-Item -ItemType Directory -Force $ForkAssets | Out-Null
foreach ($k in @("paper", "ink", "roman")) {
  Save-Sized $masters[$k] 48 (Join-Path $ForkAssets "favicon-$k.png")
}
Write-Output "fork assets (48px)"

# ---- Data URIs for mercury.uc.js (32px) ----------------------------------------
$entries = @()
foreach ($k in @("paper", "ink", "roman")) {
  $bmp = Resize-To $masters[$k] 32
  $b64 = [Convert]::ToBase64String((Get-PngBytes $bmp))
  $bmp.Dispose()
  $entries += "    $k`: `"data:image/png;base64,$b64`","
}
$snippet = @"
  // MERCURY_FAVICON_DATA_START
  const MERCURY_FAVICON_DATA = {
$($entries -join "`r`n")
  };
  // MERCURY_FAVICON_DATA_END
"@
$uc = Get-Content $UcJs -Raw
$pattern = "(?s)  // MERCURY_FAVICON_DATA_START.*?// MERCURY_FAVICON_DATA_END"
if ($uc -notmatch $pattern) { Write-Error "favicon markers not found in $UcJs"; exit 1 }
$uc = [regex]::Replace($uc, $pattern, $snippet.TrimEnd())
[IO.File]::WriteAllText($UcJs, $uc, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "mercury.uc.js data URIs updated"

foreach ($k in @("paper", "ink", "roman")) { $masters[$k].Dispose() }
Write-Output "done"
