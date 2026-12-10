# Limpieza segura de procesos residuales y cachés WebView2 de MMT Sync
$ErrorActionPreference = "SilentlyContinue"
Write-Host "Deteniendo procesos mmt-sync..."
Get-Process -Name "mmt-sync" | Stop-Process -Force
Start-Sleep -Milliseconds 500

$roots = @(
  "$env:LOCALAPPDATA\me.muntru.mmt-sync",
  "$env:APPDATA\me.muntru.mmt-sync",
  "$env:LOCALAPPDATA\MMT Sync"
)

foreach ($r in $roots) {
  if (Test-Path $r) {
    Get-ChildItem -Path $r -Directory -Filter "webview-overlay*" | Remove-Item -Recurse -Force
    $eb = Join-Path $r "EBWebView"
    if (Test-Path $eb) { Remove-Item -Path $eb -Recurse -Force }
    Write-Host "Limpiado caché WebView2 en: $r"
  }
}
Write-Host "Limpieza completada. Ya puedes instalar o arrancar MMT Sync."
