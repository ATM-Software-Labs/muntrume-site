import test from "node:test";
import assert from "node:assert/strict";
import {
  extractDriverFromMessage,
  aggregateLapsHistory,
  formatLapsJsonl,
  fetchAllChannelMessages,
} from "../../scripts/backfill-laps.mjs";

test("extractDriverFromMessage prefers embed author, field, mention, then message author", () => {
  assert.equal(extractDriverFromMessage({ embeds: [{ author: { name: "Mateo Berbis" } }] }), "Mateo Berbis");
  assert.equal(extractDriverFromMessage({ embeds: [{ fields: [{ name: "Piloto", value: "Alberto T" }] }] }), "Alberto T");
  assert.equal(extractDriverFromMessage({ content: "Piloto: Mateo Berbis\nSpa 2:16.4" }), "Mateo Berbis");
  assert.equal(extractDriverFromMessage({ mentions: [{ username: "materbis" }] }), "materbis");
  assert.equal(extractDriverFromMessage({ author: { username: "jostrume_16" } }), "jostrume_16");
  assert.equal(extractDriverFromMessage({}), "unknown");
});

test("aggregateLapsHistory deduplicates by message id and counts attributed drivers", () => {
  const res = aggregateLapsHistory([
    { id: "1", author: { username: "jostrume_16" }, content: "Spa 2:16.1" },
    { id: "1", author: { username: "jostrume_16" }, content: "Spa 2:16.1" },
    { id: "2", embeds: [{ author: { name: "Mateo Berbis" } }] },
    { id: "3" },
  ]);
  assert.equal(res.totalRecords, 3);
  assert.equal(res.attributedDrivers, 2);
  assert.equal(res.unknownDrivers, 1);
});

test("fetchAllChannelMessages paginates backwards with before cursor", async () => {
  const seenUrls = [];
  const fakeFetch = async (url) => {
    seenUrls.push(String(url));
    if (String(url).includes("before=")) {
      return { ok: true, json: async () => [{ id: "100" }] };
    }
    return { ok: true, json: async () => [{ id: "102" }, { id: "101" }] };
  };
  const msgs = await fetchAllChannelMessages({ token: "t", pageSize: 2, maxPages: 5, fetchImpl: fakeFetch });
  assert.equal(msgs.length, 3);
  assert.ok(seenUrls[1].includes("before=101"));
});

test("formatLapsJsonl writes one valid JSON object per line", () => {
  const jsonl = formatLapsJsonl([
    { id: "1", driver: "Alberto Trujillo" },
    { id: "2", driver: "Mateo Berbis" },
  ]);
  const lines = jsonl.trim().split("\n");
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[1]).driver, "Mateo Berbis");
});
