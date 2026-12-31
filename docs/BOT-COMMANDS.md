# Muntru Bot · Referencia de Comandos y Flujo Operativo

Almacenamiento: **Durable Object JSON (`0` lecturas D1)**. Todos los avisos y resúmenes usan **Discord Embeds minimalistas** con campos estructurados y números/tiempos en inline code (`2:03.644`, `1`), sin emojis decorativos.

## 1. Comandos principales (pilotos y comunidad)

| Comando | Parámetros | Uso |
| --- | --- | --- |
| `/laps` | `car`, `track`, `include_old_bop` (por defecto `true`) | Consulta vueltas del equipo; si el BoP actual tiene 0 vueltas, hace fallback automático a **`BoP anterior`** con fecha y delta |
| `/tracks` | — | Lista circuitos donde el equipo ha registrado tiempos |
| `/cars` | — | Lista coches con tiempos históricos registrados |
| `/bop` | `categoria` (`ALL`, `GT3`, `GTP`, `GT4`), `solo_para_mi` | Resumen de categorías multimarca (>3 fabricantes) 2027 S1 |
| `/bop-laps` | filtros de categoría/circuito | Tabla BoP A–Z desde caché de `#laps` |
| `/combustible` | `minutos`, `tiempo_vuelta_seg`, `litros_vuelta`, `deposito_max` | Calculadora rápida de fuel y paradas |
| `/roles` | selector interactivo | Roles autoasignables permitidos |
| `/opina` | `tema` | Opinión técnica rápida sobre setup, ritmo o estrategia |

## 2. Comandos de Staff / Administración

| Comando | Permiso | Uso |
| --- | --- | --- |
| `/onboarding test` | Staff (`MANAGE_MESSAGES`) | Vista previa efímera del onboarding de 3 botones + ficha opcional (nunca inventa `Rookie` ni `1`) |
| `/digest now` | Admin (`ADMINISTRATOR`) | Envía inmediatamente el resumen diario compacto por DM al dueño |
| `/alerts mute <min>` | Admin | Silencia alertas DM al dueño durante `<min>` minutos (`0` reactiva) |
| `/alerts status` | Admin | Consulta si el silencio de alertas DM está activo y minutos restantes |
| `/estado-bot` | Público (ajuste: Staff) | Estado del bot y configuración de tono, frecuencia e idioma (`es`, `ca`, `en`, `fr`, `pt`, `it`, `de`) |
| `/autosort` | Staff | `on`, `off`, `status`, `dry`, `live`, `wake`, `sleep` |

## 3. Detección de idioma, audio y alertas DM

- **Idiomas automáticos (7):** `es`, `ca`, `en`, `fr`, `pt`, `it`, `de` (detección por mensaje/locale con respuesta en un solo idioma).
- **Audio y notas de voz:** admite `.ogg`, `.mp3`, `.wav`, `.m4a` y voice notes (`flags & 8192`). Valida límites antes de descargar (`<= 10 MB`, `<= 180 s`), procesa en búfer efímero de memoria liberado en `finally`, y añade cabecera `> Transcripción: "..."`.
- **Sanitización de embeds Garage 61 (`#laps`):** valida `thumbnail.url` por formato HTTPS + HEAD; si está vacío, es SVG o falla, omite `thumbnail` para evitar recuadros rotos en Discord.
- **Alertas DM al dueño:** embed compacto (`Pista`, `Coche`, `Tiempo`, `Vueltas`, `Gateway` + footer UTC/CET) para altas, bajas tras >24h, fallos de sync, récords de equipo y escalados, respetando `/alerts mute`.
