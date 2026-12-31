# check-d1-readiness.ps1
# Validador de solo lectura de bindings D1 en wrangler.toml / wrangler.jsonc (PS 5.1 + PS 7+).
# Enmascara IDs de base de datos y nunca muestra secretos ni tokens en logs publicos.
# Sin ??, &&, || ni ternarios. UTF-8 explicito.

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$configs = @(
  "C:\Users\Alberto\muntrume-worker-private\wrangler.jsonc",
  "C:\Users\Alberto\muntrume-worker-private\worker\wrangler.toml",
  "C:\Users\Alberto\muntrume-worker-private\api-portal\wrangler.jsonc",
  "C:\Users\Alberto\muntrume-site\workers\muntru-bot\muntru-bot.wrangler.jsonc"
)

$rows = @()
$failed = 0

function Mask-Id([string]$val) {
  if ([string]::IsNullOrWhiteSpace($val)) { return "(none)" }
  if ($val.Length -le 8) { return "****" }
  return $val.Substring(0, 4) + "****" + $val.Substring($val.Length - 4)
}

foreach ($cfg in $configs) {
  $shortName = Split-Path -Leaf $cfg
  $parentName = Split-Path -Leaf (Split-Path -Parent $cfg)
  $label = $parentName + "/" + $shortName
  if (-not (Test-Path -LiteralPath $cfg)) {
    $rows += [pscustomobject]@{ Config = $label; Status = "WARN"; Bindings = "archivo no encontrado" }
    continue
  }
  $raw = Get-Content -LiteralPath $cfg -Raw -Encoding UTF8
  $hasSecretLeak = ($raw -match "(?i)(sk_live_|re_[A-Za-z0-9]{20,}|xkeysib-|ghp_[A-Za-z0-9]{20,})")
  if ($hasSecretLeak) {
    $failed = $failed + 1
    $rows += [pscustomobject]@{ Config = $label; Status = "FAIL"; Bindings = "POSIBLE SECRETO EN CONFIG" }
    continue
  }

  $bindings = @()
  $matchesB = [regex]::Matches($raw, '(?i)"?binding"?\s*[:=]\s*"([^"]+)"')
  $matchesDb = [regex]::Matches($raw, '(?i)"?database_name"?\s*[:=]\s*"([^"]+)"')
  $matchesId = [regex]::Matches($raw, '(?i)"?database_id"?\s*[:=]\s*"([^"]+)"')

  if ($matchesDb.Count -eq 0) {
    $rows += [pscustomobject]@{ Config = $label; Status = "PASS"; Bindings = "0 D1 bindings (esperado para DO/Pages)" }
  } else {
    for ($i = 0; $i -lt $matchesDb.Count; $i++) {
      $dbName = $matchesDb[$i].Groups[1].Value
      $bName = "binding"
      if ($i -lt $matchesB.Count) { $bName = $matchesB[$i].Groups[1].Value }
      $idMasked = "(unset)"
      if ($i -lt $matchesId.Count) { $idMasked = Mask-Id $matchesId[$i].Groups[1].Value }
      $bindings += ($bName + "->" + $dbName + " (" + $idMasked + ")")
    }
    $rows += [pscustomobject]@{ Config = $label; Status = "PASS"; Bindings = ($bindings -join "; ") }
  }
}

$rows | Format-Table -AutoSize
if ($failed -gt 0) {
  Write-Host ("D1 READINESS CHECK FAILED (" + $failed + " errores).") -ForegroundColor Red
  exit 1
}
Write-Host "D1 READINESS CHECK PASSED (IDs enmascarados, 0 secretos expuestos)." -ForegroundColor Green
exit 0
