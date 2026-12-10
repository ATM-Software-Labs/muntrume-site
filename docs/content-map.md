# Content map — where links and texts live

Single sources of truth for muntru.me and eu.muntru.me (same build; eu is `.omega/.amplify/static`).

## Links and routes
| What | Where | Notes |
|---|---|---|
| Nav and footer links | `src/lib/site-links.ts` → `ROUTES`, `EXTERNAL` | Used by `src/components/Navbar.astro` and `src/components/Footer.astro`. Always root-relative, so eu stays on eu. |
| Canonicals | `src/layouts/Layout.astro` (`absoluteCanonical`) and `canonicalFor()` in `site-links.ts` | Always `https://muntru.me`. |
| Direct item URLs | `linkTo` in `src/lib/site-links.ts` | setups, skins, wallpapers (item/series), Discord channels, resource groups, series, cars, tracks. |
| "Page exists?" guards | `src/lib/route-guards.ts` (+ `setupLinkIfBuilt`, `carLinkIfBuilt`) | Prevents links to pages not in the static build. |
| Discord sections | `src/data/discord-channels.json` | Pages `/discord/`, `/discord/[slug]/`, API `/api/discord/*.json`. |
| Wallpapers | `src/data/wallpaper-manifest.json`, `src/lib/wallpaper-catalog.ts` | |
| Seasons / archive (hemeroteca) | `src/data/season_schedule_*.json`, `public/data/*.json` | Calendar pages read these at build time. |
| Setups / skins catalogs | static APIs `/api/setups/index.json`, `/api/skins/index.json` (built from `src/pages/api/**`) | Each item carries its `url`. |
| Resources directory | `src/pages/recursos/index.astro` (rows + groups), API `/api/resources/index.json` | |

## Texts (ES/EN)
| What | Where |
|---|---|
| Spanish source text | In the HTML of each page/component (Spanish is the source language). |
| EN / CA / FR translations | `src/i18n/dict.mjs` (the only dictionary). `npm run i18n` (part of `npm run build`) writes `public/assets/i18n/<lang>.json`. EN is required for every key; CA/FR are optional. |
| How elements are bound | `data-i18n`, `data-i18n-title`, `data-i18n-aria`, `data-i18n-alt`, `data-i18n-placeholder`, `data-i18n-content`; page meta via `i18nTitle` / `i18nDescription` props on `Layout`. |
| Loader | `public/assets/js/i18n.js` (switches language without reload). Bump `V` in i18n.js and the `?v=` in Layout.astro when dict.mjs changes. |
| Legacy fallbacks (to migrate) | `EN_PHRASES` in `i18n.js` (text-matched phrases for strings set by scripts) and the edge translator for unkeyed prose. |
| Desktop app (MMT Sync) | `desktop/locales/*.json` via `desktop/src/i18n/i18n-manager.ts`. |
