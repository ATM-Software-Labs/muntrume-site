# Muntrume Assistant · guía rápida (ES)

Un único núcleo (`scripts/assistant/core.mjs`) para todos los canales: Discord, web (`/asistente/`), Telegram,
webhooks, API HTTP, feed ICS, MCP y novedades de la comunidad. Todo está **apagado** hasta que pones sus variables.
Datos: solo JSON públicos del sitio + `discord-bot/knowledge.json`. 0 lecturas a D1, sin KV. Ningún secreto en el código.

## Activación mínima (IA en todos los canales)

1. Copia las secciones *Muntrume Assistant* de `discord-bot/.env.example` a tu `.env` y rellena solo:
   - `ASSISTANT_AI_BASE_URL`: URL base de cualquier servidor compatible con `POST /chat/completions` (suele terminar en `/v1`)
   - `ASSISTANT_AI_API_KEY`: su token (va solo como cabecera Bearer a esa URL; nunca al navegador)
   - `ASSISTANT_AI_MODEL` es opcional: vacío o `auto` = el primer modelo que devuelve `GET /models`.
2. `npm run assistant:check` lista qué conectores están activos y qué variables faltan (nunca imprime valores).
3. Arranca `npm run assistant:serve` (puerto `ASSISTANT_PORT`, 8788) o `npm run discord:serve` (el mismo proceso del bot
   también sirve `/assistant/*`). Ponlo detrás de HTTPS público.
4. Web en modo IA: reconstruye el sitio con `PUBLIC_ASSISTANT_ENDPOINT=https://<tu servidor>` (solo la URL, nunca la clave).
   Sin esa variable la página funciona igual en modo local (comandos rápidos, consejos, FAQ y JSON públicos).

## Conectores

| Conector | Variables | Notas |
|---|---|---|
| IA | `ASSISTANT_AI_BASE_URL`, `ASSISTANT_AI_API_KEY`, [`ASSISTANT_AI_MODEL`] | Límites: `ASSISTANT_AI_RATE_PER_HOUR`, `ASSISTANT_AI_MAX_QUESTION`, `ASSISTANT_AI_TIMEOUT_MS` |
| Discord | las de `discord-bot/README.md` | menciones/DMs: `ASSISTANT_GATEWAY=1` + intent Message Content; eventos: `ASSISTANT_GUILD_EVENTS=1` |
| Web | build: `PUBLIC_ASSISTANT_ENDPOINT`; servidor: [`ASSISTANT_CORS_ORIGINS`, `ASSISTANT_WEB_RATE_PER_HOUR`, `ASSISTANT_TRUST_PROXY`] | CORS: muntru.me, www, eu, ai.muntru.me y localhost |
| Telegram | `TELEGRAM_BOT_TOKEN` [+ `TELEGRAM_WEBHOOK_SECRET` para webhook, `TELEGRAM_BOT_USERNAME` para grupos] | sin secreto = long-poll; con secreto: `setWebhook` a `/assistant/telegram` con `secret_token` |
| Webhooks salientes | `ASSISTANT_WEBHOOK_URLS` (lista https) [+ `ASSISTANT_WEBHOOK_SECRET`] | webhook de canal de Discord recibe `{content}`; el resto JSON firmado `X-Muntrume-Signature` |
| Resumen semanal | webhooks y/o `TELEGRAM_DIGEST_CHAT_ID` [`ASSISTANT_DIGEST_HOUR`=9; `ASSISTANT_DIGEST=0` lo apaga] | lunes (Europe/Madrid), una vez por semana; prueba: `npm run assistant:digest` |
| API HTTP entrante | `ASSISTANT_API_TOKEN` | `/assistant/api/{week,next-race,endurance,setup,tip,digest,news,tools}` (GET), `ask` (POST), `agenda` (GET/POST/DELETE) |
| Feed ICS por usuario | `ASSISTANT_FEED_SECRET`, `ASSISTANT_PUBLIC_URL` | `/agenda exportar` en Discord añade el enlace `/assistant/ics/<token>.ics` |
| MCP | stdio: `npm run assistant:mcp`; HTTP: `ASSISTANT_MCP_TOKEN` (o el de la API) | 12 herramientas: semana, próxima carrera, resistencia, setups, consejos, docs, preguntar, novedades, agenda (+ics) |
| Novedades de la comunidad | `X_BEARER_TOKEN` [`ASSISTANT_X_TTL_SECONDS`=900] | API v2 recent search; fuentes editables en `assistant/config/x-sources.json` |

Endpoints públicos: `GET /assistant/health`, `POST /assistant/chat` ({message, profile, history}), `GET /assistant/news`.
Límites: cuerpo ≤ 16 KB, pregunta ≤ 400 caracteres, historial ≤ 6 mensajes, `ASSISTANT_WEB_RATE_PER_HOUR` (30) por IP.
Cliente MCP por stdio: comando `node`, argumentos `scripts/assistant-server.mjs --mcp`, en la carpeta del repo.

## Novedades de la comunidad

- Clasifica por simulador (etiquetas y palabras clave del archivo de fuentes) y por tipo: actualización, rumor, vídeo, evento, noticia.
- Caché 15 min + copia en disco; respeta `x-rate-limit-reset`; sin duplicados.
- Llegan a `/novedades` (Discord), a la web (sección Novedades), al contexto de la IA, al resumen semanal, a MCP y a `/assistant/api/news`.

## Worker (preparado, no desplegado)

`workers/assistant/index.mjs` + `assistant.wrangler.toml`: mismo código HTTP, caché con `caches.default` (sin D1, sin KV).
La agenda y el feed ICS necesitan almacenamiento, así que solo los sirve el proceso de Node. Sin rutas ni secretos en el archivo.
`ai.muntru.me/asistente` redirige a `muntru.me/asistente/` si se le asigna esa ruta.

## Almacenamiento

`ASSISTANT_DATA_DIR/assistant-store.json` (por defecto `discord-bot/data/`, ignorado por git): perfiles, agenda, recordatorios
y la marca del último resumen. Claves: ID de Discord, `tg:<id>`, `api:<user>`, `mcp:<user>`. La web guarda perfil y agenda solo en
el `localStorage` del navegador.

## Tests

`npm run test:assistant` (o `npm run test:discord`, que lo incluye). Red simulada: IA, X API, Telegram y webhooks.
