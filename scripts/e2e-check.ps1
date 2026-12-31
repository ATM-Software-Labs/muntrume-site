# e2e-check.ps1
# Suite ligera de pruebas E2E sin dependencias pesadas (Windows PowerShell 5.1 + PowerShell 7+).
# Valida rutas criticas, selector de 7 idiomas, buscador/contraste de /overlay/brands/,
# suscripcion/baja de /news y /email-preferences/ y guest-first en skins.muntru.me/.
# Sin ??, &&, || ni ternarios. UTF-8 explicito.

param(
  [switch]$SkipLive
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$repoRoot = "C:\Users\Alberto\muntrume-site"
$siteDir = Join-Path $repoRoot "_site"
$rows = @()
$failed = 0

function Add-E2E([string]$caseName, [bool]$ok, [string]$detail) {
  $st = "PASS"
  if (-not $ok) {
    $st = "FAIL"
    $script:failed = $script:failed + 1
  }
  $script:rows += [pscustomobject]@{
    Case   = $caseName
    Status = $st
    Detail = $detail
  }
}

# 1. Validacion local sobre HTML compilado en _site/ (render limpio, 0 mojibake, flujos criticos)
$localPages = @(
  @{ name = "build:/"; path = "index.html" },
  @{ name = "build:/paddock/"; path = "paddock\index.html" },
  @{ name = "build:/garage/"; path = "garage\index.html" },
  @{ name = "build:/setups/"; path = "setups\index.html" },
  @{ name = "build:/overlay/brands/"; path = "overlay\brands\index.html" },
  @{ name = "build:/login/"; path = "login\index.html" },
  @{ name = "build:/noticias/"; path = "noticias\index.html" },
  @{ name = "build:/news/"; path = "news\index.html" },
  @{ name = "build:/telemetry/"; path = "telemetry\index.html" },
  @{ name = "build:/skins/"; path = "skins\index.html" }
)

foreach ($pg in $localPages) {
  $full = Join-Path $siteDir $pg.path
  if (-not (Test-Path -LiteralPath $full)) {
    Add-E2E $pg.name $false "HTML ausente en _site/ (ejecuta npm run build)"
    continue
  }
  $html = Get-Content -LiteralPath $full -Raw -Encoding UTF8
  $hasMojibake = ($html -match "├│|├í|┬À|Ôåù|\uFFFD")
  $hasTitle = ($html -match "<title\b[^>]*>[^<]+</title>")
  $ok = ($html.Length -gt 200 -and $hasTitle -and (-not $hasMojibake))
  $det = "len=" + $html.Length + " B"
  if ($hasMojibake) { $det = "mojibake detectado" }
  Add-E2E $pg.name $ok $det
}

# 2. Selector de 7 idiomas (ES, CA, EN, FR, PT, IT, DE) en HTML + i18n.js + JSON
$homeHtmlPath = Join-Path $siteDir "index.html"
if (Test-Path -LiteralPath $homeHtmlPath) {
  $homeHtml = Get-Content -LiteralPath $homeHtmlPath -Raw -Encoding UTF8
  $langs7 = @("es", "ca", "en", "fr", "pt", "it", "de")
  $missingInMenu = @()
  foreach ($l in $langs7) {
    if ($homeHtml -notmatch ('data-set-lang=["'']?' + $l + '\b')) {
      $missingInMenu += $l
    }
  }
  Add-E2E "i18n:7-langs-navbar" ($missingInMenu.Count -eq 0) ("faltan=" + ($missingInMenu -join ","))
}

$i18nJsPath = Join-Path $repoRoot "public\assets\js\i18n.js"
$i18nJs = Get-Content -LiteralPath $i18nJsPath -Raw -Encoding UTF8
$hasAllLangsJs = ($i18nJs -match '"pt"' -and $i18nJs -match '"it"' -and $i18nJs -match '"de"' -and $i18nJs -match 'document\.title')
Add-E2E "i18n:client-runtime-7-langs" $hasAllLangsJs "pt/it/de + document.title"

# 3. Buscador + contraste Original/Blanco/Negro x Oscuro/Claro/Stream en /overlay/brands/
$brandsHtmlPath = Join-Path $siteDir "overlay\brands\index.html"
if (Test-Path -LiteralPath $brandsHtmlPath) {
  $bh = Get-Content -LiteralPath $brandsHtmlPath -Raw -Encoding UTF8
  $hasSearch = ($bh -match 'id=["'']?brandSearchInput\b' -and $bh -match 'id=["'']?brandCountBadge\b')
  $hasTones = ($bh -match 'data-tone=["'']?original\b' -and $bh -match 'data-tone=["'']?white\b' -and $bh -match 'data-tone=["'']?black\b')
  $hasSurfaces = ($bh -match 'data-surface=["'']?dark\b' -and $bh -match 'data-surface=["'']?light\b' -and $bh -match 'data-surface=["'']?stream\b')
  $hasMainDefaults = ($bh -match 'data-logo-tone=["'']?original\b' -and $bh -match 'data-surface=["'']?dark\b')
  $cssContrast = Select-String -Path (Join-Path $siteDir "_astro\*.css") -Pattern 'data-logo-tone=white.*data-surface=light|data-logo-tone="white".*data-surface="light"|invert\(' -ErrorAction SilentlyContinue
  $hasContrastFix = ($hasMainDefaults -and (($cssContrast | Measure-Object).Count -gt 0 -or $bh -match 'invert\('))
  Add-E2E "brands:search-and-contrast" ($hasSearch -and $hasTones -and $hasSurfaces -and $hasContrastFix) "search + 3x3 tones/surfaces"
}

# 4. Noticias + Formulario de suscripcion/baja en /email-preferences/
$noticiasPath = Join-Path $siteDir "noticias\index.html"
$prefsPath = Join-Path $siteDir "email-preferences\index.html"
if ((Test-Path -LiteralPath $noticiasPath) -and (Test-Path -LiteralPath $prefsPath)) {
  $nh = Get-Content -LiteralPath $noticiasPath -Raw -Encoding UTF8
  $ph = Get-Content -LiteralPath $prefsPath -Raw -Encoding UTF8
  $newsOk = ($nh -match 'id=["'']?searchInput\b' -and (-not ($nh -match "Temporada 2026 Season 4")))
  $prefsOk = ($ph -match 'id=["'']?pref_email\b' -and $ph -match 'id=["'']?save\b' -and $ph -match 'id=["'']?all\b')
  Add-E2E "news:search-and-unsubscribe" ($newsOk -and $prefsOk) "noticias 2027S1 + prefs/baja"
}

# 5. Telemetria editorial: comparativa dos vueltas + BoP anterior
$telPath = Join-Path $siteDir "telemetry\index.html"
if (Test-Path -LiteralPath $telPath) {
  $th = Get-Content -LiteralPath $telPath -Raw -Encoding UTF8
  $telOk = ($th -match 'id=["'']?lapSelA\b' -and $th -match 'id=["'']?lapSelB\b' -and $th -match 'BoP anterior')
  Add-E2E "telemetry:editorial-compare" $telOk "lapSelA/B + BoP anterior"
}

# 6. Skins Studio guest-first (no oculto al cargar)
$skinsPath = Join-Path $siteDir "skins\index.html"
if (Test-Path -LiteralPath $skinsPath) {
  $sh = Get-Content -LiteralPath $skinsPath -Raw -Encoding UTF8
  $shellHidden = ($sh -match 'id=["'']?skStudioShell\b[^>]*sk-hidden')
  Add-E2E "skins:guest-first-visible" (-not $shellHidden) "skStudioShell visible sin login"
}

# 7. Comprobacion HTTP en vivo (si no se pasa -SkipLive)
if (-not $SkipLive) {
  $liveUrls = @(
    "https://muntru.me/",
    "https://muntru.me/paddock/",
    "https://muntru.me/garage/",
    "https://muntru.me/setups/",
    "https://muntru.me/overlay/brands/",
    "https://muntru.me/login/",
    "https://muntru.me/news/",
    "https://skins.muntru.me/"
  )
  foreach ($u in $liveUrls) {
    $code = curl.exe -s -o NUL -w "%{http_code}" -H "Cache-Control: no-cache" $u
    $ok = ($code -eq "200")
    if (-not $ok -and $u -eq "https://muntru.me/news/" -and ($code -eq "301" -or $code -eq "302" -or $code -eq "308")) {
      $ok = $true
    }
    Add-E2E ("live:" + $u) $ok ("HTTP " + $code)
  }
}

$rows | Format-Table -AutoSize
if ($failed -gt 0) {
  Write-Host ("E2E CHECK FAILED: " + $failed + " fallo(s).") -ForegroundColor Red
  exit 1
}
Write-Host ("E2E CHECK PASSED: " + $rows.Count + "/" + $rows.Count + " OK.") -ForegroundColor Green
exit 0
