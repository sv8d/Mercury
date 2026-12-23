# Renders the ASCII Mercury planet as the MERCURY identity:
#   - about-page logos (paper: bronze, private: ivory)
#   - the new-tab artwork (paper + ink), re-embedded in userContent.css
#
#   powershell -ExecutionPolicy Bypass -File make-ascii-logo.ps1 [-SkipHomepage]
param(
  [string]$BrandingDir = "E:\browsers\firefox-src\firefox-162.0\browser\branding\mercury",
  [string]$UserContent = "E:\mercury\validation\librewolf\userContent.css",
  [switch]$SkipHomepage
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
function Render-Ascii([int]$Width, [System.Drawing.Color]$Color) {
  $scale = 4
  $big = $Width * $scale
  $charsPerLine = $maxLen
  # Consolas advance is ~0.55em; solve for the px font size that fits.
  $fontPx = [double]$big / ($charsPerLine * 0.55)
  $font = New-Object System.Drawing.Font("Consolas", $fontPx, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
  $measure = New-Object System.Drawing.Bitmap(8, 8)
  $mg = [System.Drawing.Graphics]::FromImage($measure)
  $charW = $mg.MeasureString("M", $font).Width * 0.92
  $lineH = $font.GetHeight($mg)
  $mg.Dispose()
  $measure.Dispose()
  $h = [int][Math]::Ceiling($lines.Count * $lineH)
  $bmp = New-Object System.Drawing.Bitmap($big, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $brush = New-Object System.Drawing.SolidBrush($Color)
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $g.DrawString($lines[$i], $font, $brush, 0, [single]($i * $lineH))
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

if ($SkipHomepage) { exit 0 }

# ---- New-tab artwork: draw the ASCII planet into the painting --------------
$css = Get-Content $UserContent -Raw
function Update-Art([string]$Var, [System.Drawing.Color]$Color, [int]$X, [int]$Y, [int]$Width) {
  $pattern = '--' + $Var + '"?\s*:\s*url\("data:image/jpeg;base64,([^"]+)"\)'
  $m = [regex]::Match($script:css, $pattern)
  if (-not $m.Success) { Write-Error "artwork $Var not found"; return }
  $bytes = [Convert]::FromBase64String($m.Groups[1].Value)
  $ms = New-Object IO.MemoryStream(, $bytes)
  $base = [System.Drawing.Image]::FromStream($ms)
  $canvas = New-Object System.Drawing.Bitmap($base.Width, $base.Height)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  $g.DrawImage($base, 0, 0)
  $g.DrawImage((Render-Ascii $Width $Color), $X, $Y)
  $g.Dispose(); $base.Dispose(); $ms.Dispose()
  $out = New-Object IO.MemoryStream
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
  $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]92)
  $canvas.Save($out, $codec, $params)
  $canvas.Dispose()
  $b64 = [Convert]::ToBase64String($out.ToArray())
  $out.Dispose()
  $script:css = $script:css.Substring(0, $m.Index) + "--$Var`: url(`"data:image/jpeg;base64,$b64`")" + $script:css.Substring($m.Index + $m.Length)
  Write-Output "artwork $Var updated"
}
Update-Art "mercury-art-paper" $bronze 64 48 240
Update-Art "mercury-art-ink" $ivory 64 48 240
[IO.File]::WriteAllText($UserContent, $css, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "userContent.css updated"


