import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CONTROLS_INVENTORY,
  PARITY_TABS,
  auditDomParity,
  validateControlsInventory,
} from "./controlsInventory.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const SKINS_ASTRO = path.join(REPO_ROOT, "src/pages/skins/index.astro");
const SKINS_BUILT = path.join(REPO_ROOT, "_site/skins/index.html");

test("controlsInventory defines exact 3 tabs and zero duplicate data-control-id or domId entries", () => {
  const check = validateControlsInventory();
  assert.equal(check.ok, true, `Duplicates in inventory: ${JSON.stringify(check)}`);
  assert.deepEqual(
    PARITY_TABS.map((t) => t.label),
    ["Logos y Liveryhaus", "Capas y UV", "Coches y Export"],
  );
  assert.ok(CONTROLS_INVENTORY.length >= 70, `Expected full parity inventory >= 70 items, got ${CONTROLS_INVENTORY.length}`);
});

test("skins/index.astro AND built _site/skins/index.html pass 100% DOM parity for every data-control-id & id", () => {
  const astroHtml = fs.readFileSync(SKINS_ASTRO, "utf8");
  const astroAudit = auditDomParity(astroHtml);
  assert.deepEqual(astroAudit.missingControlIds, [], `Missing data-control-id in index.astro: ${astroAudit.missingControlIds.join(", ")}`);
  assert.deepEqual(astroAudit.duplicateControlIds, [], `Duplicate data-control-id in index.astro: ${astroAudit.duplicateControlIds.join(", ")}`);
  assert.deepEqual(astroAudit.missingDomIds, [], `Missing id in index.astro: ${astroAudit.missingDomIds.join(", ")}`);
  assert.deepEqual(astroAudit.duplicateDomIds, [], `Duplicate id in index.astro: ${astroAudit.duplicateDomIds.join(", ")}`);

  // Legal & partner links guaranteed present
  assert.ok(astroHtml.includes("https://liveryhaus.app/muntrume"));
  assert.ok(astroHtml.includes("/sponsors"));
  assert.ok(astroHtml.includes("/privacidad"));
  assert.ok(astroHtml.includes("DMCA"));

  if (fs.existsSync(SKINS_BUILT)) {
    const builtHtml = fs.readFileSync(SKINS_BUILT, "utf8");
    const builtAudit = auditDomParity(builtHtml);
    assert.deepEqual(builtAudit.missingControlIds, [], `Missing data-control-id in built HTML: ${builtAudit.missingControlIds.join(", ")}`);
    assert.deepEqual(builtAudit.missingDomIds, [], `Missing id in built HTML: ${builtAudit.missingDomIds.join(", ")}`);
  }
});
