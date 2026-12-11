# Content map — where links and texts live

Single sources of truth for muntru.me and eu.muntru.me (same build; eu is `.omega/.amplify/static`).

## Links and routes
| What | Where | Notes |
|---|---|---|
| Internal page links | `src/lib/site-links.ts` → `ROUTES`, `EXTERNAL` | Navbar, Footer and every page/component use `href={ROUTES.x}` or a `linkTo` builder: page markup links to other pages only through these helpers (including `/ai-docs/*`, `/docs/*`, `/endurance/`, `/api/`, `/skins/`, `/pilotos/`, `/forum/`). Only client-side `<script is:inline>` runtime strings remain literal where Astro props aren't interpolated. Always root-relative, so eu stays on eu. Query strings and anchors go through `withQuery(path, params)` / `withHash(path, hash)` (same file); never concatenate `?` or `#` by hand. |
| Intentional absolute muntru.me links | `src/pages/garage.astro` ("Volver a Portal Global"), `src/pages/overlay.astro` (region switch), `src/pages/skins/index.astro` (login redirect back to skins.muntru.me) | Cross-node on purpose; everything else is root-relative. |
| Canonicals | `src/layouts/Layout.astro` (`absoluteCanonical`) and `canonicalFor()` in `site-links.ts` | Always `https://muntru.me`. |
| Direct item URLs | `linkTo` in `src/lib/site-links.ts` | Builders: `setupCar, setup, skin, skinStudio, wallpaperItem, wallpaperSeries, discordChannel, resourceGroup, series, car, track, driver, driverCard, logro, specialEvent, brand, contact, login, garage, gallery` and `doc(slug?, lang)` (/docs/<slug>/ and /docs/en/<slug>/). Each takes validated segments (`Seg`), so a bad slug fails at type-check time. |
| "Page exists?" guards | `src/lib/route-guards.ts` (+ `setupLinkIfBuilt`, `carLinkIfBuilt`) | Prevents links to pages not in the static build. |
| Docs (/docs/) | `src/pages/docs/{index,[slug]}.astro`, `src/pages/docs/en/{index,[slug]}.astro`, `src/components/ConfluenceDocsShell.astro`, `public/docs/pdfs/*.pdf` | One ES + one EN guide (8 modules, `TechArticle`/`BreadcrumbList`/`FAQPage` JSON-LD, downloadable PDFs, YouTube ES/EN, web sources, 0 HYMO/third-party setup shops), linked only through `linkTo.doc(slug, lang)`. Canonical is `https://docs.muntru.me/…` (app-router maps `docs.muntru.me/*` → `/docs/*` while keeping `/ai-docs/*` intact); ES↔EN hreflang come from `Layout.astro`. `/guides/` is a noindex redirect to `/docs/`. |
| API landing (/api/) | `src/pages/api/index.astro`, `workers/app-router/index.ts`, `public/llms.txt` | Minimalist landing for `api.muntru.me/` (root mapped to `/api/index.html`, `/api/*` passed through). Lists all static JSON endpoints (0 D1 reads) with live health + static Edge fallback. |
| Endurance Planner (/endurance/) | `src/pages/endurance/index.astro` | Editable stint sheet, active/resting driver toggles, round-robin relay assignment, AI/local plan generator, CSV export, ES/EN (`ep.*` in `dict.mjs`), 0 D1 reads. |
| Onboarding invite (/join/?invite=) | `src/lib/invite-token.ts`, `src/pages/join.astro` | Signed, expiring `mmt2.<payload>.<HMAC-SHA256>` token carrying Discord ID, dorsal, role (GT3/GTP/Formula/Endurance/Comunidad) and permission (community/pilot/reserve/staff); TTL 72 h by default (15 min–7 d). /join/ decodes it for display, strips it from the URL and keeps it in sessionStorage `mmt.invite`; the signature is only enforced by whoever holds `INVITE_SIGNING_SECRET` (worker `/validate-invite` and the backend at account creation). 0 D1 reads. `/discord/?invite=` redirects to /join/. Texts: `onb.*` in dict.mjs. |
| Onboarding bot + monitor | `scripts/discord-onboarding-bot.mjs`, `scripts/onboarding-monitor.mjs`, `workers/discord-onboarding/index.ts` | Bot: /alta request → staff approval → signed invite, roles, welcome post, DM (staff alert if DMs are closed); modes `--dry-run`, `--check-config`, `--register`, `--serve`. Monitor: site /join/, worker endpoint, token self-test and Discord API; webhook only on state change; `--once`, `--dry-run`, `--interval` (default 15 min, min 5). Env vars only (see script headers); the worker is deployed by hand, never by CI. |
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
| Body text keys | `p.<djb2>` keys (hash of the Spanish text). Keyed so far: home, app, join, setups, overlay, legal pages, calendar, telemetry, discord, news, wallpapers, gallery, rewards, guides, support, paddock (+ /actividad/, /marca/), developers, recursos, tracks, bop, series, garage, /ai/, ai-docs, /settings/, /d/, /drivers/, /car/, /tracks/. Also keyed: /admin/ (`adm.<djb2>`) and /skins/ page markup (`skn.<djb2>`, plus `ph.*` for labels that studio-app.ts also writes). Strings that only live in `src/lib/skins/studio-app.ts` (runtime toasts, status lines, prompts) stay Spanish until they get `ph.*` entries in dict.mjs (no edit of the .ts file needed). Not yet: /endurance/, /docs/ guide components, support requests/ticket/new, app/avanzado, setup-builder, communications. Elements whose text a script rewrites (quiz options, mission states, id targets) are left unkeyed on purpose. |
| Desktop app (MMT Sync) | `desktop/locales/*.json` via `desktop/src/i18n/i18n-manager.ts`. |
