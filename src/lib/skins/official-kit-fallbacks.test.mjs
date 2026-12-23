import assert from "node:assert/strict";
import test from "node:test";
import { applyOfficialKitFallbacks, isSameOriginKitFallbackUrl } from "./official-kit-fallbacks.ts";

test("applyOfficialKitFallbacks normalizes Mustang aliases and cleans empty layer values", () => {
  const manifest = {
    ford_mustang_gt3: { layers: { brand_decals: "   ", imsa_decals: "" } },
  };
  applyOfficialKitFallbacks(manifest);
  assert.ok(manifest.fordmustanggt3?.layers?.brand_decals?.endsWith("brand_decals.webp"));
  assert.ok(manifest.fordmustanggt3?.layers?.imsa_decals?.endsWith("imsa_decals.webp"));
  assert.equal(isSameOriginKitFallbackUrl("/assets/skins/kits/fordmustanggt3/imsa_decals.webp?v=2"), true);
  assert.equal(isSameOriginKitFallbackUrl("https://evil.example/imsa_decals.webp"), false);
});
