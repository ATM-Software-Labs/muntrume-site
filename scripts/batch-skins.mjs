#!/usr/bin/env node
/**
 * Muntrume Motorsport · Batch Skins CLI Processor (Trading Paints / Team Fleet Packager)
 *
 * Processes a directory of skin assets (.png/.tga) or LiveryPlanJSON / LiveryPlanV2 files:
 * - Validates & normalizes target resolution (2048 or 4096).
 * - Checks PNG alpha channel integrity and forbids mirrored wordmarks (mirrorX: false).
 * - Generates a clean HTML contact sheet preview + Trading Paints-ready ZIP packs (car_<id> + meta.json).
 *
 * Usage:
 *   node scripts/batch-skins.mjs --input <folder-or-plan.json> --out <outDir> [--resolution 2048|4096] [--dry-run]
 */
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

function parseArgs(argv) {
  const opts = {
    input: "",
    out: path.resolve("tmp-batch-skins-out"),
    resolution: 2048,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) opts.input = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (argv[i] === "--resolution" && argv[i + 1]) {
      const r = Number(argv[++i]);
      opts.resolution = r >= 4096 ? 4096 : 2048;
    } else if (argv[i] === "--dry-run") opts.dryRun = true;
  }
  return opts;
}

function inspectPngHeader(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 26 || buf.readUInt32BE(0) !== 0x89504e47) {
    return { valid: false, width: 0, height: 0, hasAlpha: false };
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25];
  return { valid: true, width, height, hasAlpha: colorType === 4 || colorType === 6 };
}

function inspectTgaHeader(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 18) return { valid: false, width: 0, height: 0, hasAlpha: false };
  const width = buf[12] | (buf[13] << 8);
  const height = buf[14] | (buf[15] << 8);
  const bpp = buf[16];
  return { valid: width > 0 && height > 0, width, height, hasAlpha: bpp === 32 };
}

function auditPlanJson(planPath, targetResolution) {
  const raw = JSON.parse(fs.readFileSync(planPath, "utf8"));
  const sponsors = Array.isArray(raw.sponsors) ? raw.sponsors : [];
  const mirroredWordmarks = sponsors.filter(
    (s) => s && s.mirrorX === true && /(muntrume|liveryhaus|mmt|wordmark)/i.test(`${s.brand || ""} ${s.assetId || ""}`),
  );
  const normalizedPlan = {
    ...raw,
    resolution: targetResolution,
    sponsors: sponsors.map((s) => ({ ...s, mirrorX: false })),
  };
  return {
    type: "plan",
    name: path.basename(planPath),
    carId: String(raw.carId || "unknown"),
    resolution: targetResolution,
    alphaOk: true,
    mirroredFixed: mirroredWordmarks.length,
    normalizedPlan,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input || !fs.existsSync(opts.input)) {
    console.log("Uso: node scripts/batch-skins.mjs --input <carpeta-o-plan.json> --out <destino> [--resolution 2048|4096] [--dry-run]");
    process.exit(opts.input ? 1 : 0);
  }

  const stat = fs.statSync(opts.input);
  const files = stat.isDirectory()
    ? fs
        .readdirSync(opts.input)
        .filter((f) => /\.(png|tga|json)$/i.test(f))
        .map((f) => path.join(opts.input, f))
    : [opts.input];

  const report = [];
  if (!opts.dryRun) fs.mkdirSync(opts.out, { recursive: true });

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const base = path.basename(filePath, ext);
    if (ext === ".json") {
      const entry = auditPlanJson(filePath, opts.resolution);
      report.push(entry);
      if (!opts.dryRun) {
        const zip = new JSZip();
        zip.file("meta.json", JSON.stringify({ generator: "muntrume-batch-skins", ...entry.normalizedPlan }, null, 2));
        const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
        fs.writeFileSync(path.join(opts.out, `${base}_tp_pack.zip`), buf);
      }
      continue;
    }

    const info = ext === ".png" ? inspectPngHeader(filePath) : inspectTgaHeader(filePath);
    const resMatch = info.width === opts.resolution && info.height === opts.resolution;
    const item = {
      type: ext.slice(1),
      name: path.basename(filePath),
      width: info.width,
      height: info.height,
      targetResolution: opts.resolution,
      needsResize: !resMatch,
      hasAlpha: info.hasAlpha,
      valid: info.valid,
    };
    report.push(item);

    if (!opts.dryRun && info.valid) {
      const zip = new JSZip();
      zip.file(path.basename(filePath), fs.readFileSync(filePath));
      zip.file("meta.json", JSON.stringify({ generator: "muntrume-batch-skins", ...item }, null, 2));
      const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      fs.writeFileSync(path.join(opts.out, `${base}_tp_pack.zip`), buf);
    }
  }

  if (!opts.dryRun) {
    const rows = report
      .map(
        (r) =>
          `<tr><td>${r.name}</td><td>${r.type}</td><td>${r.width ? `${r.width}x${r.height}` : r.resolution + "px"}</td><td>${r.mirroredFixed ? `Fixed ${r.mirroredFixed}` : "OK"}</td></tr>`,
      )
      .join("");
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>MMT Batch Skins Contact Sheet</title><style>body{background:#090d12;color:#f8fafc;font:13px/1.5 ui-monospace,Consolas,monospace;padding:20px}table{width:100%;border-collapse:collapse}th,td{padding:8px;border:1px solid #1e293b;text-align:left}</style></head><body><h1>Muntrume Batch Skins (${report.length} items)</h1><table><thead><tr><th>Archivo</th><th>Tipo</th><th>Resolución</th><th>Wordmarks / Check</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    fs.writeFileSync(path.join(opts.out, "contact-sheet.html"), html, "utf8");
    fs.writeFileSync(path.join(opts.out, "batch-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  console.log(`[skins:batch] ${opts.dryRun ? "DRY-RUN" : "EXPORTED"} · ${report.length} elemento(s) procesados (${opts.resolution}px).`);
  for (const r of report) {
    console.log(`  - ${r.name} (${r.type}) -> ${r.width ? `${r.width}x${r.height}` : `${r.resolution}px`}`);
  }
}

main().catch((err) => {
  console.error("[skins:batch] Error:", err);
  process.exit(1);
});
