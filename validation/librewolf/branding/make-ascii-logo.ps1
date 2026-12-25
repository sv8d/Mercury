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

# NOTE: about logos, the about.png card, the square shortcut icon and the
# default*.png favicons are now owned by make-favicon.ps1 (user masters).
# This script only retains the ASCII renderer for reference.

