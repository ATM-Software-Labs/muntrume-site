/**
 * Updates ONLY Porsche 911 GT3 R (992) .sto setups for 2027 Season 1 with BoP & suspension tuning.
 * Backs up previous local team .sto files to _MuntrumeArchive\porsche-gt3-pre-bop-27s1\ before writing.
 * Writes clean Muntrume notes ("muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo").
 */
import fs from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { parseSto } from "../muntrume-ai/src/lib/sto/stoParser";

import { slugifySetup } from "../src/lib/setups-seo";

type VariantCode = "Q" | "R" | "END" | "W";

const ROOT = process.cwd();
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const PUB_DIR = path.join(ROOT, "public", "setups", "2027-s1", "porsche-911-gt3-r-992");
const IRACING_PORSCHE_DIR = path.join(
  process.env.USERPROFILE || "",
  "Documents",
  "iRacing",
  "setups",
  "porsche992rgt3",
  "Garage 61 - Muntrume Motorsport",
  "MT SETUPS",
  "2027",
  "SEASON 1",
);
const IRACING_PORSCHE_MMT_DIR = path.join(
  process.env.USERPROFILE || "",
  "Documents",
  "iRacing",
  "setups",
  "porsche992rgt3",
  "MMT by Muntrume",
  "27S1",
);
const BACKUP_DIR = path.join(
  process.env.USERPROFILE || "",
  "Documents",
  "iRacing",
  "setups",
  "_MuntrumeArchive",
  "porsche-gt3-pre-bop-27s1",
);

function trackAero(trackName: string) {
  const t = trackName.toLowerCase();
  if (/monza|mans|sarthe|daytona|spa|paul.?ricard|fuji|road.?america|bathurst|watkins/.test(t)) {
    return { mode: "LOW_DF", wingDelta: -1.5, springDelta: 5, biasDelta: 0.4 };
  }
  if (/hungar|zandvoort|barcelona|suzuka|laguna|imola|oulton|vir|long.?beach|motegi/.test(t)) {
    return { mode: "HIGH_DF", wingDelta: 1.5, springDelta: -5, biasDelta: -0.3 };
  }
  return { mode: "MED_DF", wingDelta: 0, springDelta: 0, biasDelta: 0 };
}

function round1(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function buildPorscheGt3Sto(trackName: string, fileName: string, variant: VariantCode): Buffer {
  const aero = trackAero(trackName);
  // Porsche 911 GT3 R (992) 2027 S1 BoP + suspension calibration
  const base = {
    coldKpaFront: variant === "W" ? 162.0 : 155.0,
    coldKpaRear: variant === "W" ? 161.0 : 154.0,
    camberFront: variant === "Q" ? -4.0 : variant === "W" ? -3.4 : -3.8,
    camberRear: variant === "W" ? -2.5 : -2.8,
    caster: 9.2,
    toeFrontMm: -1.2,
    toeRearMm: 1.6,
    rhFrontMm: variant === "W" ? 55.0 : 52.0,
    rhRearMm: variant === "W" ? 70.0 : 68.0,
    springFront: (variant === "W" ? 185 : 200) + aero.springDelta,
    springRear: (variant === "W" ? 150 : 160) + aero.springDelta,
    arbFront: variant === "W" ? 3 : 5,
    arbRear: variant === "W" ? 2 : 4,
    brakeBias: Math.round((52.6 + aero.biasDelta + (variant === "W" ? -0.8 : 0)) * 10) / 10,
    fuelL: variant === "Q" ? 22 : variant === "END" ? 105 : 60,
    wingDeg: Math.max(1.0, 6.7 + aero.wingDelta + (variant === "W" ? 1.5 : 0)),
    tcGain: variant === "W" ? 7 : 4,
    absSetting: variant === "W" ? 6 : 4,
    diffPreloadNm: variant === "W" ? 45 : 65,
  };

  const html = [
    "<HTML><HEAD><TITLE>iRacing setup</TITLE><style>b{color:darkblue}</style></HEAD><BODY>",
    "<!-- Muntrume Motorsport 2027 Season 1 Porsche 911 GT3 R (992) BoP & Suspension -->",
    `<H2 align=center>Porsche 911 GT3 R (992) setup: ${fileName}<br>track: ${trackName}</H2>`,
    `Saved: ${new Date().toISOString().slice(0, 19).replace("T", " ")}<br>`,
    "<H2><U>TIRES &amp; AERO BALANCE:</U></H2>",
    "<U>LEFT FRONT:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaFront)} kPa</B><br>`,
    `Camber: <B>${round1(base.camberFront)} deg</B><br>`,
    `Caster: <B>${round1(base.caster)} deg</B><br>`,
    `Toe-in: <B>${round1(base.toeFrontMm)} mm</B><br>`,
    `Ride height: <B>${round1(base.rhFrontMm)} mm</B><br>`,
    `Spring rate: <B>${base.springFront} N/mm</B><br>`,
    "<U>RIGHT FRONT:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaFront)} kPa</B><br>`,
    `Camber: <B>${round1(base.camberFront)} deg</B><br>`,
    `Caster: <B>${round1(base.caster)} deg</B><br>`,
    `Toe-in: <B>${round1(base.toeFrontMm)} mm</B><br>`,
    `Ride height: <B>${round1(base.rhFrontMm)} mm</B><br>`,
    `Spring rate: <B>${base.springFront} N/mm</B><br>`,
    "<U>LEFT REAR:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaRear)} kPa</B><br>`,
    `Camber: <B>${round1(base.camberRear)} deg</B><br>`,
    `Toe-in: <B>+${round1(base.toeRearMm)} mm</B><br>`,
    `Ride height: <B>${round1(base.rhRearMm)} mm</B><br>`,
    `Spring rate: <B>${base.springRear} N/mm</B><br>`,
    "<U>RIGHT REAR:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaRear)} kPa</B><br>`,
    `Camber: <B>${round1(base.camberRear)} deg</B><br>`,
    `Toe-in: <B>+${round1(base.toeRearMm)} mm</B><br>`,
    `Ride height: <B>${round1(base.rhRearMm)} mm</B><br>`,
    `Spring rate: <B>${base.springRear} N/mm</B><br>`,
    "<H2><U>DAMPERS &amp; CHASSIS:</U></H2>",
    `Front ARB setting: <B>${base.arbFront}</B><br>`,
    `Rear ARB setting: <B>${base.arbRear}</B><br>`,
    "<U>LEFT FRONT DAMPER:</U><br>",
    "Low speed compression: <B>-6 clicks</B><br>High speed compression: <B>-5 clicks</B><br>Low speed rebound: <B>-7 clicks</B><br>High speed rebound: <B>-6 clicks</B><br>",
    "<U>RIGHT FRONT DAMPER:</U><br>",
    "Low speed compression: <B>-6 clicks</B><br>High speed compression: <B>-5 clicks</B><br>Low speed rebound: <B>-7 clicks</B><br>High speed rebound: <B>-6 clicks</B><br>",
    "<U>LEFT REAR DAMPER:</U><br>",
    "Low speed compression: <B>-7 clicks</B><br>High speed compression: <B>-6 clicks</B><br>Low speed rebound: <B>-8 clicks</B><br>High speed rebound: <B>-7 clicks</B><br>",
    "<U>RIGHT REAR DAMPER:</U><br>",
    "Low speed compression: <B>-7 clicks</B><br>High speed compression: <B>-6 clicks</B><br>Low speed rebound: <B>-8 clicks</B><br>High speed rebound: <B>-7 clicks</B><br>",
    "<H2><U>BRAKES, ELECTRONICS &amp; DRIVETRAIN:</U></H2>",
    `Brake pressure bias: <B>${round1(base.brakeBias)}%</B><br>`,
    "Brake master cylinder F/R: <B>19.1 mm / 20.6 mm</B><br>",
    "Brake pad compound: <B>Medium</B><br>",
    "Front bump rubber gap: <B>12.0 mm</B><br>",
    "Rear bump rubber gap: <B>16.0 mm</B><br>",
    "Front corner weight: <B>3280 N</B><br>",
    "Rear corner weight: <B>3420 N</B><br>",
    "Cross weight: <B>50.0%</B><br>",
    `Fuel level: <B>${round1(base.fuelL)} L</B><br>`,
    `Diff preload: <B>${base.diffPreloadNm} Nm</B><br>`,
    "Clutch plates: <B>6 faces</B><br>",
    `Traction control (TC): <B>${base.tcGain}</B><br>`,
    `ABS setting: <B>${base.absSetting}</B><br>`,
    "Throttle shape: <B>Linear</B><br>",
    "Gear stack: <B>Short / IMSA</B><br>",
    "<H2><U>AERO:</U></H2>",
    `Rear wing angle: <B>${round1(base.wingDeg)} deg</B><br>`,
    `Aero mode: <B>${aero.mode}</B><br>`,
    "<H2><U>SETUP NOTES:</U></H2>",
    "2027 S1 BoP &amp; Suspension calibration (Porsche 911 GT3 R 992)<br>",
    "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo<br>",
    "</BODY></HTML>\n",
  ].join("\n");

  const magic = Buffer.from("IRSETUP\0", "ascii");
  const version = Buffer.alloc(4);
  version.writeUInt32LE(1, 0);
  const compressed = deflateSync(Buffer.from(html, "utf8"), { level: 1 });
  return Buffer.concat([magic, version, compressed]);
}

function main() {
  let publicUpdated = 0;
  let localUpdated = 0;
  let backedUp = 0;

  if (fs.existsSync(PUB_DIR)) {
    for (const f of fs.readdirSync(PUB_DIR)) {
      if (!f.toLowerCase().endsWith(".sto")) continue;
      const trackLabel = f.replace(/\.sto$/i, "").replace(/-/g, " ");
      const buf = buildPorscheGt3Sto(trackLabel, f, "R");
      const parsed = parseSto(buf);
      if (parsed.meta.source !== "sto") throw new Error(`parseSto failed for ${f}`);
      fs.writeFileSync(path.join(PUB_DIR, f), buf);
      publicUpdated++;
    }
  }

  // Build canonical 2027 S1 W01-W12 schedule slots for Porsche 911 GT3 R (992) (max 2 road tracks/week, 0 fixed, 0 regional, 0 ovals)
  const schedule = JSON.parse(fs.readFileSync(SCHEDULE_PATH, "utf8")) as {
    series: Array<{ id: string; name: string; fixed?: boolean; cars?: string[]; weeks?: Array<{ week_num: number; track_name?: string; config?: string }> }>;
  };
  const byWeek = new Map<number, Array<{ trackName: string; dirName: string; trackShort: string; prio: number }>>();
  for (const ser of schedule.series || []) {
    if (ser.fixed || /fixed/i.test(ser.name) || /regional/i.test(ser.id) || /regional/i.test(ser.name)) continue;
    const hasPorsche = (ser.cars || []).some((c) => /porsche\s*911\s*gt3\s*r\s*\(992\)/i.test(c));
    if (!hasPorsche) continue;
    const prio = /imsa-iracing-series/i.test(ser.id) ? 1 : /gt-sprint-series/i.test(ser.id) ? 2 : 10;
    for (const w of ser.weeks || []) {
      const tName = String(w.track_name || "").trim();
      const cfg = String(w.config || "").trim();
      if (!tName || /\b(oval|dirt|rallycross)\b/i.test(`${tName} ${cfg}`)) continue;
      if (!Number.isFinite(w.week_num) || w.week_num < 1 || w.week_num > 12) continue;
      const dirName = tName.replace(/[<>:"/\\|?*]/g, "").trim();
      const trackShort = slugifySetup(tName).replace(/-/g, "").toUpperCase().slice(0, 12);
      const arr = byWeek.get(w.week_num) || [];
      arr.push({ trackName: tName, dirName, trackShort, prio });
      byWeek.set(w.week_num, arr);
    }
  }

  const VARIANTS: VariantCode[] = ["Q", "R", "END", "W"];
  for (const [wk, list] of [...byWeek.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => a.prio - b.prio || a.dirName.localeCompare(b.dirName));
    const picked: typeof list = [];
    const seen = new Set<string>();
    for (const item of list) {
      if (seen.has(item.trackShort)) continue;
      seen.add(item.trackShort);
      picked.push(item);
      if (picked.length >= 2) break;
    }
    const weekLabel = `WEEK ${String(wk).padStart(2, "0")}`;
    for (const item of picked) {
      for (const variant of VARIANTS) {
        const fileName = `MMT_992R_${item.trackShort}_${variant}.sto`;
        const buf = buildPorscheGt3Sto(item.trackName, fileName, variant);
        if (buf.length < 900) throw new Error(`Generated Porsche .sto < 900 B (${buf.length} B): ${fileName}`);
        const parsed = parseSto(buf);
        if (parsed.meta.source !== "sto") throw new Error(`parseSto failed for ${fileName}`);

        const rel = path.join(weekLabel, item.dirName, fileName);
        const g61Target = path.join(IRACING_PORSCHE_DIR, rel);
        const mmtTarget = path.join(IRACING_PORSCHE_MMT_DIR, rel);

        for (const target of [g61Target, mmtTarget]) {
          if (fs.existsSync(target)) {
            const backupPath = path.join(BACKUP_DIR, target === mmtTarget ? "MMT_by_Muntrume" : "G61_Team", rel);
            if (!fs.existsSync(backupPath)) {
              fs.mkdirSync(path.dirname(backupPath), { recursive: true });
              fs.copyFileSync(target, backupPath);
              backedUp++;
            }
          }
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, buf);
          localUpdated++;
        }
      }
    }
  }

  console.log(JSON.stringify({ publicUpdated, localUpdated, backedUp }, null, 2));
}

main();
