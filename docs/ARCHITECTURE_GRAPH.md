# Muntrume Architecture Graph

Generado automáticamente por `scripts/muntrume-graph.mjs` (**0 lecturas D1**, sin dependencias externas).

## Flujos principales

```mermaid
flowchart LR
  Laps["Discord #laps"] --> Parser["workers/muntru-bot/bop-laps.mjs"]
  Parser --> DO["Durable Object (bop_laps_cache)"]
  DO --> Api["bot.muntru.me/api/bop/public (0 D1)"]
  Snap["public/data/bop-laps-snapshot.json"] --> Catalog["src/lib/bop-catalog.ts"]
  Scoring["src/lib/bop-scoring.ts"] --> Catalog
  Scoring --> Hydrate["src/lib/bop-hydrate.ts"]
  Api --> Hydrate
  Catalog --> BopWeb["muntru.me/bop & /bop/:category"]
  Hydrate --> BopWeb
```

## Inventario por capa
- **Web BoP**: 7 archivos
- **Muntru Bot Worker**: 30 módulos/config
- **Data Snapshots (`public/data/`)**: 15 archivos JSON
- **Scripts de automatización**: 41 scripts
- **Aristas internas mapeadas**: 90
