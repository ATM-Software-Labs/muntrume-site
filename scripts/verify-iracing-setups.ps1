# Muntrume Motorsport · Verificador e instalador seguro de packs .sto (PS 5.1 + PS 7+)
# Sin ??, &&, || ni ternarios. UTF-8 explicito. No borra archivos originales.

param(
  [string]$ZipPath = "",
  [switch]$DryRun
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

# Resolver Documentos de forma segura (ES/EN + OneDrive)
$myDocs = [Environment]::GetFolderPath("MyDocuments")
$candidates = @(
  (Join-Path $myDocs "iRacing\setups"),
  (Join-Path $env:USERPROFILE "Documents\iRacing\setups"),
  (Join-Path $env:USERPROFILE "Documentos\iRacing\setups"),
  (Join-Path $env:USERPROFILE "OneDrive\Documents\iRacing\setups")
)

$setupsRoot = ""
foreach ($c in $candidates) {
  if ($c -and (Test-Path -LiteralPath $c)) {
    $setupsRoot = (Resolve-Path -LiteralPath $c).Path
    break
  }
}

if ([string]::IsNullOrWhiteSpace($setupsRoot)) {
  $setupsRoot = Join-Path $myDocs "iRacing\setups"
  Write-Host "AVISO: no existe $setupsRoot todavia." -ForegroundColor Yellow
  if (-not $DryRun) {
    New-Item -ItemType Directory -Path $setupsRoot -Force | Out-Null
  }
}

Write-Host "Carpeta setups iRacing: $setupsRoot" -ForegroundColor Cyan

# Si se pasa -ZipPath, extraer en vista previa (-DryRun) o copiando solo .sto sin carpetas vacias
if (-not [string]::IsNullOrWhiteSpace($ZipPath)) {
  if (-not (Test-Path -LiteralPath $ZipPath)) {
    Write-Host "ERROR: no se encuentra el zip: $ZipPath" -ForegroundColor Red
    exit 1
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
  $copied = 0
  $skipped = 0
  $cars = @{}
  foreach ($entry in $zip.Entries) {
    if ([string]::IsNullOrWhiteSpace($entry.Name)) { continue }
    if (-not $entry.Name.ToLowerInvariant().EndsWith(".sto")) { continue }
    $rel = $entry.FullName.Replace("/", "\").TrimStart("\")
    $parts = $rel -split "\\"
    $carName = "general"
    if ($parts.Length -gt 1) { $carName = $parts[0] }
    $cars[$carName] = $true
    $destFile = Join-Path $setupsRoot $rel
    $destDir = Split-Path -Parent $destFile
    if ([string]::IsNullOrWhiteSpace($entry.Name)) { continue }
    if (Test-Path -LiteralPath $destFile) {
      $tmp = Join-Path $env:TEMP ("mmt-sto-" + [guid]::NewGuid().ToString() + ".sto")
      [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $tmp, $true)
      $srcHash = (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash
      $dstHash = (Get-FileHash -LiteralPath $destFile -Algorithm SHA256).Hash
      $srcTime = $entry.LastWriteTime.UtcDateTime
      $dstTime = (Get-Item -LiteralPath $destFile).LastWriteTimeUtc
      if ($srcHash -eq $dstHash) {
        $skipped = $skipped + 1
        Write-Host "[OMITIDO] $rel (hash identico)" -ForegroundColor DarkGray
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
        continue
      }
      if ($DryRun) {
        Write-Host "[DRY-RUN] Actualizaria: $rel" -ForegroundColor Yellow
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
      } else {
        Copy-Item -LiteralPath $tmp -Destination $destFile -Force
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
      }
      $copied = $copied + 1
      continue
    } else {
      if ($DryRun) {
        Write-Host "[DRY-RUN] Copiaria: $rel" -ForegroundColor Green
      } else {
        if (-not (Test-Path -LiteralPath $destDir)) {
          New-Item -ItemType Directory -Path $destDir -Force | Out-Null
        }
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destFile, $false)
      }
    }
    $copied = $copied + 1
  }
  $zip.Dispose()
  Write-Host "Resumen pack: coches=$($cars.Count) .sto=$($copied) omitidos_existentes=$($skipped) dryRun=$DryRun" -ForegroundColor Green
}

# Verificacion de integridad local (solo lectura)
if (Test-Path -LiteralPath $setupsRoot) {
  $allSto = Get-ChildItem -LiteralPath $setupsRoot -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue
  $carDirs = Get-ChildItem -LiteralPath $setupsRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { (Get-ChildItem -LiteralPath $_.FullName -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0 }
  Write-Host "Integridad local: coches_con_sto=$($carDirs.Count) total_sto=$($allSto.Count)" -ForegroundColor Green
}
exit 0
