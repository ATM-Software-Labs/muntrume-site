import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAnnouncePayload, EPHEMERAL_FLAG } from "./announce-command.mjs";
import { MUNTRUME_GREEN } from "./scheduled-announcements.mjs";

describe("announce-command", () => {
  it("blocks non-admin callers with an ephemeral error", () => {
    const res = buildAnnouncePayload({ titulo: "Test", mensaje_es: "Hola" }, { isAdmin: false });
    assert.equal(res.ok, false);
    assert.equal(res.flags, EPHEMERAL_FLAG);
  });

  it("builds bilingual green embed with optional ephemeral preview and ping", () => {
    const res = buildAnnouncePayload(
      {
        titulo: "MMT Sync v0.9.0",
        mensaje_es: "Nueva versión estable disponible.",
        tipo: "release",
        ping: "pilots",
        imagen_url: "https://muntru.me/assets/img/og-setups.jpg",
      },
      { isAdmin: true, preview: true, pilotsRoleMention: "<@&12345>" }
    );
    assert.equal(res.ok, true);
    assert.equal(res.flags, EPHEMERAL_FLAG);
    assert.equal(res.content, "<@&12345>");
    assert.equal(res.embeds[0].color, MUNTRUME_GREEN);
    assert.match(res.embeds[0].title, /RELEASE/);
    assert.match(res.embeds[0].description, /\*\*ES:\*\*/);
    assert.match(res.embeds[0].description, /\*\*EN:\*\*/);
    assert.equal(res.embeds[0].image.url, "https://muntru.me/assets/img/og-setups.jpg");
  });
});
