# Muntrume Motorsport · Sincroniza setups .sto a Documentos/iRacing/setups
# Compatible con Windows PowerShell 5.1 y PowerShell 7+.
# Sin ??, &&, || ni ternarios. UTF-8 explicito.
# Nunca borra .sto. Solo escribe si el hash o la fecha indican contenido distinto.
# -DryRun: vista previa sin copiar.

param(
  [string]$SourceDir = "",
  [switch]$DryRun
)

$utf8 = New-Object System.Text.UTF8Encoding $false
try {
  [Console]::OutputEncoding = $utf8
  [Console]::InputEncoding = $utf8
} catch {
}
$OutputEncoding = $utf8
$ErrorActionPreference = "Stop"

function Resolve-MyDocuments {
  $docs = [Environment]::GetFolderPath("MyDocuments")
  if (-not [string]::IsNullOrWhiteSpace($docs)) {
    return $docs
  }
  $profileRoot = $env:USERPROFILE
  if ([string]::IsNullOrWhiteSpace($profileRoot)) {
    $profileRoot = $env:HOME
  }
  $candidates = @(
    (Join-Path $profileRoot "Documents"),
    (Join-Path $profileRoot "Documentos")
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) {
      return $c
    }
  }
  return (Join-Path $profileRoot "Documents")
}

function Get-FileSha256([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try {
      $hash = $sha.ComputeHash($stream)
    } finally {
      $stream.Dispose()
    }
  } finally {
    $sha.Dispose()
  }
  return ([System.BitConverter]::ToString($hash) -replace "-", "").ToLowerInvariant()
}

$docsRoot = Resolve-MyDocuments
$setupsRoot = Join-Path $docsRoot "iRacing\setups"
if (-not (Test-Path -LiteralPath $setupsRoot)) {
  $profileRoot = $env:USERPROFILE
  if ([string]::IsNullOrWhiteSpace($profileRoot)) {
    $profileRoot = $env:HOME
  }
  if (-not [string]::IsNullOrWhiteSpace($profileRoot)) {
    $altDocs = Join-Path $profileRoot "Documentos"
    $altSetups = Join-Path $altDocs "iRacing\setups"
    if (Test-Path -LiteralPath $altSetups) {
      $setupsRoot = $altSetups
    }
  }
}

if ([string]::IsNullOrWhiteSpace($SourceDir)) {
  $repoRoot = Split-Path -Parent $PSScriptRoot
  $SourceDir = Join-Path $repoRoot "public\setups"
}

Write-Host "Documentos: $docsRoot"
Write-Host "Destino setups: $setupsRoot"
Write-Host "Origen: $SourceDir"
if ($DryRun) {
  Write-Host "Modo: vista previa (--dry-run). No se escribe ningun archivo."
}

$added = 0
$updated = 0
$skipped = 0
$carsAdded = @{}
$carsUpdated = @{}
$carsSkipped = @{}
$filesAdded = @()
$filesUpdated = @()
$filesSkipped = @()

if (-not (Test-Path -LiteralPath $SourceDir)) {
  Write-Host "ERROR: no existe el origen $SourceDir"
  exit 1
}

$stoFiles = Get-ChildItem -LiteralPath $SourceDir -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue
foreach ($src in $stoFiles) {
  $rel = $src.FullName.Substring($SourceDir.Length).TrimStart("\", "/")
  $relWin = $rel.Replace("/", "\")
  $parts = $relWin -split "\\"
  $carName = "general"
  if ($parts.Length -gt 1) {
    $carName = $parts[0]
  }
  if ($parts.Length -gt 2) {
    $seasonLike = $parts[0]
    if ($seasonLike -match "^[0-9]{4}-s[0-9]+$") {
      $carName = $parts[1]
    }
  }
  $destFile = Join-Path $setupsRoot $relWin
  $destDir = Split-Path -Parent $destFile

  $srcHash = Get-FileSha256 $src.FullName
  $srcTime = $src.LastWriteTimeUtc

  if (Test-Path -LiteralPath $destFile) {
    $dstHash = Get-FileSha256 $destFile
    $dstItem = Get-Item -LiteralPath $destFile
    $sameHash = ($dstHash -eq $srcHash)
    $sameOrNewer = ($dstItem.LastWriteTimeUtc -ge $srcTime)
    if ($sameHash) {
      $skipped = $skipped + 1
      $carsSkipped[$carName] = $true
      $filesSkipped += $relWin
      Write-Host "[OMITIDO] $relWin (hash identico)"
      continue
    }
    if ($sameOrNewer -and $sameHash) {
      $skipped = $skipped + 1
      $carsSkipped[$carName] = $true
      $filesSkipped += $relWin
      continue
    }
    if ($DryRun) {
      Write-Host "[DRY-RUN] Actualizaria: $relWin"
    } else {
      if (-not (Test-Path -LiteralPath $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
      }
      Copy-Item -LiteralPath $src.FullName -Destination $destFile -Force
    }
    $updated = $updated + 1
    $carsUpdated[$carName] = $true
    $filesUpdated += $relWin
  } else {
    if ($DryRun) {
      Write-Host "[DRY-RUN] Anadiria: $relWin"
    } else {
      if (-not (Test-Path -LiteralPath $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
      }
      Copy-Item -LiteralPath $src.FullName -Destination $destFile -Force
    }
    $added = $added + 1
    $carsAdded[$carName] = $true
    $filesAdded += $relWin
  }
}

# Omitir carpetas vacias: no crear directorios sin .sto
$emptyDirs = @()
if (Test-Path -LiteralPath $SourceDir) {
  $dirs = Get-ChildItem -LiteralPath $SourceDir -Recurse -Directory -ErrorAction SilentlyContinue
  foreach ($d in $dirs) {
    $hasSto = Get-ChildItem -LiteralPath $d.FullName -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue
    if (-not $hasSto) {
      $emptyDirs += $d.FullName
    }
  }
}

Write-Host ""
Write-Host "Resumen exacto"
Write-Host ("Coches anadidos: " + $carsAdded.Count)
Write-Host ("Coches actualizados: " + $carsUpdated.Count)
Write-Host ("Coches omitidos: " + $carsSkipped.Count)
Write-Host ("STO anadidos: " + $added)
Write-Host ("STO actualizados: " + $updated)
Write-Host ("STO omitidos: " + $skipped)
Write-Host ("Carpetas vacias omitidas: " + $emptyDirs.Count)
Write-Host ("DryRun: " + $DryRun)
if ($filesAdded.Count -gt 0) {
  Write-Host "Lista anadidos:"
  foreach ($f in $filesAdded) { Write-Host ("  + " + $f) }
}
if ($filesUpdated.Count -gt 0) {
  Write-Host "Lista actualizados:"
  foreach ($f in $filesUpdated) { Write-Host ("  ~ " + $f) }
}
if ($filesSkipped.Count -gt 0) {
  Write-Host "Lista omitidos:"
  foreach ($f in $filesSkipped) { Write-Host ("  = " + $f) }
}
exit 0
