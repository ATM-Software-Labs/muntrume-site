import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OVERLAY_CONFIG_VERSION,
  createDefaultOverlayConfig,
  exportOverlayConfigJson,
  importOverlayConfigJson,
  mergeOverlayConfig,
  sanitizeOverlayConfig,
} from "./overlay-config-schema.mjs";

describe("overlay-config-schema", () => {
  it("provides kapps, mmt-endurance, and minimal presets", () => {
    const kapps = createDefaultOverlayConfig("kapps");
    const mmt = createDefaultOverlayConfig("mmt-endurance");
    const min = createDefaultOverlayConfig("minimal");
    assert.equal(kapps.version, OVERLAY_CONFIG_VERSION);
    assert.equal(kapps.logos.mode, "white");
    assert.equal(mmt.logos.mode, "color");
    assert.equal(min.columns.visible.recent, false);
  });

  it("sanitizes invalid values, migrates legacy logoMode, and deduplicates column order", () => {
    const clean = sanitizeOverlayConfig({
      version: 0,
      logoMode: "color",
      theme: { accent: "not-a-color", opacity: 99, scale: 0.1 },
      columns: { order: ["pos", "pos", "unknown", "name"], widths: { name: 999, pitBox: 2 } },
      position: { x: -50, y: 99999, locked: "yes" },
    });
    assert.equal(clean.version, OVERLAY_CONFIG_VERSION);
    assert.equal(clean.logos.mode, "color");
    assert.equal(clean.theme.accent, "#38bdf8");
    assert.equal(clean.theme.opacity, 1);
    assert.equal(clean.theme.scale, 0.65);
    assert.equal(clean.columns.order[0], "pos");
    assert.equal(clean.columns.order[1], "name");
    assert.equal(clean.columns.widths.name, 240);
    assert.equal(clean.columns.widths.pitBox, 36);
    assert.equal(clean.position.x, 0);
    assert.equal(clean.position.y, 2160);
    assert.equal(clean.position.locked, false);
  });

  it("merges partial updates safely and round-trips JSON export/import", () => {
    const base = createDefaultOverlayConfig("kapps");
    const updated = mergeOverlayConfig(base, {
      theme: { opacity: 0.85 },
      logos: { mode: "color" },
      sessions: { Replay: { showAlerts: false, dimInReplay: true } },
    });
    const json = exportOverlayConfigJson(updated);
    const parsed = importOverlayConfigJson(json);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.config.theme.opacity, 0.85);
    assert.equal(parsed.config.logos.mode, "color");
    assert.equal(parsed.config.sessions.Replay.dimInReplay, true);
    assert.equal(importOverlayConfigJson("{bad").ok, false);
  });
});
