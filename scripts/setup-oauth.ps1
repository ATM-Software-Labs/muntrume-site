param(
    [string]$WorkerDir = "workers/muntru-bot",
    [string]$WorkerName = "muntru-bot",
    [string[]]$Environments = @("production"),
    [switch]$SkipPrompts
)

$ErrorActionPreference = "Stop"

function Read-PlainSecret {
    param([string]$PromptText)
    $secure = Read-Host -Prompt $PromptText -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Set-WranglerSecret {
    param(
        [string]$Name,
        [string]$Value,
        [string]$WorkerName,
        [string]$EnvName
    )
    if ([string]::IsNullOrWhiteSpace($Value)) {
        Write-Host "Omitiendo $Name en [$EnvName] (vacío)." -ForegroundColor Yellow
        return
    }
    Write-Host "Subiendo $Name a [$EnvName] ($WorkerName)..." -ForegroundColor Cyan
    if ($EnvName -eq "production") {
        $Value | npx wrangler secret put $Name --name $WorkerName
    } else {
        $Value | npx wrangler secret put $Name --name $WorkerName --env $EnvName
    }
}

Write-Host "=== OAuth2 Secrets Setup (worker: $WorkerName) ===" -ForegroundColor Green

if (-not $SkipPrompts) {
    $clientSecret = Read-PlainSecret "1. DISCORD_CLIENT_SECRET"
    $ownerUserId  = Read-Host "2. DISCORD_OWNER_USER_ID (Enter para omitir)"
    $sessionKey   = Read-PlainSecret "3. SESSION_SECRET (Enter para generar 32 bytes aleatorios)"

    if ([string]::IsNullOrWhiteSpace($sessionKey)) {
        $bytes = New-Object byte[] 32
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $sessionKey = [Convert]::ToBase64String($bytes)
    }

    foreach ($envName in $Environments) {
        Set-WranglerSecret -Name "DISCORD_CLIENT_SECRET" -Value $clientSecret -WorkerName $WorkerName -EnvName $envName
        if (-not [string]::IsNullOrWhiteSpace($ownerUserId)) {
            Set-WranglerSecret -Name "DISCORD_OWNER_USER_ID" -Value $ownerUserId -WorkerName $WorkerName -EnvName $envName
        }
        Set-WranglerSecret -Name "SESSION_SECRET" -Value $sessionKey -WorkerName $WorkerName -EnvName $envName
    }
}

if (Test-Path $WorkerDir) {
    Push-Location $WorkerDir
    try {
        Write-Host "Desplegando worker desde $WorkerDir..." -ForegroundColor Green
        npx wrangler deploy --name $WorkerName
    } finally {
        Pop-Location
    }
} else {
    Write-Host "No existe $WorkerDir; desplegando con --name $WorkerName..." -ForegroundColor Yellow
    npx wrangler deploy --name $WorkerName
}
