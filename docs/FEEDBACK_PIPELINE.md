# Pipeline de retroalimentación diaria (Human-in-the-Loop)

## 1. Contrato y taxonomía (sin D1 en el hot path)
- **Orígenes:** `muntru.me`, `app.muntru.me`, `skins.muntru.me` y Muntru Bot (Discord).
- **Categorías:**
  - `bug_friccion`: estabilidad, rendimiento, UI/UX, enlaces rotos, paridad de datos.
  - `idea_diferencial`: huecos funcionales de iRacing con poca competencia.
- **Metadatos mínimos:** `origin_host`, `origin_path`, `app_version`, `category`, `title`, `detail`, `actor_hash` (SHA-256 de cuenta/sesión/dispositivo o `discord_user_id`; nunca PII ni tokens en claro).
- **Antispam y deduplicación:**
  - Normalización de texto (minúsculas, sin acentos, sin puntuación extra, colapso de espacios) → `fingerprint = sha256(category + ':' + normalized_topic)[:16]`.
  - Límite estricto: **1 voto por `actor_hash` y `fingerprint`**.
  - Rate limiting defensivo (`RATE_LIMITER` en `wrangler.jsonc`, errores legibles JSON con `trace_id`, nunca `503` vacío).

## 2. Impacto estimado en D1
- **Hot path (captura):** `0` lecturas y `0` escrituras en `muntrume_vault`; si se bufferea en `bot_queue` (`muntrume_auth`), `1` `INSERT OR IGNORE` por huella nueva y `0` en duplicados dentro de caché corta.
- **Agregación diaria (`07:00 UTC`):** `1` consulta acotada a las últimas 24 h (`LIMIT 500`) + `1` envío de digest HTML por Brevo/Resend a `alberto@muntru.me`.

## 3. Puntuación diaria y rankings
`score = (unique_votes * 3) + (distinct_users * 2) + (severity_weight * 4) + (arch_fit * 2) - (quota_risk * 3)`
- Se publican dos listas separadas: **Top 3–5 `bug_friccion`** y **Top 3–5 `idea_diferencial`**.
- Duplicados y entradas sin señal se marcan como ruido y se excluyen del digest.

## 4. Gobernanza y guardarraíles (Human-in-the-Loop)
- **Prohibido el auto-merge:** ninguna PR generada desde feedback entra a `main` ni a producción sin aprobación explícita de Alberto.
- **Gate obligatorio previo a merge:**
  - Comprobación HTTP de `/`, `/login/`, `/pilotos/`, `/overlay/brands/`, `app.muntru.me`, `skins.muntru.me`.
  - Paridad de `updatedAt` entre `src/data/driver-ratings.json` y `public/data/driver-ratings.json`.
  - Sin secretos en staging (`scripts/sync-bot-secrets.ps1` siempre fuera de Git).
