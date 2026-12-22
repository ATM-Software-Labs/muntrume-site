# Muntrume Motorsport · Architecture Overview

## Module Tree

```text
muntrume-site/
├── desktop/
│   ├── mmt-sync-guard.mjs          # Membership guard, batch planner, retry/status tracker
│   └── mmt-sync-guard.test.mjs
├── scripts/
│   ├── prepare-setups-27s1.mjs     # 27S1 .sto normalizer, HYMO stripper, --backup guard, manifest JSON/CSV
│   └── prepare-setups-27s1.test.mjs
├── src/
│   ├── components/
│   │   └── NewsletterSignup.astro  # Web signup form connected to POST /api/newsletter/subscribe
│   └── lib/
│       ├── overlays/
│       │   ├── realtime-buffer.mjs      # Fixed-size ring buffer, jitterMs/ageMs, loop pause guard
│       │   ├── overlay-config.mjs       # Versioned overlay config & clean OBS URL builder
│       │   ├── overlay-state-machine.mjs # race/replay/pit/menu/offline modes, TTL, blind-spot
│       │   ├── telemetry-pipeline.mjs   # Normalized lap metrics & reference-vs-current compare
│       │   ├── overlays.test.mjs
│       │   └── overlay-state-machine.test.mjs
│       └── skins/
│           ├── layer-stack.mjs          # Explicit layer stack, legacy-base migration, mask, undo/redo
│           └── layer-stack.test.mjs
└── workers/
    ├── muntru-bot/                      # 59/64 bindings (0 new vars added)
    │   ├── bop-laps.mjs                 # /bop-laps + historical BoP by track & season
    │   ├── digest-freshness.mjs         # Stale dispatch filter + 24h race-forum rotation
    │   ├── newsletter.mjs               # D1 subscribe/unsubscribe + HTML/text email + /newsletter (flags: 64)
    │   ├── setup-sync-queue.mjs         # Idempotent batch queue & pack status summary
    │   ├── diagnostics.mjs              # Sanitized observability snapshot
    │   └── migrations/
    │       └── 0033_newsletter_subscribers.sql
    └── pilotos-proxy/
        ├── index.mjs                    # GET /api/pilotos Worker entrypoint
        ├── normalizer.mjs               # iRacePlan schema normalizer + response builder (shim)
        ├── fetcher.mjs                  # Re-export shim separating fetcher/resiliency helpers
        └── normalizer.test.mjs
```

## Constraints
- `workers/muntru-bot/muntru-bot.wrangler.jsonc` remains at **59/64 bindings**.
- Protected files are never modified (`live.rs`, `mmt-redesign.ts`, `studio-app.ts`, `.omega/.amplify/static/`, `0032_optimize_d1_reads.sql`, original logos, `.sto`, `_MuntrumeArchive`).
- Existing imports remain intact via re-export shims (`workers/pilotos-proxy/fetcher.mjs` -> `./normalizer.mjs`).
