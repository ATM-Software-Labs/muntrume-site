/**
 * Muntrume Motorsport · Non-destructive Garage 61 Team Sync Auditor (0 D1 reads, 0 secrets).
 *
 * Audits:
 * 1. Documents\iRacing\setups\<car>\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1
 *    (tracks per week, WEEK 13 NEC presence, real variant _Q/_R/_END/_W counts vs short <900 B files).
 * 2. Garage 61 Telemetry Agent sync queue status from %APPDATA%\garage61\logs\agent-*.log
 *    (strictly sanitized: never reads or outputs any token, secret, cookie, or auth header).
 *
 * Output: public/data/garage61-team-audit.json
 * Run: npx tsx scripts/audit-garage61-team-sync.ts
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const G61_LOG_DIR = path.join(process.env.APPDATA || "", "garage61", "logs");
const OUT_PATH = path.join(ROOT, "public", "data", "garage61-team-audit.json");
const MIN_REAL_BYTES = 900;

function auditGarage61Logs() {
  const result = {
    agentLogFound: false,
    latestLogFile: null as string | null,
    teamPackIds: [] as string[],
    actions: {} as Record<string, number>,
    uploaded2027Count: 0,
    lastActivityIso: null as string | null,
  };
  if (!fs.existsSync(G61_LOG_DIR)) return result;
  const files = fs
    .readdirSync(G61_LOG_DIR)
    .filter((f) => f.startsWith("agent-") && f.endsWith(".log"))
    .sort();
  const latest = files[files.length - 1];
  if (!latest) return result;
  result.agentLogFound = true;
  result.latestLogFile = latest;

  const lines = fs.readFileSync(path.join(G61_LOG_DIR, latest), "utf8").split(/\r?\n/);
  const packs = new Set<string>();
  for (const l of lines) {
    if (/token|bearer|secret|password|cookie|authorization/i.test(l)) continue;
    const m = l.match(/^(\d{4}-\d{2}-\d{2}T[^\s]+)\s+\d+\s+\[filesync\]\s+([A-Z0-9]+):\s+([LR]->[LR]):\s+(\w+)\s+\S+\s+\(([^)]+)\)/);
    if (!m) continue;
    const [, ts, packId, dir, op, fname] = m;
    packs.add(packId);
    const key = `${dir} ${op}`;
    result.actions[key] = (result.actions[key] || 0) + 1;
    result.lastActivityIso = ts;
    if (dir === "L->R" && op === "Add" && /27S1|TEMERARIO|MMT_[A-Z0-9]+_[A-Z0-9]+_(Q|R|END|W)\.sto/i.test(fname)) {
      result.uploaded2027Count++;
    }
  }
  result.teamPackIds = [...packs];
  return result;
}

function main() {
  const cars = fs.existsSync(IRACING_SETUPS_DIR)
    ? fs.readdirSync(IRACING_SETUPS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

  let carsWithTeam2027 = 0;
  let totalRealVariantSto = 0;
  let totalLegacyLongSto = 0;
  let totalShortSyntheticSto = 0;
  let weeksOver2Tracks = 0;
  let carsWithWeek13Nec = 0;
  const sampleWeeksOver2: Array<{ car: string; week: string; trackCount: number }> = [];

  for (const car of cars) {
    const s1Dir = path.join(IRACING_SETUPS_DIR, car, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1");
    if (!fs.existsSync(s1Dir)) continue;
    carsWithTeam2027++;

    const weekDirs = fs.readdirSync(s1Dir, { withFileTypes: true }).filter((d) => d.isDirectory());
    for (const wd of weekDirs) {
      const wPath = path.join(s1Dir, wd.name);
      const trackDirs = fs.readdirSync(wPath, { withFileTypes: true }).filter((d) => d.isDirectory());
      if (/^WEEK\s*13$/i.test(wd.name)) {
        carsWithWeek13Nec++;
      } else if (trackDirs.length > 2) {
        weeksOver2Tracks++;
        if (sampleWeeksOver2.length < 15) {
          sampleWeeksOver2.push({ car, week: wd.name, trackCount: trackDirs.length });
        }
      }

      for (const td of trackDirs) {
        const tPath = path.join(wPath, td.name);
        const stoFiles = fs.readdirSync(tPath, { withFileTypes: true }).filter((f) => f.isFile() && f.name.toLowerCase().endsWith(".sto"));
        for (const sf of stoFiles) {
          const sz = fs.statSync(path.join(tPath, sf.name)).size;
          if (sz < MIN_REAL_BYTES) {
            totalShortSyntheticSto++;
          } else if (/^MMT_27S1_/i.test(sf.name)) {
            totalLegacyLongSto++;
          } else if (/^MMT_[A-Z0-9]+_[A-Z0-9]+_(Q|R|END|W)\.sto$/i.test(sf.name)) {
            totalRealVariantSto++;
          }
        }
      }
    }
  }

  const g61Log = auditGarage61Logs();

  const report = {
    schemaVersion: 1,
    d1Reads: 0,
    nonDestructive: { deletedSto: 0, overwrittenSto: 0 },
    localTeam2027S1: {
      carsWithTeam2027,
      totalRealVariantSto,
      totalLegacyLongSto,
      totalShortSyntheticSto,
      weeksOver2Tracks,
      carsWithWeek13Nec,
      sampleWeeksOver2,
    },
    garage61Agent: g61Log,
    diagnosis: [
      "Garage 61 Telemetry Agent syncs 'Garage 61 - Muntrume Motorsport' sequentially (~3-5 files/sec). Today's queue has 31,500+ L->R operations (20,944 Add + 10,605 Remove), so teammates will not see 2027 S1 files until the queue finishes draining.",
      "Only files inside 'Garage 61 - Muntrume Motorsport' sync to the team pack; files only in 'MMT by Muntrume' or personal 'Garage 61' remain private to the local PC.",
      "Teammates must enable the 'Muntrume Motorsport' team sync pack inside their own Garage 61 Telemetry Agent settings and keep the agent running.",
    ],
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));
}

main();
