#!/usr/bin/env node
/**
 * Muntrume Architecture Graph Generator (lightweight Graphify-inspired mapper)
 * Scans real repository layers (Web/Astro, Muntru Bot Worker, Data Snapshots, Scripts)
 * and emits docs/architecture-graph.json + docs/ARCHITECTURE_GRAPH.md with 0 external deps & 0 D1 reads.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function listFiles(relDir, exts) {
  const full = path.join(ROOT, relDir);
  if (!fs.existsSync(full)) return [];
  const out = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === "node_modules" || ent.name === "dist" || ent.name.startsWith(".")) continue;
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(abs);
      else if (!exts || exts.some((e) => ent.name.endsWith(e))) {
        out.push(path.relative(ROOT, abs).replace(/\\/g, "/"));
      }
    }
  };
  walk(full);
  return out.sort();
}

function extractImports(relFile) {
  const content = fs.readFileSync(path.join(ROOT, relFile), "utf8");
  const deps = new Set();
  const re = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(content))) {
    const spec = m[1];
    if (spec.startsWith(".")) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relFile), spec));
      deps.add(resolved);
    }
  }
  return [...deps].sort();
}

const webBopFiles = [
  "src/pages/bop.astro",
  "src/pages/bop/[category].astro",
  "src/components/BopTableSection.astro",
  "src/lib/bop-catalog.ts",
  "src/lib/bop-hydrate.ts",
  "src/lib/bop-scoring.ts",
  "src/styles/bop-minimal.css",
].filter((f) => fs.existsSync(path.join(ROOT, f)));

const workerFiles = listFiles("workers/muntru-bot", [".mjs", ".jsonc"]);
const dataFiles = listFiles("public/data", [".json"]);
const scriptFiles = listFiles("scripts", [".ts", ".mjs"]);

const edges = [];
for (const file of [...webBopFiles, ...workerFiles.filter((f) => f.endsWith(".mjs"))]) {
  for (const target of extractImports(file)) {
    edges.push({ from: file, to: target });
  }
}

const graph = {
  schemaVersion: 1,
  d1Reads: 0,
  generatedAt: new Date().toISOString(),
  layers: {
    webBop: webBopFiles,
    muntruBotWorker: workerFiles,
    dataSnapshots: dataFiles,
    automationScripts: scriptFiles,
  },
  coreFlows: [
    {
      id: "bop-live-laps",
      description: "Discord #laps -> Muntru Bot DO cache -> /api/bop/public (0 D1) -> muntru.me/bop",
      steps: [
        "Discord #⏱️┃laps",
        "workers/muntru-bot/bop-laps.mjs",
        "workers/muntru-bot/gateway.mjs (DO bop_laps_cache)",
        "workers/muntru-bot/index.mjs (/api/bop/public)",
        "src/lib/bop-hydrate.ts + src/lib/bop-scoring.ts",
        "src/pages/bop.astro & src/pages/bop/[category].astro",
      ],
    },
    {
      id: "setups-2027-s1",
      description: "Saturday maintenance & Porsche native templates -> Garage 61 team pack -> audit JSON",
      steps: [
        "public/data/season_schedule_2027_s1.json",
        "scripts/update-porsche-gt3-2027-s1.ts",
        "scripts/saturday-setups-maintenance.ts",
        "scripts/audit-garage61-team-sync.ts",
        "public/data/garage61-team-audit.json",
      ],
    },
    {
      id: "radar-and-forum",
      description: "Multi-source radar (YouTube/Reddit) -> grouped Discord digest (09:00-23:00 Madrid) -> Race Forum",
      steps: [
        "workers/muntru-bot/radar-sources.mjs",
        "workers/muntru-bot/radar.mjs",
        "workers/muntru-bot/schedule-window.mjs",
        "public/data/race-forum-feed.json",
      ],
    },
  ],
  internalEdges: edges,
};

const docsDir = path.join(ROOT, "docs");
fs.mkdirSync(docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, "architecture-graph.json"), JSON.stringify(graph, null, 2) + "\n", "utf8");

const md = `# Muntrume Architecture Graph

Generado automáticamente por \`scripts/muntrume-graph.mjs\` (**0 lecturas D1**, sin dependencias externas).

## Flujos principales

\`\`\`mermaid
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
\`\`\`

## Inventario por capa
- **Web BoP**: ${webBopFiles.length} archivos
- **Muntru Bot Worker**: ${workerFiles.length} módulos/config
- **Data Snapshots (\`public/data/\`)**: ${dataFiles.length} archivos JSON
- **Scripts de automatización**: ${scriptFiles.length} scripts
- **Aristas internas mapeadas**: ${edges.length}
`;

fs.writeFileSync(path.join(docsDir, "ARCHITECTURE_GRAPH.md"), md, "utf8");
console.log(JSON.stringify({ ok: true, d1Reads: 0, edges: edges.length, layers: { webBop: webBopFiles.length, worker: workerFiles.length, data: dataFiles.length, scripts: scriptFiles.length } }));
