# audit-startup.ps1
# Auditoria de solo lectura de HKCU\Software\Microsoft\Windows\CurrentVersion\Run.
# Compatible con Windows PowerShell 5.1 y PowerShell 7+ (UTF-8 explicito, sin ??, &&, || ni ternarios).
# NUNCA borra ni modifica ninguna clave del registro.

param(
  [string]$ExportReportPath = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (-not (Test-Path -LiteralPath $regPath)) {
  Write-Host "No existe la clave de inicio del usuario actual." -ForegroundColor Yellow
  exit 0
}

function Extract-ExePath([string]$cmdLine) {
  if ([string]::IsNullOrWhiteSpace($cmdLine)) { return "" }
  $trimmed = $cmdLine.Trim()
  if ($trimmed.StartsWith('"')) {
    $endQ = $trimmed.IndexOf('"', 1)
    if ($endQ -gt 1) { return $trimmed.Substring(1, $endQ - 1) }
  }
  if ($trimmed -match "(?i)^(.+?\.(?:exe|bat|cmd|vbs|ps1))\b") {
    return $Matches[1].Trim()
  }
  $spaceIdx = $trimmed.IndexOf(" ")
  if ($spaceIdx -gt 0) { return $trimmed.Substring(0, $spaceIdx) }
  return $trimmed
}

$necessaryPattern = "(?i)(MMT\s*Sync|LGHUB|Discord|MarvinsAIRA|Trading\s*Paints|NVIDIA\s*Broadcast|OneDrive|SimPro|Fanatec|Moza|Simagic)"
$optionalPattern  = "(?i)(Docker|EADM|EA\s*App|Wargaming|Teams|AdobeCollabSync|Adobe|PreMiD|Voicemod|GoogleUpdater|Spotify|Steam|Epic|Origin|Ubisoft|Riot|Overwolf|CCleaner)"

$props = Get-ItemProperty -LiteralPath $regPath -ErrorAction SilentlyContinue
$rows = @()
$disableCmds = New-Object 'System.Collections.Generic.List[string]'

foreach ($p in $props.PSObject.Properties) {
  if ($p.Name -like "PS*") { continue }
  $name = $p.Name
  $val = [string]$p.Value
  $exe = Extract-ExePath $val
  $exists = $false
  if (-not [string]::IsNullOrWhiteSpace($exe)) {
    $exists = Test-Path -LiteralPath $exe
  }

  $category = "Opcional/Bajo demanda"
  if (-not $exists) {
    $category = "Huerfana"
  } elseif ($name -match $necessaryPattern -or $exe -match $necessaryPattern) {
    $category = "Necesaria"
  } elseif ($name -match $optionalPattern -or $exe -match $optionalPattern) {
    $category = "Opcional/Bajo demanda"
  }

  $exeLeaf = "(desconocido)"
  if (-not [string]::IsNullOrWhiteSpace($exe)) {
    $exeLeaf = Split-Path -Leaf $exe
  }

  $rows += [pscustomobject]@{
    Entrada   = $name
    Categoria = $category
    Existe    = $exists
    Binario   = $exeLeaf
  }

  if ($category -ne "Necesaria") {
    $escaped = $name.Replace('"', '`"')
    $disableCmds.Add('Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "' + $escaped + '"')
  }
}

Write-Host ""
Write-Host "=== AUDITORIA DE INICIO (SOLO LECTURA) ===" -ForegroundColor Cyan
$rows | Sort-Object Categoria, Entrada | Format-Table -AutoSize

if ($disableCmds.Count -gt 0) {
  Write-Host "Comandos manuales opcionales (NO ejecutados) para entradas Opcionales/Huerfanas:" -ForegroundColor Yellow
  foreach ($cmd in $disableCmds) {
    Write-Host ("  " + $cmd)
  }
}

if (-not [string]::IsNullOrWhiteSpace($ExportReportPath)) {
  $lines = New-Object 'System.Collections.Generic.List[string]'
  $lines.Add("# Auditoria de Inicio de Windows (Solo Lectura)")
  $lines.Add("")
  $lines.Add("Fecha UTC: " + (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"))
  $lines.Add("")
  $lines.Add("| Entrada | Categoria | Existe | Binario |")
  $lines.Add("| --- | --- | --- | --- |")
  foreach ($r in ($rows | Sort-Object Categoria, Entrada)) {
    $lines.Add("| " + $r.Entrada + " | " + $r.Categoria + " | " + $r.Existe + " | " + $r.Binario + " |")
  }
  if ($disableCmds.Count -gt 0) {
    $lines.Add("")
    $lines.Add("## Comandos manuales opcionales (revisar antes de ejecutar)")
    $lines.Add("")
    $lines.Add('```powershell')
    foreach ($cmd in $disableCmds) { $lines.Add($cmd) }
    $lines.Add('```')
  }
  $dir = Split-Path -Parent $ExportReportPath
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  [System.IO.File]::WriteAllText($ExportReportPath, ($lines -join "`n"), (New-Object System.Text.UTF8Encoding($false)))
  Write-Host ("Reporte guardado en: " + $ExportReportPath) -ForegroundColor Green
}

exit 0
