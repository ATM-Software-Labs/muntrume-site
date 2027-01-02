#!/usr/bin/env node
/**
 * Muntrume Motorsport · iRacing Roster & Local Templates Sync CLI
 *
 * Scans your local iRacing-Skins-Plantillas folder (via --root <dir>, IRACING_SKINS_ROOT,
 * or <homedir>/Descargas/iRacing-Skins-Plantillas),
 * matches every folder/template with src/studio/iracingCars.ts (or registers custom_<slug>),
 * sets hasTemplate & hasUvGuide flags, and outputs public/assets/uv-roster.json with per-discipline
 * readiness counts ("X/Y listos") without leaking local disk paths or raw .tga/.psd files.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const HOME_ES = path.join(os.homedir(), "Descargas", "iRacing-Skins-Plantillas");
const HOME_EN = path.join(os.homedir(), "Downloads", "iRacing-Skins-Plantillas");
const DEFAULT_SCAN_ROOT = process.env.IRACING_SKINS_ROOT || (fs.existsSync(HOME_ES) ? HOME_ES : HOME_EN);
const OUT_FILE = path.join(REPO_ROOT, "public", "assets", "uv-roster.json");
const UV_ZONES_INDEX = path.join(REPO_ROOT, "public", "assets", "uv-zones", "index.json");

const ROSTER_SEEDS = [
  { carId: "ferrari_296_gt3", displayName: "Ferrari 296 GT3", discipline: "sports_car", subcategory: "GT3", popularity: 1, dynamicNumbers: true, aliases: ["ferrari296gt3"] },
  { carId: "porsche_911_cup_992_2", displayName: "Porsche 911 Cup (992.2)", discipline: "sports_car", subcategory: "Cup", popularity: 1, dynamicNumbers: true, aliases: ["porsche_992_2_cup", "porsche9922cup", "cup_992_2"] },
  { carId: "porsche_911_gt3_r", displayName: "Porsche 911 GT3 R (992)", discipline: "sports_car", subcategory: "GT3", popularity: 1, dynamicNumbers: true, aliases: ["porsche_992r_gt3", "porsche992rgt3", "porsche_911r_gt3"] },
  { carId: "mclaren_720s_gt3_evo", displayName: "McLaren 720S GT3 EVO", discipline: "sports_car", subcategory: "GT3", popularity: 1, dynamicNumbers: true, aliases: ["mclaren720sgt3", "mclaren_720s_evo_gt3"] },
  { carId: "ford_mustang_gt3", displayName: "Ford Mustang GT3", discipline: "sports_car", subcategory: "GT3", popularity: 1, dynamicNumbers: true, aliases: ["fordmustanggt3"] },
  { carId: "bmw_m4_gt3", displayName: "BMW M4 GT3", discipline: "sports_car", subcategory: "GT3", popularity: 1, dynamicNumbers: true, aliases: ["bmwm4gt3"] },
  { carId: "porsche_911_gt3_cup_992_1", displayName: "Porsche 911 GT3 Cup (992.1)", discipline: "sports_car", subcategory: "Cup", popularity: 2, dynamicNumbers: true, aliases: ["porsche_992_cup", "porsche992cup"] },
  { carId: "aston_martin_vantage_gt3_evo", displayName: "Aston Martin Vantage GT3 EVO", discipline: "sports_car", subcategory: "GT3", popularity: 2, dynamicNumbers: true, aliases: ["amvantageevogt3", "aston_martin_vantage_evo_gt3"] },
  { carId: "chevrolet_corvette_z06_gt3_r", displayName: "Chevrolet Corvette Z06 GT3.R", discipline: "sports_car", subcategory: "GT3", popularity: 2, dynamicNumbers: true, aliases: ["chevyvettez06rgt3", "chevrolet_corvette_z06_gt3r"] },
  { carId: "mercedes_amg_gt3_2020", displayName: "Mercedes-AMG GT3 (2020)", discipline: "sports_car", subcategory: "GT3", popularity: 2, dynamicNumbers: true, aliases: ["mercedesamgevogt3", "mercedes_amg_evo_gt3"] },
  { carId: "lamborghini_huracan_gt3_evo", displayName: "Lamborghini Huracán GT3 EVO", discipline: "sports_car", subcategory: "GT3", popularity: 2, dynamicNumbers: true, aliases: ["lamborghinievogt3", "lamborghini_evo_gt3"] },
  { carId: "bmw_m4_g82_gt4_evo", displayName: "BMW M4 G82 GT4 EVO", discipline: "sports_car", subcategory: "GT4", popularity: 1, dynamicNumbers: true, aliases: ["bmwm4evogt4", "bmw_m4_evo_gt4", "bmwm4gt4"] },
  { carId: "mclaren_570s_gt4", displayName: "McLaren 570S GT4", discipline: "sports_car", subcategory: "GT4", popularity: 2, dynamicNumbers: true, aliases: ["mclaren570sgt4"] },
  { carId: "porsche_718_cayman_gt4", displayName: "Porsche 718 Cayman GT4", discipline: "sports_car", subcategory: "GT4", popularity: 2, dynamicNumbers: true, aliases: ["porsche718gt4", "porsche_718_gt4"] },
  { carId: "porsche_963_gtp", displayName: "Porsche 963 GTP", discipline: "sports_car", subcategory: "GTP", popularity: 1, dynamicNumbers: true, aliases: ["porsche963gtp"] },
  { carId: "ferrari_499p", displayName: "Ferrari 499P", discipline: "sports_car", subcategory: "GTP", popularity: 1, dynamicNumbers: true, aliases: ["ferrari499p"] },
  { carId: "cadillac_v_series_r_gtp", displayName: "Cadillac V-Series.R GTP", discipline: "sports_car", subcategory: "GTP", popularity: 2, dynamicNumbers: true, aliases: ["cadillacvseriesrgtp", "cadillac_vseriesr_gtp"] },
  { carId: "bmw_m_hybrid_v8", displayName: "BMW M Hybrid V8", discipline: "sports_car", subcategory: "GTP", popularity: 2, dynamicNumbers: true, aliases: ["bmwlmdh", "bmw_m_hybrid_v8"] },
  { carId: "acura_arx_06_gtp", displayName: "Acura ARX-06 GTP", discipline: "sports_car", subcategory: "GTP", popularity: 2, dynamicNumbers: true, aliases: ["acuraarx06gtp", "acura_arx06_gtp"] },
  { carId: "aston_martin_valkyrie_gtp", displayName: "Aston Martin Valkyrie GTP", discipline: "sports_car", subcategory: "GTP", popularity: 3, dynamicNumbers: true, aliases: ["amvalkyriegtp"] },
  { carId: "formula_ir04", displayName: "FIA Fórmula 4 (iR-04)", discipline: "formula", subcategory: "F4", popularity: 1, dynamicNumbers: true, aliases: ["formulair04"] },
  { carId: "super_formula_sf23", displayName: "Super Formula SF23", discipline: "formula", subcategory: "SuperFormula", popularity: 1, dynamicNumbers: true, aliases: ["superformulasf23", "sf23", "super_formula_sf23_honda", "super_formula_sf23_toyota"] },
  { carId: "dallara_ir18", displayName: "Dallara IR-18 (IndyCar)", discipline: "formula", subcategory: "IndyCar", popularity: 1, dynamicNumbers: true, aliases: ["dallarair18", "dallara_ir18"] },
  { carId: "dallara_f3", displayName: "Dallara F3", discipline: "formula", subcategory: "F3", popularity: 2, dynamicNumbers: true, aliases: ["dallaraf3"] },
  { carId: "super_formula_lights", displayName: "Super Formula Lights 324", discipline: "formula", subcategory: "SuperFormula", popularity: 2, dynamicNumbers: true, aliases: ["superformulalights", "dallara_324"] },
  { carId: "formula_vee", displayName: "Formula Vee", discipline: "formula", subcategory: "F4", popularity: 3, dynamicNumbers: true, aliases: ["formulavee"] },
  { carId: "nascar_nextgen_mustang", displayName: "NASCAR Cup Next Gen (Ford Mustang)", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 1, dynamicNumbers: true, aliases: ["ford_mustang_nextgen", "nextgen_mustang"] },
  { carId: "nascar_nextgen_camaro", displayName: "NASCAR Cup Next Gen (Chevy Camaro)", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 1, dynamicNumbers: true, aliases: ["chevy_camaro_nextgen", "nextgen_camaro"] },
  { carId: "nascar_nextgen_camry", displayName: "NASCAR Cup Next Gen (Toyota Camry)", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 2, dynamicNumbers: true, aliases: ["toyota_camry_nextgen", "nextgen_camry"] },
  { carId: "nascar_truck_f150", displayName: "NASCAR Craftsman Truck (Ford F-150)", discipline: "oval", subcategory: "Trucks", popularity: 1, dynamicNumbers: true, aliases: ["ford_f150", "trucks_f150"] },
  { carId: "nascar_truck_silverado", displayName: "NASCAR Craftsman Truck (Silverado)", discipline: "oval", subcategory: "Trucks", popularity: 2, dynamicNumbers: true, aliases: ["chevy_silverado", "trucks_silverado"] },
  { carId: "arca_ford_mustang", displayName: "ARCA Menards Mustang", discipline: "oval", subcategory: "NASCAR_Cup", popularity: 3, dynamicNumbers: true, aliases: ["arca_ford_mustang"] },
  { carId: "dirt_late_model_pro", displayName: "Dirt Late Model (Pro / Super)", discipline: "dirt", subcategory: "Dirt", popularity: 1, dynamicNumbers: true, aliases: ["dirtlatemodel", "dirt_late_model"] },
  { carId: "dirt_sprint_410", displayName: "Dirt Sprint Car 410", discipline: "dirt", subcategory: "Dirt", popularity: 1, dynamicNumbers: true, aliases: ["dirtsprint", "dirt_sprint"] },
  { carId: "dirt_mini_stock", displayName: "Dirt Mini Stock", discipline: "dirt", subcategory: "Dirt", popularity: 2, dynamicNumbers: true, aliases: ["dirtministock", "dirt_mini_stock"] },
  { carId: "legends_ford34c_dirt", displayName: "Legends Ford '34 Coupe (Dirt)", discipline: "dirt", subcategory: "Dirt", popularity: 3, dynamicNumbers: true, aliases: ["legends_ford34c_dirt"] },
];

function compact(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function classifyDiscipline(slug) {
  if (/dirt/.test(slug)) return { discipline: "dirt", subcategory: "Dirt" };
  if (/nascar|truck|arca|nextgen|gen_6|gen4|thunderbird|taurus|lesabre|f150|silverado|camry|stock_car/.test(slug)) {
    return { discipline: "oval", subcategory: /truck|f150|silverado/.test(slug) ? "Trucks" : "NASCAR_Cup" };
  }
  if (/formula|dallara|sf23|f3|f4|ir18|dw12|indy|vee|mp4_30|skip|lotus_49|lotus_79/.test(slug)) {
    return { discipline: "formula", subcategory: /sf23|lights/.test(slug) ? "SuperFormula" : /f3/.test(slug) ? "F3" : /ir18|indy|dw12/.test(slug) ? "IndyCar" : "F4" };
  }
  const sub = /cup|challenge/.test(slug) ? "Cup" : /gt4|570s|718/.test(slug) ? "GT4" : /gtp|lmdh|499p|963|arx|valkyrie|hybrid/.test(slug) ? "GTP" : "GT3";
  return { discipline: "sports_car", subcategory: sub };
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const rootIdx = args.indexOf("--root");
  const scanRoot = rootIdx !== -1 && args[rootIdx + 1] ? args[rootIdx + 1] : DEFAULT_SCAN_ROOT;

  const rosterMap = new Map();
  for (const seed of ROSTER_SEEDS) {
    rosterMap.set(seed.carId, {
      carId: seed.carId,
      displayName: seed.displayName,
      discipline: seed.discipline,
      subcategory: seed.subcategory,
      popularity: seed.popularity,
      dynamicNumbers: seed.dynamicNumbers,
      hasTemplate: false,
      hasUvGuide: false,
      uvZonesUrl: `/assets/uv-zones/${seed.carId}.json`,
    });
  }

  const findOrRegister = (rawName) => {
    const clean = String(rawName || "")
      .replace(/\.(psd|tga|png|xcf|zip)$/i, "")
      .replace(/_cascaron$/i, "");
    const c = compact(clean);
    if (!c) return null;
    for (const seed of ROSTER_SEEDS) {
      if (compact(seed.carId) === c || seed.aliases.some((a) => compact(a) === c)) {
        return rosterMap.get(seed.carId);
      }
    }
    const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    const id = `custom_${slug}`;
    if (!rosterMap.has(id)) {
      const cls = classifyDiscipline(slug);
      rosterMap.set(id, {
        carId: id,
        displayName: slug.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()),
        discipline: cls.discipline,
        subcategory: cls.subcategory,
        popularity: 3,
        dynamicNumbers: true,
        hasTemplate: false,
        hasUvGuide: false,
        uvZonesUrl: `/assets/uv-zones/${id}.json`,
      });
    }
    return rosterMap.get(id);
  };

  if (fs.existsSync(scanRoot)) {
    const kitsDir = path.join(scanRoot, "car_3d_kits");
    if (fs.existsSync(kitsDir)) {
      for (const ent of fs.readdirSync(kitsDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const item = findOrRegister(ent.name);
        if (!item) continue;
        const files = fs.readdirSync(path.join(kitsDir, ent.name)).map((f) => f.toLowerCase());
        if (files.some((f) => f.includes("wireframe") || f.includes("shell") || f === "mask.png")) {
          item.hasUvGuide = true;
        }
        if (files.some((f) => f === "kit.json" || f.includes("car_decal") || f.includes("car_mandatory"))) {
          item.hasTemplate = true;
        }
      }
    }
    const psdDir = path.join(scanRoot, "plantillas_psd");
    if (fs.existsSync(psdDir)) {
      for (const f of fs.readdirSync(psdDir)) {
        if (!/\.(psd|xcf)$/i.test(f)) continue;
        const item = findOrRegister(f);
        if (item) item.hasTemplate = true;
      }
    }
    const shellDir = path.join(scanRoot, "plantillas_cascaron");
    if (fs.existsSync(shellDir)) {
      for (const f of fs.readdirSync(shellDir)) {
        if (!/\.png$/i.test(f)) continue;
        const item = findOrRegister(f);
        if (item) item.hasUvGuide = true;
      }
    }
  }

  // Reconcile uvZonesUrl with existing public/assets/uv-zones/index.json
  const existingUvIds = new Set();
  if (fs.existsSync(UV_ZONES_INDEX)) {
    try {
      const idx = JSON.parse(fs.readFileSync(UV_ZONES_INDEX, "utf8"));
      for (const c of idx.cars || []) existingUvIds.add(c.carId);
    } catch {
      /* ignore */
    }
  }

  const cars = Array.from(rosterMap.values())
    .map((c) => ({
      ...c,
      hasUvZonesJson: existingUvIds.has(c.carId),
      ready: c.hasTemplate || c.hasUvGuide,
    }))
    .sort((a, b) => a.discipline.localeCompare(b.discipline) || a.popularity - b.popularity || a.displayName.localeCompare(b.displayName));

  const disciplines = ["sports_car", "formula", "oval", "dirt"];
  const byDiscipline = {};
  for (const d of disciplines) {
    const sub = cars.filter((c) => c.discipline === d);
    byDiscipline[d] = {
      ready: sub.filter((c) => c.ready).length,
      total: sub.length,
    };
  }

  const outJson = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString().slice(0, 10),
    totalCars: cars.length,
    readyCars: cars.filter((c) => c.ready).length,
    byDiscipline,
    cars,
  };

  if (!dryRun) {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(OUT_FILE, JSON.stringify(outJson, null, 2) + "\n", "utf8");
  }

  console.log(`[uv:roster] ${dryRun ? "DRY-RUN" : "WRITTEN"} -> ${outJson.readyCars}/${outJson.totalCars} coches listos`);
  for (const d of disciplines) {
    console.log(`  ${d.padEnd(12)}: ${byDiscipline[d].ready}/${byDiscipline[d].total} listos`);
  }
}

main();
