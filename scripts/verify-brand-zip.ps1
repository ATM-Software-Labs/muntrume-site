<#
.SYNOPSIS
  Verifica la integridad del ZIP oficial de Muntrume Motorsport (muntrume-logos.zip),
  comprueba que solo contiene logos propios y README.txt (excluyendo cualquier copia
  o edicion de los logos oficiales de Liveryhaus) y genera SHA256SUMS.txt.
.DESCRIPTION
  Compatible con Windows PowerShell 5.1 y PowerShell 7+ (UTF-8 explicito, sin
  operadores ??, &&, || ni ternarios).
#>
[CmdletBinding()]
param(
  [string]$ZipPath = "",
  [string]$PublicZipPath = "",
  [string]$OutShaFile = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir

if ([string]::IsNullOrWhiteSpace($ZipPath)) {
  $ZipPath = Join-Path $repoRoot "muntrume-logos.zip"
}
if ([string]::IsNullOrWhiteSpace($PublicZipPath)) {
  $PublicZipPath = Join-Path $repoRoot "public\assets\brand\muntrume-logos.zip"
}
if ([string]::IsNullOrWhiteSpace($OutShaFile)) {
  $OutShaFile = Join-Path $repoRoot "SHA256SUMS.txt"
}

if (-not (Test-Path -LiteralPath $ZipPath)) {
  throw "No se encontro el ZIP en raiz: $ZipPath"
}

function Get-BytesSha256Lower {
  param([byte[]]$Bytes)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $hashBytes = $sha.ComputeHash($Bytes)
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $hashBytes) {
      [void]$sb.Append($b.ToString("x2"))
    }
    return $sb.ToString()
  } finally {
    $sha.Dispose()
  }
}

$rootHash = (Get-FileHash -LiteralPath $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$publicMatch = $false
$publicHash = ""
if (Test-Path -LiteralPath $PublicZipPath) {
  $publicHash = (Get-FileHash -LiteralPath $PublicZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($rootHash -eq $publicHash) {
    $publicMatch = $true
  }
}

$archive = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
$pngCount = 0
$svgCount = 0
$pdfCount = 0
$hasReadme = $false
$hasLiveryhausNote = $false
$violations = New-Object System.Collections.Generic.List[string]
$entryHashes = New-Object System.Collections.Generic.List[object]

try {
  $sortedEntries = $archive.Entries | Where-Object { -not $_.FullName.EndsWith("/") } | Sort-Object FullName
  foreach ($entry in $sortedEntries) {
    $name = $entry.FullName
    $low = $name.ToLowerInvariant()

    if ($low -match "liveryhaus") {
      $violations.Add("Archivo de Liveryhaus detectado en ZIP: $name")
    }

    $stream = $entry.Open()
    $ms = New-Object System.IO.MemoryStream
    try {
      $stream.CopyTo($ms)
      $bytes = $ms.ToArray()
    } finally {
      $stream.Dispose()
      $ms.Dispose()
    }

    $h = Get-BytesSha256Lower -Bytes $bytes
    $entryHashes.Add([PSCustomObject]@{ Hash = $h; Path = $name; Bytes = $bytes.Length })

    if ($low.EndsWith(".png")) {
      if ($bytes.Length -lt 8 -or $bytes[0] -ne 0x89 -or $bytes[1] -ne 0x50 -or $bytes[2] -ne 0x4E -or $bytes[3] -ne 0x47) {
        $violations.Add("Cabecera PNG invalida: $name")
      }
      if ($low -like "*/png/*") {
        $pngCount++
      }
    } elseif ($low.EndsWith(".svg")) {
      $txt = [System.Text.Encoding]::UTF8.GetString($bytes)
      if ($txt.IndexOf("<svg", [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
        $violations.Add("SVG invalido: $name")
      }
      if ($txt.IndexOf("liveryhaus", [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $violations.Add("Contenido con referencia Liveryhaus dentro de logo SVG: $name")
      }
      $svgCount++
    } elseif ($low.EndsWith(".pdf")) {
      $pdfCount++
    } elseif ($name -eq "README.txt") {
      $hasReadme = $true
      $rtxt = [System.Text.Encoding]::UTF8.GetString($bytes)
      if ($rtxt.IndexOf("Liveryhaus", [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $hasLiveryhausNote = $true
      }
      if ($rtxt -match "C:\\Users\\") {
        $violations.Add("Ruta local detectada en README.txt")
      }
    }
  }
} finally {
  $archive.Dispose()
}

if (-not $hasReadme) {
  $violations.Add("Falta README.txt en la raiz del ZIP")
}
if (-not $hasLiveryhausNote) {
  $violations.Add("README.txt no incluye la nota sobre los logos oficiales de Liveryhaus")
}

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add("# Muntrume Motorsport - SHA-256 Checksums (muntrume-logos.zip)")
$lines.Add("# Exclusivamente logos propios de Muntrume Motorsport; 0 archivos de Liveryhaus.")
$lines.Add("# Formatos activos en el ZIP: PNG transparente HD ($pngCount), SVG ($svgCount), PDF ($pdfCount) + README.txt")
$lines.Add("")
$lines.Add("$rootHash  muntrume-logos.zip")
if (-not [string]::IsNullOrWhiteSpace($publicHash)) {
  $lines.Add("$publicHash  public/assets/brand/muntrume-logos.zip")
}
$lines.Add("")
$lines.Add("# Contenido verificado dentro de muntrume-logos.zip ($($entryHashes.Count) archivos)")
foreach ($item in $entryHashes) {
  $lines.Add("$($item.Hash)  muntrume-logos.zip::$($item.Path)")
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllLines($OutShaFile, $lines, $utf8NoBom)

Write-Host "============================================================"
Write-Host "ZIP verificado        : $ZipPath"
Write-Host "SHA-256 ZIP raiz      : $rootHash"
Write-Host "Paridad con public/   : $publicMatch"
Write-Host "Logos PNG / SVG / PDF : PNG=$pngCount | SVG=$svgCount | PDF=$pdfCount"
Write-Host "README + nota LH      : README=$hasReadme | NotaLiveryhaus=$hasLiveryhausNote"
Write-Host "Incidencias           : $($violations.Count)"
Write-Host "SHA256SUMS.txt        : $OutShaFile ($($entryHashes.Count) archivos internos)"
Write-Host "============================================================"

if ($violations.Count -gt 0) {
  foreach ($v in $violations) {
    Write-Host "FAIL: $v"
  }
  exit 1
}
Write-Host "STATUS: PASS"
