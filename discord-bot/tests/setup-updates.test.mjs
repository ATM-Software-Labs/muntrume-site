import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSetupsSnapshot,
  diffSetupsSnapshots,
  buildSetupsUpdatePayload,
  maybeNotifySetupsUpdate,
  handleNovedadesSetupsInteraction,
} from "../../workers/muntru-bot/setup-updates.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const auditJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "garage61-team-audit.json"), "utf8"));
const improveLogJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "setups-self-improve-log.json"), "utf8"));
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));

test("setup-updates: builds deterministic snapshot from local audit/log without D1", () => {
  const s1 = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  const s2 = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  assert.equal(s1.fingerprint, s2.fingerprint);
  const hasLocalSto = Number(auditJson?.localTeam2027S1?.totalRealVariantSto || 0) > 0;
  assert.ok(Number.isInteger(s1.totalRealVariantSto) && s1.totalRealVariantSto >= 0);
  if (hasLocalSto) assert.ok(s1.totalRealVariantSto > 0);
  assert.ok(Number.isInteger(s1.carsWithTeam2027) && s1.carsWithTeam2027 >= 0);
  if (hasLocalSto) assert.ok(s1.carsWithTeam2027 > 0);
  assert.deepEqual(s1.variants, ["_Q", "_R", "_END", "_W"]);
  assert.ok(s1.gt3Cars.includes("Lamborghini Temerario GT3"));
});

test("setup-updates: detects snapshot diffs, deduplicates in JSON storage & includes Garage 61 instructions", async () => {
  const snap = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "upd_" + calls.length } };
  };

  // First notification posts once
  const first = await maybeNotifySetupsUpdate({ env: {}, api, store, snapshot: snap });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, false);
  assert.equal(calls.length, 1);

  const payloadStr = JSON.stringify(calls[0].body);
  assert.match(calls[0].body.content, /^[A-Za-z0-9]/);
  assert.match(calls[0].body.embeds[0].title, /^[A-Za-z0-9]/);
  assert.match(payloadStr, /Settings -> Setup Sync -> Muntrume Motorsport/);
  assert.match(payloadStr, /_Q.*_R.*_END.*_W/);
  assert.doesNotMatch(payloadStr, /\bhymo\b/i);

  // Same snapshot -> skipped (no duplicate)
  const dup = await maybeNotifySetupsUpdate({ env: {}, api, store, snapshot: snap });
  assert.equal(dup.ok, true);
  assert.equal(dup.skipped, true);
  assert.equal(calls.length, 1);

  // Modified snapshot (+12 setups) -> notifies again with delta
  const nextSnap = buildSetupsSnapshot({
    auditJson: {
      ...auditJson,
      localTeam2027S1: { ...auditJson.localTeam2027S1, totalRealVariantSto: auditJson.localTeam2027S1.totalRealVariantSto + 12 },
    },
    improveLogJson,
    scheduleJson,
  });
  const diff = diffSetupsSnapshots(snap, nextSnap);
  assert.equal(diff.changed, true);
  assert.equal(diff.deltaVariants, 12);

  const second = await maybeNotifySetupsUpdate({ env: {}, api, store, snapshot: nextSnap });
  assert.equal(second.ok, true);
  assert.equal(second.skipped, false);
  assert.equal(calls.length, 2);
  assert.match(JSON.stringify(calls[1].body), /\+12 \.sto/);
});

test("setup-updates: /novedades-setups responds instantly (type 4) in ES and EN", () => {
  const snap = buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
  const es = handleNovedadesSetupsInteraction({ type: 2, locale: "es-ES", data: { name: "novedades-setups" } }, snap);
  assert.equal(es.response.type, 4);
  assert.match(JSON.stringify(es.response.data), /Settings -> Setup Sync -> Muntrume Motorsport/);

  const en = handleNovedadesSetupsInteraction({ type: 2, locale: "en-US", data: { name: "novedades-setups" } }, snap);
  assert.equal(en.response.type, 4);
  assert.match(en.response.data.embeds[0].title, /Latest Setups Batch/);

  const other = handleNovedadesSetupsInteraction({ type: 2, locale: "es-ES", data: { name: "estado" } }, snap);
  assert.equal(other, null);

  const built = buildSetupsUpdatePayload({ snapshot: snap, isCommand: true, lang: "es" });
  assert.equal(built.flags, 4);
});
