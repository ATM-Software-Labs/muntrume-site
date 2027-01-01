# MUNTRUME — Política Centralizada de Redirecciones y Prueba de Aceptación Discord OAuth (2027)

> **Fecha de ejecución:** `2027-01-01T13:00:40Z`
> **Entorno verificado en vivo:** `https://muntru.me` (commit `ed6b5459`), `https://api.muntru.me` (Worker `muntrume`), `https://bot.muntru.me` (Worker `muntru-bot`, `04313d8c-1686-4d0a-b2cb-9426e724b1ff`).
> **Estado de aceptación producción Discord OAuth:** **PASOS 1–4 VERIFICADOS EN VIVO (PASS) · PASOS 5–15 PENDIENTES DE CUENTA DE TEST AUTORIZADA DE DISCORD** *(no se declara operativo al 100 % hasta completar los pasos 5–15 y la 2.ª prueba con cuenta de test autorizada)*.

---

## 1. Hallazgos de Auditoría de Redirecciones Corregidos

| Capa | Defecto encontrado | Corrección aplicada |
|---|---|---|
| **Rutas inexistentes (404)** | `shell.js` y `SalaIngenieros.astro` redirigían tras login a `/paddock/sala/` (`HTTP 404`); `/dashboard/` también es `404`. | Actualizados a `/paddock/#sala` (`HTTP 200`); `sanitizeReturnUrl` y `Layout.astro` mapean `/paddock/sala` → `/paddock/#sala` y `/dashboard` → `/garage/`. |
| **Límite de recuperaciones** | El guardia anterior permitía hasta 2 saltos; faltaba registro estructurado de transiciones. | Política centralizada en `src/lib/auth-state.ts` y `Layout.astro`: **máximo 1 recuperación automática** por intento (`MAX_AUTO_RECOVERY = 1` / ventana 15 s) y log estructurado `{ initial_state, reason, destination, result, trace_id, ts }` en `window.__mmtAuthTransitions()`. |
| **Borde `skins.muntru.me/login`** | Redirigía sin validar `redirect` ni `Cache-Control: no-store`. | Saneamiento estricto a orígenes `*.muntru.me` no-bucle + `Cache-Control: no-store` en `worker/index.js`. |
| **Loading infinito / Reintento** | Polling de `App Approve` en `login.astro` no tenía timeout; `AUTH_ERROR` no ofrecía botón de reintento explícito; `rewards.astro` no enviaba `credentials: "include"` ni usaba `__mmtRedirectToLogin`. | Timeout de 5 min en `App Approve`, botón **«Volver a intentar»** (`#btnAuthRetry`) que limpia error/guardia/URL sin reiniciar OAuth automáticamente, y `rewards.astro` integrado con `credentials: "include"` + `__mmtRedirectToLogin`. |
| **Varias pestañas** | El cierre de sesión en una pestaña no degradaba `window.__mmtAuthState` en pestañas hermanas sin provocar recargas/saltos. | Listener `storage` en `Layout.astro` sincroniza `ANONYMOUS` / `AUTHENTICATED` sin disparar tormenta de redirecciones. |

---

## 2. Tabla Centralizada de Transiciones de Autenticación

| Estado inicial | Evento / Motivo (`reason`) | Destino (`destination`) | Resultado (`result`) | Trazabilidad (`trace_id`) |
|---|---|---|---|---|
| `ANONYMOUS` | Acceso privado sin sesión (`admin_required`, `rewards_auth_required`) | `/login/?next=<safe>&reason=<reason>&trace_id=<id>` (máx. 1 vez / 15 s) | `redirected` | Generado por intento (`16 hex`) |
| `SESSION_EXPIRED` | Cookie `mm_sso_tk` caducada o revocada (`session_expired`) | Limpieza servidor `Max-Age=0` + 1 redirección a `/login/?...&auth_state=SESSION_EXPIRED` | `redirected` | Propagado desde `/api/auth/session` / guardia |
| `ANONYMOUS` / `SESSION_EXPIRED` | 2.º rebote en < 15 s (`redirect_loop_blocked:<reason>`) | `stay:error_screen` (bloquea redirección; muestra error + enlace manual) | `blocked_loop` | Generado por intento |
| `ANONYMOUS` | Usuario pulsa «Continue with Discord» (`oauth_start`) | `https://bot.muntru.me/auth/discord?mode=web&next=<safe>` → `discord.com/oauth2/authorize` | `redirected` (`AUTHENTICATING`) | `X-Trace-Id` en `bot.muntru.me` |
| `AUTHENTICATING` | Callback válido (`session_issued`) | `<safeNext>?auth_ok=1` + `Set-Cookie: mm_sso_tk` (`HttpOnly`) sin token en URL | `completed` (`AUTHENTICATED`) | Mismo `trace_id` propagado a `api.muntru.me` |
| `AUTHENTICATING` | Error Discord / state inválido / replay / 409 / 503 (`discord_access_denied`, `invalid_oauth_state`, `oauth_state_replayed`, `account_link_required`) | Pantalla de error recuperable → enlace a `/login/?auth_state=AUTH_ERROR&...` con botón **Volver a intentar** | `error_displayed` (`AUTH_ERROR`) | `X-Trace-Id` en respuesta + HTML/JSON |
| `AUTHENTICATED` | Usuario cierra sesión (`logout`) | `POST /api/auth/logout` (`jti` revocado + `Max-Age=0`) + sync multi-pestaña | `completed` (`ANONYMOUS`) | `trace_id` servidor |

---

## 3. Evidencia Real de Navegación en Playwright (`scripts/test-auth-navigation.mjs` contra `https://muntru.me`)

| Escenario real en Chromium | Resultado | Tiempo (ms) | Evidencia real registrada |
|---|---|---:|---|
| **A. Sin cookies → `/admin/`** | **PASS** | `4564` | 1 único salto a `/login/?next=%2Fadmin%2F&reason=admin_required&trace_id=547c77478074c182`; transición `{ initial_state: "ANONYMOUS", reason: "admin_required", result: "redirected", trace_id: "547c77478074c182" }`. |
| **B. Cookie expirada (`mm_sso_tk=expired.invalid.token`) → `/admin/`** | **PASS** | `1354` | `/api/auth/session` devolvió `SESSION_EXPIRED` y purgó la cookie (`cookie_cleared: true`); 1 único salto a `/login/?next=%2Fadmin%2F&reason=session_expired&trace_id=4b02cc7ab45dcac1&auth_state=SESSION_EXPIRED`. |
| **C. Cortafuegos anti-bucle (máx. 1 recuperación automática)** | **PASS** | `2099` | Tras 1 salto previo en ventana de 15 s, el 2.º intento quedó retenido (`stayed_on_admin: true`, `auth_state: "AUTH_ERROR"`, `result: "blocked_loop"`, `trace_id: "bbb0e768eb511d80"`). |
| **D. Múltiples pestañas abiertas (`/login/` + `/garage/`)** | **PASS** | `1773` | Logout en Tab 1 degradó Tab 2 de `AUTHENTICATED` a `ANONYMOUS` con `tab2_nav_count: 1` (0 tormentas de redirección). |
| **E. `AUTH_ERROR` en `/login/` + botón «Volver a intentar»** | **PASS** | `1482` | Error visible (`err_visible: true`), botón visible (`retry_visible: true`), sin reinicio automático de OAuth; al pulsar «Volver a intentar» limpia error y parámetros (`cleared_on_retry: true`). |

---

## 4. Prueba de Aceptación Controlada en Producción — Discord OAuth2

| Paso | Fase | Resultado | Tiempo (ms) | `trace_id` / Evidencia |
|---:|---|---|---:|---|
| **1** | Usuario entra en `https://muntru.me/` | **PASS** | `389` | `HTTP 200` |
| **2** | Accede a `https://muntru.me/login/` | **PASS** | `117` | `HTTP 200`, `#btnDiscordLogin` visible |
| **3** | Selecciona Discord → `bot.muntru.me/auth/discord` | **PASS** | `1171` | `HTTP 302`, `trace_id=1b1445966cd053a0`, cookie `muntru_oauth_state` (`HttpOnly; Secure; SameSite=Lax`) confirmada |
| **4** | Discord solicita autorización / inicio de sesión | **PASS** | `2005` | `discord.com/login` cargado limpiamente (`oauth_config_rejected: false`, sin error `Invalid OAuth2 redirect_uri`), `trace_id=1b1445966cd053a0` |
| **5–15** | Callback → validación `state` → `/users/@me` → provisioning → sesión → cookie `mm_sso_tk` → `/garage/` → recarga → ruta privada → logout → invalidez de sesión previa | **BLOQUEADO EN PASO 4 (REQUIERE CUENTA DE TEST AUTORIZADA)** | — | Detenido legítimamente ante el login interactivo de Discord (sin credenciales autorizadas en el entorno y prohibido eludir controles de Discord o usar cuentas de terceros). |
| **2.ª prueba** | Segundo login con el mismo usuario ya registrado (0 duplicados) | **PENDIENTE** | — | Validado en test de integración (`worker/auth-recovery.test.mjs` #2 y #16: 0 duplicados); pendiente de confirmación con la cuenta de test autorizada en producción. |

### Cómo completar los pasos 5–15 + 2.ª prueba en tu navegador autorizado
1. Abre una ventana privada en `https://muntru.me/login/` con DevTools (Red + Aplicación → Cookies).
2. Pulsa **Continue with Discord** e inicia sesión exclusivamente con tu **cuenta de test autorizada**.
3. Comprueba en Red que:
   - `bot.muntru.me/auth/discord/callback` responde `302` hacia `https://muntru.me/garage/?auth_ok=1` (sin ningún token en la URL), con `X-Trace-Id` y `Set-Cookie: mm_sso_tk=...; HttpOnly; Secure; SameSite=Lax; Domain=.muntru.me`.
   - `GET https://api.muntru.me/api/auth/session` devuelve `200 { state: "AUTHENTICATED", user: { discord_linked: true, role: "member" } }`.
   - Tras recargar `/garage/` y abrir `/settings/`, la sesión persiste sin redirecciones.
   - Al pulsar **Salir**, `POST /api/auth/logout` devuelve `200`, purga `mm_sso_tk` y un `GET /api/auth/session` posterior devuelve `ANONYMOUS`.
4. Repite el login con la misma cuenta de test y ejecuta `node scripts/repair-user-accounts.mjs` en `muntrume-worker-private` para confirmar `users` incrementado exactamente en **+1** y `identities = 1` (0 duplicados).
