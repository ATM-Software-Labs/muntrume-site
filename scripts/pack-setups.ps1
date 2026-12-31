# Muntrume Motorsport · Pack setups with fuel/aero validation (PS 5.1 + PS 7+)
# Sin ??, &&, || ni ternarios. UTF-8 explicito. No modifica archivos .sto.

param(
  [switch]$Apply,
  [switch]$AllowRed,
  [string]$Src = "",
  [string]$OutDir = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Src)) {
  $Src = Join-Path $repoRoot "public\setups"
}
if ([string]::IsNullOrWhiteSpace($OutDir)) {
  $OutDir = Join-Path $repoRoot "artifacts\setup-pack-validation"
}

$nodeArgs = @(
  (Join-Path $PSScriptRoot "pack-setups.mjs"),
  "--src", $Src,
  "--out", $OutDir
)
if ($Apply) {
  $nodeArgs += "--apply"
} else {
  $nodeArgs += "--dry-run"
}
if ($AllowRed) {
  $nodeArgs += "--allow-red"
}

& node @nodeArgs
exit $LASTEXITCODE
