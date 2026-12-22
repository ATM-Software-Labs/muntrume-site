#!/usr/bin/env node
/**
 * Local CLI to scan iRacing skin template folders and consolidate templates,
 * wireframes, decals, spec maps, and metadata into a deduplicated catalog.json.
 *
 * Safe by default:
 *   - Runs in --dry-run mode unless --copy is explicitly passed.
 *   - Never writes personal C:\Users\ paths into catalog.json entries.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_OUT_DIR = "C:\\Users\\Alberto\\Descargas\\iRacing-Skins-Plantillas";
const SUPPORTED_EXT = new Set([".psd", ".tga", ".png", ".webp", ".jpg", ".jpeg", ".json"]);

export function classifyTemplateAsset(relPath) {
  const normalized = String(relPath || "").replace(/\\/g, "/");
  const lower = normalized.toLowerCase();
  const base = path.basename(lower);
  const parts = normalized.split("/").filter(Boolean);

  const carSlug = (parts.length > 1 ? parts[0] : base.replace(/\.[a-z0-9]+$/i, ""))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "unknown";

  let kind = "template";
  if (/wire|uv|guide/.test(base)) kind = "wireframe";
  else if (/decal|logo|sponsor|badge|number/.test(base)) kind = "decal";
  else if (/spec|_s\.|rough|metal/.test(base)) kind = "spec";
  else if (base.endsWith(".json") || /meta|manifest/.test(base)) kind = "meta";

  const dimMatch = base.match(/(\d{3,4})\s*[x_]\s*(\d{3,4})/i);
  const dimensions = dimMatch ? `${dimMatch[1]}x${dimMatch[2]}` : "unknown";

  return { carSlug, kind, dimensions, file: base };
}

export function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function walkAssets(dir, rootDir = dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkAssets(full, rootDir, results);
    } else if (entry.isFile() && SUPPORTED_EXT.has(path.extname(entry.name).toLowerCase())) {
      results.push({ full, rel: path.relative(rootDir, full).replace(/\\/g, "/") });
    }
  }
  return results;
}

export function buildTemplateCatalog(assets = []) {
  const seen = new Set();
  const items = [];
  let duplicatesSkipped = 0;

  for (const a of assets) {
    if (!a || !a.sha256) continue;
    if (seen.has(a.sha256)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(a.sha256);
    const meta = classifyTemplateAsset(a.rel);
    items.push({
      carSlug: meta.carSlug,
      kind: meta.kind,
      dimensions: meta.dimensions,
      relativePath: `${meta.carSlug}/${meta.kind}/${meta.file}`,
      sha256: a.sha256,
    });
  }

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    count: items.length,
    duplicatesSkipped,
    items,
  };
}

function parseArgs(argv) {
  const opts = { source: "", out: DEFAULT_OUT_DIR, dryRun: true, copy: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--copy") {
      opts.copy = true;
      opts.dryRun = false;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
      opts.copy = false;
    } else if (arg === "--source" && argv[i + 1]) {
      opts.source = argv[++i];
    } else if (arg === "--out" && argv[i + 1]) {
      opts.out = argv[++i];
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.source) {
    throw new Error("--source <carpeta> is required");
  }
  const sourceDir = path.resolve(opts.source);
  const outDir = path.resolve(opts.out);
  const found = walkAssets(sourceDir).map((f) => ({ ...f, sha256: sha256File(f.full) }));
  const catalog = buildTemplateCatalog(found);

  console.log(
    `[index-skin-templates] mode=${opts.copy ? "copy" : "dry-run"} found=${found.length} unique=${catalog.count} dupes=${catalog.duplicatesSkipped}`
  );

  if (opts.copy) {
    const seen = new Set();
    fs.mkdirSync(outDir, { recursive: true });
    for (const f of found) {
      if (seen.has(f.sha256)) continue;
      seen.add(f.sha256);
      const meta = classifyTemplateAsset(f.rel);
      const dest = path.join(outDir, meta.carSlug, meta.kind, meta.file);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(f.full, dest);
    }
    fs.writeFileSync(path.join(outDir, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
