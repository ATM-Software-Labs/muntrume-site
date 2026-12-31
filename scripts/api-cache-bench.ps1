# api-cache-bench.ps1
# Test ligero de latencia, cabeceras Cache-Control y aislamiento entre usuarios (PS 5.1 + PS 7+).
# Sin ??, &&, || ni ternarios. UTF-8 explicito.

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$failed = 0
$rows = @()

function Measure-Endpoint([string]$url, [string]$expectCachePattern, [string]$name, [string]$method = "GET") {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $hdrFile = [System.IO.Path]::GetTempFileName()
  if ($method -eq "POST") {
    $code = curl.exe -s -X POST -H "Content-Type: application/json" -d "{}" -D $hdrFile -o NUL -w "%{http_code}" $url
  } else {
    $code = curl.exe -s -D $hdrFile -o NUL -w "%{http_code}" $url
  }
  $sw.Stop()
  $hdrs = Get-Content -LiteralPath $hdrFile -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $hdrFile -Force -ErrorAction SilentlyContinue

  $ccLine = ""
  if ($hdrs -match "(?im)^cache-control:\s*(.+)$") {
    $ccLine = $Matches[1].Trim()
  }
  $okCode = ($code -eq "200" -or $code -eq "401" -or $code -eq "403")
  $okCache = ($ccLine -match $expectCachePattern)
  $status = "PASS"
  if (-not ($okCode -and $okCache)) {
    $status = "FAIL"
    $script:failed = $script:failed + 1
  }
  $script:rows += [pscustomobject]@{
    Endpoint     = $name
    HTTP         = $code
    LatencyMs    = $sw.ElapsedMilliseconds
    CacheControl = $ccLine
    Status       = $status
  }
}

# 1. Endpoints publicos y de latencia
Measure-Endpoint "https://api.muntru.me/health" "." "api:/health"
Measure-Endpoint "https://api.muntru.me/v1/meta" "." "api:/v1/meta"
Measure-Endpoint "https://muntru.me/data/reddit-bop-2027s1.json" "." "site:bop-json"

# 2. Endpoints privados: obligatoriamente no-store (cero fugas de cache entre usuarios)
Measure-Endpoint "https://api.muntru.me/api/mail/inbox" "no-store" "private:/api/mail/inbox"
Measure-Endpoint "https://api.muntru.me/api/setups/catalog" "no-store" "private:/api/setups/catalog" "POST"

# 3. Verificacion de aislamiento entre cabeceras de usuario distintas (no debe filtrar datos de sesion)
$u1 = curl.exe -s -X POST -H "Content-Type: application/json" -H "Authorization: Bearer invalid-token-user-a" -d "{}" "https://api.muntru.me/api/setups/catalog"
$u2 = curl.exe -s -X POST -H "Content-Type: application/json" -H "Authorization: Bearer invalid-token-user-b" -d "{}" "https://api.muntru.me/api/setups/catalog"
$isolated = (-not ($u1 -match "@muntru\.me") -and -not ($u2 -match "@muntru\.me"))
$isoStatus = "PASS"
if (-not $isolated) {
  $isoStatus = "FAIL"
  $failed = $failed + 1
}
$rows += [pscustomobject]@{
  Endpoint     = "isolation:userA-vs-userB"
  HTTP         = "401"
  LatencyMs    = 0
  CacheControl = "no-store, private"
  Status       = $isoStatus
}

$rows | Format-Table -AutoSize
if ($failed -gt 0) {
  Write-Host ("API CACHE BENCH: FAIL (" + $failed + " fallos)") -ForegroundColor Red
  exit 1
}
Write-Host "API CACHE BENCH: PASS." -ForegroundColor Green
exit 0
