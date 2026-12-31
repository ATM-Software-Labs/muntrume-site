# Muntrume Motorsport · Runbook Operativo

Referencia concisa de despliegue, rollback de D1, rotación de secretos y diagnóstico de correo.

## 1. Despliegue (Pages + Workers)

### Sitio web (`muntrume-site` -> GitHub Pages / Cloudflare Pages)
```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location "C:\Users\Alberto\muntrume-site"
npm run build
& "C:\Users\Alberto\muntrume-site\scripts\e2e-check.ps1" -SkipLive
git add <archivos-exactos>
git commit -m "chore: descripcion atomica"
git push origin main
& "C:\Users\Alberto\muntrume-site\scripts\smoke-check.ps1"
```

### API & Subdominios (`muntrume-worker-private`)
```powershell
Set-Location "C:\Users\Alberto\muntrume-worker-private"
node --check worker/index.js
npx wrangler deploy
& "C:\Users\Alberto\muntrume-site\scripts\api-cache-bench.ps1"
```

### Muntru Bot (`workers/muntru-bot`)
```powershell
Set-Location "C:\Users\Alberto\muntrume-site"
node workers/muntru-bot/build.mjs
npx wrangler deploy -c workers/muntru-bot/muntru-bot.wrangler.jsonc
curl.exe -s -H "Cache-Control: no-cache" "https://bot.muntru.me/health"
```

## 2. Rollback de D1 (< 2 minutos)

1. Restaurar el binding `muntrume_vault` al `database_id` original en `muntrume-worker-private/wrangler.jsonc`:
   ```powershell
   Set-Location "C:\Users\Alberto\muntrume-worker-private"
   git checkout HEAD~1 -- wrangler.jsonc
   npx wrangler deploy
   ```
2. Verificar salud: `curl.exe -s -H "Cache-Control: no-cache" "https://api.muntru.me/health"` (`database: "connected"`).
3. Ver checklist completo de corte en [`docs/D1-CUTOVER-CHECKLIST.md`](./D1-CUTOVER-CHECKLIST.md).

## 3. Rotación de secretos (sin downtime)

- **Nunca** commitear secretos ni claves en `.jsonc`, `.toml` o JS (bloqueado por Zero-Trust Scanner pre-commit).
- Rotar únicamente mediante `wrangler secret put`:
  - `BOT_GUEST_SECRET` (sincronizar mismo valor en `muntrume` y `muntru-bot` antes de retirar el anterior).
  - `DISCORD_BOT_TOKEN`, `GROQ_API_KEY`, `RESEND_API_KEY`, `BREVO_API_KEY`.
- Verificar estado tras rotación: `GET https://api.muntru.me/health` y `GET https://bot.muntru.me/health`.

## 4. Diagnóstico de correo (`@muntru.me` · SPF / DKIM / DMARC / Failover)

```powershell
nslookup -type=TXT muntru.me
nslookup -type=TXT _dmarc.muntru.me
nslookup -type=TXT resend._domainkey.muntru.me
```

- **Failover activo:** proveedor primario Resend -> failover automático Brevo si hay error 429/5xx o límite diario.
- **Límite D1 / 503:** si la cuota D1 se agota, el Worker responde JSON explícito `503` con `code: "d1_quota_exceeded"` y `Retry-After` (nunca 503 vacío) y `/login/` mantiene modo local disponible.
