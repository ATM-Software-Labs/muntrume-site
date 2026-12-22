# Changelog

## [1.0.0] - 2026-12-22

Release aligned with commit `b45f044` (keeping `muntru-bot` at **59/64 bindings** and **0 protected files touched**).

### Added
- **Setups 27S1 (`scripts/prepare-setups-27s1.mjs`)**: short filename convention `MMT_<CAR>_<TRACK>_<SESSION>[_SAFE][_W].sto`, signature `"MMT | Muntrume Motorsport"`, third-party token stripping (`HYMO`, etc.), `sourcePack: "internal-adapted"`, `--dry-run` default, mandatory `--backup <ruta>` with `--apply`, and `manifest-27s1.json` / `manifest-27s1.csv`.
- **Overlays & Replay Shield (`src/lib/overlays/`)**: fixed-size ring buffer with `jitterMs` / `ageMs`, loop pause guard (`shouldPauseOverlayLoop`), explicit mode state machine (`race`, `replay`, `pit`, `menu`, `offline`), auto-hide TTL for last laps, near-center blind-spot alert, versioned OBS config/URL builder, and telemetry lap comparison / `resolveTelemetryState`.
- **MMT Sync Guard (`desktop/mmt-sync-guard.mjs`)**: active/non-expired/non-revoked membership verification, bounded batch sync planner skipping existing `sha256`, retry/status tracker (`429`/`5xx`), and safe API path encoder (`encodeSetupApiPath`).
- **Skins Layer Stack (`src/lib/skins/`)**: explicit layer model (`legacy-base`, `logo`, `package`, `mask`), legacy TGA/PNG/PSD importer, stackable official packages, and undo/redo history protecting `legacy-base`.
- **BoP & Daily Digest (`workers/muntru-bot/`)**: `buildHistoricalBopByTrack` sortable by season with empty fallback, and `selectDailyForumDispatch` rotating `race-forum` items with 24h `id`/`url` dedupe.
- **Newsletter (`workers/muntru-bot/newsletter.mjs`, `src/components/NewsletterSignup.astro`)**: D1 schema (`0033_newsletter_subscribers.sql`), `POST /api/newsletter/subscribe`, `GET /api/newsletter/unsubscribe`, HTML/text builder with `List-Unsubscribe`, and ephemeral Discord `/newsletter` (`flags: 64`).
- **Observability & Resiliency (`workers/muntru-bot/diagnostics.mjs`, `workers/pilotos-proxy/`)**: sanitized diagnostics snapshot, idempotent sync queue, nested iRacePlan schema normalizer, circuit-breaker, backoff with jitter, and `fetcher.mjs` shim.
- **Documentation & Hygiene**: updated `docs/ARCHITECTURE.md`, `README.md`, and `.gitignore`.
