import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cacheKeys, CacheManager, EXACT_TTL_SEC, SingleFlightTimeoutError, UpstreamFailedError } from "../src/lib/cache/cacheManager";
import { MemoryRedis } from "./helpers/memoryRedis";

const Value = z.object({ answer: z.string(), n: z.number() });
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const fast = { pollInitialMs: 5, pollMaxMs: 20 };

describe("keys", () => {
  it("formats L1 / L2 / lock keys", () => {
    expect(cacheKeys.exact("abc", "def")).toBe("mmt:v1:exact:abc:def");
    expect(cacheKeys.cohort({ car: "BMW M4 GT3", track: "Daytona – Road", wingDeg: 7.4, rakeMm: 12.65 })).toBe("mmt:v1:cohort:bmw-m4-gt3:daytona-road:7.5:13");
    expect(cacheKeys.cohort({ car: "", track: "x", wingDeg: null, rakeMm: null })).toBe("mmt:v1:cohort:unknown:x:na:na");
    expect(cacheKeys.lock("a", "b")).toBe("mmt:v1:lock:a:b");
  });
});

describe("L1 / L2", () => {
  it("stores exact entries for 7 days and validates on read", async () => {
    const redis = new MemoryRedis();
    const cm = new CacheManager(redis);
    await cm.setExact("h", "c", { answer: "ok", n: 1 });
    expect(await cm.getExact("h", "c", Value)).toEqual({ answer: "ok", n: 1 });
    const ttl = redis.ttlMs("mmt:v1:exact:h:c") ?? 0;
    expect(EXACT_TTL_SEC).toBe(604800);
    expect(ttl).toBeGreaterThan(604799 * 1000);
    await redis.set("mmt:v1:exact:h:bad", "{not json");
    expect(await cm.getExact("h", "bad", Value)).toBeNull();
    expect(redis.store.has("mmt:v1:exact:h:bad")).toBe(false);
  });

  it("cohort round trip", async () => {
    const cm = new CacheManager(new MemoryRedis());
    const d = { car: "Ferrari 296 GT3", track: "Spa", wingDeg: 6, rakeMm: 10.2 };
    await cm.setCohort(d, { answer: "aero", n: 2 });
    expect(await cm.getCohort({ ...d, rakeMm: 9.8 }, Value)).toEqual({ answer: "aero", n: 2 });
  });
});

describe("distributed lock", () => {
  it("only the owner can release", async () => {
    const redis = new MemoryRedis();
    const cm = new CacheManager(redis);
    const t = await cm.acquireLock("L", 1000);
    expect(t).not.toBeNull();
    expect(await cm.acquireLock("L", 1000)).toBeNull();
    expect(await cm.releaseLock("L", "someone-else")).toBe(false);
    expect(await cm.releaseLock("L", t ?? "")).toBe(true);
    expect(await cm.acquireLock("L", 1000)).not.toBeNull();
  });
});

describe("single-flight", () => {
  it("200 simultaneous identical requests -> 1 compute", async () => {
    const redis = new MemoryRedis();
    const cm = new CacheManager(redis, fast);
    let calls = 0;
    const compute = async () => {
      calls++;
      await sleep(40);
      return { answer: "diag", n: 42 };
    };
    const results = await Promise.all(Array.from({ length: 200 }, () => cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute })));
    expect(calls).toBe(1);
    expect(results.filter((r) => r.source === "leader").length).toBe(1);
    expect(results.filter((r) => r.source === "follower").length).toBe(199);
    expect(results.every((r) => r.value.n === 42)).toBe(true);
    const again = await cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute });
    expect(again.source).toBe("l1");
    expect(redis.store.has(cacheKeys.lock("s", "c"))).toBe(false);
  });

  it("recovers when the lock holder crashed (lock expires, waiter takes over)", async () => {
    const redis = new MemoryRedis();
    const cm = new CacheManager(redis, { ...fast, waitTimeoutMs: 3000 });
    await redis.set(cacheKeys.lock("s", "c"), "dead-process-token", { px: 120 });
    let calls = 0;
    const r = await cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute: async () => { calls++; return { answer: "x", n: 1 }; } });
    expect(r.source).toBe("leader");
    expect(calls).toBe(1);
    expect(r.waitedMs).toBeGreaterThanOrEqual(100);
  });

  it("heartbeat keeps a slow leader's lock alive", async () => {
    const redis = new MemoryRedis();
    const cm = new CacheManager(redis, { ...fast, lockTtlMs: 90 });
    let calls = 0;
    const compute = async () => {
      calls++;
      await sleep(350);
      return { answer: "slow", n: 7 };
    };
    const [a, b] = await Promise.all([
      cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute }),
      sleep(20).then(() => cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute })),
    ]);
    expect(calls).toBe(1);
    expect([a.source, b.source].sort()).toEqual(["follower", "leader"]);
  });

  it("a failing leader does not trigger a retry cascade", async () => {
    const cm = new CacheManager(new MemoryRedis(), fast);
    let calls = 0;
    const compute = async (): Promise<{ answer: string; n: number }> => {
      calls++;
      await sleep(30);
      throw new Error("provider down");
    };
    const settled = await Promise.allSettled(Array.from({ length: 20 }, () => cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute })));
    expect(calls).toBe(1);
    const reasons = settled.map((s) => (s.status === "rejected" ? (s.reason as Error).name : "ok"));
    expect(reasons.filter((r) => r === "UpstreamFailedError").length).toBe(19);
    expect(UpstreamFailedError.name).toBe("UpstreamFailedError");
  });

  it("times out (throw or compute) when the lock never frees", async () => {
    const redis = new MemoryRedis();
    await redis.set(cacheKeys.lock("s", "c"), "other", { px: 60_000 });
    const cm = new CacheManager(redis, { ...fast, waitTimeoutMs: 60 });
    await expect(cm.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute: async () => ({ answer: "a", n: 1 }) })).rejects.toBeInstanceOf(SingleFlightTimeoutError);
    const cm2 = new CacheManager(redis, { ...fast, waitTimeoutMs: 60, onTimeout: "compute" });
    const r = await cm2.singleFlight({ setupHash: "s", contextHash: "c", schema: Value, compute: async () => ({ answer: "a", n: 1 }) });
    expect(r.source).toBe("timeout-compute");
  });
});
