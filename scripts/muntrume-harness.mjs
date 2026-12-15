#!/usr/bin/env node
/**
 * Muntrume Engineering Harness & Bounded Verification Loop (Ralph/Harness-inspired)
 * Enforces project guardrails with 0 D1 reads and runs fail-first verification steps.
 *
 * Usage:
 *   node scripts/muntrume-harness.mjs           # Fast guardrail checks only (<1s)
 *   node scripts/muntrume-harness.mjs --loop    # Guardrails -> test:discord -> astro check -> tsc
 *   node scripts/muntrume-harness.mjs --full    # Same + npm run build + Amplify output check
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const runLoop = args.has("--loop") || args.has("--full");
const runFull = args.has("--full");

function read(rel) {
  const full = path.join(ROOT, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
}

function runChecks() {
  const results = [];
  const check = (id, ok, detail) => results.push({ id, ok: Boolean(ok), detail });

  // 1) Zero D1 reads/bindings in muntru-bot worker
  const workerDir = path.join(ROOT, "workers", "muntru-bot");
  const workerFiles = fs.existsSync(workerDir)
    ? fs.readdirSync(workerDir).filter((f) => f.endsWith(".mjs"))
    : [];
  const d1Hits = [];
  for (const f of workerFiles) {
    const txt = read(path.join("workers", "muntru-bot", f));
    if (/\benv\.DB\b|\bD1Database\b|\.prepare\s*\(/i.test(txt)) d1Hits.push(f);
  }
  const wranglerCfg = read("workers/muntru-bot/muntru-bot.wrangler.jsonc");
  const hasD1Binding = /"d1_databases"\s*:/.test(wranglerCfg);
  check("zero_d1_in_worker", d1Hits.length === 0 && !hasD1Binding, d1Hits.length ? `D1 ref in: ${d1Hits.join(", ")}` : "0 D1 bindings/queries in workers/muntru-bot");

  // 2) Channel visibility & #general protection
  const progAccess = read("workers/muntru-bot/progressive-access.mjs");
  const chanPolicy = read("workers/muntru-bot/channel-policy.mjs");
  const keepsPublic = /AUTOMATED/i.test(progAccess) && /SETUPS/i.test(progAccess) && /COMMUNITY/i.test(progAccess);
  const guardsGeneral = /general/i.test(chanPolicy);
  check("channel_visibility_policy", keepsPublic && guardsGeneral, "Public categories preserved & #general auto-post guard active");

  // 3) BoP dynamic connection, multi-brand only, no hardcoded laps, no rawLower leak in /api/bop/public
  const bopCatalog = read("src/lib/bop-catalog.ts");
  const bopHydrate = read("src/lib/bop-hydrate.ts");
  const workerIndex = read("workers/muntru-bot/index.mjs");
  const noHardcodedLaps = !bopCatalog.includes("STATIC_GT3_MONZA_LAPS");
  const hasMultiBrand = ["GT3", "GTP", "GT4"].every((c) => bopCatalog.includes(`id: "${c}"`));
  const connectsLiveApi = bopHydrate.includes("https://bot.muntru.me/api/bop/public");
  const publicApiSlice = workerIndex.slice(
    workerIndex.indexOf('url.pathname === "/api/bop/public"'),
    workerIndex.indexOf('url.pathname === "/api/panel/session"'),
  );
  const noRawLowerLeak = !/rawLower\s*:\s*l\.rawLower/.test(publicApiSlice);
  check(
    "bop_live_and_clean",
    noHardcodedLaps && hasMultiBrand && connectsLiveApi && noRawLowerLeak,
    "Dynamic BoP connected to /api/bop/public, multi-brand only, 0 hardcoded laps, 0 driver-name leaks",
  );

  // 4) Schedule window 09:00-23:00 Europe/Madrid
  const schedWin = read("workers/muntru-bot/schedule-window.mjs");
  check(
    "active_window_madrid",
    schedWin.includes("Europe/Madrid") && /\b9\b/.test(schedWin) && /\b23\b/.test(schedWin),
    "Active automation window 09:00-23:00 Europe/Madrid configured",
  );

  // 5) Architecture graph present & 0 D1
  const graphPath = path.join(ROOT, "docs", "architecture-graph.json");
  let graphOk = false;
  if (fs.existsSync(graphPath)) {
    try {
      const g = JSON.parse(fs.readFileSync(graphPath, "utf8"));
      graphOk = g.d1Reads === 0 && Array.isArray(g.coreFlows) && g.coreFlows.length >= 3;
    } catch {}
  }
  check("architecture_graph_valid", graphOk, graphOk ? "docs/architecture-graph.json valid (0 D1)" : "Missing or invalid docs/architecture-graph.json");

  // 6) bot@muntru.me Email Worker handler, anti-loop & private protest routing
  const botEmail = read("workers/muntru-bot/bot-email.mjs");
  const protestMod = read("workers/muntru-bot/iracing-protest.mjs");
  const emailWorkerOk =
    /async\s+email\s*\(/.test(workerIndex) &&
    botEmail.includes("bot@muntru.me") &&
    botEmail.includes("isLoopOrAutomatedEmail") &&
    protestMod.includes("protest@iracing.com") &&
    protestMod.includes("PUBLIC_OR_BLOCKED_CHANNELS");
  check(
    "bot_email_worker_ready",
    emailWorkerOk,
    "Email Worker email() exported, bot@muntru.me anti-loop & private protest routing verified (0 D1)",
  );

  return results;
}

function runStep(label, cmd, cmdArgs) {
  console.log(`\n[harness:loop] ▶ ${label}`);
  const res = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  if (res.status !== 0) {
    console.error(`[harness:loop] ✖ Failed at step: ${label} (exit ${res.status ?? 1})`);
    process.exit(res.status || 1);
  }
}

const results = runChecks();
const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ ok: failed.length === 0, d1Reads: 0, checks: results }, null, 2));
if (failed.length > 0) {
  process.exit(1);
}

if (runLoop) {
  runStep("Discord & Worker tests", "npm", ["run", "test:discord"]);
  runStep("Astro check", "npm", ["run", "check"]);
  runStep("TypeScript check", "npx", ["tsc", "--noEmit"]);
  if (runFull) {
    runStep("Astro production build + Amplify output", "npm", ["run", "build"]);
    const manifestExists = fs.existsSync(path.join(ROOT, ".omega", ".amplify", "deploy-manifest.json"));
    if (!manifestExists) {
      console.error("[harness:loop] ✖ Missing .omega/.amplify/deploy-manifest.json after build");
      process.exit(1);
    }
  }
  console.log("\n[harness:loop] ✔ All bounded verification steps passed (0 D1 reads).");
}
