# Renders the ASCII Mercury planet as the MERCURY identity:
#   - about-page logos (paper: bronze, private: ivory)
#   - the about:logo card
#
#   powershell -ExecutionPolicy Bypass -File make-ascii-logo.ps1
param(
  [string]$BrandingDir = "E:\browsers\firefox-src\firefox-162.0\browser\branding\mercury"
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$bronze = [System.Drawing.ColorTranslator]::FromHtml("#8a6a3c")
$ivory = [System.Drawing.ColorTranslator]::FromHtml("#e6e4df")

# The planet: shaded sphere, light from the upper left, crater texture.
$art = @'
               +++*******++++==-
            +***#########*****+++==
         +**######%%%########****++==-
       +**###%%%%%%%%%%%%%#####***+++=-:
      +*###%%@@@@@@@@%%%%%%%%%%%##*+++=--
     **##%%@@%%%%%%%@@%%%%%@%#***##*+++=--
    +*###%%@@%%%%%%%@@@@%%%@@#####***++==-:
   +**##%%%@@%%%%%%@@@@@%%%%%%%%%#***++==--:
   +*###%%%%@@@@@@@@@@@@@@@%%%####***++==--:
   +*###%%%%%%@@@@@@@@@%%#%@%#%%%###*++==--:
   +**###%%%%%%%@@@@%%@@%%@@%%##***++*+==--:
   +**##%%%%@@%%%%%%%%%%%%%%%#***+++++++=-::
   =+**#%#*##@@%%@@@@@@%%##%%#**++++==+=--::
    =+**##%%%%#%%%#####%%#####**++++=+=--::
     =++***#####%##***#%%#*##*#***+++=--::
      =+++******###***##*##++**++===---::
       -=++++**************++*+===---:::
         -===++++++++++++++++==----:::
            --==============----:::
               :-----------:::::
'@
$lines = $art -split "`r?`n" | Where-Object { $_ -ne "" }
$maxLen = ($lines | Measure-Object -Property Length -Maximum).Maximum

# Draws the art so it fits $Width, at 4x and downscaled for clean edges.
function Render-Ascii([int]$Width, [System.Drawing.Color]$Color, [string[]]$ArtLines = $lines) {
  $scale = 4
  $big = $Width * $scale
  $charsPerLine = ($ArtLines | Measure-Object -Property Length -Maximum).Maximum
  # Consolas advance is ~0.55em; solve for the px font size that fits.
  $fontPx = [double]$big / ($charsPerLine * 0.55)
  $font = New-Object System.Drawing.Font("Consolas", $fontPx, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $measure = New-Object System.Drawing.Bitmap(8, 8)
  $mg = [System.Drawing.Graphics]::FromImage($measure)
  $charW = $mg.MeasureString("M", $font).Width * 0.92
  $lineH = $font.GetHeight($mg)
  $mg.Dispose()
  $measure.Dispose()
  $h = [int][Math]::Ceiling($ArtLines.Count * $lineH)
  $bmp = New-Object System.Drawing.Bitmap($big, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $brush = New-Object System.Drawing.SolidBrush($Color)
  for ($i = 0; $i -lt $ArtLines.Count; $i++) {
    $g.DrawString($ArtLines[$i], $font, $brush, 0, [single]($i * $lineH))
  }
  $g.Dispose(); $brush.Dispose(); $font.Dispose()
  $final = New-Object System.Drawing.Bitmap($Width, [int][Math]::Ceiling($h / $scale))
  $fg = [System.Drawing.Graphics]::FromImage($final)
  $fg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $fg.DrawImage($bmp, 0, 0, $final.Width, $final.Height)
  $fg.Dispose(); $bmp.Dispose()
  return $final
}

# ---- About-page logos -------------------------------------------------------
$content = Join-Path $BrandingDir "content"
$render = Render-Ascii 256 $bronze
$render.Save((Join-Path $content "about-logo.png"), [System.Drawing.Imaging.ImageFormat]::Png); $render.Dispose()
$render = Render-Ascii 512 $bronze
$render.Save((Join-Path $content "about-logo@2x.png"), [System.Drawing.Imaging.ImageFormat]::Png); $render.Dispose()
$render = Render-Ascii 192 $ivory
$render.Save((Join-Path $content "about-logo-private.png"), [System.Drawing.Imaging.ImageFormat]::Png); $render.Dispose()
$render = Render-Ascii 384 $ivory
$render.Save((Join-Path $content "about-logo-private@2x.png"), [System.Drawing.Imaging.ImageFormat]::Png); $render.Dispose()
Write-Output "about logos rendered"

# ---- about.png: the card on about:logo (ink tile, ASCII planet, name) ------
$card = New-Object System.Drawing.Bitmap(300, 236)
$cg = [System.Drawing.Graphics]::FromImage($card)
$cg.Clear([System.Drawing.ColorTranslator]::FromHtml("#1e1e1e"))
$dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, [System.Drawing.ColorTranslator]::FromHtml("#383838")))
for ($dy = 1; $dy -lt 236; $dy += 3) { for ($dx = 1; $dx -lt 300; $dx += 3) { $cg.FillRectangle($dot, $dx, $dy, 1, 1) } }
$dot.Dispose()
$cg.DrawImage((Render-Ascii 150 $ivory), 75, 18)
$nameFont = New-Object System.Drawing.Font("Georgia", 26, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$nameBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#e6e4df"))
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$cg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$cg.DrawString("MERCURY", $nameFont, $nameBrush, (New-Object System.Drawing.PointF(150, 186)), $fmt)
$fmt.Dispose(); $nameFont.Dispose(); $nameBrush.Dispose(); $cg.Dispose()
$card.Save((Join-Path $content "about.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$card.Dispose()
Write-Output "about.png card rendered"

# ---- Square ASCII icon (desktop shortcut): ink tile, planet, name ----------
$square = New-Object System.Drawing.Bitmap(256, 256)
$sg = [System.Drawing.Graphics]::FromImage($square)
$sg.Clear([System.Drawing.ColorTranslator]::FromHtml("#1e1e1e"))
$dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(70, [System.Drawing.ColorTranslator]::FromHtml("#383838")))
for ($dy = 1; $dy -lt 256; $dy += 3) { for ($dx = 1; $dx -lt 256; $dx += 3) { $sg.FillRectangle($dot, $dx, $dy, 1, 1) } }
$dot.Dispose()
$sg.DrawImage((Render-Ascii 150 $ivory), 53, 22)
$nameFont = New-Object System.Drawing.Font("Georgia", 24, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$nameBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#e6e4df"))
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$sg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$sg.DrawString("MERCURY", $nameFont, $nameBrush, (New-Object System.Drawing.PointF(128, 206)), $fmt)
$fmt.Dispose(); $nameFont.Dispose(); $nameBrush.Dispose(); $sg.Dispose()
$iconSizes = @(16, 32, 48, 64, 128, 256)
$iconBytes = @{}
foreach ($s in $iconSizes) {
  $scaled = New-Object System.Drawing.Bitmap($s, $s)
  $gsc = [System.Drawing.Graphics]::FromImage($scaled)
  $gsc.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $gsc.DrawImage($square, 0, 0, $s, $s)
  $gsc.Dispose()
  $ms = New-Object IO.MemoryStream
  $scaled.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $iconBytes[$s] = $ms.ToArray()
  $ms.Dispose(); $scaled.Dispose()
}
$square.Dispose()
$icoPath = Join-Path $PSScriptRoot "mercury-ascii.ico"
$stream = [IO.File]::Create($icoPath)
$bw = New-Object IO.BinaryWriter($stream)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$iconSizes.Count)
$offset = 6 + 16 * $iconSizes.Count
foreach ($s in $iconSizes) {
  $len = $iconBytes[$s].Length
  $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s }))
  $bw.Write([byte]$(if ($s -ge 256) { 0 } else { $s }))
  $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$len); $bw.Write([UInt32]$offset)
  $offset += $len
}
foreach ($s in $iconSizes) { $bw.Write($iconBytes[$s]) }
$bw.Flush(); $bw.Close(); $stream.Close()
Write-Output "square icon -> $icoPath"

# ---- Favicons (chrome://branding/content/iconN.png = defaultN.png) ---------
# Same identity as the about card, at the sizes the New Tab row uses.
foreach ($s in @(16, 32, 48, 64, 128)) {
  $fav = New-Object System.Drawing.Bitmap($s, $s)
  $fg = [System.Drawing.Graphics]::FromImage($fav)
  $fg.Clear([System.Drawing.ColorTranslator]::FromHtml("#1e1e1e"))
  $fill = if ($s -le 32) { 0.92 } else { 0.9 }
  # Below ~48px the full art turns into mush: a 3-line planet reads better.
  $simple = @("  .-.  ", " ( o ) ", "  '-'  ")
  $mark = if ($s -le 32) {
    Render-Ascii ([int]($s * $fill)) $ivory $simple
  } else {
    Render-Ascii ([int]($s * $fill)) $ivory
  }
  $fg.DrawImage($mark, [int](($s - $mark.Width) / 2), [int](($s - $mark.Height) / 2))
  $mark.Dispose(); $fg.Dispose()
  $fav.Save((Join-Path $BrandingDir "default$s.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $fav.Dispose()
  Write-Output "favicon $s -> default$s.png"
}




