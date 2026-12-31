# Checklist de Corte D1 -> `muntrume-vault-v2` (Estimado ~13 de enero)

> **Regla de seguridad:** No detener ni alterar la migración nocturna en curso ni borrar la base original `muntrume-vault` hasta validar 72 h estables tras el corte.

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
