import { test } from "node:test";
import assert from "node:assert/strict";
import { verifySignature } from "../../workers/muntru-bot/verify.mjs";
import { renderBotLandingHtml, renderBotPanelHtml } from "../../workers/muntru-bot/landing.mjs";

const hex = (u8) => Array.from(new Uint8Array(u8), (b) => b.toString(16).padStart(2, "0")).join("");

test("muntru-bot worker: Ed25519 signature verification (valid, tampered, stale)", async () => {
  const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pub = hex(await crypto.subtle.exportKey("raw", kp.publicKey));
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: 1 });
  const sig = hex(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, new TextEncoder().encode(ts + body)));
  assert.equal(await verifySignature(pub, sig, ts, body), true);
  assert.equal(await verifySignature(pub, sig, ts, body + " "), false);
  assert.equal(await verifySignature(pub, sig, String(Number(ts) - 3600), body), false);
  assert.equal(await verifySignature(pub, "zz", ts, body), false);
  assert.equal(await verifySignature(pub, null, ts, body), false);
});

test("muntru-bot landing & panel: renders Comenzar -> /panel with 0 secrets and 0 D1 reads", () => {
  const landing = renderBotLandingHtml({});
  assert.match(landing, /href="\/panel"/);
  assert.match(landing, /Comenzar/);
  assert.match(landing, /0xE1251B/);
  assert.match(landing, /0x0057B8/);
  assert.doesNotMatch(landing, /\bhymo\b/i);

  const panel = renderBotPanelHtml({});
  assert.match(panel, /Panel de gestión/);
  assert.match(panel, /data-post="\/bop-laps"/);
  assert.match(panel, /data-post="\/radar"/);
  assert.match(panel, /sessionStorage/);
  assert.doesNotMatch(panel, /DISCORD_BOT_TOKEN/);
});
