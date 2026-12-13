/**
 * Muntrume Motorsport · Local Setups Update Snapshot Diff & Optional Worker Trigger (0 D1 reads).
 *
 * Compares the previous local snapshot (`public/data/setups-updates-snapshot.json`) against the latest
 * `public/data/garage61-team-audit.json` and `public/data/setups-self-improve-log.json`.
 * Runs automatically as step 5/5 of `npm run setups:saturday` or standalone via `npm run setups:notify`.
 */
import fs from "node:fs";
import path from "node:path";
import { buildSetupsSnapshot, diffSetupsSnapshots } from "../workers/muntru-bot/setup-updates.mjs";

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force");

const AUDIT_PATH = path.join(ROOT, "public", "data", "garage61-team-audit.json");
const IMPROVE_PATH = path.join(ROOT, "public", "data", "setups-self-improve-log.json");
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const SNAPSHOT_PATH = path.join(ROOT, "public", "data", "setups-updates-snapshot.json");

function readJsonSafe(p: string) {
  try {
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

async function main() {
  const auditJson = readJsonSafe(AUDIT_PATH);
  const improveLogJson = readJsonSafe(IMPROVE_PATH);
  const scheduleJson = readJsonSafe(SCHEDULE_PATH);
  const prevSnapshot = readJsonSafe(SNAPSHOT_PATH);

  const currSnapshot = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  const diff = diffSetupsSnapshots(prevSnapshot, currSnapshot);

  let webhookStatus: number | string = "skipped_no_secret";
  const adminToken = process.env.MUNTRU_BOT_ADMIN_SECRET || process.env.DISCORD_BOT_TOKEN || "";
  const botUrl = (process.env.BOT_PUBLIC_URL || "https://bot.muntru.me").replace(/\/+$/, "");

  if ((diff.changed || FORCE) && !DRY_RUN) {
    fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify({ ...currSnapshot, updatedAt: new Date().toISOString() }, null, 2) + "\n", "utf8");
    if (adminToken) {
      try {
        const res = await fetch(`${botUrl}/setups-updates${FORCE ? "?force=1" : ""}`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${adminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ force: FORCE, dryRun: false }),
        });
        webhookStatus = res.status;
      } catch {
        webhookStatus = "network_error";
      }
    }
  }

  console.log(JSON.stringify({
    dryRun: DRY_RUN,
    d1Reads: 0,
    changed: diff.changed,
    isInitial: diff.isInitial,
    fingerprint: currSnapshot.fingerprint,
    carsWithTeam2027: currSnapshot.carsWithTeam2027,
    totalRealVariantSto: currSnapshot.totalRealVariantSto,
    uploaded2027Count: currSnapshot.uploaded2027Count,
    deltaVariants: diff.deltaVariants,
    deltaCars: diff.deltaCars,
    webhookStatus,
  }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
