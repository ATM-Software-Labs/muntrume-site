# MMT Ecosystem - Pre-deploy Contract Parity Check (App <-> API <-> Web)
# Compatible con Windows PowerShell 5.1 y PowerShell 7+ (UTF-8 explicito, sin ??, &&, || ni ternarios).
param(
  [switch]$SkipLive
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot
$exitCode = 0

try {
  Write-Host "[1/2] Ejecutando tests unitarios de contratos (desktop/src/api-contracts.test.mjs)..."
  & node --test "desktop/src/api-contracts.test.mjs"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "FAIL: api-contracts.test.mjs fallo (exit=$LASTEXITCODE)"
    $exitCode = 1
  }

  Write-Host "[2/2] Validando snapshots locales y contratos de API..."
  if ($SkipLive) {
    & node "scripts/validate-contracts.mjs" "--skip-live"
  } else {
    & node "scripts/validate-contracts.mjs"
  }
  if ($LASTEXITCODE -ne 0) {
    Write-Host "FAIL: validate-contracts.mjs fallo (exit=$LASTEXITCODE)"
    $exitCode = 1
  }
} finally {
  Pop-Location
}

if ($exitCode -eq 0) {
  Write-Host "PASS: Paridad de contratos App/API/Web verificada."
}
exit $exitCode
