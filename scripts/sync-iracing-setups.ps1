# Muntrume Motorsport · Sincroniza setups .sto a Documentos/iRacing/setups
# Compatible con Windows PowerShell 5.1 y PowerShell 7+.
# Sin ??, &&, || ni ternarios. UTF-8 explicito.
# Nunca borra .sto. Solo escribe si el hash o la fecha indican contenido distinto.
# -DryRun: vista previa sin copiar.

param(
  [string]$SourceDir = "",
  [switch]$DryRun,
  [string]$Lang = "es"
)

$utf8 = New-Object System.Text.UTF8Encoding $true
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  [Console]::InputEncoding = [System.Text.Encoding]::UTF8
} catch {
}
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$uiLang = "es"
if ($Lang) {
  $uiLang = $Lang.Trim().ToLowerInvariant()
}
if ($uiLang.Length -gt 2) {
  $uiLang = $uiLang.Substring(0, 2)
}
if (-not $uiLang) { $uiLang = "es" }

function Get-SyncLabel([string]$key) {
  $table = @{
    es = @{
      docs = "Documentos"
      dest = "Destino setups"
      source = "Origen"
      dry = "Modo: vista previa (--dry-run). No se escribe ningún archivo."
      wouldAdd = "[DRY-RUN] Añadiría"
      wouldUpdate = "[DRY-RUN] Actualizaría"
      summary = "Resumen exacto"
      carsAdded = "Coches añadidos"
      carsUpdated = "Coches actualizados"
      carsSkipped = "Coches omitidos"
      stoAdded = "STO añadidos"
      stoUpdated = "STO actualizados"
      stoSkipped = "STO omitidos"
      empty = "Carpetas vacías omitidas"
      listAdded = "Lista añadidos"
      listUpdated = "Lista actualizados"
      listSkipped = "Lista omitidos"
    }
    ca = @{
      docs = "Documents"
      dest = "Destí setups"
      source = "Origen"
      dry = "Mode: vista prèvia (--dry-run). No s'escriu cap fitxer."
      wouldAdd = "[DRY-RUN] Afegiria"
      wouldUpdate = "[DRY-RUN] Actualitzaria"
      summary = "Resum exacte"
      carsAdded = "Cotxes afegits"
      carsUpdated = "Cotxes actualitzats"
      carsSkipped = "Cotxes omesos"
      stoAdded = "STO afegits"
      stoUpdated = "STO actualitzats"
      stoSkipped = "STO omesos"
      empty = "Carpetes buides omeses"
      listAdded = "Llista afegits"
      listUpdated = "Llista actualitzats"
      listSkipped = "Llista omesos"
    }
    en = @{
      docs = "Documents"
      dest = "Setups destination"
      source = "Source"
      dry = "Mode: preview (--dry-run). No file is written."
      wouldAdd = "[DRY-RUN] Would add"
      wouldUpdate = "[DRY-RUN] Would update"
      summary = "Exact summary"
      carsAdded = "Cars added"
      carsUpdated = "Cars updated"
      carsSkipped = "Cars skipped"
      stoAdded = "STO added"
      stoUpdated = "STO updated"
      stoSkipped = "STO skipped"
      empty = "Empty folders skipped"
      listAdded = "Added list"
      listUpdated = "Updated list"
      listSkipped = "Skipped list"
    }
    fr = @{
      docs = "Documents"
      dest = "Destination des setups"
      source = "Source"
      dry = "Mode : aperçu (--dry-run). Aucun fichier n'est écrit."
      wouldAdd = "[DRY-RUN] Ajouterait"
      wouldUpdate = "[DRY-RUN] Mettrait à jour"
      summary = "Résumé exact"
      carsAdded = "Voitures ajoutées"
      carsUpdated = "Voitures mises à jour"
      carsSkipped = "Voitures ignorées"
      stoAdded = "STO ajoutés"
      stoUpdated = "STO mis à jour"
      stoSkipped = "STO ignorés"
      empty = "Dossiers vides ignorés"
      listAdded = "Liste ajoutés"
      listUpdated = "Liste mis à jour"
      listSkipped = "Liste ignorés"
    }
    pt = @{
      docs = "Documentos"
      dest = "Destino dos setups"
      source = "Origem"
      dry = "Modo: pré-visualização (--dry-run). Nenhum ficheiro é escrito."
      wouldAdd = "[DRY-RUN] Adicionaria"
      wouldUpdate = "[DRY-RUN] Atualizaria"
      summary = "Resumo exato"
      carsAdded = "Carros adicionados"
      carsUpdated = "Carros atualizados"
      carsSkipped = "Carros ignorados"
      stoAdded = "STO adicionados"
      stoUpdated = "STO atualizados"
      stoSkipped = "STO ignorados"
      empty = "Pastas vazias ignoradas"
      listAdded = "Lista adicionados"
      listUpdated = "Lista atualizados"
      listSkipped = "Lista ignorados"
    }
    it = @{
      docs = "Documenti"
      dest = "Destinazione setup"
      source = "Origine"
      dry = "Modalità: anteprima (--dry-run). Nessun file viene scritto."
      wouldAdd = "[DRY-RUN] Aggiungerebbe"
      wouldUpdate = "[DRY-RUN] Aggiornerebbe"
      summary = "Riepilogo esatto"
      carsAdded = "Auto aggiunte"
      carsUpdated = "Auto aggiornate"
      carsSkipped = "Auto saltate"
      stoAdded = "STO aggiunti"
      stoUpdated = "STO aggiornati"
      stoSkipped = "STO saltati"
      empty = "Cartelle vuote saltate"
      listAdded = "Elenco aggiunti"
      listUpdated = "Elenco aggiornati"
      listSkipped = "Elenco saltati"
    }
    de = @{
      docs = "Dokumente"
      dest = "Setup-Ziel"
      source = "Quelle"
      dry = "Modus: Vorschau (--dry-run). Es wird keine Datei geschrieben."
      wouldAdd = "[DRY-RUN] Würde hinzufügen"
      wouldUpdate = "[DRY-RUN] Würde aktualisieren"
      summary = "Genaue Zusammenfassung"
      carsAdded = "Autos hinzugefügt"
      carsUpdated = "Autos aktualisiert"
      carsSkipped = "Autos übersprungen"
      stoAdded = "STO hinzugefügt"
      stoUpdated = "STO aktualisiert"
      stoSkipped = "STO übersprungen"
      empty = "Leere Ordner übersprungen"
      listAdded = "Liste hinzugefügt"
      listUpdated = "Liste aktualisiert"
      listSkipped = "Liste übersprungen"
    }
  }
  $pack = $table[$uiLang]
  if (-not $pack) { $pack = $table["es"] }
  return $pack[$key]
}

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

Write-Host ((Get-SyncLabel "docs") + ": " + $docsRoot)
Write-Host ((Get-SyncLabel "dest") + ": " + $setupsRoot)
Write-Host ((Get-SyncLabel "source") + ": " + $SourceDir)
if ($DryRun) {
  Write-Host (Get-SyncLabel "dry")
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
      Write-Host ("[OMITIDO] " + $relWin + " (hash idéntico)")
      continue
    }
    if ($sameOrNewer -and $sameHash) {
      $skipped = $skipped + 1
      $carsSkipped[$carName] = $true
      $filesSkipped += $relWin
      continue
    }
    if ($DryRun) {
      Write-Host ((Get-SyncLabel "wouldUpdate") + ": " + $relWin)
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
      Write-Host ((Get-SyncLabel "wouldAdd") + ": " + $relWin)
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
Write-Host (Get-SyncLabel "summary")
Write-Host ((Get-SyncLabel "carsAdded") + ": " + $carsAdded.Count)
Write-Host ((Get-SyncLabel "carsUpdated") + ": " + $carsUpdated.Count)
Write-Host ((Get-SyncLabel "carsSkipped") + ": " + $carsSkipped.Count)
Write-Host ((Get-SyncLabel "stoAdded") + ": " + $added)
Write-Host ((Get-SyncLabel "stoUpdated") + ": " + $updated)
Write-Host ((Get-SyncLabel "stoSkipped") + ": " + $skipped)
Write-Host ((Get-SyncLabel "empty") + ": " + $emptyDirs.Count)
Write-Host ("DryRun: " + $DryRun)
if ($filesAdded.Count -gt 0) {
  Write-Host (Get-SyncLabel "listAdded")
  foreach ($f in $filesAdded) { Write-Host ("  + " + $f) }
}
if ($filesUpdated.Count -gt 0) {
  Write-Host (Get-SyncLabel "listUpdated")
  foreach ($f in $filesUpdated) { Write-Host ("  ~ " + $f) }
}
if ($filesSkipped.Count -gt 0) {
  Write-Host (Get-SyncLabel "listSkipped")
  foreach ($f in $filesSkipped) { Write-Host ("  = " + $f) }
}
exit 0
