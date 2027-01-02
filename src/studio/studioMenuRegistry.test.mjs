import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  STUDIO_BRAND_LOGOS,
  STUDIO_IMSA_CATALOG,
  STUDIO_MENU_ITEMS,
  STUDIO_MMT_BRAND_KIT,
  STUDIO_QUICK_ACTIONS,
  STUDIO_TABS,
  searchStudioMenu,
  validateMenuRegistry,
} from "./studioMenuRegistry.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const SKINS_ASTRO = path.join(REPO_ROOT, "src/pages/skins/index.astro");
const SKINS_BUILT = path.join(REPO_ROOT, "_site/skins/index.html");

function countIdOccurrences(html, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\bid=["']${escaped}["']`, "g");
  return (html.match(re) || []).length;
}

test("studioMenuRegistry has zero duplicate IDs or DOM IDs and defines exact 4 tabs + 5 quick actions", () => {
  const check = validateMenuRegistry();
  assert.equal(check.ok, true, `Duplicates found: ${JSON.stringify(check)}`);

  assert.deepEqual(
    STUDIO_TABS.map((t) => t.label),
    ["Marca y Slots", "Capa y UV", "Coches y Local", "Exportar"],
  );
  assert.deepEqual(
    STUDIO_QUICK_ACTIONS.map((a) => a.label),
    ["Vaciar insignias (1 clic)", "Undo", "Redo", "Reubicar libre", "Auto-fix UV"],
  );
});

test("IMSA & Series catalog, MMT Brand Kit, and Brand Logos contain every mandatory asset", () => {
  const imsaNames = STUDIO_IMSA_CATALOG.map((x) => x.name.toLowerCase());
  for (const needle of [
    "imsa (claro)",
    "imsa (oscuro / esmeralda)",
    "imsa gtd pro",
    "imsa gtd",
    "imsa gtp",
    "iracing oficial (morro)",
    "iracing",
    "trading paints",
    "gt3",
    "gtwc",
    "fia wec",
    "gt4",
    "lmp2",
    "tcr",
    "nascar",
    "formula",
  ]) {
    assert.ok(imsaNames.some((n) => n.includes(needle)), `Missing mandatory IMSA/Series item: ${needle}`);
  }

  const mmtNames = STUDIO_MMT_BRAND_KIT.map((x) => x.name.toLowerCase());
  for (const needle of [
    "escudo mmt oficial",
    "muntrume blanco",
    "muntrume oscuro",
    "monograma blanco",
    "monograma mtm",
    "badge telemetría mmt",
    "atm software labs",
    "etoro",
  ]) {
    assert.ok(mmtNames.some((n) => n.includes(needle)), `Missing mandatory MMT Brand Kit item: ${needle}`);
  }

  const brandNames = STUDIO_BRAND_LOGOS.map((x) => x.name.toLowerCase());
  for (const needle of [
    "bmw m",
    "mustang gt3",
    "ferrari",
    "porsche",
    "mercedes-amg",
    "audi",
    "lamborghini",
    "temerario",
    "mclaren",
    "aston martin",
    "corvette z06 gt3.r",
    "acura",
    "cadillac",
    "dallara",
    "ligier",
    "honda",
    "hyundai n",
    "mazda",
    "toyota gazoo",
    "super formula",
    "ray",
  ]) {
    assert.ok(brandNames.some((n) => n.includes(needle)), `Missing mandatory Brand logo: ${needle}`);
  }
});

test("skins/index.astro DOM contains EVERY registered button/control exactly once (0 missing, 0 duplicate IDs)", () => {
  const astroSource = fs.readFileSync(SKINS_ASTRO, "utf8");
  const missing = [];
  const duplicated = [];

  for (const item of STUDIO_MENU_ITEMS) {
    if (!item.requiredInDom) continue;
    const count = countIdOccurrences(astroSource, item.domId);
    if (count === 0) missing.push(`${item.id} (#${item.domId})`);
    if (count > 1) duplicated.push(`${item.id} (#${item.domId} x${count})`);
  }

  assert.deepEqual(missing, [], `Missing DOM elements in skins/index.astro: ${missing.join(", ")}`);
  assert.deepEqual(duplicated, [], `Duplicate DOM IDs in skins/index.astro: ${duplicated.join(", ")}`);

  // Legal & partner links mandatory in DOM
  assert.ok(astroSource.includes("https://liveryhaus.app/muntrume"), "Missing liveryhaus.app/muntrume link");
  assert.ok(astroSource.includes("/sponsors"), "Missing /sponsors link");
  assert.ok(astroSource.includes("/privacidad"), "Missing RGPD /privacidad link");
  assert.ok(astroSource.includes("DMCA"), "Missing DMCA link");

  // Also check built _site/skins/index.html if present
  if (fs.existsSync(SKINS_BUILT)) {
    const builtHtml = fs.readFileSync(SKINS_BUILT, "utf8");
    const builtMissing = STUDIO_MENU_ITEMS.filter((i) => i.requiredInDom && countIdOccurrences(builtHtml, i.domId) === 0).map((i) => i.domId);
    assert.deepEqual(builtMissing, [], `Missing DOM elements in built _site/skins/index.html: ${builtMissing.join(", ")}`);
  }
});

test("searchStudioMenu filters logos, sponsors, cars, layers and quick actions in real time", () => {
  const resAction = searchStudioMenu("auto-fix");
  assert.ok(resAction.some((r) => r.domId === "skQuickAutoFixUvBtn"), "Should find Auto-fix UV quick action");

  const resCar = searchStudioMenu("992.2", {
    cars: [
      { carId: "porsche_911_cup_992_2", displayName: "Porsche 911 Cup (992.2)", subcategory: "Cup", discipline: "sports_car" },
      { carId: "ferrari_296_gt3", displayName: "Ferrari 296 GT3", subcategory: "GT3", discipline: "sports_car" },
    ],
  });
  assert.ok(resCar.some((r) => r.kind === "car" && r.carId === "porsche_911_cup_992_2"));

  const resAsset = searchStudioMenu("etoro", {
    assets: STUDIO_MMT_BRAND_KIT.map((a) => ({ id: a.id, name: a.name, group: a.group, source: a.source })),
  });
  assert.ok(resAsset.some((r) => r.kind === "asset" && r.assetId === "mmt-etoro"));

  const resLayer = searchStudioMenu("liveryhaus", {
    layers: [{ id: "layer-1", name: "Liveryhaus White", kind: "sponsor", slot: "sides_lr" }],
  });
  assert.ok(resLayer.some((r) => r.kind === "layer" && r.layerId === "layer-1"));
});
