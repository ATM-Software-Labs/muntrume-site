# MMT Ecosystem - Pre-Push Anti-Regression Guardian
# Compatible con Windows PowerShell 5.1 y PowerShell 7+ (UTF-8 explicito, sin ??, &&, || ni ternarios).
param(
  [switch]$SkipBuild,
  [switch]$SkipLive,
  [string]$BaseRef = "origin/main"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$repoRoot = Split-Path -Parent $PSScriptRoot
$results = New-Object System.Collections.ArrayList

function Add-CheckResult {
  param(
    [string]$Name,
    [bool]$Passed,
    [string]$Detail
  )
  $stateVal = "FAIL"
  if ($Passed) {
    $stateVal = "PASS"
  }
  $obj = New-Object PSObject -Property @{
    State  = $stateVal
    Name   = $Name
    Detail = $Detail
  }
  [void]$results.Add($obj)
}

Push-Location $repoRoot
try {
  # 1. Bloqueo estricto de archivos protegidos (studio-app.ts, live.rs, mmt-redesign.ts)
  $protectedRegex = '(^|[\\/])(studio-app\.ts|live\.rs|mmt-redesign\.ts)$'
  $changedFiles = New-Object System.Collections.Generic.HashSet[string]

  $diffWorking = & git diff --name-only 2>$null
  foreach ($f in $diffWorking) { if ($f) { [void]$changedFiles.Add($f.Trim()) } }

  $diffStaged = & git diff --cached --name-only 2>$null
  foreach ($f in $diffStaged) { if ($f) { [void]$changedFiles.Add($f.Trim()) } }

  $untracked = & git ls-files --others --exclude-standard 2>$null
  foreach ($f in $untracked) { if ($f) { [void]$changedFiles.Add($f.Trim()) } }

  & git rev-parse --verify $BaseRef 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $diffUnpushed = & git diff --name-only "$BaseRef..HEAD" 2>$null
    foreach ($f in $diffUnpushed) { if ($f) { [void]$changedFiles.Add($f.Trim()) } }
  }

  $protectedHits = New-Object System.Collections.ArrayList
  foreach ($cf in $changedFiles) {
    if ($cf -match $protectedRegex) {
      [void]$protectedHits.Add($cf)
    }
  }
  if ($protectedHits.Count -eq 0) {
    Add-CheckResult -Name "Protected files lock" -Passed $true -Detail "0 diffs in studio-app.ts, live.rs, mmt-redesign.ts"
  } else {
    Add-CheckResult -Name "Protected files lock" -Passed $false -Detail ("MODIFIED: " + ($protectedHits -join ", "))
  }

  # 2. Extensiones binarias prohibidas (.tga, .psd, .dds, .reg)
  $forbiddenExtRegex = '\.(tga|psd|dds|reg)$'
  $trackedFiles = & git ls-files 2>$null
  $forbiddenHits = New-Object System.Collections.ArrayList
  foreach ($tf in $trackedFiles) {
    if ($tf -and ($tf -imatch $forbiddenExtRegex)) {
      [void]$forbiddenHits.Add($tf)
    }
  }
  foreach ($sf in $diffStaged) {
    if ($sf -and ($sf -imatch $forbiddenExtRegex) -and (-not $forbiddenHits.Contains($sf))) {
      [void]$forbiddenHits.Add($sf)
    }
  }
  if ($forbiddenHits.Count -eq 0) {
    Add-CheckResult -Name "Forbidden extensions (.tga/.psd/.dds/.reg)" -Passed $true -Detail "0 tracked/staged matches"
  } else {
    Add-CheckResult -Name "Forbidden extensions (.tga/.psd/.dds/.reg)" -Passed $false -Detail ($forbiddenHits -join ", ")
  }

  # 3. Validacion de los 7 idiomas i18n (es, ca, en, fr, pt, it, de)
  $langs = @("es", "ca", "en", "fr", "pt", "it", "de")
  $i18nErrors = New-Object System.Collections.ArrayList
  foreach ($lang in $langs) {
    $p = Join-Path $repoRoot ("public\assets\i18n\" + $lang + ".json")
    if (-not (Test-Path $p)) {
      [void]$i18nErrors.Add("$lang missing")
      continue
    }
    try {
      $raw = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
      $parsed = $raw | ConvertFrom-Json
      if ($null -eq $parsed) {
        [void]$i18nErrors.Add("$lang empty")
      }
    } catch {
      [void]$i18nErrors.Add("$lang invalid JSON")
    }
  }
  if ($i18nErrors.Count -eq 0) {
    Add-CheckResult -Name "i18n 7-language JSON integrity" -Passed $true -Detail "es, ca, en, fr, pt, it, de valid JSON"
  } else {
    Add-CheckResult -Name "i18n 7-language JSON integrity" -Passed $false -Detail ($i18nErrors -join ", ")
  }

  # 4. Tests unitarios (Bot embeds + Desktop resilience + Contracts)
  $testFiles = @(
    "workers/muntru-bot/owner-embeds.test.mjs",
    "desktop/src/sync-resilience.test.mjs",
    "desktop/src/api-contracts.test.mjs"
  )
  $testFailed = New-Object System.Collections.ArrayList
  foreach ($tf in $testFiles) {
    if (-not (Test-Path $tf)) {
      [void]$testFailed.Add("$tf missing")
      continue
    }
    & node --test $tf *> $null
    if ($LASTEXITCODE -ne 0) {
      [void]$testFailed.Add($tf)
    }
  }
  if ($testFailed.Count -eq 0) {
    Add-CheckResult -Name "Unit tests (bot, resilience, contracts)" -Passed $true -Detail "3/3 suites passed"
  } else {
    Add-CheckResult -Name "Unit tests (bot, resilience, contracts)" -Passed $false -Detail ($testFailed -join ", ")
  }

  # 5. Build Astro (si no se omite con -SkipBuild)
  if (-not $SkipBuild) {
    & npm run build *> $null
    if ($LASTEXITCODE -eq 0) {
      $skinsHtmlPath = Join-Path $repoRoot "_site\skins\index.html"
      $skinsOk = $true
      if (Test-Path $skinsHtmlPath) {
        $skinsHtml = [System.IO.File]::ReadAllText($skinsHtmlPath, [System.Text.Encoding]::UTF8)
        if ($skinsHtml -match 'id="skStudioShell"[^>]*sk-hidden') {
          $skinsOk = $false
        }
      }
      if ($skinsOk) {
        Add-CheckResult -Name "Build (npm run build + guest-first check)" -Passed $true -Detail "_site generated cleanly"
      } else {
        Add-CheckResult -Name "Build (npm run build + guest-first check)" -Passed $false -Detail "#skStudioShell has sk-hidden in _site/skins/index.html"
      }
    } else {
      Add-CheckResult -Name "Build (npm run build + guest-first check)" -Passed $false -Detail "npm run build exited with $LASTEXITCODE"
    }
  } else {
    Add-CheckResult -Name "Build (npm run build + guest-first check)" -Passed $true -Detail "skipped (-SkipBuild)"
  }

  # 6. Higiene de secretos y rutas locales en src/, public/data/ y _site/ recien compilado
  $winPathPattern = '[A-Za-z]:' + '\\' + 'Users' + '\\'
  $combinedSecretPattern = '(?:' + ('sk_' + 'live_[A-Za-z0-9]{16,}') + '|' + ('gh' + 'p_[A-Za-z0-9]{20,}') + '|' + ('xkey' + 'sib-[A-Za-z0-9]{20,}') + '|' + 'Bearer [A-Za-z0-9._-]{24,}' + ')'
  $winPathRx = New-Object System.Text.RegularExpressions.Regex($winPathPattern, [System.Text.RegularExpressions.RegexOptions]::Compiled)
  $secretRx = New-Object System.Text.RegularExpressions.Regex($combinedSecretPattern, [System.Text.RegularExpressions.RegexOptions]::Compiled)

  $scanRoots = @("public\data", "src")
  if (Test-Path "_site") {
    $scanRoots += "_site"
  }
  $hygieneHits = New-Object System.Collections.ArrayList
  foreach ($root in $scanRoots) {
    if (-not (Test-Path $root)) { continue }
    $files = Get-ChildItem -Path $root -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
      $_.Extension -in @(".json", ".html", ".js", ".mjs", ".ts", ".astro", ".txt", ".xml") -and
      ($_.FullName -notmatch '[\\/]setups[\\/]')
    }
    foreach ($file in $files) {
      $content = ""
      try {
        $content = [System.IO.File]::ReadAllText($file.FullName, [System.Text.Encoding]::UTF8)
      } catch {
        continue
      }
      if (-not $content) { continue }
      $rel = $file.FullName.Substring($repoRoot.Length).TrimStart('\', '/')
      if ($winPathRx.IsMatch($content)) {
        [void]$hygieneHits.Add("win-path:$rel")
      }
      if ($secretRx.IsMatch($content)) {
        [void]$hygieneHits.Add("secret:$rel")
      }
    }
  }
  if ($hygieneHits.Count -eq 0) {
    Add-CheckResult -Name "Secrets & local path hygiene" -Passed $true -Detail "0 leaks in src/, public/data/, _site/"
  } else {
    $sample = ($hygieneHits | Select-Object -First 5) -join ", "
    Add-CheckResult -Name "Secrets & local path hygiene" -Passed $false -Detail $sample
  }

  # 7. Paridad de contratos App/API/Web
  if ($SkipLive) {
    & node "scripts/validate-contracts.mjs" "--skip-live" *> $null
  } else {
    & node "scripts/validate-contracts.mjs" *> $null
  }
  if ($LASTEXITCODE -eq 0) {
    $modeLabel = "local + live endpoints valid"
    if ($SkipLive) {
      $modeLabel = "local snapshots valid"
    }
    Add-CheckResult -Name "Contract parity (App/API/Web)" -Passed $true -Detail $modeLabel
  } else {
    Add-CheckResult -Name "Contract parity (App/API/Web)" -Passed $false -Detail "validate-contracts.mjs failed"
  }

  # 8. Smoke check de produccion (si no se omite con -SkipLive)
  if (-not $SkipLive) {
    $smokePath = Join-Path $repoRoot "scripts\smoke-check.ps1"
    if (Test-Path $smokePath) {
      & $smokePath *> $null
      if ($LASTEXITCODE -eq 0) {
        Add-CheckResult -Name "Production smoke-check.ps1" -Passed $true -Detail "all routes & checks green"
      } else {
        Add-CheckResult -Name "Production smoke-check.ps1" -Passed $false -Detail "smoke-check.ps1 exited with $LASTEXITCODE"
      }
    } else {
      Add-CheckResult -Name "Production smoke-check.ps1" -Passed $false -Detail "scripts/smoke-check.ps1 not found"
    }
  } else {
    Add-CheckResult -Name "Production smoke-check.ps1" -Passed $true -Detail "skipped (-SkipLive)"
  }
} finally {
  Pop-Location
}

Write-Host ""
Write-Host "STATE  GUARD CHECK                                DETAIL"
Write-Host "-----  -----------------------------------------  ----------------------------------------------"
$failCount = 0
foreach ($r in $results) {
  if ($r.State -ne "PASS") {
    $failCount += 1
  }
  $line = "{0,-5}  {1,-41}  {2}" -f $r.State, $r.Name, $r.Detail
  Write-Host $line
}
Write-Host ""
$passCount = $results.Count - $failCount
Write-Host ("Pre-push guard summary: {0}/{1} PASS" -f $passCount, $results.Count)

if ($failCount -gt 0) {
  Write-Host "BLOCKED: Corrige los fallos anteriores antes de hacer git push."
  exit 1
}
Write-Host "READY: Todos los controles anti-regresion superados."
exit 0
