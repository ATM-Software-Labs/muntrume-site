import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeLiveryPayload,
  publishLiveryToDesigns,
  DESIGNS_CHANNEL_ID,
  COLOR_GT_SPRINT,
  COLOR_IMSA,
} from "../../workers/muntru-bot/liveries-sync.mjs";
import { GENERAL_CHANNEL_ID } from "../../workers/muntru-bot/channel-policy.mjs";

test("liveries-sync: normalizes Trading Paints URL, assigns series colors, and blocks forbidden brands", () => {
  const gt3 = normalizeLiveryPayload({
    car: "Porsche 911 GT3 R (992)",
    title: "Muntrume 2027 S1 Monza",
    series: "GT Sprint",
    tradingPaintsUrl: "https://www.tradingpaints.com/showroom/view/812345/Muntrume-992",
    files: ["car_992.tga", "car_spec_992.tga"],
  });
  assert.equal(gt3.valid, true);
  assert.equal(gt3.color, COLOR_GT_SPRINT);
  assert.equal(gt3.dedupeKey, "tp:812345");
  assert.equal(gt3.files.length, 2);

  const imsa = normalizeLiveryPayload({
    car: "Cadillac V-Series.R GTP",
    title: "Muntrume IMSA 2027",
    series: "IMSA",
  });
  assert.equal(imsa.valid, true);
  assert.equal(imsa.color, COLOR_IMSA);

  const badUrl = normalizeLiveryPayload({
    car: "Ferrari 296 GT3",
    title: "Test",
    tradingPaintsUrl: "https://evil.example.com/phish",
  });
  assert.equal(badUrl.valid, false);
  assert.equal(badUrl.reason, "invalid_trading_paints_url");

  const forbidden = normalizeLiveryPayload({
    car: "Ferrari 296 GT3",
    title: "HYMO replica",
  });
  assert.equal(forbidden.valid, false);
  assert.equal(forbidden.reason, "forbidden_external_brand");
});

test("liveries-sync: publishes forum thread to #designs-and-liveries, deduplicates, updates, and blocks #general", async () => {
  // Never posts to #general
  const blocked = await publishLiveryToDesigns({
    payload: { car: "Ferrari 296 GT3", title: "Muntrume" },
    env: { DISCORD_CH_LIVERIES_SKINS: GENERAL_CHANNEL_ID },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "channel_blocked");

  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: `th-${calls.length}` } };
  };

  // 1) Initial export publish -> creates thread in #designs-and-liveries (0 D1)
  const r1 = await publishLiveryToDesigns({
    payload: {
      car: "Ford Mustang GT3",
      title: "Muntrume 2027 S1",
      series: "GT Sprint",
      files: ["car_12345.tga"],
    },
    api,
    store,
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.published, true);
  assert.equal(r1.channelId, DESIGNS_CHANNEL_ID);
  assert.equal(r1.d1Reads, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].route, `/channels/${DESIGNS_CHANNEL_ID}/threads`);

  // 2) Identical re-submit -> deduplicated without extra Discord call
  const r2 = await publishLiveryToDesigns({
    payload: {
      car: "Ford Mustang GT3",
      title: "Muntrume 2027 S1",
      series: "GT Sprint",
      files: ["car_12345.tga"],
    },
    api,
    store,
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.skipped, true);
  assert.equal(r2.reason, "duplicate_livery");
  assert.equal(calls.length, 1);

  // 3) Same skin updated with additional file -> posts clean update inside existing thread
  const r3 = await publishLiveryToDesigns({
    payload: {
      car: "Ford Mustang GT3",
      title: "Muntrume 2027 S1",
      series: "GT Sprint",
      files: ["car_12345.tga", "car_spec_12345.tga"],
    },
    api,
    store,
  });
  assert.equal(r3.ok, true);
  assert.equal(r3.updated, true);
  assert.equal(r3.threadId, "th-1");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].route, "/channels/th-1/messages");
});
