# Muntrume Motorsport · Chequeo QA continuo (Windows PowerShell 5.1 + PowerShell 7+)
# Solo lectura: no modifica, no borra y no sobrescribe ningun archivo (tampoco .sto).
# UTF-8 explicito. Sin ??, &&, || ni operadores ternarios.
# Salida: PASS o FAIL, mas exactamente 3 pasos accionables.

$utf8 = New-Object System.Text.UTF8Encoding $false
try {
  [Console]::OutputEncoding = $utf8
  [Console]::InputEncoding = $utf8
} catch {
}
$OutputEncoding = $utf8
$ErrorActionPreference = "Continue"

$scriptDir = $PSScriptRoot
$repoRoot = Split-Path -Parent $scriptDir

$failures = @()
$steps = @()
$fuelWingSummary = "sin datos"

function Add-Fail {
  param(
    [string]$Reason,
    [string]$Step
  )
  $script:failures = $script:failures + $Reason
  if (-not [string]::IsNullOrWhiteSpace($Step)) {
    if ($script:steps -notcontains $Step) {
      $script:steps = $script:steps + $Step
    }
  }
}

function Get-GitExe {
  $cmd = Get-Command git -ErrorAction SilentlyContinue
  if ($null -eq $cmd) {
    return $null
  }
  return $cmd.Source
}

function Invoke-GitRead {
  param(
    [string]$GitExe,
    [string[]]$GitArgs
  )
  $out = & $GitExe -C $repoRoot @GitArgs 2>&1
  $code = $LASTEXITCODE
  return @{
    Code = $code
    Text = (($out | ForEach-Object { "$_" }) -join "`n")
  }
}

function Get-BindingCount {
  param([string]$Raw)
  $varsMatch = [regex]::Match($Raw, '"vars"\s*:\s*\{([\s\S]*?)\n\s*\}')
  $doMatch = [regex]::Match($Raw, '"bindings"\s*:\s*\[([^\]]*)\]')
  $doCount = 0
  $varCount = 0
  if ($doMatch.Success) {
    $doCount = ([regex]::Matches($doMatch.Groups[1].Value, '"name"\s*:')).Count
  }
  if ($varsMatch.Success) {
    $varCount = ([regex]::Matches($varsMatch.Groups[1].Value, '(?m)^\s{4}"[A-Z0-9_]+"\s*:')).Count
  }
  return @{
    Do = $doCount
    Vars = $varCount
    Total = ($doCount + $varCount)
  }
}

function Test-ZipPack {
  param([string]$ZipPath)
  $result = @{
    Ok = $true
    EmptyDirs = 0
    StoCount = 0
    Detail = ""
  }
  try {
    try {
      Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
    } catch {
      try {
        Add-Type -AssemblyName System.IO.Compression.ZipFile -ErrorAction Stop
      } catch {
      }
    }
    $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
      $fileNames = @()
      $dirNames = @()
      foreach ($entry in $zip.Entries) {
        $full = [string]$entry.FullName
        $name = [string]$entry.Name
        if ([string]::IsNullOrWhiteSpace($name)) {
          $dirNames = $dirNames + $full
        } else {
          $fileNames = $fileNames + $full
          if ($name.ToLowerInvariant().EndsWith(".sto")) {
            $result.StoCount = $result.StoCount + 1
          }
        }
      }
      foreach ($dir in $dirNames) {
        $prefix = $dir.Replace("\", "/")
        if (-not $prefix.EndsWith("/")) {
          $prefix = $prefix + "/"
        }
        $hasChild = $false
        foreach ($file in $fileNames) {
          $norm = $file.Replace("\", "/")
          if ($norm.StartsWith($prefix)) {
            $hasChild = $true
            break
          }
        }
        if (-not $hasChild) {
          $result.EmptyDirs = $result.EmptyDirs + 1
        }
      }
    } finally {
      $zip.Dispose()
    }
  } catch {
    $result.Ok = $false
    $result.Detail = "no se pudo leer el zip"
    return $result
  }
  if ($result.StoCount -lt 1) {
    $result.Ok = $false
    $result.Detail = "sin archivos .sto"
  }
  if ($result.EmptyDirs -gt 0) {
    $result.Ok = $false
    if ([string]::IsNullOrWhiteSpace($result.Detail)) {
      $result.Detail = "carpetas vacias"
    } else {
      $result.Detail = $result.Detail + "; carpetas vacias"
    }
  }
  return $result
}

function Test-SetupTree {
  param([string]$Root)
  $result = @{
    Ok = $true
    EmptyDirs = 0
    StoCount = 0
    CarCount = 0
    Detail = ""
  }
  if (-not (Test-Path -LiteralPath $Root)) {
    $result.Ok = $false
    $result.Detail = "arbol de setups ausente"
    return $result
  }
  $stoFiles = @(Get-ChildItem -LiteralPath $Root -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue)
  $result.StoCount = $stoFiles.Count
  $seasonDirs = @(Get-ChildItem -LiteralPath $Root -Directory -ErrorAction SilentlyContinue)
  $carDirs = @()
  foreach ($season in $seasonDirs) {
    $carDirs = $carDirs + @(Get-ChildItem -LiteralPath $season.FullName -Directory -ErrorAction SilentlyContinue)
  }
  $carsWithSto = 0
  foreach ($car in $carDirs) {
    $carSto = @(Get-ChildItem -LiteralPath $car.FullName -Recurse -File -Filter "*.sto" -ErrorAction SilentlyContinue)
    if ($carSto.Count -gt 0) {
      $carsWithSto = $carsWithSto + 1
    }
  }
  $result.CarCount = $carsWithSto
  $allDirs = @(Get-ChildItem -LiteralPath $Root -Recurse -Directory -ErrorAction SilentlyContinue)
  foreach ($dir in $allDirs) {
    $nestedFiles = @(Get-ChildItem -LiteralPath $dir.FullName -Recurse -File -ErrorAction SilentlyContinue)
    if ($nestedFiles.Count -lt 1) {
      $result.EmptyDirs = $result.EmptyDirs + 1
    }
  }
  if ($result.StoCount -lt 1) {
    $result.Ok = $false
    $result.Detail = "sin archivos .sto"
  }
  if ($result.EmptyDirs -gt 0) {
    $result.Ok = $false
    if ([string]::IsNullOrWhiteSpace($result.Detail)) {
      $result.Detail = "carpetas vacias"
    } else {
      $result.Detail = $result.Detail + "; carpetas vacias"
    }
  }
  return $result
}

function Find-FuelWingModule {
  $candidates = @(
    (Join-Path (Join-Path $repoRoot "scripts") "setup-fuel-aero-validate.mjs"),
    (Join-Path (Join-Path $repoRoot "scripts") "setup-fuel-wing.mjs"),
    (Join-Path (Join-Path $repoRoot "scripts") "validate-setup-fuel-wing.mjs"),
    (Join-Path (Join-Path $repoRoot "scripts") "fuel-wing-validate.mjs"),
    (Join-Path (Join-Path $repoRoot "scripts") "setup-pack-validate.mjs"),
    (Join-Path (Join-Path (Join-Path $repoRoot "src") "lib") "setup-fuel-wing.ts"),
    (Join-Path (Join-Path (Join-Path (Join-Path $repoRoot "src") "lib") "setups") "fuel-wing-validate.ts")
  )
  foreach ($path in $candidates) {
    if (Test-Path -LiteralPath $path) {
      return $path
    }
  }
  $scriptsDir = Join-Path $repoRoot "scripts"
  if (Test-Path -LiteralPath $scriptsDir) {
    $hits = @(Get-ChildItem -LiteralPath $scriptsDir -File -ErrorAction SilentlyContinue | Where-Object {
      $n = $_.Name.ToLowerInvariant()
      ($n -like "*fuel*wing*") -or ($n -like "*wing*fuel*")
    })
    if ($hits.Count -gt 0) {
      return $hits[0].FullName
    }
  }
  return $null
}

function Get-FuelWingSummaryFromModule {
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if ($null -eq $nodeCmd) {
    return $null
  }
  $js = "import path from 'node:path'; import { pathToFileURL } from 'node:url'; const root = process.cwd(); const mod = await import(pathToFileURL(path.join(root, 'scripts', 'setup-fuel-aero-validate.mjs')).href); const ctx = mod.loadDefaultContext(root); const report = mod.validateSetupTree({ srcDir: path.join(root, 'public', 'setups'), rules: ctx.rules, manifest: ctx.manifest, bopLaps: ctx.bopLaps }); const c = report.counts; process.stdout.write(JSON.stringify({ cars: c.cars, sto: c.sto, ok: c.ok, setupsWithRed: c.setupsWithRed, redAlerts: c.redAlerts, warnings: c.warnings }));"
  $prev = Get-Location
  try {
    Set-Location -LiteralPath $repoRoot
    $raw = $js | & node --input-type=module -
    $code = $LASTEXITCODE
  } finally {
    Set-Location -LiteralPath $prev
  }
  if ($code -ne 0) {
    return $null
  }
  $text = (($raw | ForEach-Object { "$_" }) -join "").Trim()
  if ([string]::IsNullOrWhiteSpace($text)) {
    return $null
  }
  try {
    $parsed = $text | ConvertFrom-Json
  } catch {
    return $null
  }
  return ("cars=" + $parsed.cars + " sto=" + $parsed.sto + " ok=" + $parsed.ok + " redSetups=" + $parsed.setupsWithRed + " redAlerts=" + $parsed.redAlerts + " warnings=" + $parsed.warnings)
}

function Get-HostExe {
  try {
    $p = [System.Diagnostics.Process]::GetCurrentProcess()
    if ($p -and $p.MainModule -and $p.MainModule.FileName) {
      return $p.MainModule.FileName
    }
  } catch {
  }
  $edition = $PSVersionTable.PSEdition
  if ($edition -eq "Core") {
    return (Join-Path $PSHOME "pwsh")
  }
  return (Join-Path $PSHOME "powershell.exe")
}

# 1. Guardarrailes: archivos protegidos sin diffs (working tree y origin/main)
$protected = @(
  "src/lib/skins/studio-app.ts",
  "desktop/src-tauri/src/live.rs",
  "desktop/src/mmt-redesign.ts",
  "workers/muntru-bot/live.rs"
)
$required = @(
  "src/lib/skins/studio-app.ts",
  "desktop/src-tauri/src/live.rs",
  "desktop/src/mmt-redesign.ts"
)

foreach ($rel in $required) {
  $full = Join-Path $repoRoot ($rel.Replace("/", [string][System.IO.Path]::DirectorySeparatorChar))
  if (-not (Test-Path -LiteralPath $full)) {
    Add-Fail "falta archivo protegido $rel" "Restaurar $rel desde origin/main y repetir el chequeo."
  }
}

$gitExe = Get-GitExe
if ($null -eq $gitExe) {
  Add-Fail "git no esta disponible" "Instalar Git y repetir scripts/qa-check.ps1."
} else {
  $origin = Invoke-GitRead -GitExe $gitExe -GitArgs @("rev-parse", "--verify", "--quiet", "origin/main")
  if ($origin.Code -ne 0) {
    Add-Fail "origin/main no esta disponible" "Ejecutar git fetch origin main y repetir el chequeo."
  }

  $status = Invoke-GitRead -GitExe $gitExe -GitArgs (@("status", "--porcelain", "--") + $protected)
  if ($status.Code -ne 0) {
    Add-Fail "no se pudo leer git status de archivos protegidos" "Comprobar el repositorio git y repetir el chequeo."
  } elseif (-not [string]::IsNullOrWhiteSpace($status.Text.Trim())) {
    Add-Fail "hay cambios locales en archivos protegidos" "Revertir cambios en studio-app.ts, live.rs y mmt-redesign.ts; esos archivos deben quedar intactos."
  }

  $wt = Invoke-GitRead -GitExe $gitExe -GitArgs (@("diff", "--name-only", "--") + $protected)
  if ($wt.Code -ne 0) {
    Add-Fail "no se pudo comparar el working tree" "Comprobar git diff sobre los archivos protegidos."
  } elseif (-not [string]::IsNullOrWhiteSpace($wt.Text.Trim())) {
    Add-Fail "diff en working tree de archivos protegidos" "Revertir cambios en studio-app.ts, live.rs y mmt-redesign.ts; esos archivos deben quedar intactos."
  }

  $cached = Invoke-GitRead -GitExe $gitExe -GitArgs (@("diff", "--cached", "--name-only", "--") + $protected)
  if ($cached.Code -ne 0) {
    Add-Fail "no se pudo comparar el index" "Comprobar git diff --cached sobre los archivos protegidos."
  } elseif (-not [string]::IsNullOrWhiteSpace($cached.Text.Trim())) {
    Add-Fail "diff en index de archivos protegidos" "Quitar del stage studio-app.ts, live.rs y mmt-redesign.ts y restaurarlos."
  }

  if ($origin.Code -eq 0) {
    $vsMain = Invoke-GitRead -GitExe $gitExe -GitArgs (@("diff", "--name-only", "origin/main", "--") + $protected)
    if ($vsMain.Code -ne 0) {
      Add-Fail "no se pudo comparar contra origin/main" "Ejecutar git fetch origin main y repetir el chequeo."
    } elseif (-not [string]::IsNullOrWhiteSpace($vsMain.Text.Trim())) {
      Add-Fail "diff contra origin/main en archivos protegidos" "Alinear studio-app.ts, live.rs y mmt-redesign.ts con origin/main."
    }
  }
}

# 1b. Limite de 64 bindings en muntru-bot.wrangler.jsonc
$wranglerRel = "workers/muntru-bot/muntru-bot.wrangler.jsonc"
$wranglerPath = Join-Path (Join-Path (Join-Path $repoRoot "workers") "muntru-bot") "muntru-bot.wrangler.jsonc"
if (-not (Test-Path -LiteralPath $wranglerPath)) {
  Add-Fail "falta $wranglerRel" "Restaurar workers/muntru-bot/muntru-bot.wrangler.jsonc y repetir el chequeo."
} else {
  try {
    $rawCfg = Get-Content -LiteralPath $wranglerPath -Raw -Encoding UTF8
    $counts = Get-BindingCount -Raw $rawCfg
    if ($counts.Total -gt 64) {
      Add-Fail "bindings $($counts.Total)/64" "Reducir vars o bindings de muntru-bot.wrangler.jsonc hasta 64 o menos."
    }
  } catch {
    Add-Fail "no se pudo contar bindings de muntru-bot" "Revisar workers/muntru-bot/muntru-bot.wrangler.jsonc y repetir el chequeo."
  }
}

# 2. Integridad de packs .zip y del arbol public/setups (solo lectura)
$zipFiles = @()
$zipSearchRoots = @(
  (Join-Path (Join-Path $repoRoot "public") "setups"),
  (Join-Path (Join-Path $repoRoot "public") "downloads"),
  (Join-Path $repoRoot "packs"),
  (Join-Path $repoRoot "dist"),
  (Join-Path $repoRoot "_site"),
  (Join-Path $repoRoot "artifacts")
)
foreach ($root in $zipSearchRoots) {
  if (Test-Path -LiteralPath $root) {
    $found = @(Get-ChildItem -LiteralPath $root -Recurse -File -Filter "*.zip" -ErrorAction SilentlyContinue)
    if ($found.Count -gt 0) {
      $zipFiles = $zipFiles + $found
    }
  }
}

foreach ($zipFile in $zipFiles) {
  $zipResult = Test-ZipPack -ZipPath $zipFile.FullName
  if (-not $zipResult.Ok) {
    Add-Fail "zip invalido $($zipFile.Name)" "Regenerar el pack .zip sin carpetas vacias y con archivos .sto presentes."
  }
}

$setupsRoot = Join-Path (Join-Path $repoRoot "public") "setups"
$tree = Test-SetupTree -Root $setupsRoot
if (-not $tree.Ok) {
  Add-Fail "arbol public/setups invalido" "Revisar public/setups: cero carpetas vacias y al menos un .sto por pack."
}

$fuelModule = Find-FuelWingModule
if ($null -eq $fuelModule) {
  $fuelWingSummary = "sin datos"
} else {
  $moduleSummary = Get-FuelWingSummaryFromModule
  if ($null -eq $moduleSummary) {
    $fuelWingSummary = "sin datos"
    Add-Fail "no se pudo leer el resumen de combustible y ala" "Ejecutar node scripts/setup-fuel-aero-validate.mjs en solo lectura y repetir scripts/qa-check.ps1."
  } else {
    $fuelWingSummary = $moduleSummary
  }
}

# 3. smoke-check.ps1 existente, en proceso hijo para no cortar este script
$smokePath = Join-Path $scriptDir "smoke-check.ps1"
if (-not (Test-Path -LiteralPath $smokePath)) {
  Add-Fail "falta scripts/smoke-check.ps1" "Restaurar scripts/smoke-check.ps1 y repetir el chequeo."
} else {
  $hostExe = Get-HostExe
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $hostExe
  $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$smokePath`""
  $psi.WorkingDirectory = $repoRoot
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  try {
    $psi.StandardOutputEncoding = $utf8
    $psi.StandardErrorEncoding = $utf8
  } catch {
  }
  $proc = $null
  try {
    $proc = [System.Diagnostics.Process]::Start($psi)
    $null = $proc.StandardOutput.ReadToEnd()
    $null = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {
      Add-Fail "smoke-check.ps1 en FAIL" "Ejecutar scripts/smoke-check.ps1 y corregir las rutas HTTP, i18n o el catalogo de skins."
    }
  } catch {
    Add-Fail "no se pudo ejecutar smoke-check.ps1" "Ejecutar scripts/smoke-check.ps1 a mano y revisar el error de arranque."
  } finally {
    if ($null -ne $proc) {
      $proc.Dispose()
    }
  }
}

# Salida estricta: PASS/FAIL + 3 pasos
$passSteps = @(
  "Mantener sin cambios src/lib/skins/studio-app.ts, desktop/src-tauri/src/live.rs y desktop/src/mmt-redesign.ts.",
  "Resumen ala/combustible: $fuelWingSummary. Si hay alertas rojas, revisar scripts/setup-fuel-aero-validate.mjs antes de empaquetar.",
  "Revisar workers/muntru-bot/muntru-bot.wrangler.jsonc y no superar 64 bindings."
)

if ($failures.Count -gt 0) {
  Write-Output "FAIL"
  $outSteps = @()
  foreach ($s in $steps) {
    if ($outSteps.Count -lt 3) {
      $outSteps = $outSteps + $s
    }
  }
  $pad = @(
    "Resumen ala/combustible: $fuelWingSummary.",
    "Repetir scripts/qa-check.ps1 despues de cada correccion.",
    "No modificar studio-app.ts, live.rs ni mmt-redesign.ts."
  )
  foreach ($s in $pad) {
    if ($outSteps.Count -lt 3) {
      if ($outSteps -notcontains $s) {
        $outSteps = $outSteps + $s
      }
    }
  }
  Write-Output ("1. " + $outSteps[0])
  Write-Output ("2. " + $outSteps[1])
  Write-Output ("3. " + $outSteps[2])
  exit 1
}

Write-Output "PASS"
Write-Output ("1. " + $passSteps[0])
Write-Output ("2. " + $passSteps[1])
Write-Output ("3. " + $passSteps[2])
exit 0
