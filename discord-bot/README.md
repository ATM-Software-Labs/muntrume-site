# Bot de alta de Discord (Muntrume Motorsport)

Flujo: el piloto escribe `/alta` → la solicitud llega al canal de staff con botones → el staff aprueba →
el bot firma una invitación `mmt2.<payload>.<HMAC>`, asigna roles (y opcionalmente el dorsal como apodo),
publica la bienvenida y envía por DM el enlace `https://muntru.me/join/?invite=...`.
Si el piloto tiene los DMs cerrados, el bot avisa en el canal de staff con el enlace para entregarlo a mano.

**No hay nada desplegado ni secretos en el repositorio.** Todo se activa solo cuando cargas las variables de entorno.
0 lecturas a D1: la invitación se verifica solo con el secreto compartido.

## Archivos

| Archivo | Para qué |
|---|---|
| `scripts/discord-onboarding-bot.mjs` | Bot: `--dry-run`, `--check-config`, `--register`, `--serve` (endpoint HTTP de interacciones, firma Ed25519 + ventana de 5 min) |
| `discord-bot/register-commands.mjs` | Registro del comando `/alta` (`--print` imprime el JSON) |
| `discord-bot/.env.example` | Nombres de variables (sin valores) |
| `discord-bot/tests/` | Tests de HMAC, expiración, firma de Discord y flujo `/alta` (`npm run test:discord`) |
| `src/lib/invite-token.ts` | Firma y verificación del token `mmt2` (HMAC-SHA256, comparación en tiempo constante, caducidad) |
| `workers/discord-onboarding/index.ts` | `POST /validate-invite` (verifica firma y caducidad con `INVITE_SIGNING_SECRET`) |
| `src/pages/join.astro` | `/join/?invite=...`: lee la invitación, la quita de la URL y la guarda en sessionStorage |
| `scripts/onboarding-monitor.mjs` | Monitor opcional (`--dry-run`, webhook) |

## Variables

Obligatorias para el bot: `DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_PUBLIC_KEY`, `DISCORD_GUILD_ID`,
`DISCORD_STAFF_CHANNEL_ID`, `INVITE_SIGNING_SECRET` (≥ 32 caracteres, igual en el bot y en el worker).

Opcionales: `DISCORD_WELCOME_CHANNEL_ID` (sin él no hay mensaje de bienvenida), `DISCORD_ROLE_STAFF`, `DISCORD_ROLE_PILOT`,
`DISCORD_ROLE_COMMUNITY`, `DISCORD_ROLE_GT3|GTP|FORMULA|ENDURANCE|COMUNIDAD` (sin ID de rol no se asigna ese rol),
`DISCORD_SET_NICKNAME=1`, `PUBLIC_SITE_ORIGIN` (por defecto https://muntru.me), `INVITE_TTL_SECONDS` (por defecto 72 h, mín. 15 min, máx. 7 d),
`ONBOARDING_LANG`, `PORT` (8787).

Solo build del sitio: `PUBLIC_ONBOARDING_ENDPOINT` (URL base del worker de validación). Sin ella `/join/` sigue funcionando
y muestra la invitación como "leída y vigente, firma pendiente" (verificación al crear la cuenta). Hay que reconstruir el sitio al definirla.
En el worker de Cloudflare: secreto `INVITE_SIGNING_SECRET` (y los `DISCORD_WEBHOOK_URL`/`ALLOWED_ORIGINS` que ya use).

## Puesta en marcha

1. Portal de desarrolladores de Discord → New Application. Copia **Application ID** y **Public Key**.
2. Bot → Reset Token (guárdalo solo en el entorno). **Intents privilegiados: ninguno** (el bot usa solo interacciones HTTP, no gateway).
3. OAuth2 → URL Generator: scopes `bot` + `applications.commands`; permisos: Manage Roles, Send Messages, View Channel
   (y Manage Nicknames si usas `DISCORD_SET_NICKNAME=1`). Invita el bot al servidor.
4. El rol del bot debe estar **por encima** de los roles que va a asignar (Ajustes del servidor → Roles).
5. Crea el `INVITE_SIGNING_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
6. Carga las variables (copia `discord-bot/.env.example`) y comprueba: `npm run discord:check` (solo muestra set/MISSING, nunca valores).
7. Prueba offline: `npm run discord:dry-run` (sin red).
8. Registra el comando: `npm run discord:register` (o `node discord-bot/register-commands.mjs`).
9. Arranca el endpoint: `npm run discord:serve` detrás de HTTPS público.
10. Portal → General Information → **Interactions Endpoint URL** = esa URL pública (Discord envía un PING firmado; si responde, se guarda).
11. Worker: define el secreto `INVITE_SIGNING_SECRET` y, en el build del sitio, `PUBLIC_ONBOARDING_ENDPOINT`.

## Tests

`npm run test:discord` (Node ≥ 22.18; usa `node:test`, sin dependencias, sin red).

## Comportamiento sin configurar

- `--check-config`, `--register` y `register-commands.mjs` indican qué falta y no lanzan errores.
- `--serve` rechaza arrancar si falta algo obligatorio, con un mensaje claro.
- El sitio no depende del bot: `/join/` sin invitación muestra los accesos de siempre y un enlace a `/discord/`.
