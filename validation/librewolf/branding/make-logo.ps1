# Generates the MERCURY icon set from logo.png (the winged-helmet line art).
#
#   powershell -ExecutionPolicy Bypass -File make-logo.ps1 [-Src E:\mercury\logo.png]
#
# Outputs:
#   validation/librewolf/branding/mercury-<size>.png  (and copies into the
#   source branding dir as default<size>.png)
#   validation/librewolf/branding/mercury.ico         (firefox.ico)
#   about-logo*.png + about-wordmark.svg in the source branding dir.
param(
  [string]$Src = "E:\mercury\logo.png",
  [string]$BrandingDir = "E:\browsers\firefox-src\firefox-162.0\browser\branding\mercury",
  [string]$OutDir = "E:\mercury\validation\librewolf\branding"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
public class MercuryHelmetFill {
  // Fills the interior of the closed outline: flood fill the outside from the
  // border; everything not outside and not outline becomes solid.
  public static Bitmap Fill(Bitmap src, int threshold) {
    int w = src.Width, h = src.Height;
    bool[] solid = new bool[w * h];
    bool[] outside = new bool[w * h];
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++)
        solid[y * w + x] = src.GetPixel(x, y).A > threshold;
    var q = new System.Collections.Generic.Queue<int>();
    for (int x = 0; x < w; x++) { q.Enqueue(x); q.Enqueue((h - 1) * w + x); }
    for (int y = 0; y < h; y++) { q.Enqueue(y * w); q.Enqueue(y * w + w - 1); }
    while (q.Count > 0) {
      int i = q.Dequeue();
      if (outside[i] || solid[i]) continue;
      outside[i] = true;
      int x = i % w, y = i / w;
      if (x > 0) q.Enqueue(i - 1);
      if (x < w - 1) q.Enqueue(i + 1);
      if (y > 0) q.Enqueue(i - w);
      if (y < h - 1) q.Enqueue(i + w);
    }
    var dst = new Bitmap(w, h);
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++) {
        int i = y * w + x;
        dst.SetPixel(x, y, solid[i] || !outside[i] ? Color.White : Color.Transparent);
      }
    return dst;
  }
}
'@

$paper = [System.Drawing.ColorTranslator]::FromHtml("#efece3")
$bronze = [System.Drawing.ColorTranslator]::FromHtml("#8a6a3c")
$ivory = [System.Drawing.ColorTranslator]::FromHtml("#e6e4df")
$line = [System.Drawing.ColorTranslator]::FromHtml("#d6d1c4")

New-Item -ItemType Directory -Force $OutDir | Out-Null

# ---- Load the mark as an alpha mask, cropped to its content box -------------
$srcImg = [System.Drawing.Bitmap]::FromFile($Src)
$minX = $srcImg.Width; $minY = $srcImg.Height; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $srcImg.Height; $y++) {
  for ($x = 0; $x -lt $srcImg.Width; $x++) {
    if ($srcImg.GetPixel($x, $y).A -gt 16) {
      if ($x -lt $minX) { $minX = $x }; if ($y -lt $minY) { $minY = $y }
      if ($x -gt $maxX) { $maxX = $x }; if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
$cropW = $maxX - $minX + 1
$cropH = $maxY - $minY + 1
$mask = New-Object System.Drawing.Bitmap($cropW, $cropH)
$mg = [System.Drawing.Graphics]::FromImage($mask)
$mg.DrawImage($srcImg, (New-Object System.Drawing.Rectangle(0, 0, $cropW, $cropH)), (New-Object System.Drawing.Rectangle($minX, $minY, $cropW, $cropH)), [System.Drawing.GraphicsUnit]::Pixel)
$mg.Dispose()
$srcImg.Dispose()
# Solid silhouette for the small sizes, where the hairlines disappear.
$silhouetteMask = [MercuryHelmetFill]::Fill($mask, 40)

function Get-TintAttributes([System.Drawing.Color]$fg) {
  $m = New-Object System.Drawing.Imaging.ColorMatrix
  $m.Matrix00 = $fg.R / 255
  $m.Matrix11 = $fg.G / 255
  $m.Matrix22 = $fg.B / 255
  $attr = New-Object System.Drawing.Imaging.ImageAttributes
  $attr.SetColorMatrix($m)
  return $attr
}

# Renders the mark at $Size: thickens the hairlines for small sizes by drawing
# the mask several times with small offsets, then tinting it in one pass.
function Render-Mark([int]$Size, [System.Drawing.Color]$Fg, [double]$Fill = 0.8, [double]$Dilate = 0, [switch]$Silhouette) {
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
  $img = if ($Silhouette) { $silhouetteMask } else { $mask }

  # Fit the mark into the box, centered.
  $box = $Size * $Fill
  $scale = [Math]::Min($box / $cropW, $box / $cropH)
  $w = [int][Math]::Round($cropW * $scale)
  $h = [int][Math]::Round($cropH * $scale)
  $x = [int](($Size - $w) / 2)
  $y = [int](($Size - $h) / 2)
  $rect = New-Object System.Drawing.Rectangle($x, $y, $w, $h)

  $r = [int][Math]::Round($Dilate)
  $offsets = @(@(0, 0))
  if ($r -ge 1) {
    for ($dx = -$r; $dx -le $r; $dx++) {
      for ($dy = -$r; $dy -le $r; $dy++) {
        if ($dx -ne 0 -or $dy -ne 0) { $offsets += ,@($dx, $dy) }
      }
    }
  }
  $attr = Get-TintAttributes $Fg
  foreach ($o in $offsets) {
    $dr = New-Object System.Drawing.Rectangle(($x + $o[0]), ($y + $o[1]), $w, $h)
    $g.DrawImage($img, $dr, 0, 0, $cropW, $cropH, [System.Drawing.GraphicsUnit]::Pixel, $attr)
  }
  $attr.Dispose()
  $g.Dispose()
  return $bmp
}

function New-PaperTile([int]$Size, [System.Drawing.Color]$Fg, [bool]$Dither) {
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear($paper)
  if ($Dither) {
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, $line))
    for ($dy = 1; $dy -lt $Size; $dy += 3) {
      for ($dx = 1; $dx -lt $Size; $dx += 3) {
        $g.FillRectangle($brush, $dx, $dy, 1, 1)
      }
    }
    $brush.Dispose()
  }
  $g.Dispose()
  return $bmp
}

function Composite([System.Drawing.Bitmap]$Bg, [System.Drawing.Bitmap]$Mark) {
  $g = [System.Drawing.Graphics]::FromImage($Bg)
  $g.DrawImage($Mark, 0, 0)
  $g.Dispose()
  return $Bg
}

function Save-Png([System.Drawing.Bitmap]$Bmp, [string]$Path) {
  $Bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
}

# ---- App icons: paper tile + bronze mark ------------------------------------
# size, fill, dilate, silhouette (solid shape for the tiny sizes)
$sizes = @(
  @(16, 0.82, 0.6, $true),
  @(22, 0.84, 0.5, $true),
  @(24, 0.84, 0.5, $true),
  @(32, 0.86, 0.4, $true),
  @(48, 0.87, 0.3, $true),
  @(64, 0.84, 0.5, $false),
  @(128, 0.82, 0.35, $false),
  @(256, 0.80, 0.25, $false)
)
$iconPngs = @{}
foreach ($s in $sizes) {
  $size = $s[0]
  $mark = Render-Mark $size $bronze $s[1] $s[2] -Silhouette:$s[3]
  $tile = New-PaperTile $size $bronze ($size -ge 96)
  $tile = Composite $tile $mark
  $mark.Dispose()
  $out = Join-Path $OutDir "mercury-$size.png"
  Save-Png $tile $out
  # The favicon PNGs (16/32/48/64/128) are the ASCII identity, owned by
  # make-ascii-logo.ps1: only the window-icon sizes are copied here.
  if ($size -in @(22, 24, 256)) {
    Copy-Item $out (Join-Path $BrandingDir "default$size.png") -Force
    Write-Output "icon $size -> default$size.png"
  }
  $iconPngs[$size] = $out
  $tile.Dispose()
}

# ---- ICO writer (PNG-compressed entries) ------------------------------------
function Save-Ico([int[]]$Sizes, [string]$Path) {
  $entries = @()
  $blobs = @()
  foreach ($s in $Sizes) {
    $bytes = [IO.File]::ReadAllBytes($iconPngs[$s])
    $blobs += ,$bytes
    $entries += ,@($s, $bytes.Length)
  }
  $stream = [IO.File]::Create($Path)
  $bw = New-Object IO.BinaryWriter($stream)
  $bw.Write([UInt16]0)            # reserved
  $bw.Write([UInt16]1)            # type: icon
  $bw.Write([UInt16]$Sizes.Count) # count
  $offset = 6 + 16 * $Sizes.Count
  for ($i = 0; $i -lt $Sizes.Count; $i++) {
    $s = $entries[$i][0]; $len = $entries[$i][1]
    $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s })) # width
    $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s })) # height
    $bw.Write([byte]0)   # palette
    $bw.Write([byte]0)   # reserved
    $bw.Write([UInt16]1) # planes
    $bw.Write([UInt16]32)# bit count
    $bw.Write([UInt32]$len)
    $bw.Write([UInt32]$offset)
    $offset += $len
  }
  foreach ($b in $blobs) { $bw.Write($b) }
  $bw.Flush()
  $bw.Close()
  $stream.Close()
}
Save-Ico @(16, 24, 32, 48, 64, 128, 256) (Join-Path $OutDir "mercury.ico")
Copy-Item (Join-Path $OutDir "mercury.ico") (Join-Path $BrandingDir "firefox.ico") -Force
Write-Output "ico -> firefox.ico"
Save-Ico @(16, 24, 32, 48, 64) (Join-Path $BrandingDir "firefox64.ico")
Write-Output "ico64 -> firefox64.ico"

# ---- About-page logos: mark only, transparent background --------------------
$content = Join-Path $BrandingDir "content"
$about = Render-Mark 256 $bronze 0.94 0.2
Save-Png $about (Join-Path $content "about-logo.png")
$about.Dispose()
$about2 = Render-Mark 512 $bronze 0.94 0.15
Save-Png $about2 (Join-Path $content "about-logo@2x.png")
$about2.Dispose()
$priv = Render-Mark 192 $ivory 0.94 0.25
Save-Png $priv (Join-Path $content "about-logo-private.png")
$priv.Dispose()
$priv2 = Render-Mark 384 $ivory 0.94 0.2
Save-Png $priv2 (Join-Path $content "about-logo-private@2x.png")
$priv2.Dispose()
Write-Output "about logos written"

# ---- Wordmark ---------------------------------------------------------------
$wordmark = @'
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="40" viewBox="0 0 180 40"><text x="90" y="29" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="24" letter-spacing="8" fill="#8a6a3c">MERCURY</text></svg>
'@
[IO.File]::WriteAllText((Join-Path $content "about-wordmark.svg"), $wordmark, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "wordmark written"

$mask.Dispose()
Write-Output "done"


