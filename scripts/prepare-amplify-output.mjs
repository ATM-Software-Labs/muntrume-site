#!/usr/bin/env node
/**
 * Prepares AWS Amplify Gen 3 adapter output directory (.omega/.amplify)
 * from Astro's static _site/ output, with an automatic self-contained
 * Muntrume Motorsport EU-North fallback landing page if _site/ is missing.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "_site");
const OMEGA_AMPLIFY_DIR = path.join(ROOT, ".omega", ".amplify");
const STATIC_OUT = path.join(OMEGA_AMPLIFY_DIR, "static");

const FALLBACK_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Muntrume Motorsport · AWS EU-North Node</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#070a10;color:#e2e8f0;display:grid;place-items:center;min-height:100vh;padding:24px}
    .card{max-width:680px;width:100%;background:#0e1420;border:1px solid rgba(148,163,184,.18);border-radius:16px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
    .badge{display:inline-flex;align-items:center;gap:8px;padding:4px 10px;border-radius:999px;background:rgba(16,185,129,.12);color:#34d399;font-size:12px;font-weight:600}
    h1{margin:14px 0 8px;font-size:26px;color:#fff}
    p{color:#94a3b8;line-height:1.55;margin:0 0 18px;font-size:14px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:18px 0}
    a.btn{display:block;text-align:center;text-decoration:none;padding:11px 14px;border-radius:10px;background:#162033;border:1px solid rgba(56,189,248,.25);color:#f8fafc;font-weight:600;font-size:13px}
    a.btn:hover{background:#1d2b44;border-color:#38bdf8}
    .cat{margin-top:16px;padding:12px;border-radius:10px;background:#090d16;border:1px solid rgba(148,163,184,.12);font-size:12px;color:#94a3b8}
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">● AWS Amplify EU-North · eu.muntru.me</span>
    <h1>Muntrume Motorsport</h1>
    <p>Nodo espejo de alta disponibilidad en AWS (eu-north-1) para descarga estática, overlay web y rebalanceo junto a Cloudflare.</p>
    <div class="grid">
      <a class="btn" href="/overlay/?hud=1">Abrir Overlay HUD</a>
      <a class="btn" href="https://muntru.me/garage/">Setup Vault</a>
      <a class="btn" href="https://muntru.me/skins/">Skins Studio</a>
      <a class="btn" href="/app/mobile/">MMT Pocket</a>
      <a class="btn" href="https://muntru.me/">Espejo Principal</a>
    </div>
    <div id="catBox" class="cat">Comprobando catálogo estático (setups-catalog.json)...</div>
  </main>
  <script>
    fetch('/setups-catalog.json').then(r=>r.ok?r.json():null).then(d=>{
      const el=document.getElementById('catBox');
      if(d&&el){const n=Array.isArray(d)?d.length:(d.setups?.length||Object.keys(d).length);el.textContent='Catálogo estático cargado desde AWS ('+n+' entradas, 0 consumo Cloudflare Workers/D1).';}
      else if(el){el.textContent='Modo bienvenida activo · Accede al Setup Vault principal en muntru.me/garage.';}
    }).catch(()=>{const el=document.getElementById('catBox');if(el)el.textContent='Modo bienvenida activo · Accede al Setup Vault principal en muntru.me/garage.';});
  </script>
</body>
</html>`;

fs.rmSync(OMEGA_AMPLIFY_DIR, { recursive: true, force: true });
fs.mkdirSync(STATIC_OUT, { recursive: true });

const SETUPS_REDIRECT_HTML = `<!doctype html>
<html lang="es"><head><meta charset="utf-8" /><title>Redirigiendo a Garage · Muntrume EU</title><meta http-equiv="refresh" content="0;url=/garage/" /><link rel="canonical" href="https://eu.muntru.me/garage/" /></head><body><script>location.replace('/garage/' + location.search + location.hash);</script><a href="/garage/">Ir a Garage / Setups</a></body></html>`;

const hasSite = fs.existsSync(path.join(SITE_DIR, "index.html"));
if (hasSite) {
  fs.cpSync(SITE_DIR, STATIC_OUT, { recursive: true });
  // Guarantee setups/index.html exists even if Astro emitted a server redirect
  const setupsDir = path.join(STATIC_OUT, "setups");
  const setupsIndex = path.join(setupsDir, "index.html");
  if (!fs.existsSync(setupsIndex)) {
    fs.mkdirSync(setupsDir, { recursive: true });
    fs.writeFileSync(setupsIndex, SETUPS_REDIRECT_HTML, "utf8");
  }
  // Ensure clean-URL flat .html mirrors exist alongside <dir>/index.html in BOTH _site/ (GitHub Pages) and .omega/.amplify/static/
  let mirrored = 0;
  for (const ent of fs.readdirSync(STATIC_OUT, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith("_") || ent.name === "assets" || ent.name === "og" || ent.name === "data") continue;
    const nestedIndex = path.join(STATIC_OUT, ent.name, "index.html");
    const flatHtml = path.join(STATIC_OUT, `${ent.name}.html`);
    if (fs.existsSync(nestedIndex)) {
      fs.copyFileSync(nestedIndex, flatHtml);
      const siteFlat = path.join(SITE_DIR, `${ent.name}.html`);
      if (fs.existsSync(SITE_DIR)) fs.copyFileSync(nestedIndex, siteFlat);
      mirrored++;
    }
  }
  const requiredPaths = [
    "index.html",
    "calendar/index.html",
    "calendar.html",
    "overlay/index.html",
    "overlay.html",
    "garage/index.html",
    "garage.html",
    "setups/index.html",
    "setups.html",
    "telemetry/index.html",
    "telemetry.html",
    "bop/index.html",
    "bop.html",
    "guides/index.html",
    "guides.html",
    "docs/index.html",
    "docs.html",
    "docs/cuenta-suscripcion-contenido/index.html",
    "docs/hardware-calibracion-fov-hud/index.html",
    "docs/licencias-sr-ir-temporadas/index.html",
    "docs/aprender-circuitos-compras/index.html",
    "docs/conduccion-gestion-estrategia/index.html",
    "docs/setups-sto-mmt-sync/index.html",
    "docs/alta-mmt-discord-equipos/index.html",
    "docs/endurance-driver-swap/index.html",
    "docs/en/index.html",
    "docs/en/cuenta-suscripcion-contenido/index.html",
    "docs/en/hardware-calibracion-fov-hud/index.html",
    "docs/en/licencias-sr-ir-temporadas/index.html",
    "docs/en/aprender-circuitos-compras/index.html",
    "docs/en/conduccion-gestion-estrategia/index.html",
    "docs/en/setups-sto-mmt-sync/index.html",
    "docs/en/alta-mmt-discord-equipos/index.html",
    "docs/en/endurance-driver-swap/index.html",
    "docs/pdfs/mmt-megaguia-pilotos-es.pdf",
    "docs/pdfs/mmt-driver-megaguide-en.pdf",
    "docs/pdfs/mmt-endurance-checklist.pdf",
    "llms.txt",
    "join/index.html",
    "join.html",
    "chat/index.html",
    "chat.html",
    "discord/index.html",
    "discord.html",
    "endurance/index.html",
    "endurance.html",
    "app/mobile/index.html",
    "recursos/index.html",
    "api/index.html",
    "api/discord/index.json",
    "login/index.html",
    "login.html",
    "legal/index.html",
    "legal.html",
    "terms/index.html",
    "terms.html",
    "privacy/index.html",
    "privacy.html",
    "skins/index.html",
    "skins.html",
    "wallpapers/index.html",
    "wallpapers.html",
    "api/resources/index.json",
    "api/setups/index.json",
    "api/skins/index.json",
    "api/wallpapers/index.json",
    "data/season_schedule_2026_s4.json",
    "data/season_schedule_2027_s1.json",
    "data/reddit-bop-2027s1.json",
    "assets/js/i18n.js",
    "assets/css/tailwind.min.css",
    "og/default.png",
    "og/calendar-2027s1.png",
    "og/setups.png",
    "og/overlay.png",
    "og/garage.png",
  ];
  const missing = requiredPaths.filter((p) => !fs.existsSync(path.join(STATIC_OUT, p)));
  if (missing.length > 0) {
    throw new Error(`[amplify-output] Missing required static routes in .omega/.amplify/static/: ${missing.join(", ")}`);
  }
  console.log(`[amplify-output] Copied static _site/ -> .omega/.amplify/static/ (${mirrored} flat .html mirrors verified, 0 missing core routes)`);
} else {
  fs.mkdirSync(SITE_DIR, { recursive: true });
  fs.writeFileSync(path.join(SITE_DIR, "index.html"), FALLBACK_HTML, "utf8");
  fs.writeFileSync(path.join(STATIC_OUT, "index.html"), FALLBACK_HTML, "utf8");
  console.log("[amplify-output] _site/index.html missing; wrote fallback welcome landing to _site/ and .omega/.amplify/static/");
}

const deployManifest = {
  version: 1,
  framework: {
    name: "astro",
    version: "7.4.4",
  },
  routes: [
    {
      path: "/_astro/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=31536000, immutable",
      },
    },
    {
      path: "/assets/models/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=31536000, immutable",
      },
    },
    {
      path: "/og/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=86400, stale-while-revalidate=604800",
      },
    },
    {
      path: "/data/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=1800, stale-while-revalidate=14400",
      },
    },
    {
      path: "/assets/data/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=300, stale-while-revalidate=3600",
      },
    },
    {
      path: "/assets/js/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=0, must-revalidate",
      },
    },
    {
      path: "/assets/css/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=0, must-revalidate",
      },
    },
    {
      path: "/assets/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=86400, stale-while-revalidate=86400",
      },
    },
    {
      path: "/*",
      target: {
        kind: "Static",
        cacheControl: "public, max-age=0, must-revalidate",
      },
    },
  ],
  computeResources: [],
};

fs.writeFileSync(
  path.join(OMEGA_AMPLIFY_DIR, "deploy-manifest.json"),
  JSON.stringify(deployManifest, null, 2) + "\n",
  "utf8",
);

console.log("[amplify-output] Created .omega/.amplify/deploy-manifest.json");
