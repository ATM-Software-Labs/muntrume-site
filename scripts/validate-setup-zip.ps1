# validate-setup-zip.ps1
# Validador previo a publicacion para paquetes .zip de setups de iRacing (PS 5.1 + PS 7+).
# Sin ??, &&, || ni ternarios. UTF-8 explicito. Solo lectura.

param(
  [Parameter(Mandatory = $true)]
  [string]$ZipPath
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

if (-not (Test-Path -LiteralPath $ZipPath)) {
  Write-Host ("FAIL: No existe el archivo ZIP indicado: " + $ZipPath) -ForegroundColor Red
  exit 1
}

Add-Type -AssemblyName System.IO.Compression.FileSystem

$errors = New-Object 'System.Collections.Generic.List[string]'
$warnings = New-Object 'System.Collections.Generic.List[string]'
$cars = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$tracks = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

$fileName = [System.IO.Path]::GetFileName($ZipPath)
if ($fileName -notmatch "^MMT_[A-Z0-9-]+_[A-Z0-9-]+_20\d{2}S[1-4]\.zip$") {
  $warnings.Add("Nombre fuera de convencion MMT_<CAT>_<TRACK>_<SEASON>.zip (" + $fileName + ")")
}

$forbiddenExts = @(".exe", ".bat", ".cmd", ".ps1", ".reg", ".tga", ".psd", ".dds", ".dll", ".msi", ".vbs", ".js")
$tempNames = @("thumbs.db", ".ds_store", "desktop.ini")

$stoCount = 0
$dirSet = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$nonEmptyDirSet = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

try {
  $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
} catch {
  Write-Host ("FAIL: No se pudo abrir el archivo ZIP: " + $_.Exception.Message) -ForegroundColor Red
  exit 1
}

foreach ($entry in $zip.Entries) {
  $full = $entry.FullName
  $norm = $full.Replace("\", "/")

  # Rutas absolutas o traversal
  if ($norm.StartsWith("/") -or $norm -match "^[A-Za-z]:" -or $norm -match "(^|/)\.\.(/|$)") {
    $errors.Add("Ruta absoluta o insegura detectada: " + $full)
    continue
  }

  # Carpetas temporales macOS
  if ($norm -match "(^|/)__MACOSX/") {
    $errors.Add("Archivo temporal __MACOSX detectado: " + $full)
    continue
  }

  # Entrada de directorio explicita
  if ($norm.EndsWith("/")) {
    $null = $dirSet.Add($norm.TrimEnd("/"))
    continue
  }

  # Marcar directorios padres como no vacios
  $parts = $norm.Split("/")
  if ($parts.Length -gt 1) {
    $acc = ""
    for ($i = 0; $i -lt ($parts.Length - 1); $i++) {
      if ($acc -eq "") { $acc = $parts[$i] } else { $acc = $acc + "/" + $parts[$i] }
      $null = $nonEmptyDirSet.Add($acc)
    }
  }

  $leaf = $parts[$parts.Length - 1]
  $leafLow = $leaf.ToLowerInvariant()
  if ($tempNames -contains $leafLow -or $leafLow.StartsWith("~$") -or $leafLow.EndsWith(".tmp")) {
    $errors.Add("Archivo temporal prohibido: " + $full)
    continue
  }

  $ext = [System.IO.Path]::GetExtension($leafLow)
  if ($forbiddenExts -contains $ext) {
    $errors.Add("Extension prohibida (" + $ext + "): " + $full)
    continue
  }

  if ($ext -eq ".sto") {
    if ($entry.Length -le 0) {
      $errors.Add("Archivo .sto vacio (0 bytes): " + $full)
      continue
    }
    $stoCount = $stoCount + 1
    if ($parts.Length -ge 2) { $null = $cars.Add($parts[0]) }
    if ($parts.Length -ge 3) { $null = $tracks.Add($parts[1]) }
  }
}
$zip.Dispose()

# Verificar carpetas vacias
foreach ($d in $dirSet) {
  if (-not $nonEmptyDirSet.Contains($d)) {
    $errors.Add("Carpeta vacia detectada: " + $d)
  }
}

if ($stoCount -lt 1) {
  $errors.Add("No se encontro ningun archivo .sto valido dentro del ZIP.")
}

Write-Host ""
Write-Host ("Archivo   : " + $fileName)
Write-Host ("Validos   : .sto=" + $stoCount + " | coches=" + $cars.Count + " | circuitos=" + $tracks.Count)
Write-Host ("Avisos    : " + $warnings.Count)
foreach ($w in $warnings) { Write-Host ("  [WARN] " + $w) -ForegroundColor Yellow }
Write-Host ("Errores   : " + $errors.Count)
foreach ($e in $errors) { Write-Host ("  [FAIL] " + $e) -ForegroundColor Red }
Write-Host ""

if ($errors.Count -gt 0) {
  Write-Host "RESULTADO: FAIL" -ForegroundColor Red
  exit 1
}

Write-Host "RESULTADO: PASS" -ForegroundColor Green
exit 0
