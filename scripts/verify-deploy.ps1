param(
  [string]$BaseUrl = "https://muntru.me",
  [string]$WranglerConfig = "workers/muntru-bot/muntru-bot.wrangler.jsonc",
  [switch]$SkipRemote
)

$ErrorActionPreference = "Stop"

Write-Host "=== Muntrume Motorsport · Post-Deploy Verification ==="

# 1. Check declared bindings <= 64 in muntru-bot.wrangler.jsonc
if (Test-Path $WranglerConfig) {
  $raw = Get-Content $WranglerConfig -Raw
  $clean = $raw -replace '//.*', ''
  try {
    $cfg = $clean | ConvertFrom-Json
    $varsCount = if ($cfg.vars) { ($cfg.vars.PSObject.Properties | Measure-Object).Count } else { 0 }
    $doCount = if ($cfg.durable_objects -and $cfg.durable_objects.bindings) { $cfg.durable_objects.bindings.Count } else { 0 }
    $total = $varsCount + $doCount
    $status = if ($total -le 64) { "PASS" } else { "FAIL" }
    Write-Host "[$status] muntru-bot bindings: $total/64 (DO=$doCount, vars=$varsCount)"
    if ($total -gt 64) { exit 1 }
  } catch {
    Write-Host "[WARN] Could not parse $WranglerConfig directly; verify via npm run test:smoke"
  }
} else {
  Write-Host "[WARN] Wrangler config not found at $WranglerConfig"
}

if ($SkipRemote) {
  Write-Host "[INFO] -SkipRemote set; skipping HTTP checks."
  exit 0
}

# 2. Check remote endpoints (no secrets)
$endpoints = @("/api/pilotos", "/bop-laps")
$base = $BaseUrl.TrimEnd("/")

foreach ($ep in $endpoints) {
  $url = "$base$ep"
  try {
    $resp = Invoke-WebRequest -Uri $url -Method GET -TimeoutSec 10 -UseBasicParsing
    $cc = $resp.Headers["Cache-Control"]
    $etag = $resp.Headers["ETag"]
    $freshness = if ($cc -and $cc -match "s-maxage|max-age") { "fresh" } else { "stale" }
    Write-Host "[PASS] $ep -> HTTP $($resp.StatusCode) [$freshness] | Cache-Control: $cc | ETag: $etag"
  } catch {
    $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
    Write-Host "[WARN] $ep -> HTTP $code ($($_.Exception.Message))"
  }
}
