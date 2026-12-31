# Auditoría y Refactorización de las 143 Páginas `.astro` (`muntrume-site`)

Inventario auditado: [`public/data/page-audit-inventory.json`](../public/data/page-audit-inventory.json) (143 archivos `.astro`, 108 vistas activas + 35 páginas de redirección/alias).

> **Archivos protegidos intactos (0 diffs):** `studio-app.ts`, `live.rs`, `mmt-redesign.ts`.

## Comparativa Antes / Después

| Métrica auditada | Antes | Después | Notas |
| --- | ---: | ---: | --- |
| Archivos listados verificados | 143 | 143 | 0 archivos ausentes |
| Imports muertos en frontmatter | 2 | **0** | Eliminados `linkTo` y `carGroup` en `src/pages/wallpapers.astro` |
| Páginas con múltiples `<h1>` renderizados | 2 (`settings.astro` x5, `app/mobile.astro` x2) | **0** | `noticias/[slug].astro` usa ramas excluyentes `{isTeam ? ... : ...}` (siempre 1 `<h1>` en HTML final) |
| Páginas activas sin `<h1>` | 1 (`forum/index.astro`) | **0** | Añadido `<h1 class="sr-only">` semántico en `src/pages/forum/index.astro` |
| Páginas indexables sin `canonical` | 2 (`article.astro`, `email-preferences.astro`) | **0** | Solo `404.astro` omite canonical (marcada `noindex`) |
| Canonical obsoleto `eu.muntru.me` | 1 (`telemetry.astro`) | **0** | Normalizado a `https://muntru.me/telemetry/` |
| Páginas sin `meta description` | 0 | **0** | 100 % cobertura |
| Etiquetas `<img>` estáticas sin `width`/`height` | 40 | **0 estáticas** (9 en plantillas JS dinámicas) | Añadidos 31 pares `width`/`height` explícitos en 24 páginas para prevenir CLS |
| Etiquetas `<img>` secundarias sin `loading="lazy"` | 12 | **0 estáticas** (3 en plantillas JS dinámicas) | Añadidos `loading="lazy" decoding="async"` fuera del viewport inicial |
| Bloques `<style>` separados por alcance | 5 páginas | 5 páginas | Separación intencional de `<style>` con scope Astro vs `<style is:global>` |
| Atributos HTML duplicados / fechas antiguas | `noticias.astro` (`data-i18n-placeholder` x2, `2026 S4`) | **0** | Limpiado y alineado a `2027 Season 1` |

## Archivos refactorizados en esta pasada

- **Imports muertos:** `src/pages/wallpapers.astro`
- **Jerarquía semántica `<h1>`:** `src/pages/settings.astro`, `src/pages/app/mobile.astro`, `src/pages/forum/index.astro`
- **Canónicas y metadatos:** `src/pages/article.astro`, `src/pages/email-preferences.astro`, `src/pages/telemetry.astro`, `src/pages/noticias.astro`
- **Dimensiones explícitas (`width`/`height`) y `loading="lazy"`:** 24 vistas (`admin.astro`, `albums.astro`, `app/mobile.astro`, `article.astro`, `calendar/special-events.astro`, `calendar/special-events/[slug].astro`, `car/[car].astro`, `cars.astro`, `email-preferences.astro`, `forum/index.astro`, `gallery.astro`, `index.astro`, `login.astro`, `noticias/[slug].astro`, `overlay/brands.astro`, `paddock.astro`, `paddock/g/[car].astro`, `paddock/marca.astro`, `series.astro`, `series/[slug].astro`, `tracks/[track].astro`, `tracks/index.astro`, `wallpapers.astro`, `wallpapers/item/[id].astro`)
- **UI/contraste y 7 idiomas:** `src/pages/overlay/brands.astro`, `src/components/Navbar.astro`, `public/assets/js/i18n.js`, `src/i18n/dict-extra-langs.mjs`, `src/i18n/emit.mjs`
