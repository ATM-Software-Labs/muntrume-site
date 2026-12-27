import test from "node:test";
import assert from "node:assert/strict";
import {
  classifySyncError,
  partitionSyncErrors,
  filterCurrentAndNextWeek,
  paginateSetups,
} from "./sync-resilience.mjs";

test("invalid API path errors are quarantined and never trigger global red banner", () => {
  const err = "v8supercars holden2019/MMT/WEEK 12/Knockhill Racing/MMT_V8SUPE_KNC_R_W.sto: la ruta del API no es válida";
  assert.equal(classifySyncError(err), "quarantine_path");

  const res = partitionSyncErrors([err]);
  assert.equal(res.fatal.length, 0);
  assert.equal(res.quarantined.length, 1);
  assert.equal(res.shouldShowGlobalBanner, false);
  assert.match(res.summaryNotice, /cuarentena/i);
});

test("auth errors still escalate as fatal", () => {
  const res = partitionSyncErrors(["401: sesión caducada"]);
  assert.equal(res.fatal.length, 1);
  assert.equal(res.shouldShowGlobalBanner, true);
});

test("filterCurrentAndNextWeek excludes out-of-rotation tracks unless explicitly searched", () => {
  const items = [
    { track: "Knockhill", week: 12 },
    { track: "Monza", week: 13 },
    { track: "Barcelona", week: 4 },
  ];
  const defaultList = filterCurrentAndNextWeek(items, 12, "");
  assert.equal(defaultList.length, 2);
  assert.deepEqual(defaultList.map((i) => i.track), ["Knockhill", "Monza"]);

  const searched = filterCurrentAndNextWeek(items, 12, "barcelona");
  assert.equal(searched.length, 1);
  assert.equal(searched[0].track, "Barcelona");
});

test("paginateSetups slices large setup lists lazily", () => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: i }));
  const p1 = paginateSetups(many, 1, 25);
  assert.equal(p1.items.length, 25);
  assert.equal(p1.totalPages, 5);
  assert.equal(p1.hasNext, true);

  const p5 = paginateSetups(many, 5, 25);
  assert.equal(p5.items.length, 20);
  assert.equal(p5.hasNext, false);
});
