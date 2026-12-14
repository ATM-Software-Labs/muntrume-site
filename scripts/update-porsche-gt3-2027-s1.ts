/**
 * Fixes Porsche 911 GT3 R (992) .sto setups for 2027 Season 1 using ONLY real native iRacing binary templates
 * (>= 1500 B, never synthetic IRSETUP\0 HTML files which iRacing cannot load).
 *
 * - Backs up any synthetic IRSETUP\0 or outdated files to _MuntrumeArchive\porsche-gt3-synthetic-irsetup-backup\
 * - Uses 26S3/26S4 Low-DF / Monza real binaries + MMT_P911_FIXED(_W).sto as valid suspension/alignment references
 * - Populates both:
 *     1. Documents\iRacing\setups\porsche992rgt3\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1\
 *     2. Documents\iRacing\setups\porsche992rgt3\MMT by Muntrume\27S1\
 *     3. public\setups\2027-s1\porsche-911-gt3-r-992\
 */
import fs from "node:fs";
import path from "node:path";
import { slugifySetup } from "../src/lib/setups-seo";

type VariantCode = "Q" | "R" | "END" | "W";

interface NativeTemplate {
  filePath: string;
  baseName: string;
  lowerPath: string;
  lowerBase: string;
  size: number;
  mtimeMs: number;
  variant: VariantCode | null;
  isRecent26: boolean;
  isFixedRef: boolean;
  isLowDf: boolean;
}

const ROOT = process.cwd();
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const PUB_DIR = path.join(ROOT, "public", "setups", "2027-s1", "porsche-911-gt3-r-992");
const PORSCHE_ROOT = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups", "porsche992rgt3");
const G61_27S1_DIR = path.join(PORSCHE_ROOT, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1");
const MMT_27S1_DIR = path.join(PORSCHE_ROOT, "MMT by Muntrume", "27S1");
const BACKUP_DIR = path.join(
  process.env.USERPROFILE || "",
  "Documents",
  "iRacing",
  "setups",
  "_MuntrumeArchive",
  "porsche-gt3-synthetic-irsetup-backup",
);

const MIN_NATIVE_BYTES = 1500;
const VARIANTS: VariantCode[] = ["Q", "R", "END", "W"];

function shortTrackCode(trackName: string): string {
  const t = trackName.toLowerCase();
  if (/monza/.test(t)) return "MNZ";
  if (/watkins/.test(t)) return "WGL";
  if (/paul\s*ricard/.test(t)) return "RIC";
  if (/road\s*america/.test(t)) return "RA";
  if (/road\s*atlanta/.test(t)) return "RATL";
  if (/motegi/.test(t)) return "MOT";
  if (/canadian\s*tire|mosport/.test(t)) return "CTMP";
  if (/sebring/.test(t)) return "SEB";
  if (/barcelona|catalunya/.test(t)) return "BAR";
  if (/daytona/.test(t)) return "DAY";
  if (/fuji/.test(t)) return "FUJ";
  if (/imola|enzo/.test(t)) return "IML";
  if (/spa/.test(t)) return "SPA";
  if (/suzuka/.test(t)) return "SUZ";
  if (/silverstone/.test(t)) return "SILV";
  if (/laguna\s*seca/.test(t)) return "LAG";
  if (/mugello/.test(t)) return "MUG";
  if (/red\s*bull\s*ring/.test(t)) return "RBR";
  if (/zandvoort/.test(t)) return "ZAN";
  if (/virginia|vir\b/.test(t)) return "VIR";
  if (/mans|sarthe/.test(t)) return "LM";
  if (/interlagos|pace/.test(t)) return "INT";
  if (/bathurst|panorama/.test(t)) return "BAT";
  if (/nurburgring|nürburgring/.test(t)) return "NUR";
  if (/hockenheim/.test(t)) return "HOC";
  if (/indianapolis/.test(t)) return "INDY";
  if (/long\s*beach/.test(t)) return "LB";
  if (/americas|cota/.test(t)) return "COTA";
  if (/hungar/.test(t)) return "HUN";
  if (/algarve|portim/.test(t)) return "ALG";
  if (/oulton/.test(t)) return "OUL";
  if (/brands/.test(t)) return "BH";
  if (/donington/.test(t)) return "DON";
  if (/mid.?ohio/.test(t)) return "MOH";
  if (/misano/.test(t)) return "MIS";
  if (/okayama/.test(t)) return "OKA";
  if (/phillip/.test(t)) return "PI";
  if (/zolder/.test(t)) return "ZOL";
  return slugifySetup(trackName).replace(/-/g, "").toUpperCase().slice(0, 6);
}

function moveOld992RToArchive(rootDir: string, bucket: string): number {
  let moved = 0;
  if (!fs.existsSync(rootDir)) return moved;
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full);
      } else if (e.isFile() && /^MMT_992R_/i.test(e.name)) {
        const rel = path.relative(rootDir, full);
        const dest = path.join(BACKUP_DIR, "renamed_992r", bucket, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try { fs.renameSync(full, dest); } catch { fs.copyFileSync(full, dest); fs.unlinkSync(full); }
        moved++;
      }
    }
  };
  walk(rootDir);
  return moved;
}

function isNativeIracingSto(filePath: string): boolean {
  try {
    const st = fs.statSync(filePath);
    if (st.size < MIN_NATIVE_BYTES) return false;
    const fd = fs.openSync(filePath, "r");
    const head = Buffer.alloc(8);
    fs.readSync(fd, head, 0, 8, 0);
    fs.closeSync(fd);
    if (head.subarray(0, 7).toString("ascii") === "IRSETUP") return false;
    return true;
  } catch {
    return false;
  }
}

function detectVariant(lowerBase: string): VariantCode | null {
  if (/(?:^|[_\-\s])(wet|w|rain)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.includes("_w.")) return "W";
  if (/(?:^|[_\-\s])(end|endu|endurance)(?:[_\-\s.]|$)/i.test(lowerBase)) return "END";
  if (/(?:^|[_\-\s])(q|qualy|qual|quali)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.includes("_q.")) return "Q";
  if (/(?:^|[_\-\s])(r|race|sprint)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.includes("_r.")) return "R";
  return null;
}

function collectNativeTemplates(): NativeTemplate[] {
  const found: NativeTemplate[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 7 || !fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (/^(2027|27S1|_MuntrumeArchive)$/i.test(e.name)) continue;
        walk(full, depth + 1);
      } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
        if (!isNativeIracingSto(full)) continue;
        const st = fs.statSync(full);
        const lowerPath = full.toLowerCase();
        const lowerBase = e.name.toLowerCase();
        found.push({
          filePath: full,
          baseName: e.name,
          lowerPath,
          lowerBase,
          size: st.size,
          mtimeMs: st.mtimeMs,
          variant: detectVariant(lowerBase),
          isRecent26: /26s[34]|_fixed/i.test(lowerPath),
          isFixedRef: /mmt_p911_fixed/i.test(lowerBase),
          isLowDf: /low.?df|low.?downforce|monza|daytona|lemans|paul.?ricard|spa/i.test(lowerPath),
        });
      }
    }
  };
  walk(PORSCHE_ROOT, 0);
  found.sort((a, b) => Number(b.isRecent26) - Number(a.isRecent26) || b.mtimeMs - a.mtimeMs);
  return found;
}

function pickNativeTemplate(templates: NativeTemplate[], trackName: string, trackShort: string, variant: VariantCode): NativeTemplate {
  const isLowDfTrack = /monza|mans|sarthe|daytona|spa|paul.?ricard|fuji|road.?america|bathurst|watkins/i.test(trackName);
  const tok = trackShort.toLowerCase();
  const fixedDry = templates.find((t) => t.lowerBase === "mmt_p911_fixed.sto");
  const fixedWet = templates.find((t) => t.lowerBase === "mmt_p911_fixed_w.sto");

  let best = (variant === "W" ? fixedWet : fixedDry) || templates[0];
  let bestScore = -999;

  for (const tpl of templates) {
    let sc = 0;
    if (tpl.isRecent26) sc += 60;
    else sc -= 40; // Avoid old 25S1/25S4 templates with outdated red camber/toe limits
    if (tpl.variant === variant) sc += 40;
    else if (variant === "Q" && tpl.variant === "R") sc += 10;
    else if (variant === "END" && tpl.variant === "R") sc += 15;
    if (tok.length >= 3 && tpl.lowerPath.includes(tok)) sc += 35;
    if (isLowDfTrack && tpl.isLowDf) sc += 25;
    if (tpl.isFixedRef) sc += 20;
    if (tpl.lowerBase.includes("_safe")) sc -= 5;
    if (sc > bestScore) {
      bestScore = sc;
      best = tpl;
    }
  }
  return best;
}

function backupIfExists(filePath: string, bucket: string, rel: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  let dest = path.join(BACKUP_DIR, bucket, rel);
  if (fs.existsSync(dest)) {
    const ext = path.extname(dest);
    dest = `${dest.slice(0, -ext.length)}_${Date.now()}${ext}`;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(filePath, dest);
  return true;
}

function main() {
  const templates = collectNativeTemplates();
  if (!templates.length) {
    throw new Error("No native iRacing binary Porsche .sto templates (>= 1500 B) found.");
  }

  const schedule = JSON.parse(fs.readFileSync(SCHEDULE_PATH, "utf8")) as {
    series: Array<{ id: string; name: string; fixed?: boolean; cars?: string[]; weeks?: Array<{ week_num: number; track_name?: string; config?: string }> }>;
  };

  const byWeek = new Map<number, Array<{ trackName: string; dirName: string; trackShort: string; prio: number }>>();
  const allTracks = new Map<string, { trackName: string; trackSlug: string; trackShort: string }>();

  for (const ser of schedule.series || []) {
    if (ser.fixed || /fixed/i.test(ser.name) || /regional/i.test(ser.id) || /regional/i.test(ser.name)) continue;
    const hasPorsche = (ser.cars || []).some((c) => /porsche\s*911\s*gt3\s*r\s*\(992\)/i.test(c));
    if (!hasPorsche) continue;
    const prio = /imsa-iracing-series/i.test(ser.id) ? 1 : /gt-sprint-series/i.test(ser.id) ? 2 : 10;
    for (const w of ser.weeks || []) {
      const tName = String(w.track_name || "").trim();
      const cfg = String(w.config || "").trim();
      if (!tName || /\b(oval|dirt|rallycross)\b/i.test(`${tName} ${cfg}`)) continue;
      const trackSlug = slugifySetup(tName);
      const trackShort = shortTrackCode(tName);
      if (!allTracks.has(trackSlug)) allTracks.set(trackSlug, { trackName: tName, trackSlug, trackShort });
      if (!Number.isFinite(w.week_num) || w.week_num < 1 || w.week_num > 12) continue;
      const dirName = tName.replace(/[<>:"/\\|?*]/g, "").trim();
      const arr = byWeek.get(w.week_num) || [];
      arr.push({ trackName: tName, dirName, trackShort, prio });
      byWeek.set(w.week_num, arr);
    }
  }

  let backedUp = 0;
  let localWritten = 0;
  let publicWritten = 0;
  const archivedOld992R =
    moveOld992RToArchive(G61_27S1_DIR, "G61_Team") +
    moveOld992RToArchive(MMT_27S1_DIR, "MMT_by_Muntrume");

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
        const tpl = pickNativeTemplate(templates, item.trackName, item.trackShort, variant);
        const fileName = `MMT_P911_${item.trackShort}_${variant}.sto`;
        const rel = path.join(weekLabel, item.dirName, fileName);

        for (const [bucket, root] of [["G61_Team", G61_27S1_DIR], ["MMT_by_Muntrume", MMT_27S1_DIR]] as const) {
          const target = path.join(root, rel);
          if (backupIfExists(target, bucket, rel)) backedUp++;
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.copyFileSync(tpl.filePath, target);
          localWritten++;
        }
      }
    }
  }

  if (fs.existsSync(PUB_DIR)) {
    for (const f of fs.readdirSync(PUB_DIR)) {
      if (!f.toLowerCase().endsWith(".sto")) continue;
      const trackSlug = f.replace(/\.sto$/i, "");
      const trackInfo = allTracks.get(trackSlug);
      const trackName = trackInfo?.trackName || trackSlug.replace(/-/g, " ");
      const trackShort = trackInfo?.trackShort || trackSlug.replace(/-/g, "").toUpperCase().slice(0, 12);
      const tpl = pickNativeTemplate(templates, trackName, trackShort, "R");
      fs.copyFileSync(tpl.filePath, path.join(PUB_DIR, f));
      publicWritten++;
    }
  }

  console.log(JSON.stringify({ nativeTemplatesFound: templates.length, archivedOld992R, backedUp, localWritten, publicWritten }, null, 2));
}

main();
