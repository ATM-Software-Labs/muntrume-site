# MUNTRUME — Auditoría de Integridad de Datos de Usuarios y Plan de Reparación (Solo Lectura)

> **Fecha:** 2027-01-01
> **Modo ejecutado:** **SOLO LECTURA (`--dry-run`, 0 escrituras en D1)**.
> **Reglas respetadas:** 0 eliminaciones, 0 fusiones automáticas, 0 cambios de Discord IDs, 0 inferencia de roles/permisos, 0 datos personales/correos expuestos.

---

## 1. Resumen Global del Estado de D1 (`muntrume-vault` + `muntrume_auth`)

| Tabla / Comprobación | Base D1 | Registros | Estado |
|---|---|---:|---|
| `allowed_users` | `muntrume-vault` | 3 | Activas (`1 admin`, `1 driver`, `1 academy`) |
| `user_identities` (Discord) | `muntrume-vault` | 0 | Creada en migración `0038`; 0 identidades Discord aún registradas |
| `oauth_consumed_nonces` | `muntrume-vault` | 0 | Limpia |
| `desktop_tokens` (MMT Sync) | `muntrume-vault` | 8 | 8 activos (`pilot_id = 2`), **0 huérfanos** |
| `user_passkeys` / `user_mfa` | `muntrume-vault` | 2 / 1 | Vinculadas a `id = 2` |
| `driver_iracing` / `pilot_companion_sync` | `muntrume-vault` | 4 / 2 | **0 huérfanos** |
| `revoked_sessions` | `muntrume-vault` | 1 | Operativa |
| `guest_accounts` / `bot_invites` | `muntrume_auth` | 0 / 0 | Limpias (tras corregir el bug split-brain que consultaba `muntrume-vault`) |
| Duplicados `lower(email)` | `muntrume-vault` | **0** | PASS |
| Duplicados `discord_user_id` | `muntrume-vault` | **0** | PASS |
| Identidades Discord huérfanas | `muntrume-vault` | **0** | PASS |
| Relaciones rotas (`desktop_tokens`, `pilot_companion_sync`) | `muntrume-vault` | **0** | PASS |

---

## 2. Anomalías Detectadas (Informe de Solo Lectura)

| Identificador interno | Tipo de inconsistencia | Relaciones afectadas | Causa probable | Corrección propuesta | Tipo |
|---|---|---|---|---|---|
| `allowed_users.id=2` (`role=admin`) | `unlinked_legacy_account` | `allowed_users.id`, `user_identities` | Cuenta creada antes de Discord OAuth2 (`2026-10-25`); tiene contraseña, 2 Passkeys, TOTP y 8 tokens MMT Sync, pero ningún Discord ID en `user_identities`. | Mantener intacta. Vincular Discord solo tras verificación explícita de propiedad mediante `POST /api/auth/discord/link` (nunca por coincidencia automática de email). | Intervención manual (verificada) |
| `allowed_users.id=25` (`role=driver`) | `passwordless_unlinked_account` (**ALTA**) | `allowed_users.password_hash`, `user_passkeys`, `user_identities` | Cuenta creada (`2026-11-13`) sin `password_hash`, sin Passkeys, sin TOTP y sin identidad Discord. Actualmente **solo puede iniciar sesión mediante código por correo de 6 dígitos**; si intenta entrar con contraseña o Discord recibe rechazo (`no_password` / `409 account_link_required`). | Enviar enlace firmado de creación de contraseña (`/api/setups/password/forgot`) o que el piloto entre con código email y vincule Passkey/Discord desde `/settings/`. | Intervención manual (verificada) |
| `allowed_users.id=25` (`role=driver`) | `unlinked_legacy_account` | `allowed_users.id`, `user_identities` | Cuenta previa sin registro en `user_identities`. | Vinculación voluntaria tras autenticar propiedad. | Intervención manual (verificada) |
| `allowed_users.id=27` (`role=academy`) | `role_setup_access_flag_drift` (**MEDIA**) | `allowed_users.role`, `allowed_users.has_setup_access` | Tiene `has_setup_access = 0` en D1 mientras `hasSetupAccess()` en el Worker concede acceso implícito por `role = 'academy'`. | Confirmación manual explícita de Race Control sobre si `academy` debe tener `has_setup_access = 1` o si el rol `academy` debe respetar el flag `0`. **Prohibido cambiar por inferencia.** | Intervención manual (decisión de permisos) |
| `allowed_users.id=27` (`role=academy`) | `unlinked_legacy_account` | `allowed_users.id`, `user_identities` | Cuenta previa (`2026-11-22`) con contraseña pero sin registro en `user_identities`. | Vinculación voluntaria tras autenticar propiedad. | Intervención manual (verificada) |
| `allowed_users.id=2, 25, 27` | `public_profile_not_configured` (informativa) | `allowed_users.public_slug`, `public_visible`, `photo` | Perfiles públicos D1 opcionales (`public_visible=0`); los perfiles del roster oficial se sirven desde `PILOTOS` y no bloquean login ni `/settings/`. | Ninguna reparación automática necesaria. | Informativa |

---

## 3. Clasificación de Cuentas

- **Cuentas correctas (0 anomalías):** **0** (las 3 cuentas existentes son cuentas previas aún no vinculadas a Discord).
- **Cuentas reparables automáticamente de forma segura:** **0** (no existen cuentas sintéticas `discord-<id>@discord.muntru.me`, ni `bot_invites` usadas sin `user_identities`, ni huérfanos en D1).
- **Cuentas pendientes de intervención / verificación manual:** **3** (`allowed_users.id=2`, `id=25`, `id=27`), ninguna requiere borrado ni fusión; la prioridad real es `id=25` (`passwordless_unlinked_account`) y confirmar el flag `has_setup_access` de `id=27`.

---

## 4. Mecanismo de Reparación Idempotente (Dry-Run + Backup Previo)

Script creado en `muntrume-worker-private/scripts/repair-user-accounts.mjs`:
- **Ejecución por defecto (`--dry-run`, 0 escrituras):**
  ```powershell
  node .\scripts\repair-user-accounts.mjs
  ```
- **Ejecución autorizada (solo tras aprobación explícita):**
  ```powershell
  node .\scripts\repair-user-accounts.mjs --apply --confirm-authorized
  ```
- **Garantías codificadas:**
  - Bloquea `--apply` sin `--confirm-authorized`.
  - Crea snapshot de backup anonimizado (`backups/auth-repair-backup-<timestamp>.json`) antes de cualquier escritura.
  - Solo ejecuta operaciones aditivas idempotentes (`INSERT OR IGNORE` de backfill verificado); nunca ejecuta `DELETE`, fusiones de cuentas, cambios de `provider_user_id` ni modificaciones de `role` / `has_setup_access`.
