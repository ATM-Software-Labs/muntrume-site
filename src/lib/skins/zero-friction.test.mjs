import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateManifest, exportPathsForCar } from "./template-manifest.mjs";
import { validateAiCommand, createAiEditorState } from "./ai-copilot.mjs";

describe("skins template-manifest & ai-copilot", () => {
  it("validates normalized 0..1 slots and warns on official number zone overlap", () => {
    const res = validateManifest({
      carId: "fordmustanggt3",
      templateVersion: "1.0.0",
      slots: [
        { id: "hood_main", zone: "hood", x: 0.2, y: 0.2, width: 0.3, height: 0.2, rotation: 0, safeZone: true, blendMode: "normal" },
        { id: "door_num", zone: "doors", x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0, safeZone: false, blendMode: "multiply" },
      ],
    });
    assert.equal(res.valid, true);
    assert.equal(res.warnings.length, 1);

    const paths = exportPathsForCar("fordmustanggt3", true);
    assert.ok(paths.files.includes("Documents/iRacing/paints/fordmustanggt3/car_spec_fordmustanggt3.tga"));
  });

  it("enforces AI command allowlist, blocks external URLs/HTML, and supports undo", () => {
    assert.equal(validateAiCommand({ type: "evalCode" }).ok, false);
    assert.equal(validateAiCommand({ type: "assignLogoSlot", slotId: "hood_main", logoHash: "https://evil.test/x.svg" }).ok, false);
    assert.equal(validateAiCommand({ type: "setPalette", base: "#ff0000" }).ok, true);

    const editor = createAiEditorState();
    assert.equal(editor.getState().number, 16);
    assert.equal(editor.dispatch({ type: "setNumber", number: 22 }).ok, true);
    assert.equal(editor.getState().number, 22);
    assert.equal(editor.dispatch({ type: "undoLastAiAction" }).ok, true);
    assert.equal(editor.getState().number, 16);
  });
});
