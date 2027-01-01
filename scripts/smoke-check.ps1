# Muntrume Motorsport · Smoke Check Integral (PowerShell 5.1 + PowerShell 7+)
# Sin ??, &&, || ni ternarios. UTF-8 explicito.

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$repoRoot = Split-Path -Parent $PSScriptRoot
if (-not $repoRoot) {
  $repoRoot = (Get-Location).Path
}
$failed = 0
$rows = @()
$nullDevice = "NUL"
if ($env:OS -ne "Windows_NT") {
  $nullDevice = "/dev/null"
}
$curlBin = "curl.exe"
if (-not (Get-Command "curl.exe" -ErrorAction SilentlyContinue)) {
  $curlBin = "curl"
  if (Test-Path -LiteralPath "/usr/bin/curl") {
    $curlBin = "/usr/bin/curl"
  }
}

function Add-Check([string]$name, [bool]$ok, [string]$detail) {
  $status = "PASS"
  if (-not $ok) {
    $status = "FAIL"
    $script:failed = $script:failed + 1
  }
  $script:rows += [pscustomobject]@{
    Check  = $name
    Status = $status
    Detail = $detail
  }
}

# 1. HTTP 200 en rutas principales
$urls = @(
  "https://muntru.me/",
  "https://muntru.me/paddock/",
  "https://muntru.me/garage/",
  "https://muntru.me/setups/",
  "https://muntru.me/login/",
  "https://muntru.me/noticias/",
  "https://muntru.me/news/",
  "https://muntru.me/telemetry/",
  "https://muntru.me/overlay/brands/",
  "https://muntru.me/llms.txt",
  "https://muntru.me/robots.txt",
  "https://muntru.me/sitemap.xml",
  "https://skins.muntru.me/",
  "https://skins.muntru.me/guide/mercedes-amg-gt3-2020/"
)

foreach ($u in $urls) {
  $code = & $curlBin -s --max-time 15 -o $nullDevice -w "%{http_code}" -H "Cache-Control: no-cache" $u
  $isOk = ($code -eq "200")
  if (-not $isOk -and $u -eq "https://muntru.me/news/" -and ($code -eq "301" -or $code -eq "302" -or $code -eq "308")) {
    $isOk = $true
  }
  Add-Check $u $isOk "HTTP $code"
}

# 2. Validacion de los 7 JSON i18n
$langs = @("es", "ca", "en", "fr", "pt", "it", "de")
foreach ($lang in $langs) {
  $path = Join-Path $repoRoot "public\assets\i18n\$lang.json"
  if (-not (Test-Path -LiteralPath $path)) {
    Add-Check "i18n:$lang.json" $false "archivo ausente"
    continue
  }
  try {
    $raw = Get-Content -LiteralPath $path -Raw -Encoding UTF8
    $null = $raw | ConvertFrom-Json
    Add-Check "i18n:$lang.json" $true "JSON valido ($($raw.Length) B)"
  } catch {
    Add-Check "i18n:$lang.json" $false "JSON invalido"
  }
}

# 3. Validacion de privacidad en skins-template-catalog.json
$catPath = Join-Path $repoRoot "public\data\skins-template-catalog.json"
if (Test-Path -LiteralPath $catPath) {
  $catRaw = [System.IO.File]::ReadAllText($catPath, [System.Text.Encoding]::UTF8)
  $hasLeak = ($catRaw -match "C:\\|Users\\|\.tga|\.psd|\.dds")
  if ($hasLeak) {
    Add-Check "skins-template-catalog.json" $false "posible ruta local o extension binaria"
  } else {
    Add-Check "skins-template-catalog.json" $true "sin rutas locales ni .tga/.psd/.dds"
  }
} else {
  Add-Check "skins-template-catalog.json" $false "archivo ausente"
}

# 4. Smoke de Auth, CORS, Preferencias y Newsletter (/news + RFC 8058 opt-out, no destructivo)
$prefCode = & $curlBin -s --max-time 15 -o $nullDevice -w "%{http_code}" -H "Cache-Control: no-cache" "https://muntru.me/email-preferences/"
Add-Check "https://muntru.me/email-preferences/" ($prefCode -eq "200") "HTTP $prefCode"

$corsHeaders = & $curlBin -s --max-time 15 -i -X OPTIONS -H "Origin: https://muntru.me" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: Content-Type" "https://api.muntru.me/api/auth/me"
$corsText = ($corsHeaders -join "`n")
$corsOk = ($corsText -match "204") -and ($corsText -match "Access-Control-Allow-Origin:\s*https://muntru\.me")
Add-Check "auth:CORS OPTIONS /api/auth/me" $corsOk "204 + ACAO https://muntru.me"

$mfaHeaders = & $curlBin -s --max-time 15 -i -H "Origin: https://muntru.me" "https://api.muntru.me/api/auth/mfa/status"
$mfaText = ($mfaHeaders -join "`n")
$mfaOk = ($mfaText -match "401") -and ($mfaText -match "no-store")
Add-Check "auth:GET /api/auth/mfa/status (401 no-store)" $mfaOk "401 JSON protegido sin sesion"

$newsRaw = & $curlBin -s --max-time 15 -w "`nHTTP:%{http_code}" -H "Cache-Control: no-cache" "https://api.muntru.me/api/news"
$newsText = ($newsRaw -join "`n")
$newsOk = ($newsText -match "HTTP:200") -and ($newsText -match '"success"\s*:\s*true') -and ($newsText -match '"items"\s*:\s*\[')
Add-Check "news:GET /api/news (top items JSON)" $newsOk "HTTP 200 JSON con items"

$nlSubCode = & $curlBin -s --max-time 15 -o $nullDevice -w "%{http_code}" -X POST -H "Origin: https://muntru.me" -H "Content-Type: application/json" -d '{"email":"invalid-no-at"}' "https://api.muntru.me/api/newsletter/subscribe"
Add-Check "news:POST /api/newsletter/subscribe (guard)" ($nlSubCode -eq "400") "HTTP $nlSubCode rechaza correo invalido"

$nlUnsubCode = & $curlBin -s --max-time 15 -o $nullDevice -w "%{http_code}" -X POST -H "Content-Type: application/x-www-form-urlencoded" -d "List-Unsubscribe=One-Click" "https://api.muntru.me/api/email/unsubscribe?u=invalid&t=invalid&l=all"
Add-Check "email:POST /api/email/unsubscribe (RFC8058)" ($nlUnsubCode -eq "400") "HTTP $nlUnsubCode rechaza firma invalida"

$rows | Format-Table -AutoSize
if ($failed -gt 0) {
  Write-Host "SMOKE CHECK FALLIDO: $failed comprobacion(es) en FAIL." -ForegroundColor Red
  exit 1
}
Write-Host "SMOKE CHECK OK: $($rows.Count)/$($rows.Count) PASS." -ForegroundColor Green
exit 0
