# MUNTRUME AUTH RECOVERY — Informe de Diagnóstico, Corrección y Verificación (P0)

> **Fecha:** 2027-01-01
> **Prioridad:** P0 Crítica
> **Estado actual:** **CORRECCIONES APLICADAS, 20/20 ESCENARIOS DE TEST EN VERDE — PENDIENTE DE PRUEBA DE LOGIN REAL CON DISCORD EN ENTORNO AUTORIZADO PARA DECLARAR CIERRE DEFINITIVO.**

---

## 1. Mapa Completo del Sistema de Autenticación (Fuente de Verdad)

| Capa | Servicio / Archivo | Responsabilidad |
|---|---|---|
| **OAuth2 Discord (Edge)** | `muntrume-site/workers/muntru-bot/auth.mjs` (`https://bot.muntru.me`) | `/auth/discord`, `/auth/discord/callback`, `/auth/logout`, panel admin (`muntru_session`) y puente web SSO (`mode=web`). |
| **Identidad, Provisioning y Sesiones (API)** | `muntrume-worker-private/worker/index.js`, `worker/guest-auth.js`, `worker/bot-invites.js` (`https://api.muntru.me`) | `POST /api/bot/discord-session`, `POST /api/auth/discord/link`, `GET /api/auth/session`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/setups/logout`, `POST /api/auth/guest`, `POST /api/auth/guest/link`, `POST /api/setups/auth`, Passkeys, TOTP, OTP. |
| **Base de Datos de Usuarios (D1)** | `muntrume-vault` (`b091bd80-...`) | Fuente de verdad de cuentas (`allowed_users`), identidades externas (`user_identities`), replay guard (`oauth_consumed_nonces`), sesiones revocadas (`revoked_sessions`), tokens MMT Sync (`desktop_tokens`). |
| **Base de Datos de Invitados/Invites (D1)** | `muntrume_auth` (`1da57b57-...`) | Cuentas invitadas (`guest_accounts`) e invitaciones preaprobadas (`bot_invites`). |
| **Frontend Web & Subdominios** | `muntrume-site/src/layouts/Layout.astro`, `src/lib/auth-state.ts`, `src/pages/login.astro`, `src/pages/admin.astro`, `src/pages/settings.astro`, `public/assets/js/shell.js`, `public/assets/js/admin.js`, `public/assets/js/garage-auth.js`, `src/scripts/session-gate.ts` | Máquina de estados cliente, validación servidor `GET /api/auth/session` (`credentials: "include"`), anti-bucle de redirecciones y sincronización UI. |
| **Desktop (MMT Sync)** | `muntrume-worker-private/worker/desktop.js` (`/api/desktop/*`) | Device-code flow + tokens opacos SHA-256 en `desktop_tokens.pilot_id -> allowed_users.id` (100 % preservado). |

---

## 2. Causas Raíz Identificadas (Diagnóstico Real)

1. **P0 — Bucle de redirección por conflicto `HttpOnly` cookie vs `document.cookie` + `#mm_auth` solo leído en `/login/`:**
   - `bot.muntru.me` devolvía `Set-Cookie: mm_sso_tk=...; HttpOnly` y redirigía a `/garage/#mm_auth=<jwt>`.
   - `Layout.astro` nunca parseaba `#mm_auth=` (solo `login.astro`) e intentaba leer `mm_sso_tk` por `document.cookie` (imposible al ser `HttpOnly`), haciendo que la web viera al usuario como anónimo, borrara sesiones válidas tras 120 s y rebotara en rutas privadas (`/admin/`, `/settings/`).
   - No existía `GET /api/auth/session` para validar la cookie `HttpOnly` contra el servidor.
2. **P0 — Creación defectuosa y riesgo de secuestro por email en `handleBotDiscordSession`:**
   - `allowed_users` carecía de mapeo por `discord_user_id` (`user_identities`). Se buscaba únicamente por `lower(email)`, lo que: (a) creaba usuarios duplicados si el usuario cambiaba su email en Discord o no tenía email verificado; (b) vinculaba silenciosamente cuentas Muntrume existentes solo por coincidencia de email sin verificación; (c) elevaba privilegios otorgando `role = 'driver'` (que otorga `hasSetupAccess` automático) a registros nuevos; (d) fallaba con error 500 `UNIQUE constraint` ante dos logins concurrentes; (e) usaba una caché `caches.default` de 120 s con `session_version` obsoleta que provocaba 401 inmediatos.
3. **P0 — Split-brain de D1 (`muntrume-vault` vs `muntrume_auth`):**
   - Las tablas `guest_accounts` y `bot_invites` existen en producción en `muntrume_auth`, pero `handleBotGuestAccess`, `handleGuestExchange`, `handleGuestLink` y todo `bot-invites.js` consultaban `env.muntrume_vault`, causando fallos `SQLITE_ERROR 7500: no such table`.
   - `worker/wrangler.toml` referenciaba `muntrume-auth` (guion) en lugar de `muntrume_auth` (guion bajo).
4. **P0 — Seguridad OAuth2 y exposición de token en URL:**
   - El JWT de sesión se incrustaba en la URL (`#mm_auth=<token>&mm_user=...`).
   - `buildSsoCookieFromToken` omitía `HttpOnly`.
   - `muntru_oauth_state` no se consumía de forma única (permitía replays en callbacks repetidos/concurrentes) ni se limpiaba en respuestas de error.
   - `?error=access_denied` de Discord no tenía gestión explícita y caía en `invalid_oauth_state`.
   - `login.astro` incluía `*.amplifyapp.com` en `ALLOWED_NEXT_RX` (riesgo de redirección externa abierta + robo de token) y `admin.astro` <-> `garage-auth.js` hacían ping-pong sin validar sesión con el servidor ni limitar reintentos.
5. **P1 — Inconsistencia de cookies y caché negativa en `worker/index.js`:**
   - `handleLogin`, `handleCodeVerify`, TOTP, Passkey y OTP no emitían `Set-Cookie: mm_sso_tk; HttpOnly`.
   - `getUser()` cacheaba resultados `null` durante 30 s (podía devolver 401 inmediatamente tras crear un usuario nuevo en el mismo isolate).
   - `requireSession()` solo leía el primer valor `mm_sso_tk` de la cabecera `Cookie` si coexistía una cookie legada obsoleta.

---

## 3. Archivos Modificados

### En `muntrume-worker-private` (`api.muntru.me`)
- `worker/migrations/0038_discord_identities.sql` (nuevo, aditivo y no destructivo): tablas `user_identities` (`UNIQUE(provider, provider_user_id)`) y `oauth_consumed_nonces`.
- `worker/guest-auth.js`: helper `getAuthDb(env)`, provisioning idempotente por `discord_user_id`, bloqueo `409 account_link_required` ante colisión de email, rol mínimo `'member'` (`has_setup_access = 0`), rollback compensatorio y manejo de carreras concurrentes, `handleDiscordLink`, `handleSessionStatus`, `extractSessionTokensFromRequest`, `buildSessionCookieHeader` (`HttpOnly; Secure; SameSite=Lax; Domain=.muntru.me`) y logs JSON estructurados con `trace_id`.
- `worker/bot-invites.js`: corregido binding `getAuthDb(env)` para `bot_invites` + registro automático en `user_identities` al completar onboarding con `discord_user_id`.
- `worker/index.js`: nuevos endpoints `GET /api/auth/session`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/discord/link`; emisión `Set-Cookie` múltiple en `reply()` y en todos los flujos de login; soporte multi-cookie `mm_sso_tk` en `requireSession`; eliminación de caché negativa `null` en `getUser()`.
- `worker/wrangler.toml`: alineado `database_name = "muntrume_auth"`.
- `worker/auth-recovery.test.mjs` (nuevo): suite de pruebas de provisioning, concurrencia, rollback, replay D1, cookies y revocación.

### En `muntrume-site` (`muntru.me` y `bot.muntru.me`)
- `workers/muntru-bot/auth.mjs`: `state` de 256 bits, consumo único (`CONSUMED_STATE_NONCES` + `caches.default` + `oauth_nonce_hash` a D1), limpieza obligatoria de `muntru_oauth_state` en éxito y error, manejo explícito de `?error=access_denied`, timeouts de 10 s, validación snowflake `/^\d{15,22}$/`, eliminación completa de tokens en URL (`?auth_ok=1` limpio + cookie `HttpOnly`), sanitización estricta `sanitizeNextUrl`, preservación HTTP `409` y logs JSON estructurados con `trace_id`.
- `src/lib/auth-state.ts` (nuevo) + `src/lib/auth-state.test.mjs` (nuevo): máquina de estados (`ANONYMOUS | AUTHENTICATING | AUTHENTICATED | SESSION_EXPIRED | AUTH_ERROR`), `sanitizeReturnUrl` y cortafuegos anti-bucle (`max 2` redirecciones / 15 s).
- `src/layouts/Layout.astro`: elimina escritura JS de `mm_sso_tk`, añade `__mmtCheckSession` (validación real contra `GET /api/auth/session` con `credentials: "include"`), `__mmtSanitizeReturnUrl`, `__mmtRedirectToLogin` y `__mmtLogout` contra `POST /api/auth/logout`.
- `src/pages/login.astro`: elimina `*.amplifyapp.com` y lectura de tokens en hash, valida sesión activa contra el servidor, protege contra doble clic en Discord y muestra estados recuperables (`AUTH_ERROR`, `SESSION_EXPIRED`) con `trace_id` sin reiniciar OAuth.
- `src/pages/admin.astro`, `public/assets/js/admin.js`, `src/pages/settings.astro`, `public/assets/js/shell.js`, `public/assets/js/garage-auth.js`, `src/scripts/session-gate.ts`: compatibilidad completa con sesiones por cookie `HttpOnly` (`credentials: "include"`), validación servidor y eliminación del ping-pong `/admin/` <-> `/garage/`.
- `discord-bot/tests/muntru-bot-auth-discord.test.mjs`: ampliado para cubrir replay, state inválido/expirado, code inválido, Discord caído, timeout, open-redirect y ausencia de tokens en URL.

**Archivos protegidos verificados con 0 diffs:** `src/lib/skins/studio-app.ts`, `desktop/src-tauri/src/live.rs`, `src/lib/mmt-redesign.ts`.

---

## 4. Contratos Modificados / Nuevos

- **Nuevo `GET https://api.muntru.me/api/auth/session`:** devuelve siempre `200` con `{ ok, authenticated, state: "ANONYMOUS" | "AUTHENTICATED" | "SESSION_EXPIRED", user, expires_at, trace_id }`; en `SESSION_EXPIRED` adjunta `Set-Cookie: mm_sso_tk=; Max-Age=0` para limpiar cookies muertas.
- **Nuevo `GET https://api.muntru.me/api/auth/me`:** igual que `/api/auth/session`, devolviendo `401` cuando no autenticado (clientes REST/API).
- **Nuevo `POST https://api.muntru.me/api/auth/logout`:** alias de revocación de sesión (`jti` -> `revoked_sessions` + borrado de `mm_sso_tk` y `mm_sso_u`).
- **Nuevo `POST https://api.muntru.me/api/auth/discord/link`:** vinculación explícita autenticada de `discord_user_id` a una cuenta Muntrume existente (409 si el Discord ID ya pertenece a otro usuario).
- **Actualizado `POST /api/bot/discord-session`:** acepta `email_verified`, `oauth_nonce_hash`, `link_user_id`; devuelve `409 account_link_required` en colisión de email no vinculado y `409 oauth_state_replayed` en nonce repetido.
- **Actualizado `GET https://bot.muntru.me/auth/discord/callback`:** redirige a `${safeNext}?auth_ok=1` con cookie `HttpOnly; Secure; SameSite=Lax; Domain=.muntru.me` y **0 tokens en la URL**.

---

## 5. Migraciones y Usuarios Afectados

- **Migración aditiva aplicada:** `worker/migrations/0038_discord_identities.sql` en D1 `muntrume-vault` (`CREATE TABLE IF NOT EXISTS user_identities`, `CREATE TABLE IF NOT EXISTS oauth_consumed_nonces`).
- **Usuarios existentes afectados:** **0 usuarios borrados, 0 IDs modificados, 0 roles o estadísticas alteradas, 0 tokens de MMT Sync tocados.** Las 3 cuentas activas actuales en `allowed_users` permanecen intactas; si alguno de esos pilotos entra con Discord usando el mismo correo por primera vez, recibirá `409 account_link_required` en lugar de una fusión silenciosa, pudiendo vincular su Discord desde su cuenta autenticada.

---

## 6. Matriz de los 20 Escenarios de Prueba Obligatorios

| # | Escenario | Suite / Test | Resultado |
|---:|---|---|---|
| 1 | Usuario Discord nuevo | `worker/auth-recovery.test.mjs` (#1) | PASS |
| 2 | Usuario Discord existente (cambio de email/username) | `worker/auth-recovery.test.mjs` (#2) | PASS |
| 3 | Cuenta Muntrume previa (bloqueo email 409 + link explícito) | `worker/auth-recovery.test.mjs` (#3) | PASS |
| 4 | Discord ID ya vinculado a otro usuario (409) | `worker/auth-recovery.test.mjs` (#4) | PASS |
| 5 | Callback repetido (edge + D1 replay 409) | `muntru-bot-auth-discord.test.mjs` (#5) + `auth-recovery.test.mjs` (#5) | PASS |
| 6 | State incorrecto (401 + limpieza cookie) | `muntru-bot-auth-discord.test.mjs` (#6) | PASS |
| 7 | State expirado (401 + limpieza cookie) | `muntru-bot-auth-discord.test.mjs` (#7) | PASS |
| 8 | Authorization code inválido / `access_denied` (401) | `muntru-bot-auth-discord.test.mjs` (#8) | PASS |
| 9 | Discord API no disponible (503 recuperable) | `muntru-bot-auth-discord.test.mjs` (#9) | PASS |
| 10 | Timeout durante provisioning (503 `provisioning_timeout`) | `muntru-bot-auth-discord.test.mjs` (#10) | PASS |
| 11 | Error D1 (rollback sin huérfanos + 503 cuota) | `worker/auth-recovery.test.mjs` (#11) | PASS |
| 12 | Cookie ausente (`ANONYMOUS` / 401 `/me`) | `worker/auth-recovery.test.mjs` (#12) | PASS |
| 13 | Cookie expirada (`SESSION_EXPIRED` + `Max-Age=0`) | `worker/auth-recovery.test.mjs` (#13) | PASS |
| 14 | Sesión válida (`AUTHENTICATED` + multi-cookie) | `worker/auth-recovery.test.mjs` (#14) | PASS |
| 15 | Sesión revocada (`revoked_sessions` -> `SESSION_EXPIRED`) | `worker/auth-recovery.test.mjs` (#15) | PASS |
| 16 | Dos logins simultáneos (1 usuario, 0 duplicados) | `worker/auth-recovery.test.mjs` (#16) | PASS |
| 17 | Redirección externa manipulada / bucles bloqueados | `muntru-bot-auth-discord.test.mjs` (#17) + `auth-state.test.mjs` (#17) | PASS |
| 18 | Logout (revocación servidor + limpieza `HttpOnly`) | `auth-recovery.test.mjs` (#18) + `muntru-bot-auth-discord.test.mjs` | PASS |
| 19 | Acceso privado sin sesión + cortafuegos anti-bucle | `src/lib/auth-state.test.mjs` (#19) | PASS |
| 20 | Reentrada tras autenticación (sin token en URL) | `muntru-bot-auth-discord.test.mjs` (#20) + `auth-state.test.mjs` (#20) | PASS |

---

## 7. Despliegue y Evidencia Real en Producción (`2027-01-01`)

- **D1 `muntrume-vault` (`b091bd80-...`):** migración `0038_discord_identities.sql` aplicada (`MIGRATION_EXIT=0`, 5 queries, 6.13 ms); tablas `user_identities` y `oauth_consumed_nonces` creadas; 3 cuentas existentes en `allowed_users` (`1 admin`, `1 driver`, `1 academy`) intactas.
- **Worker `muntrume` (`api.muntru.me`):** desplegado (`Version ID: 609a7410-b132-44c8-beb4-57925a11a81b`).
- **Worker `muntru-bot` (`bot.muntru.me`):** desplegado (`Version ID: 04313d8c-1686-4d0a-b2cb-9426e724b1ff`).
- **Pruebas HTTP en vivo verificadas:**
  - `GET https://api.muntru.me/api/auth/session` (sin cookie) → `200 OK` (`state: "ANONYMOUS"`, `Cache-Control: no-store, private`, `Access-Control-Allow-Credentials: true`).
  - `GET https://api.muntru.me/api/auth/me` (sin cookie) → `401 Unauthorized`.
  - `GET https://api.muntru.me/api/auth/session` (cookie inválida/expirada) → `200 OK` (`state: "SESSION_EXPIRED"`) + `Set-Cookie: mm_sso_tk=; HttpOnly; Secure; SameSite=Lax; Max-Age=0` y `mm_sso_u=; Max-Age=0`.
  - `POST https://api.muntru.me/api/auth/logout` → `200 OK` + borrado de ambas cookies.
  - `GET https://bot.muntru.me/auth/discord?mode=web&next=https://evil.com/phish` → `302 Found` a Discord con `state` de 256 bits, cookie `muntru_oauth_state` (`HttpOnly; Secure; SameSite=Lax; Max-Age=300`) y `next` saneado a `https://muntru.me/garage/`.
  - `GET https://bot.muntru.me/auth/discord/callback?error=access_denied` → `401` (`state: "AUTH_ERROR"`, `error: "discord_access_denied"`) + limpieza de `muntru_oauth_state`.
  - `GET https://bot.muntru.me/auth/discord/callback?code=fake&state=wrong` → `401` (`error: "invalid_oauth_state"`) + limpieza de `muntru_oauth_state`.

## 8. Compatibilidad y Riesgos Pendientes

- **Compatibilidad preservada:**
  - MMT Sync Desktop (`/api/desktop/*`, `desktop_tokens`, auto-updater) intacto.
  - Intercambio `guest_key` (`mmg_...`) y merge automático con Discord operativos sobre `muntrume_auth`.
  - Login por contraseña, código email, TOTP, Passkey y aprobación móvil intactos y ahora respaldados por la misma cookie `HttpOnly` `mm_sso_tk`.
- **Riesgos pendientes / acciones requeridas para cierre definitivo:**
  1. **Verificación con login real de Discord (obligatoria antes de declarar cerrado):** pulsar «Continue with Discord» en `https://muntru.me/login/` con una cuenta real de Discord y confirmar en el Portal de Desarrolladores de Discord que el Redirect URI autorizado coincide exactamente con `https://bot.muntru.me/auth/discord/callback`.
  2. **UI de vinculación en `/settings/`:** el endpoint seguro `POST /api/auth/discord/link` ya está implementado y probado en el Worker; añadir un botón dedicado «Vincular cuenta de Discord» en `/settings/` permitirá a cuentas previas (`409 account_link_required`) vincular su Discord en 1 clic tras iniciar sesión con contraseña/Passkey.
  3. **Tests preexistentes de `desktop.test.mjs`:** 3 mocks antiguos en `worker/desktop.test.mjs` fallaban ya antes de esta intervención (sin relación con OAuth/sesiones; `desktop.js` no fue modificado).
