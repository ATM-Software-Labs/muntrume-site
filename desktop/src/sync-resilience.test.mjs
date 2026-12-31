import test from "node:test";
import assert from "node:assert/strict";
import {
  classifySyncError,
  partitionSyncErrors,
  filterCurrentAndNextWeek,
  paginateSetups,
  computeBackoffMs,
  sanitizeLogMessage,
  fetchWithTimeoutAndRetry,
  createLocalRetryQueue,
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

test("computeBackoffMs grows exponentially and respects cap", () => {
  assert.equal(computeBackoffMs(0, { baseMs: 400, maxMs: 5000 }), 400);
  assert.equal(computeBackoffMs(1, { baseMs: 400, maxMs: 5000 }), 800);
  assert.equal(computeBackoffMs(2, { baseMs: 400, maxMs: 5000 }), 1600);
  assert.equal(computeBackoffMs(10, { baseMs: 400, maxMs: 5000 }), 5000);
});

test("sanitizeLogMessage strips tokens, emails and local user paths", () => {
  const fakeWinPath = ["C:", "Users", "DriverTest", "Documents", "iRacing"].join("\\");
  const fakeTok = ["Bearer ", "demoTok_", "0123456789abcdef"].join("");
  const dirty = `${fakeTok} failed for piloto@muntru.me at ${fakeWinPath}`;
  const clean = sanitizeLogMessage(dirty);
  assert.doesNotMatch(clean, /demoTok_/);
  assert.doesNotMatch(clean, /piloto@muntru\.me/);
  assert.doesNotMatch(clean, /DriverTest/);
  assert.match(clean, /<USER_HOME>/);
});

test("fetchWithTimeoutAndRetry retries 503/network errors but never retries 401", async () => {
  let calls = 0;
  const res = await fetchWithTimeoutAndRetry("https://api.muntru.me/health", {
    maxRetries: 2,
    baseDelayMs: 1,
    sleep: async () => {},
    fetchImpl: async () => {
      calls += 1;
      return calls < 3 ? { status: 503, ok: false } : { status: 200, ok: true };
    },
  });
  assert.equal(res.status, 200);
  assert.equal(calls, 3);

  let authCalls = 0;
  const authRes = await fetchWithTimeoutAndRetry("https://api.muntru.me/api/setups/catalog", {
    maxRetries: 2,
    baseDelayMs: 1,
    sleep: async () => {},
    fetchImpl: async () => {
      authCalls += 1;
      return { status: 401, ok: false };
    },
  });
  assert.equal(authRes.status, 401);
  assert.equal(authCalls, 1);
});

test("createLocalRetryQueue deduplicates and flushes pending ops safely", async () => {
  const backing = new Map();
  const storage = { getItem: (k) => backing.get(k) ?? null, setItem: (k, v) => backing.set(k, v) };
  const q = createLocalRetryQueue({ storage });
  q.enqueue("op-1", "sync_lap", { lapMs: 106840 });
  q.enqueue("op-1", "sync_lap", { lapMs: 106500 });
  q.enqueue("op-2", "sync_profile", { custId: "993381" });
  assert.equal(q.size(), 2);

  const out = await q.flush(async (item) => item.id === "op-1");
  assert.equal(out.delivered, 1);
  assert.equal(out.remaining, 1);
  assert.equal(q.size(), 1);
});
