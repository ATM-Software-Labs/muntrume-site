# Content map — where links and texts live

Single sources of truth for muntru.me and eu.muntru.me (same build; eu is `.omega/.amplify/static`).

## Links and routes
| What | Where | Notes |
|---|---|---|
| Internal page links | `src/lib/site-links.ts` → `ROUTES`, `EXTERNAL` | Navbar, Footer and 71 pages/components use `href={ROUTES.x}`. Always root-relative, so eu stays on eu. Still literal: ~187 `href="/..."` paths with no ROUTES key (sub-pages, query strings, anchors) and ~62 template hrefs (`/setups/${car}/` …) to move to `linkTo`. |
| Intentional absolute muntru.me links | `src/pages/garage.astro` ("Volver a Portal Global"), `src/pages/overlay.astro` (region switch), `src/pages/skins/index.astro` (login redirect back to skins.muntru.me) | Cross-node on purpose; everything else is root-relative. |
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
| Script-set UI phrases | `ph.<djb2>` keys in `src/i18n/dict.mjs` (each keeps its `es` source next to `en`). The loader hashes the trimmed Spanish text (`phraseKey()` in i18n.js) and looks it up in en.json, so strings set by scripts still translate. Add new ones there, not in i18n.js. |
| Unkeyed prose fallback | Edge translator (api.muntru.me) for long sentences only. |
| Body text keys | `p.<djb2>` keys (hash of the Spanish text). Keyed so far: home, app, join, setups, overlay, legal pages, calendar, telemetry, discord, news, wallpapers, gallery, rewards, guides, support, paddock (+ /actividad/, /marca/), developers, recursos, tracks, bop, series, garage, /ai/, ai-docs, /settings/, /d/, /drivers/, /car/, /tracks/. Not yet: /skins/ (coupled to studio-app.ts), /admin/, /endurance/, /docs/ guide components, support requests/ticket/new, app/avanzado, setup-builder, communications. Elements whose text a script rewrites (quiz options, mission states, id targets) are left unkeyed on purpose. |
| Desktop app (MMT Sync) | `desktop/locales/*.json` via `desktop/src/i18n/i18n-manager.ts`. |
