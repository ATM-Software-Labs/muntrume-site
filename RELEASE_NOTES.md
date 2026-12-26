# Release Notes — `feat/eu-overlay-logos`

## Highlights
- **HUD Brand Logo Normalization (`desktop/src/cars/brand-logo-assets.ts`, `desktop/src/styles.css`)**
  - Normalized `viewBox="0 0 24 24"` with proportional `<g transform="...">` scaling for `logo-aston`, `logo-dallara`, `logo-mclaren`, `logo-ram`, `logo-tatuus`, `logo-carstour`, `logo-ruf`, `logo-riley`, `logo-dirtcar`, `logo-ligier`, and `logo-williams`.
  - Preserved `currentColor` and Original / Blanco / Negro modes (0 hardcoded hex colors in SVGs).
  - Unified tower/HUD sizing: fixed `18px` height, `max-width: 28px`, `overflow: hidden`, `object-fit: contain`.
- **Clean `/overlay/brands/` Catalog (`desktop/src/brand-logos.ts`, `src/pages/overlay/brands.astro`)**
  - Deduplicated malformed `carPaths` (`mx5mx52016`, `mxmx52016`, `formulaveeformulavee2/3`, `caterhamcaterham420r/academy`).
  - Separated `Legacy` entries into a collapsible `<details>` block.
  - Resolved regex collisions for Ford, Chevrolet, NASCAR, and Porsche.
  - Audit verified: 42 brands, 0 duplicate slugs, 0 empty fallbacks.
- **Minimalist Overlay Preset (`desktop/src/extra.ts`)**
  - Giant steering wheel (`floatSteeringWheelCard`) and duplicate center gear/RPM bars (`floatClusterCard`, `floatShiftLightsRow`) hidden by default unless enabled or in edit mode (`F9`).
  - Default corner safe-margin anchors (`16px`): standings top-left, fuel/delta top-right, radar bottom-right.
- **Hotlap Studio Guards & Offline `.ibt` Exporter (`desktop/src/hotlap-studio.ts`, `desktop/src/ibt-exporter.ts`)**
  - `isValidComparisonLap()` filters lap `0`, out-laps, and in-laps.
  - `evaluateTrackCarMatch()` blocks corner deltas and `"Exacta"` badge on `trackId`/`carId` mismatch (shows `"Circuito distinto"`).
  - `exportIbtLap()` / `normalizeTelemetryByDistance()` exports distance-normalized (`0..1`) JSON/NDJSON deduplicated by hash + lap, with clean `"Ver en iRacing Replay"` fallback.
- **Optional Auto-Expiring Christmas Mode (`desktop/src/xmas-mode.ts`)**
  - Active Dec 1 – Jan 10 inclusive (auto-off starting Jan 11), with URL/storage override (`?xmas=1|0`).
  - Lazy-loaded, lobby/web only (never active over `html.overlay-mode`), respects `prefers-reduced-motion: reduce`, pauses on blur/hidden, single kill-switch (`disableXmasMode()`).
- **Repo Hygiene (`.gitattributes` & Dependabot isolation)**
  - Enforced LF line endings for source files to eliminate CRLF warnings.
  - Isolated `desktop/src/irsdk/reference-guard.*` outside production commits.
  - Dependabot triage plan (20 alerts: 2 critical, 5 high, 13 moderate) scheduled in a dedicated `chore/security-deps` branch separate from feature commits.

## Verification
- `node --test desktop/src/cars/brand-logo-assets.test.mjs src/lib/skins/kits-normalizer.test.mjs desktop/src/xmas-mode.test.mjs` → **6/6 pass**
- `npx tsx --test desktop/src/ibt-exporter.test.mjs` → **3/3 pass**
- `npm --prefix desktop run build` → **OK**
- `npm run build` → **OK** (2246 pages)
