#!/usr/bin/env node
/**
 * Local 3D .GLB Auditor & Cleaner Helper for MMT Skins Studio (skins.muntru.me)
 * Scans public/assets/models/*.glb and classifies every model as:
 *   - READY (OK)
 *   - WARNING (Revisión)
 *   - DEFECTUOSO / REEMPLAZAR
 *
 * Usage:
 *   node scripts/audit-glbs.mjs
 *   node scripts/audit-glbs.mjs --json
 */

import fs from "node:fs";
import path from "node:path";

const MODELS_DIR = path.resolve(process.cwd(), "public/assets/models");
const jsonMode = process.argv.includes("--json");

function inspectGlb(filePath) {
  const filename = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const buf = fs.readFileSync(filePath);
  if (buf.length < 20 || buf.toString("ascii", 0, 4) !== "glTF") {
    return {
      filename,
      sizeKb: Math.round(stat.size / 1024),
      status: "DEFECTUOSO / REEMPLAZAR",
      issues: ["Cabecera GLB inválida"],
    };
  }
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString("utf8"));
  const meshes = gltf.meshes || [];
  const materials = gltf.materials || [];
  const accessors = gltf.accessors || [];

  let totalVerts = 0;
  let uvValid = 0;
  let uvMissing = 0;
  let hasBody = false;
  let hasGlass = false;
  let hasWheels = false;
  let hasLights = false;
  let hasAero = false;

  const matNames = materials.map((m) => String(m.name || "").toLowerCase());
  const meshNames = meshes.map((m) => String(m.name || "").toLowerCase());
  const allIds = [...matNames, ...meshNames].join(" ");

  if (/(body_paint|paint|carpaint|livery|body|chassis|hood|door|carrozzeria)/.test(allIds)) hasBody = true;
  if (/(cockpit_glass|glass_windows|glass|window|windshield|visor)/.test(allIds)) hasGlass = true;
  if (/(wheels_tires|wheel_tire|wheel_rim|wheel|tire|tyre|rim)/.test(allIds)) hasWheels = true;
  if (/(lights_emissive|lights_front|lights_rear|light|headlight|taillight|lamp|fanali)/.test(allIds)) hasLights = true;
  if (/(wing|spoiler|carbon_aero|aero|diffuser|carbonio|splitter|carbon)/.test(allIds)) hasAero = true;

  for (const m of meshes) {
    for (const p of m.primitives || []) {
      const posAcc = accessors[p.attributes?.POSITION];
      if (posAcc) totalVerts += posAcc.count || 0;
      if (p.attributes?.TEXCOORD_0 !== undefined) uvValid++;
      else uvMissing++;
    }
  }

  const issues = [];
  if (meshes.length === 0) issues.push("Sin mallas");
  if (totalVerts < 1500) issues.push(`Muy low-poly (${totalVerts} vértices)`);
  if (!hasBody) issues.push("Sin malla de carrocería pintable etiquetada");
  if (!hasGlass) issues.push("Sin malla de cristales separada");
  if (!hasWheels) issues.push("Sin ruedas/llantas separadas");
  if (!hasAero && /(gt3|gtp|formula|lmp|f3|f4|sf23|cup)/.test(filename.toLowerCase())) {
    issues.push("Sin alerón/aero etiquetado para esta categoría");
  }
  if (uvValid === 0) issues.push("Sin coordenadas UV (TEXCOORD_0)");

  const isDefective = meshes.length === 0 || totalVerts < 1000 || !hasBody || uvValid === 0;
  const status = isDefective
    ? "DEFECTUOSO / REEMPLAZAR"
    : issues.length > 0
      ? "REVISION"
      : "OK";

  return {
    filename,
    sizeKb: Math.round(stat.size / 1024),
    meshes: meshes.length,
    verts: totalVerts,
    uvPrimitives: `${uvValid}/${uvValid + uvMissing}`,
    hasBody,
    hasGlass,
    hasWheels,
    hasLights,
    hasAero,
    status,
    issues,
  };
}

if (!fs.existsSync(MODELS_DIR)) {
  console.error("No existe:", MODELS_DIR);
  process.exit(1);
}

const files = fs
  .readdirSync(MODELS_DIR)
  .filter((f) => f.toLowerCase().endsWith(".glb"))
  .sort();

const results = files.map((f) => inspectGlb(path.join(MODELS_DIR, f)));
if (jsonMode) {
  console.log(JSON.stringify(results, null, 2));
} else {
  const ok = results.filter((r) => r.status === "OK").length;
  const rev = results.filter((r) => r.status === "REVISION").length;
  const def = results.filter((r) => r.status === "DEFECTUOSO / REEMPLAZAR").length;
  console.log(`\nMMT Skins Studio — Auditoría de ${results.length} modelos .GLB`);
  console.log(`OK: ${ok} | Revisión: ${rev} | DEFECTUOSO / REEMPLAZAR: ${def}\n`);
  for (const r of results) {
    const tag = r.status === "OK" ? "[OK]        " : r.status === "REVISION" ? "[REVISIÓN]  " : "[DEFECTUOSO]";
    console.log(
      `${tag} ${r.filename.padEnd(28)} ${String(r.sizeKb).padStart(5)}KB  verts:${String(r.verts).padStart(6)}  UV:${r.uvPrimitives.padEnd(5)} ${r.issues.length ? "-> " + r.issues.join("; ") : ""}`,
    );
  }
}
