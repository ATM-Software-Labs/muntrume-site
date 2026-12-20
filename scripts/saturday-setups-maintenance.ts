/**
 * Muntrume Motorsport · Reproducible Saturday Setups Maintenance Runner (2027 Season 1, 0 D1 reads).
 *
 * Run every Saturday (before Tuesday's iRacing week changeover):
 *   npm run setups:saturday:dry   (simulation, zero disk writes)
 *   npm run setups:saturday       (live non-destructive sync)
 *
 * Pipeline:
 *   1. Archive any stray <900 B synthetic or legacy MMT_27S1_* .sto files to _MuntrumeArchive (0 deleted).
 *   2. Enforce 2027 S1 approved 50 road/formula series (0 fixed, 0 regional-tour, 0 ovals),
 *      flagship series priority (IMSA + GT Sprint), max 2 circuits per regular week (W01-W12),
 *      WEEK 13 reserved for NEC, real car .sto templates (>=900 B), short _Q/_R/_END/_W variants,
 *      moving any misplaced week folders to _MuntrumeArchive (0 deleted, 0 overwritten).
 *   3. Audit Garage 61 Team folder & agent log -> public/data/garage61-team-audit.json.
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

const DRY_RUN = process.argv.includes("--dry-run");
const ALLOW_LIVE_TEAM_SYNC = process.argv.includes("--allow-live-team-sync");
const ROOT = process.cwd();
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";

function runStep(label: string, scriptRel: string, extraArgs: string[] = []) {
  console.log(`\n=== ${label} ===`);
  const scriptPath = path.join(ROOT, scriptRel);
  execFileSync(NPX, ["tsx", scriptPath, ...extraArgs], {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

function main() {
  const effectiveDryRun = DRY_RUN || !ALLOW_LIVE_TEAM_SYNC;
  const flags = effectiveDryRun ? ["--dry-run"] : [];
  if (!DRY_RUN && !ALLOW_LIVE_TEAM_SYNC) {
    console.warn(
      "[MMT Guard] Live writes to 'Garage 61 - Muntrume Motorsport' are locked to prevent L->R Remove/Add ULID churn.\n" +
      "[MMT Guard] Running in DRY-RUN mode. Re-run with --allow-live-team-sync only when the Garage 61 agent queue is idle."
    );
  }
  console.log(`[MMT Saturday Maintenance] mode=${effectiveDryRun ? "DRY-RUN" : "LIVE"} · 0 D1 reads · 0 .sto deleted`);

  runStep("1/5 Archive stray short (<900 B) & legacy MMT_27S1_* .sto", "scripts/archive-legacy-2027-s1-sto.ts", flags);
  runStep("2/5 Enforce 2027 S1 road/IMSA/GT3 track priority & real Q/R/END/W variants", "scripts/fix-2027-s1-track-mapping.ts", flags);
  runStep("3/5 Run Garage 61 + BoP self-improvement loop (0 D1)", "scripts/self-improve-setups.ts", flags);
  runStep("4/5 Audit Garage 61 Team folder & sync queue", "scripts/audit-garage61-team-sync.ts");
  runStep("5/5 Detect setup updates & refresh Discord snapshot (0 D1)", "scripts/notify-setups-update.ts", flags);

  console.log("\n[MMT Saturday Maintenance] Done. Ensure Garage 61 Telemetry Agent is open to finish syncing.");
}

main();
