# sync-antigravity.ps1 (Windows PowerShell 5.1)
# Syncs origin, shows pending bot_queue items (if env vars are set),
# lists open fix/bot-* PRs from Muntrume AI, and enforces guardrails
# (no auto-merge on auth, secrets, or critical infrastructure).

$ErrorActionPreference = "Stop"

# Optional: set $env:MUNTRUME_API_BASE (e.g. https://api.muntru.me) and $env:BOT_GUEST_SECRET
if ($env:MUNTRUME_API_BASE -and $env:BOT_GUEST_SECRET) {
    $headers = @{ Authorization = "Bearer $($env:BOT_GUEST_SECRET)" }
    try {
        $queueUrl = "$($env:MUNTRUME_API_BASE.TrimEnd('/'))/api/bot/queue?status=queued"
        $queue = Invoke-RestMethod -Uri $queueUrl -Headers $headers -Method Get
        $items = @($queue.items)
        $altas = @($items | Where-Object { $_.user_state -in @("unregistered", "pending_role") })
        $bugs  = @($items | Where-Object { $_.category -eq "app_bug" })

        Write-Host "`n=== Cola de Muntru Bot (queued) ===" -ForegroundColor Cyan
        Write-Host ("Altas/roles pendientes: {0}" -f $altas.Count) -ForegroundColor Yellow
        foreach ($a in $altas) {
            Write-Host ("  [{0}] {1} - {2}" -f $a.id, $a.user_state, $a.summary)
        }
        Write-Host ("Bugs en cola: {0}" -f $bugs.Count) -ForegroundColor Yellow
        foreach ($b in $bugs) {
            Write-Host ("  [{0}] {1} (trace: {2})" -f $b.id, $b.summary, $b.trace_id)
        }
    } catch {
        Write-Warning "No se pudo consultar /api/bot/queue: $($_.Exception.Message)"
    }
} else {
    Write-Host "Aviso: define MUNTRUME_API_BASE y BOT_GUEST_SECRET para mostrar la cola D1 (bot_queue)." -ForegroundColor DarkGray
}

Write-Host "`nSincronizando con origin..." -ForegroundColor Cyan
git fetch origin --prune

$prsRaw = gh pr list --state open --search "head:fix/bot-" --json number,title,headRefName 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Error "Error consultando PRs con gh CLI: $prsRaw"
    exit 1
}

$prs = $prsRaw | ConvertFrom-Json
if (-not $prs -or $prs.Count -eq 0) {
    Write-Host "No hay PRs pendientes de Muntrume AI (fix/bot-*)." -ForegroundColor Green
    exit 0
}

Write-Host "`nPRs pendientes de Muntrume AI:" -ForegroundColor Yellow
foreach ($pr in $prs) {
    Write-Host ("  #{0}  [{1}]  {2}" -f $pr.number, $pr.headRefName, $pr.title)
}

$selected = Read-Host "`nIntroduce el numero de PR a revisar (Enter para salir)"
if ([string]::IsNullOrWhiteSpace($selected)) { exit 0 }

$files = gh pr diff $selected --name-only
$criticalPattern = "(?i)(auth|secret|token|oauth|wrangler\.|d1|migration|\.github/workflows)"
$criticalHits = @($files | Where-Object { $_ -match $criticalPattern })

if ($criticalHits.Count -gt 0) {
    Write-Warning "GUARDRAIL: Esta PR toca archivos criticos:"
    foreach ($hit in $criticalHits) {
        Write-Warning "  - $hit"
    }
    Write-Warning "Auto-merge prohibido. Revisa el diff manualmente con: gh pr diff $selected"
    exit 2
}

$action = Read-Host "Accion para PR #${selected}: [A]plicar en rama local / [D]escartar (cerrar PR) / [C]ancelar"
switch ($action.ToUpper()) {
    "A" {
        gh pr checkout $selected
        Write-Host "PR #$selected cargada en rama local para revision y tests antes de merge manual." -ForegroundColor Green
    }
    "D" {
        gh pr close $selected --comment "Descartada desde sync-antigravity."
        Write-Host "PR #$selected cerrada." -ForegroundColor Yellow
    }
    default {
        Write-Host "Operacion cancelada."
    }
}
