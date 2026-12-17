import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildGuidedLiveryPrompt,
  normalizeSafeLogoTransform,
  mirrorLogoPositionSafely,
} from "../../src/lib/skins/guided-ai-core.mjs";

test("skins guided-ai: builds clean livery direction prompts with team palette, zones & text-only option", () => {
  const withLogos = buildGuidedLiveryPrompt({
    style: "gtSprint",
    palette: "gtSprint",
    zones: "diagonals",
    textOnlyNoLogo: false,
  });
  assert.match(withLogos, /#E1251B/);
  assert.match(withLogos, /franjas diagonales/i);
  assert.doesNotMatch(withLogos, /\bhymo\b/i);

  const textOnly = buildGuidedLiveryPrompt({
    style: "factory",
    palette: "muntrume",
    zones: "minimal",
    textOnlyNoLogo: true,
    customNote: "limpio sin HYMO",
  });
  assert.match(textOnly, /solo letras limpias del equipo/i);
  assert.match(textOnly, /MUNTRUME MOTORSPORT/i);
  assert.doesNotMatch(textOnly, /\bhymo\b/i);
});

test("skins guided-ai: safe logo rotation and L<->R mirror never invert text lettering", () => {
  const norm = normalizeSafeLogoTransform({ x: 1.5, y: -0.2, rotation: 270, flipX: true, isTextOrWordmark: true });
  assert.equal(norm.x, 0.98);
  assert.equal(norm.y, 0.02);
  assert.equal(norm.rotation, -90);
  assert.equal(norm.flipX, false, "text/wordmark must never be horizontally mirrored");

  const mirrored = mirrorLogoPositionSafely({ x: 0.25, y: 0.5, rotation: 15, isTextOrWordmark: true });
  assert.equal(mirrored.x, 0.75);
  assert.equal(mirrored.rotation, -15);
  assert.equal(mirrored.flipX, false);

  const graphicMirror = mirrorLogoPositionSafely({ x: 0.2, y: 0.4, rotation: 10, isTextOrWordmark: false });
  assert.equal(graphicMirror.x, 0.8);
  assert.equal(graphicMirror.flipX, true);
});
