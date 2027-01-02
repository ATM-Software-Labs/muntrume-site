import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_PAINT_BASE,
  PAINT_BASE_LAYER_ID,
  StudioLayersStore,
  ensurePaintBaseLayer,
} from "./layersStore.ts";
import {
  clearStudioStateInIndexedDb,
  loadStudioStateFromIndexedDb,
  saveStudioStateToIndexedDb,
} from "./layersDb.ts";
import { isTextOrWordmarkAsset } from "../lib/skins/sponsor-zip-core.mjs";

function makeDecal(id, name, slot, x = 0, y = 0) {
  return {
    id,
    name,
    kind: "sponsor",
    slot,
    blendMode: "source-over",
    opacity: 1,
    transform: { x, y, scaleX: 0.9, scaleY: 0.9, rotation: 0, mirrorX: false },
    visible: true,
    locked: false,
    src: "/assets/brand/muntrume-racing-wordmark-light.svg",
    mirrorSymmetry: slot === "sides_lr",
    flipText: false,
    tintColor: null,
    sourceTag: "mmt",
  };
}

test("paint_base is always accessible at zIndex 0 and survives CLEAR_SPONSORS / REMOVE_LAYER", () => {
  const store = new StudioLayersStore(ensurePaintBaseLayer([]));
  assert.equal(store.getState().present[0].id, PAINT_BASE_LAYER_ID);
  assert.equal(store.getState().present[0].zIndex, 0);

  // Update paint_base Primary, Secondary, Accent, Finish
  store.dispatch({
    type: "SET_PAINT_BASE",
    patch: { primary: "#d40000", secondary: "#111827", accent: "#00e699", finish: "matte" },
  });
  const pb = store.getState().present[0];
  assert.equal(pb.paintConfig?.primary, "#d40000");
  assert.equal(pb.paintConfig?.finish, "matte");
  assert.equal(pb.fillColor, "#d40000");

  // Cannot be accidentally deleted
  store.dispatch({ type: "REMOVE_LAYER", id: PAINT_BASE_LAYER_ID });
  assert.equal(store.getState().present[0].id, PAINT_BASE_LAYER_ID);

  // Survives CLEAR_SPONSORS
  store.dispatch({ type: "ADD_LAYER", layer: makeDecal("d1", "MUNTRUME", "sides_lr") });
  store.dispatch({ type: "CLEAR_SPONSORS" });
  assert.equal(store.getState().present.length, 1);
  assert.equal(store.getState().present[0].id, PAINT_BASE_LAYER_ID);
});

test("imported_base switches cleanly between paint_plus_decals (multiply), imported_only and ghost_30", () => {
  const store = new StudioLayersStore(ensurePaintBaseLayer([]));
  const imported = {
    id: "imported_base_1",
    name: "imported_base (car.png)",
    kind: "base",
    slot: null,
    blendMode: "multiply",
    opacity: 1,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
    visible: true,
    locked: false,
    src: "data:image/png;base64,AAAA",
    importedBaseMode: "paint_plus_decals",
    sourceTag: "imported",
  };
  store.dispatch({ type: "ADD_LAYER", layer: imported });
  assert.equal(store.getState().present[0].id, PAINT_BASE_LAYER_ID);
  assert.equal(store.getState().present[1].id, "imported_base_1");
  assert.equal(store.getState().present[1].blendMode, "multiply");

  store.dispatch({ type: "SET_IMPORTED_BASE_MODE", mode: "imported_only" });
  assert.equal(store.getState().present[1].blendMode, "source-over");
  assert.equal(store.getState().present[1].opacity, 1);

  store.dispatch({ type: "SET_IMPORTED_BASE_MODE", mode: "ghost_30" });
  assert.equal(store.getState().present[1].ghostReference, true);
  assert.equal(store.getState().present[1].opacity, 0.3);

  store.dispatch({ type: "SET_IMPORTED_BASE_MODE", mode: "paint_plus_decals" });
  assert.equal(store.getState().present[1].ghostReference, false);
  assert.equal(store.getState().present[1].blendMode, "multiply");
});

test("decals keep mirrorSymmetry separate from flipText, support tintColor, zIndex Bring/Send and IndexedDB persistence", async () => {
  await clearStudioStateInIndexedDb("porsche_911_cup_992_2");
  const store = new StudioLayersStore(ensurePaintBaseLayer([]));
  const d1 = makeDecal("decal-1", "MUNTRUME Wordmark", "sides_lr", 0.02, 0.04);
  const d2 = makeDecal("decal-2", "Liveryhaus Banner", "rear_wing", 0, 0);

  store.dispatch({ type: "ADD_LAYER", layer: d1 });
  store.dispatch({ type: "ADD_LAYER", layer: d2 });

  // Wordmark protection separates L/R car symmetry from flipText
  assert.equal(isTextOrWordmarkAsset(d1.name), true);
  assert.equal(store.getState().present.find((l) => l.id === "decal-1")?.mirrorSymmetry, true);
  assert.equal(store.getState().present.find((l) => l.id === "decal-1")?.flipText, false);

  // Color/Tint + silent drag update + single history commit
  const beforeDrag = store.getState().present;
  store.dispatch({
    type: "UPDATE_LAYER_SILENT",
    id: "decal-1",
    patch: { tintColor: "#00e699", transform: { ...d1.transform, x: 0.125, y: -0.065 } },
  });
  store.dispatch({ type: "COMMIT_HISTORY_SNAPSHOT", previousLayers: beforeDrag });

  // Traer al frente & Enviar atrás preserve paint_base at zIndex 0
  store.dispatch({ type: "BRING_TO_FRONT", id: "decal-1" });
  assert.equal(store.getState().present.find((l) => l.id === "decal-1")?.zIndex, 2);
  store.dispatch({ type: "SEND_TO_BACK", id: "decal-1" });
  assert.equal(store.getState().present[0].id, PAINT_BASE_LAYER_ID);
  assert.equal(store.getState().present.find((l) => l.id === "decal-1")?.zIndex, 1);

  // Persist (x, y, zIndex) to IndexedDB store and reload intact
  await saveStudioStateToIndexedDb({
    carId: "porsche_911_cup_992_2",
    updatedAt: new Date().toISOString(),
    activeLayerId: "decal-1",
    paintBase: { ...DEFAULT_PAINT_BASE, primary: "#d40000" },
    importedBaseMode: "paint_plus_decals",
    layers: store.getState().present,
  });

  const reloaded = await loadStudioStateFromIndexedDb("porsche_911_cup_992_2");
  assert.ok(reloaded);
  assert.equal(reloaded.paintBase.primary, "#d40000");
  const savedDecal = reloaded.layers.find((l) => l.id === "decal-1");
  assert.ok(savedDecal);
  assert.equal(savedDecal.transform.x, 0.125);
  assert.equal(savedDecal.transform.y, -0.065);
  assert.equal(savedDecal.zIndex, 1);
  assert.equal(savedDecal.tintColor, "#00e699");
});
