# Genera los iconos PNG de la extensión.
# Uso: pwsh -File tools/make-icons.ps1
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-StarPath([float]$cx, [float]$cy, [float]$outer, [float]$inner) {
  $points = [System.Collections.Generic.List[System.Drawing.PointF]]::new()
  for ($i = 0; $i -lt 8; $i++) {
    $angle = [Math]::PI / 4 * $i - [Math]::PI / 2
    $radius = if ($i % 2 -eq 0) { $outer } else { $inner }
    $points.Add([System.Drawing.PointF]::new(
        $cx + [Math]::Cos($angle) * $radius,
        $cy + [Math]::Sin($angle) * $radius
      ))
  }
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $path.AddPolygon($points.ToArray())
  return $path
}

foreach ($size in 16, 32, 48, 128) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $pad = [Math]::Max(1, $size * 0.03)
  $rect = [System.Drawing.RectangleF]::new($pad, $pad, $size - 2 * $pad, $size - 2 * $pad)
  $brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    $rect,
    [System.Drawing.Color]::FromArgb(255, 139, 92, 255),
    [System.Drawing.Color]::FromArgb(255, 47, 227, 174),
    45
  )
  $background = New-RoundedPath $rect.X $rect.Y $rect.Width $rect.Height ($size * 0.28)
  $graphics.FillPath($brush, $background)

  $white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
  $star = New-StarPath ($size * 0.5) ($size * 0.52) ($size * 0.33) ($size * 0.085)
  $graphics.FillPath($white, $star)

  if ($size -ge 32) {
    $small = New-StarPath ($size * 0.76) ($size * 0.24) ($size * 0.1) ($size * 0.026)
    $soft = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(220, 255, 255, 255))
    $graphics.FillPath($soft, $small)
    $soft.Dispose()
    $small.Dispose()
  }

  $file = Join-Path $outDir "icon$size.png"
  $bitmap.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)

  $star.Dispose()
  $white.Dispose()
  $background.Dispose()
  $brush.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
  Write-Host "Generado $file"
}
