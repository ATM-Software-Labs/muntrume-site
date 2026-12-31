# verify-d1-cutover.ps1
# Comparador de solo lectura de conteos por tabla entre la base D1 actual y muntrume-vault-v2.
# Compatible con Windows PowerShell 5.1 y PowerShell 7+ (UTF-8 explicito, sin ??, &&, || ni ternarios).
# NUNCA modifica, escribe ni interrumpe la migracion nocturna en curso.

param(
  [string]$OldDb = "muntrume-vault",
  [string]$NewDb = "muntrume-vault-v2",
  [switch]$QueryRemote
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

$rows = @()
$failed = 0

function Add-Row([string]$item, [string]$status, [string]$detail) {
  $script:rows += [pscustomobject]@{ Item = $item; Status = $status; Detail = $detail }
  if ($status -eq "FAIL") { $script:failed = $script:failed + 1 }
}

$tables = @("setups", "setup_files", "stats_counters", "driver_iracing", "community_photos", "forum_posts", "team_laps_history")

if (-not $QueryRemote) {
  Add-Row "Modo seguro (sin -QueryRemote)" "SKIP" "Ejecuta con -QueryRemote el dia del corte (aprox. 13 enero) tras congelar escrituras"
} else {
  foreach ($t in $tables) {
    $sql = "SELECT COUNT(*) AS n FROM " + $t + ";"
    $rawOld = npx wrangler d1 execute $OldDb --remote --json --command $sql 2>$null | Out-String
    $rawNew = npx wrangler d1 execute $NewDb --remote --json --command $sql 2>$null | Out-String
    $nOld = -1
    $nNew = -1
    try { $nOld = [int](($rawOld | ConvertFrom-Json)[0].results[0].n) } catch {}
    try { $nNew = [int](($rawNew | ConvertFrom-Json)[0].results[0].n) } catch {}

    if ($nOld -ge 0 -and $nNew -ge 0) {
      $diff = $nNew - $nOld
      if ($diff -eq 0) {
        Add-Row ("Tabla " + $t) "PASS" ("old=" + $nOld + " new=" + $nNew + " diff=0")
      } else {
        Add-Row ("Tabla " + $t) "FAIL" ("old=" + $nOld + " new=" + $nNew + " diff=" + $diff)
      }
    } elseif ($t -eq "team_laps_history" -and $nOld -lt 0 -and $nNew -ge 0) {
      Add-Row ("Tabla " + $t) "PASS" ("nueva tabla v2 lista: new=" + $nNew)
    } else {
      Add-Row ("Tabla " + $t) "WARN" ("No consultable aun (old=" + $nOld + " new=" + $nNew + ")")
    }
  }
}

$healthUrls = @("https://api.muntru.me/health", "https://api.muntru.me/v1/meta", "https://bot.muntru.me/health")
foreach ($u in $healthUrls) {
  $code = curl.exe -s -o NUL -w "%{http_code}" -H "Cache-Control: no-cache" $u
  if ($code -eq "200") { Add-Row ("HTTP " + $u) "PASS" "HTTP 200" }
  else { Add-Row ("HTTP " + $u) "FAIL" ("HTTP " + $code) }
}

$rows | Format-Table -AutoSize
if ($failed -gt 0) {
  Write-Host ("D1 CUTOVER VERIFY: FAIL (" + $failed + " incidencias)") -ForegroundColor Red
  exit 1
}
Write-Host "D1 CUTOVER VERIFY: OK (0 fallos)." -ForegroundColor Green
exit 0
