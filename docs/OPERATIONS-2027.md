# Muntrume Motorsport — Manual Consolidado de Operaciones, DR, Seguridad, D1 y Releases (2027)

> Documento vivo único de operación (evita duplicar runbooks). Todas las cifras proceden de comprobaciones ejecutadas en `2027-01-01`.
> **Archivos protegidos innegociables:** `studio-app.ts`, `live.rs`, `mmt-redesign.ts` (0 diffs permitidos sin autorización explícita).

---

## 1. Arquitectura y Centro de Operaciones (comprobación real)

| Servicio | Hosting / Worker | Dominio(s) | Salud / Verificación real |
|---|---|---|---|
| Web estática (`muntrume-site`) | GitHub Pages + AWS Amplify (`eu`) | `muntru.me`, `eu.muntru.me` | `scripts/smoke-check.ps1` (28/28 PASS), P50 `76.5 ms` |
| Edge API & Proxies (`muntrume`) | Cloudflare Worker (`muntrume-worker-private`) | `api.`, `ai.`, `docs.`, `support.`, `forum.`, `skins.muntru.me` | `https://api.muntru.me/health` (P50 `74.0 ms`), `/v1/meta` (P50 `61.4 ms`) |
| Bot & Gateway (`muntru-bot`) | Cloudflare Worker + DO `GatewayBot` (0 D1) | `bot.muntru.me` | `https://bot.muntru.me/health` (P50 `66.2 ms`), `/status` redactado en público |
| Companion Router (`mmt-app-router`) | Cloudflare Worker (`workers/app-router`) | `app.muntru.me/*`, `muntru.me/app/mobile*` | `https://app.muntru.me/` (HTTP 200, HSTS añadido) |
| App Escritorio (`MMT Sync`) | Tauri 2 + Rust (`desktop/`) | Local Windows + `127.0.0.1:38421` | `cargo test --lib` (13/13), `mmt-sync.exe` release (`6.36 MB`) |

**Comando único de estado operativo (PowerShell 5.1 y 7+):**
```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
& "C:\Users\Alberto\muntrume-site\scripts\pre-push-guard.ps1" -SkipBuild
& "C:\Users\Alberto\muntrume-site\scripts\verify-d1-cutover.ps1" -QueryRemote
```

---

## 2. Migración D1 (`muntrume-vault` → `muntrume-vault-v2`) — Decisión **NO-GO**

### Evidencia por tabla (`2027-01-01`, 47 tablas / 47 índices en ambas DB)

- **Paridad confirmada (3 tablas no vacías + 17 vacías, `diff=0`):**
  - `allowed_users` (`3/3`), `join_requests` (`5/5`), `team_keys` (`4/4`).
- **Backfill activo en progreso (NO cortar):**
  - `setups`: `old=100 102`, `new=22 403` (`diff=-77 699`, `dup_ids=0`; avanzó `+10 978` filas desde `11 425` tras la pasada nocturna de las `02:15`, rango `id 16852..44038` frente a `16852..121737`).
- **Tablas críticas aún pendientes en `muntrume-vault-v2` (`new=0`):**
  - Producto: `setup_files` (`41 898`), `stats_counters` (`1 944`), `external_dispatches` (`484`), `community_photos` (`400`), `skin_uv_maps` (`67`), `reward_claims` (`11`), `driver_iracing` (`4`), `driver_stats` (`4`), `support_ticket_messages` (`3`), `webmail_messages` (`3`), `support_tickets` (`2`), `pilot_companion_sync` (`2`), `reward_redemptions` (`2`), `user_content` (`2`), `newsletter_subscribers` (`1`), `contact_messages` (`1`).
  - Seguridad/sesiones (verificar paridad con `muntrume_auth` antes de corte): `admin_audit` (`62`), `webauthn_challenges` (`10`), `desktop_tokens` (`8`), `user_passkeys` (`2`), `user_mfa` (`1`), `revoked_sessions` (`1`), `access_codes` (`1`).
  - Telemetría/logs de alto volumen (evaluar archivo en frío antes de copiar): `download_log` (`17 602`), `desktop_file_hits` (`17 565`), `desktop_device_codes` (`32`).

### Reconciliación incremental idempotente y Rollback sin pérdida de escrituras

1. **Reconciliación incremental:** ejecutar únicamente inserciones `INSERT OR IGNORE` / `ON CONFLICT(id) DO UPDATE` por cursor `WHERE id > :last_id` y verificar `diff=0` + muestra de contenido por clave estable antes de autorizar el corte.
2. **Congelación breve (< 5 min) + cambio de binding:** solo cuando `verify-d1-cutover.ps1 -QueryRemote` muestre `0` incidencias en todas las tablas de producto y seguridad.
3. **Rollback que conserva escrituras posteriores al corte (2 pasos + delta):**
   - **Paso 1 (exportar delta post-corte desde `muntrume-vault-v2`):**
     ```powershell
     npx wrangler d1 execute muntrume-vault-v2 --remote --json --command "SELECT * FROM setups WHERE updated_at >= '<CUTOVER_ISO>';" > delta-post-cutover.json
     ```
   - **Paso 2 (revertir binding `muntrume_vault` al ID original y desplegar):**
     ```powershell
     git checkout HEAD~1 -- wrangler.jsonc
     npx wrangler deploy
     ```
   - **Paso 3 (verificación):** `curl.exe -s https://api.muntru.me/health` → `status: "healthy"` y `database: "connected"`; aplicar `delta-post-cutover.json` con `INSERT OR REPLACE` sobre la base original si hubo escrituras.

---

## 3. Seguridad, Correo y Automatizaciones Diarias

- **Hardening aplicado:**
  - Eliminados correos personales hardcodeados del HTML/JS cliente público ([admin.astro](file:///C:/Users/Alberto/muntrume-site/src/pages/admin.astro), [session-gate.ts](file:///C:/Users/Alberto/muntrume-site/src/scripts/session-gate.ts)).
  - Redactado `bot.muntru.me/status` para peticiones anónimas (sin exponer IDs internos de canales ni `doBudget`; diagnóstico completo reservado a `Bearer` admin) + cabeceras `HSTS`, `CSP`, `X-Content-Type-Options` y `X-Request-Id` en [workers/muntru-bot/index.mjs](file:///C:/Users/Alberto/muntrume-site/workers/muntru-bot/index.mjs) y `HSTS` en [workers/app-router/index.ts](file:///C:/Users/Alberto/muntrume-site/workers/app-router/index.ts).
  - Eliminada colisión de ruta `docs.muntru.me/*` en [workers/app-router/wrangler.toml](file:///C:/Users/Alberto/muntrume-site/workers/app-router/wrangler.toml).
  - Eliminado fallback `"Rookie"` en [achievements.ts](file:///C:/Users/Alberto/muntrume-site/src/lib/achievements.ts).
  - Pendientes en `muntrume-worker-private` (requieren reconciliación de rama divergida + deploy): retirar `SEED_TOKENS` de `worker/desktop.js`, cambiar fallback `42654` a `null`, hashear `to` en `EMAIL-INBOUND`, corregir `ROSTER` y `workers.dev` en `worker/drivers.js`, y devolver `404` JSON en rutas desconocidas.
- **Separación de canales de correo (DNS verificados `2027-01-01`):**
  1. **Transaccional** (auth, códigos, seguridad): `mail.muntru.me` / `muntru.me` con DKIM Resend (`resend._domainkey.mail.muntru.me`), SPF (`send.mail.muntru.me`), DMARC `p=quarantine; pct=100`.
  2. **Newsletter `/news` (Top 5 diario 10:00 `Europe/Madrid`):** `NEWSLETTER_TRIGGER_ENABLED=1`, dedupe diario en Durable Object (0 D1 reads), baja One-Click RFC 8058 (`/api/email/unsubscribe`) y `/email-preferences/`.
  3. **Marketing promocional:** apagado por defecto (`PROMO_CAMPAIGN_ENABLED=0`), consentimiento explícito, máximo 1 mensaje por persona, opt-out permanente en todos los canales.
- **Pruebas negativas, fallos desktop y guardarraíles:** [guardrails-and-security.test.mjs](file:///C:/Users/Alberto/muntrume-site/desktop/src/guardrails-and-security.test.mjs) + [pre-push-guard.ps1](file:///C:/Users/Alberto/muntrume-site/scripts/pre-push-guard.ps1) (incluye parser PowerShell 5.1/7+ sobre todos los `scripts/*.ps1`).

---

## 4. Recuperación ante Desastres (DR) — RPO / RTO y Pruebas Reales

- **RPO objetivo:** `<= 24 h` (export diario D1 + historial Git en `origin` + backup local fuera del repo).
- **RTO objetivo:** `< 15 min` para rollback de Workers/web; `< 45 min` para restauración completa de D1 desde SQL verificado.
- **Inventario de backups verificados (`2027-01-01`):**
  - `muntrume_vault_2026-12-27.sql` (`444 187 404 B`, SHA-256 `01FBFFBA1E234F6F...`)
  - `vault-backup-2026-12-27.zip` (`148 313 423 B`, SHA-256 `90329A1992BCFBCA...`, **CRC32 PASS**, 4 archivos SQL)
  - `muntrume_vault_limpia.sql` (`35 349 460 B`, SHA-256 `47378276CB367E83...`)
  - `muntrume_vault_schema.sql` (`28 098 B`, SHA-256 `4E9D88B12665F15E...`) — **restauración aislada verificada en SQLite: PASS (`47` tablas, `47` índices, roundtrip R/W OK)**.
  - 7 stashes históricos convertidos a UTF-8 sin BOM y verificados con `git apply --stat` (todos recuperables con SHA-256).

---

## 5. SBOM / Dependencias y Proceso Definitivo de Release

- **Estado `npm audit` (`2027-01-01`):**
  - `desktop/`: **0** vulnerabilidades.
  - `muntrume-worker-private/`: **0** vulnerabilidades.
  - `muntrume-site/` (Astro `7.5.0`, Three `0.187.0`, Tailwind `4.3.5`, `html-minifier-terser` `7.2.0`): `0` críticas, `3` altas (`html-minifier-terser`, `css-select`, `domutils`), `4` moderadas (solo dev/build; requieren migración planificada fuera de build crítico).
  - `muntrume-ai/` (Next.js/Vitest sub-app): `2` críticas (`vitest`, `tinypool`), `2` altas (`postcss`, `zod`), `2` moderadas — requiere PR dedicado de actualización en `muntrume-ai`.
- **Gate obligatorio de release (no publicar si falla cualquier paso):**
  1. `& "C:\Users\Alberto\muntrume-site\scripts\pre-push-guard.ps1"` (incluye lock de archivos protegidos, extensiones prohibidas, i18n 7 idiomas, 4 suites unitarias, parser PS 5.1/7+, build Astro, higiene `_site/`, contratos y `smoke-check.ps1`).
  2. `npm run test:discord` (455/455) + `cargo test --lib` (13/13) + `desktop` `tsc --noEmit && vite build` + `cargo build --release`.
  3. Commit atómico + `git push origin main` + tag semántico anotado + `gh release create` + SHA-256 + `smoke-check.ps1` post-publicación.
