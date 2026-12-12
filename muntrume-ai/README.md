# Muntrume AI: Setup Analyzer & Endurance Strategy Engine

Motor de análisis de setups `.sto` de iRacing y estrategia de resistencia para Muntrume Motorsport.
Proyecto independiente: no toca ningún repo, ningún `.sto` real ni Cloudflare.

## Estructura

```
muntrume-ai/
├── shared/sto-synonyms.json          # tabla de sinónimos ÚNICA (TS y Rust la leen tal cual)
├── src/
│   ├── app/
│   │   ├── layout.tsx, page.tsx
│   │   └── api/muntrume-ai/analyze/route.ts   # POST, runtime Node, SSE
│   └── lib/
│       ├── sto/        # Módulo 1: zlibScanner, htmlText, synonyms, stoParser, setupHash, types
│       ├── strategy/   # Módulo 2: enduranceMath (funciones puras)
│       ├── cache/      # Módulo 3: cacheManager (L1/L2 + single-flight), redisClient (Upstash)
│       ├── ai/         # Módulo 5: engineerPrompt (prompt + Zod), llmClient, engineer
│       ├── api/        # Módulo 4: analyzeHandler, deps, sse, clientIp
│       ├── auth/       # session.ts (JWT HS256)
│       └── env.ts
├── src-tauri/          # crate Rust para MMT Sync (Tauri v2)
│   ├── Cargo.toml
│   ├── src/{lib.rs, sto_parser.rs, commands.rs}
│   ├── examples/hash_file.rs
│   └── tests/cross_language.rs
├── tests/              # vitest + fixtures compartidos con Rust
│   ├── fixtures/{simulated.sto, expected.json}
│   └── helpers/{simulatedSto.ts, memoryRedis.ts}
├── scripts/{generate-fixture.ts, parity-check.ts}
└── .env.example
```

## Puesta en marcha

```bash
npm install
cp .env.example .env.local      # rellena los valores en tu máquina, nunca en el repo
npm run typecheck               # tsc --noEmit (strict)
npm test                        # vitest
npm run test:rust               # cargo test (src-tauri)
npm run parity                  # compara hash TS vs Rust en 5 variantes
npm run build && npm start      # Next.js
```

Si falta alguna variable obligatoria, la ruta responde 503 con los **nombres** que faltan (nunca valores).
Sin `LLM_*` la ruta sigue enviando `metadata` (setup + estrategia) y después `error: llm_not_configured`.

## API

`POST /api/muntrume-ai/analyze`

- **multipart/form-data**: `file` (.sto, máx. 2 MB) + `context` (JSON).
- **application/json** (MMT Sync ya parseó el .sto): `{ "setup": { "params": {...}, "carName", "trackName" }, "context": {...} }`.
  El servidor recalcula el `setupHash` a partir de `params` y descarta claves desconocidas: el hash del cliente nunca se usa.

`context`: `trackTempC`, `race` (`{kind:"timed",durationMin}` o `{kind:"laps",laps}`), `tankCapacityL`, `fuelPerLapL`,
`lapTimeSec`, `pitLossSec`, y opcionales `car`, `track`, `tyreChangeTimeSec` (25), `fuelRateLps` (2,6), `reserveL`,
`startFuelL`, `driverFeedback`, `feedbackTags`.

Eventos SSE, en orden:
1. `metadata`: setup parseado + estrategia calculada, antes de cualquier E/S de caché o LLM.
2. `token`: diagnóstico de radio token a token (en aciertos de caché se reenvía palabra a palabra).
3. `done`: resultado validado con Zod (`summary`, `balanceDiagnosis`, `recommendedClicks`, `pitStrategyNotes`), con `cache` = `miss` | `l1` | `l2` | `single_flight`.
4. `error` si algo falla (`invalid_llm_output`, `upstream_failed`, `single_flight_timeout`…).

Roles y límites (ventana deslizante `@upstash/ratelimit`): `guest` 5/h por IP, `mmt_pilot` 60/h por userId, `mmt_engineer` sin límite.
El rol sale **solo** de un JWT HS256 verificado (`Authorization: Bearer` o cookie `mmt_session`) con `MMT_SESSION_SECRET`.
Cualquier cabecera de rol enviada por el cliente se ignora; un token inválido o caducado = guest.

## Caché

- L1: `mmt:v1:exact:{setupHash}:{contextHash}`, TTL 7 días. 0 tokens.
- L2: `mmt:v1:cohort:{car}:{track}:{wing}:{rake}` (ala redondeada a 0,5°, rake a 1 mm): reutiliza el diagnóstico aerodinámico y hace solo una micro-llamada de ajuste.
- Single-flight: lock `SET NX PX` con token, liberación y heartbeat con Lua que comprueba el token, followers con polling y backoff exponencial + jitter y timeout, y recuperación si el líder cae (el lock caduca y otro lo toma). Si el líder falla deja un marcador de 10 s para evitar reintentos en cascada.

## Supuestos

- El formato interno del `.sto` no está documentado: el parser es **heurístico**. Busca streams zlib (78 01 / 78 5E / 78 9C / 78 DA con checksum válido), los descomprime y lee líneas `etiqueta: valor` del HTML/XML.
  Valídalo con `.sto` reales antes de producción y amplía `shared/sto-synonyms.json` con las etiquetas que aparezcan en `meta.unknownParams`.
- Si no hay bloques zlib pero el archivo es texto (export HTML del garage), se parsea directamente.
- Las unidades sin sufijo se asumen canónicas (mm, grados, L, N/mm); las presiones sin unidad son kPa si ≥ 60 y psi si no.
- `setupHash` = SHA-256 de `mmt-setup-v1` + líneas `clave=n:<centésimas>` / `clave=s:<texto>` ordenadas. Coche, circuito, nombre de archivo, piloto y fechas no entran en el hash (el contexto de coche y circuito va en `contextHash`).
- Modelo de estrategia (configurable en `DEFAULT_STRATEGY_CONFIG` / `DEFAULT_TYRE_MODEL`): consumo y ritmo constantes, depósito lleno al inicio, degradación lineal con la edad del neumático escalada por temperatura de pista, y coste del ahorro de combustible proporcional al % ahorrado.
- El LLM no calcula: el prompt le prohíbe hacer matemáticas y recibe todas las cifras ya hechas.

## MMT Sync (Tauri v2)

`src-tauri/src/sto_parser.rs` replica el parser TS (flate2 + sha2 + regex) y da el mismo hash; lo comprueba `tests/cross_language.rs` con el fixture generado por TS (`npm run fixture`).
Los comandos `parse_sto_file` / `parse_sto_bytes` están en `src/commands.rs` tras la feature `tauri` (`cargo build --features tauri` necesita las librerías de sistema de Tauri).
