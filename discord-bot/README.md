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
| `scripts/discord-assistant.mjs` | Muntrume Assistant: comandos de piloto, autocompletado, agenda, recordatorios, preguntas (IA opcional) |
| `discord-bot/knowledge.json` | Consejos y preguntas frecuentes ES/EN para `/consejo` y la búsqueda local de `/pregunta` |
| `discord-bot/register-commands.mjs` | Registro en bloque de `/alta` + comandos del asistente (`--print` imprime el JSON) |
| `discord-bot/inactivity-watcher.mjs` | Vigía de inactividad por canal con anti-bucle, cooldown, respuestas ES/EN (`idle.*` en `dict.mjs`) y `--dry-run` |
| `discord-bot/member-engagement.mjs` | Bienvenida a miembros recientes (`GUILD_MEMBER_ADD`, DM + respaldo en canal) y saludos a miembros activos con cooldown estricto y `--dry-run` |
| `discord-bot/channel-structure.mjs` | Mapa recomendado de 9 canales (`ES / EN`) para `/canales` (`/channels`), configurable por IDs (`DISCORD_CH_*`) y con `--dry-run` |
| `workers/muntru-bot/voice-and-intro.mjs` | Nombres fijos de 6 canales `VOICE` (`Paddock Lounge`, `Training Room`, `Race Room`, `Pit Wall 1`, `Pit Wall 2`, `Pit Lane AFK`) y envío inicial controlado (`dry-run` por defecto, 0 D1) |
| `discord-bot/.env.example` | Nombres de variables (sin valores) |
| `discord-bot/tests/` | Tests de HMAC, expiración, firma de Discord, flujo `/alta` y asistente (`npm run test:discord`) |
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
`ONBOARDING_LANG`, `PORT` (8787). Las del asistente están en la sección siguiente.

Solo build del sitio: `PUBLIC_ONBOARDING_ENDPOINT` (URL base del worker de validación). Sin ella `/join/` sigue funcionando
y muestra la invitación como "leída y vigente, firma pendiente" (verificación al crear la cuenta). Hay que reconstruir el sitio al definirla.
En el worker de Cloudflare: secreto `INVITE_SIGNING_SECRET` (y los `DISCORD_WEBHOOK_URL`/`ALLOWED_ORIGINS` que ya use).

## Puesta en marcha

1. Portal de desarrolladores de Discord → New Application. Copia **Application ID** y **Public Key**.
2. Bot → Reset Token (guárdalo solo en el entorno). **Intents privilegiados: ninguno** para `/alta` y los comandos (interacciones HTTP); solo **Message Content** si activas `ASSISTANT_GATEWAY=1`.
3. OAuth2 → URL Generator: scopes `bot` + `applications.commands`; permisos: Manage Roles, Send Messages, View Channel
   (y Manage Nicknames si usas `DISCORD_SET_NICKNAME=1`). Invita el bot al servidor.
4. El rol del bot debe estar **por encima** de los roles que va a asignar (Ajustes del servidor → Roles).
5. Crea el `INVITE_SIGNING_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
6. Carga las variables (copia `discord-bot/.env.example`) y comprueba: `npm run discord:check` (solo muestra set/MISSING, nunca valores).
7. Prueba offline: `npm run discord:dry-run` (sin red).
8. Registra los comandos: `npm run discord:register` (o `node discord-bot/register-commands.mjs`).
9. Arranca el endpoint: `npm run discord:serve` detrás de HTTPS público.
10. Portal → General Information → **Interactions Endpoint URL** = esa URL pública (Discord envía un PING firmado; si responde, se guarda).
11. Worker: define el secreto `INVITE_SIGNING_SECRET` y, en el build del sitio, `PUBLIC_ONBOARDING_ENDPOINT`.

## Muntrume Assistant

> Web, Telegram, webhooks, API, feed ICS, MCP y novedades: guía de activación en [`assistant/README.md`](../assistant/README.md).

El mismo proceso (`npm run discord:serve`) responde además a los comandos del asistente: se dirige a cada piloto por su
nombre en el servidor (apodo → nombre global → usuario), recuerda su perfil y contesta en tono de ingeniero de carrera.
Idioma: perfil del piloto → idioma de su Discord (`locale`) → `ONBOARDING_LANG` → español. Todos los comandos tienen nombre
y descripción en español con traducción `en-US`/`en-GB` (`name_localizations`).

| Comando (EN) | Qué hace |
|---|---|
| `/perfil` (`/profile`) `set · ver · borrar` | Guarda clase, coche (autocompletado), idioma, zona horaria (autocompletado) y si quieres recordatorios; `borrar` elimina todo lo tuyo |
| `/semana` (`/week`) | Series y circuitos de esta semana, filtrados por tu clase |
| `/calendario` (`/calendar`) | Cualquier semana 1-12 de la temporada activa |
| `/proxima-carrera` (`/next-race`) | Próximo evento especial de tu clase con marcas `<t:…>` (hora local automática) + tu zona horaria + circuitos de la semana |
| `/setup` | Enlace al setup de coche + circuito (ambos con autocompletado; usa tu coche del perfil) o las coincidencias más cercanas |
| `/setups-semana` (`/weekly-setups`) | Setups de tu coche en los circuitos de esta semana |
| `/endurance` | Próximas carreras de resistencia + planificador |
| `/novedades` (`/news`) | Novedades de la comunidad (filtro por simulador y tipo; requiere `X_BEARER_TOKEN`) |
| `/skins`, `/recursos` (`/resources`), `/docs`, `/api`, `/enlaces` (`/links`) | Enlaces del sitio (salen de `src/lib/site-links.ts`) |
| `/recordatorio` (`/reminder`) `crear · auto · lista · borrar` | Aviso por DM X minutos antes de una hora tuya (`AAAA-MM-DD HH:MM` en tu zona) o del próximo evento |
| `/agenda` `add · ver · quitar · exportar` | Agenda personal: evento especial o serie de la semana (autocompletado), fecha propia o texto libre (con IA, se confirma con botones); recordatorio DM automático; `exportar` adjunta un `.ics` |
| `/evento-servidor` (`/server-event`) | Solo staff y con `ASSISTANT_GUILD_EVENTS=1`: crea un evento programado del servidor |
| `/consejo` (`/tip`) | Consejo de combustible, neumáticos, setup, circuito, carrera, resistencia o lluvia |
| `/pregunta` (`/ask`) | Pregunta libre: IA si está configurada; si no, búsqueda local (FAQ + `/api/index.json` + `/llms.txt`) |
| `/ayuda` (`/help`) | Resumen personalizado |

Datos: solo JSON estáticos públicos del sitio (`/api/calendar/index.json` + archivo de temporada activa, `/api/setups/index.json`,
`/api/index.json`, `/llms.txt`), con caché en memoria (`ASSISTANT_CACHE_TTL_SECONDS`, 15 min) y copia en disco como último dato bueno.
0 lecturas a D1, sin KV. Si el sitio no responde, se usa la última copia (marcada como posiblemente desactualizada) o un enlace amable.
El calendario no tiene horas de sesión por serie: la hora exacta solo existe para eventos especiales; para series se muestra la ventana de la semana.

Almacenamiento: `ASSISTANT_DATA_DIR/assistant-store.json` (por defecto `discord-bot/data/`, ignorado por git), escrito de forma atómica.
Contiene solo IDs de usuario de Discord, las preferencias elegidas, la agenda y los recordatorios pendientes. `/perfil borrar` elimina todo
lo del piloto. Los recordatorios se revisan cada 60 s; uno vencido hace más de 30 min (bot apagado) se descarta. Si el piloto tiene los DMs
cerrados, se descarta sin error. Las propuestas de agenda por texto libre viven 10 min en memoria hasta que se confirman.

El worker de Cloudflare **no** participa: el asistente corre solo en el bot de Node.

### Preguntas libres, menciones y DMs

- `/pregunta` funciona siempre. Con `ASSISTANT_GATEWAY=1` el bot abre además una conexión gateway y responde cuando lo mencionas
  o le escribes por DM (texto con "agenda / apúntame / schedule / remind me" → propuesta de agenda con botones).
  Requiere activar el intent privilegiado **Message Content** (Portal → Bot → Privileged Gateway Intents).
- IA opcional, cualquier endpoint compatible con `POST {base}/chat/completions`: `ASSISTANT_AI_BASE_URL`, `ASSISTANT_AI_MODEL`
  y, si hace falta, `ASSISTANT_AI_API_KEY` (Bearer). El prompt de sistema lleva el nombre, clase, coche, idioma y zona del piloto,
  más contexto de los JSON del sitio y de `knowledge.json`; respuestas cortas (≤ 120 palabras), rechazo amable de temas ajenos al simracing.
  Límites: `ASSISTANT_AI_RATE_PER_HOUR` (12 por piloto), `ASSISTANT_AI_MAX_QUESTION` (400 caracteres), `ASSISTANT_AI_TIMEOUT_MS` (15000).
  Si la IA falla o no está configurada, se usa la búsqueda local.

### Variables opcionales del asistente

`ASSISTANT_DATA_DIR`, `ASSISTANT_CACHE_TTL_SECONDS`, `ASSISTANT_MAX_REMINDERS` (5), `ASSISTANT_MAX_AGENDA` (30), `ASSISTANT_GATEWAY`,
`ASSISTANT_GUILD_EVENTS`, `ASSISTANT_AI_BASE_URL`, `ASSISTANT_AI_API_KEY`, `ASSISTANT_AI_MODEL`, `ASSISTANT_AI_RATE_PER_HOUR`,
`ASSISTANT_AI_MAX_QUESTION`, `ASSISTANT_AI_TIMEOUT_MS`. Sin ninguna, todo funciona salvo IA, menciones/DMs y eventos de servidor.

### Activación

1. `npm run discord:register` sustituye en bloque los comandos del servidor (`/alta` + asistente).
2. Recordatorios y agenda: el bot necesita poder abrir DMs (los pilotos deben permitir DMs del servidor).
3. Menciones/DMs: intent **Message Content** + `ASSISTANT_GATEWAY=1`.
4. `/evento-servidor`: permiso **Manage Events** para el bot + `ASSISTANT_GUILD_EVENTS=1`; solo lo usan miembros con `DISCORD_ROLE_STAFF`,
   Administrador o Gestionar eventos.

## Tests

### Subdominio `bot.muntru.me` y mensajes minimalistas sin *previews*

- **Sin vistas previas gigantes:** las respuestas de inactividad, bienvenida, miembros activos, `/probar`, `/estado`, `/rapido` y `/salud` encierran todas las URLs entre `<https://...>` y envían `flags: 4` (`SUPPRESS_EMBEDS`).
- **Ficha de Discord (App ID `1581452035994292278`) y rutas `bot.muntru.me` (0 D1):**
  - **Terms of Service URL:** `https://muntru.me/bot/terms/` (y `https://muntru.me/terms/`, `https://bot.muntru.me/terms`)
  - **Privacy Policy URL:** `https://muntru.me/bot/privacy/` (y `https://muntru.me/privacy/`, `https://bot.muntru.me/privacy`)
  - **Interactions Endpoint URL:** `https://bot.muntru.me/interactions`
  - **Linked Roles Verification URL:** `https://bot.muntru.me/linked-roles`
  - **Estado y salud:** `https://bot.muntru.me/health`, `https://bot.muntru.me/status`, `https://bot.muntru.me/gateway/status`
  - **Documentación web:** `https://muntru.me/bot/`
  - **Registro de comandos:** `node workers/muntru-bot/register.mjs` (servidor) y `node workers/muntru-bot/register.mjs --global` (DMs + servidor).
  - Para activar el dominio personalizado en Cloudflare, descomenta `"routes": [{ "pattern": "bot.muntru.me", "custom_domain": true }]` en `workers/muntru-bot/muntru-bot.wrangler.jsonc` y despliega `muntru-bot`.

`npm run test:discord` (Node ≥ 22.18; usa `node:test`, sin dependencias, sin red).

## Comportamiento sin configurar

- `--check-config`, `--register` y `register-commands.mjs` indican qué falta y no lanzan errores.
- `--serve` rechaza arrancar si falta algo obligatorio, con un mensaje claro.
- El sitio no depende del bot: `/join/` sin invitación muestra los accesos de siempre y un enlace a `/discord/`.
