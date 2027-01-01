# Checklist de Corte D1 -> `muntrume-vault-v2` y Operatividad Diaria (2027)

> **Regla de seguridad:** No detener ni alterar la migración nocturna (02:15) ni cortar la base original `muntrume-vault` hasta confirmar `diff=0` en todas las tablas y validar 72 h estables tras el corte.

## 0. Estado verificado en vivo (2027-01-01, solo lectura)

| Tabla / Recurso | `muntrume-vault` (actual) | `muntrume-vault-v2` (destino) | Estado |
|---|---:|---:|---|
| `setups` | 100 102 | 11 425 | En backfill (`diff=-88 677`, **NO cortar aún**) |
| `setup_files` | 41 898 | 0 | Pendiente (`diff=-41 898`) |
| `stats_counters` | 1 944 | 0 | Pendiente (`diff=-1 944`) |
| `driver_iracing` | 4 | 0 | Pendiente (`diff=-4`) |
| `community_photos` | 400 | 0 | Pendiente (`diff=-400`) |
| `forum_posts` | 0 | 0 | Paridad (`diff=0`) |
| `team_laps_history` | — | Migración `0037` lista | Aplicar solo tras finalizar el backfill |
| `api.muntru.me/health` & `/v1/meta` & `bot.muntru.me/health` | HTTP 200 | — | Operativo (0 D1 reads en `/v1/meta` y bot) |

## 0.1 Rutinas diarias activas, deduplicación y anti-spam

| Flujo programado | Frecuencia / Hora | Deduplicación y protección anti-spam |
|---|---|---|
| Digest diario de noticias `/news` (Top 5) | `10:00 Europe/Madrid` (`NEWSLETTER_TRIGGER_ENABLED=1`) | Clave diaria en Durable Object (`once-per-day`), 0 D1 reads, nunca publica en `#general`, `List-Unsubscribe: One-Click` (RFC 8058) |
| Alertas críticas por DM a Alberto | Eventos reales (`owner-alerts.mjs`) | Destinatario blindado exclusivamente a `OWNER_USER_ID`, cooldown 20 s + deduplicación por `userId`/récord, comando `/alerts mute` |
| Resúmenes masivos / promos DM | Apagados por defecto (`OWNER_DIGEST_ENABLED=0`, `DAILY_DIGEST_ENABLED=0`, `PROMO_CAMPAIGN_ENABLED=0`) | Opt-out permanente al responder `no`/`stop`/`paso`, caducidad a 30 días, máximo 1 mensaje por persona |
| Cron Edge Worker (`scheduled()`) | Cada 6 h (`muntrume-worker-private`) | Procesamiento por lotes acotados (`ai-cron`, `gallery-cron`, `steward-bot-cron`, `iracing-cron`) |
| GitHub Actions (`sync-reddit-bop.yml`, `feedback-daily-digest.yml`, `deploy.yml`) | 4 h / `07:00 UTC` / 6 h | Commits idempotentes solo si cambia el snapshot |

## 1. Pre-corte (solo lectura, sin impacto)

1. Verificar bindings actuales en los archivos `wrangler` (IDs enmascarados):
   ```powershell
   & "C:\Users\Alberto\muntrume-site\scripts\check-d1-readiness.ps1"
   ```
2. Aplicar la migración no destructiva `0037` sobre `muntrume-vault-v2` **solo cuando termine la copia nocturna**:
   ```powershell
   npx wrangler d1 execute muntrume-vault-v2 --remote --file=worker/migrations/0037_vault_v2_laps_history_and_indexes.sql
   ```
3. Comparar conteo de filas tabla por tabla (`old` vs `new`):
   ```powershell
   & "C:\Users\Alberto\muntrume-site\scripts\verify-d1-cutover.ps1" -QueryRemote
   ```
   - Requisito de pase: `diff=0` en `setups`, `setup_files`, `stats_counters`, `driver_iracing`, `community_photos`, `forum_posts`.

## 2. Ventana de congelación breve (< 5 minutos)

1. Avisar en `#bot-log` y pausar subidas manuales de setups/galería durante 5 min.
2. Ejecutar una última pasada incremental de `verify-d1-cutover.ps1 -QueryRemote` para confirmar `diff=0`.

## 3. Cambio de bindings (`muntrume` y `muntrume-api`)

1. En `muntrume-worker-private/wrangler.jsonc` (y `worker/wrangler.toml` si aplica), sustituir únicamente `database_name` y `database_id` del binding `muntrume_vault` apuntando a `muntrume-vault-v2` (conservar el ID original comentado o en git para rollback inmediato).
2. Validar sintaxis y desplegar:
   ```powershell
   node --check worker/index.js
   npx wrangler deploy
   ```

## 4. Pruebas de humo post-corte (obligatorias)

1. Endpoints críticos:
   - `https://muntru.me/login/` (flujo de código/passkey, `Cache-Control: no-store`)
   - `https://muntru.me/noticias/` y `https://muntru.me/news/`
   - `https://muntru.me/setups/`
   - `https://api.muntru.me/v1/laps` y comando `/laps` en Discord
2. Ejecutar suites locales:
   ```powershell
   & "C:\Users\Alberto\muntrume-site\scripts\smoke-check.ps1"
   & "C:\Users\Alberto\muntrume-site\scripts\api-cache-bench.ps1"
   ```

## 5. Rollback inmediato (< 2 minutos)

Si aparece cualquier error 5xx, cuota D1 o inconsistencia de lectura:
1. Revertir el cambio del binding `muntrume_vault` al `database_id` original de `muntrume-vault`:
   ```powershell
   git checkout HEAD~1 -- wrangler.jsonc
   npx wrangler deploy
   ```
2. Verificar `https://api.muntru.me/health` -> `database: "connected"` y `status: "healthy"`.
3. Mantener `muntrume-vault-v2` intacta para diagnóstico post-mortem sin pérdida de datos.
